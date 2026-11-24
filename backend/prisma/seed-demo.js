import { PrismaClient } from '@prisma/client';
import { env } from '../src/config/env.js';
import { inventoryRepository } from '../src/modules/inventory/inventory.repository.js';
import { ensureUser, runSeedBase } from './seedBase.js';
import { createIfMissing, dateFromNow, syncLegacyLots } from './seedDemoHelpers.js';

// Dữ liệu mẫu cho dev/demo. Chỉ thêm bản ghi còn thiếu, không ghi đè.
const prisma = new PrismaClient();
const TX_OPTS = { timeout: 120000 };

async function seedMasterData() {
  await createIfMissing(prisma, 'warehouse', 'WH-001', {
    name: 'Kho chính Hà Nội', address: '123 Đường ABC, Hà Nội', phone: '0241234567', status: 'ACTIVE',
  });
  await createIfMissing(prisma, 'warehouse', 'WH-002', {
    name: 'Kho phụ TP.HCM', address: '456 Đường XYZ, TP.HCM', phone: '0287654321', status: 'ACTIVE',
  });

  const products = [
    { code: 'PRD-001', name: 'Laptop Dell Inspiron 15', category: 'Điện tử', unit: 'pcs', price: 15000000, costPrice: 12000000, minStock: 5, trackExpiry: false },
    { code: 'PRD-002', name: 'Chuột không dây Logitech', category: 'Phụ kiện', unit: 'pcs', price: 350000, costPrice: 250000, minStock: 20, trackExpiry: false },
    { code: 'PRD-003', name: 'Giấy A4 Double A', category: 'Văn phòng phẩm', unit: 'ream', price: 65000, costPrice: 50000, minStock: 50, trackExpiry: false },
    { code: 'PRD-MILK', name: 'Sữa tươi TH true MILK 1L', category: 'Thực phẩm', unit: 'hộp', price: 35000, costPrice: 28000, minStock: 50, trackExpiry: true, expiryAlertDays: 14 },
    { code: 'PRD-MED', name: 'Paracetamol 500mg', category: 'Dược phẩm', unit: 'vỉ', price: 15000, costPrice: 10000, minStock: 100, trackExpiry: true, expiryAlertDays: 60 },
  ];
  for (const product of products) await createIfMissing(prisma, 'product', product.code, { ...product, status: 'ACTIVE' });

  await createIfMissing(prisma, 'supplier', 'SUP-001', {
    name: 'Công ty TNHH ABC Supply', contactPerson: 'Nguyễn Văn A', phone: '0901234567', email: 'contact@abc.com', status: 'ACTIVE',
  });
  await createIfMissing(prisma, 'supplier', 'SUP-002', {
    name: 'Công ty CP XYZ Trading', contactPerson: 'Trần Thị B', phone: '0912345678', email: 'info@xyz.com', status: 'ACTIVE',
  });
  await createIfMissing(prisma, 'customer', 'CUS-001', {
    name: 'Công ty CP Alpha', contactPerson: 'Lê Văn C', phone: '0923456789', email: 'sales@alpha.com', status: 'ACTIVE',
  });
  await createIfMissing(prisma, 'customer', 'CUS-002', {
    name: 'Công ty TNHH Beta', contactPerson: 'Phạm Thị D', phone: '0934567890', email: 'order@beta.com', status: 'ACTIVE',
  });

  const [warehouses, productsRows, suppliers, customers] = await Promise.all([
    prisma.warehouse.findMany(),
    prisma.product.findMany(),
    prisma.supplier.findMany(),
    prisma.customer.findMany(),
  ]);
  const map = (rows) => Object.fromEntries(rows.map((r) => [r.code, r]));
  return { warehouses: map(warehouses), products: map(productsRows), suppliers: map(suppliers), customers: map(customers) };
}

async function findDoc(code) {
  return prisma.goodsReceipt.findUnique({ where: { code } });
}

async function seedReceiptWithLots({ code, warehouseId, supplierId, receiptDate, items, createdById, confirmedById }) {
  if (await findDoc(code)) return;

  await prisma.$transaction(async (tx) => {
    await tx.goodsReceipt.create({
      data: {
        code,
        warehouseId,
        supplierId,
        receiptDate,
        status: 'CONFIRMED',
        createdById,
        confirmedById,
        confirmedAt: new Date(),
        items: { create: items },
      },
    });
    for (const item of items) {
      await inventoryRepository.increaseLot(
        warehouseId,
        item.productId,
        item.lotCode || 'DEFAULT',
        item.expiryDate || null,
        item.quantity,
        tx
      );
    }
  }, TX_OPTS);
}

async function seedIssueFefo({ code, warehouseId, customerId, issueDate, items, createdById, confirmedById }) {
  if (await prisma.goodsIssue.findUnique({ where: { code } })) return;

  await prisma.$transaction(async (tx) => {
    const issue = await tx.goodsIssue.create({
      data: {
        code,
        warehouseId,
        customerId,
        issueDate,
        status: 'CONFIRMED',
        createdById,
        confirmedById,
        confirmedAt: new Date(),
        items: {
          create: items.map(({ productId, quantity, unitPrice }) => ({ productId, quantity, unitPrice })),
        },
      },
      include: { items: true },
    });

    for (const item of issue.items) {
      const result = await inventoryRepository.decreaseLotFefo(warehouseId, item.productId, item.quantity, tx);
      if (!result.ok) throw new Error(`Seed issue ${code} thiếu tồn`);
      if (result.allocations.length) {
        await tx.goodsIssueItemLot.createMany({
          data: result.allocations.map((a) => ({
            goodsIssueItemId: item.id,
            inventoryLotId: a.inventoryLotId,
            quantity: a.quantity,
          })),
        });
      }
    }
  }, TX_OPTS);
}

async function seedOperational(users, master) {
  const wh = master.warehouses['WH-001'];
  const sup = master.suppliers['SUP-001'];
  const cus = master.customers['CUS-001'];
  const p1 = master.products['PRD-001'];
  const p2 = master.products['PRD-002'];
  const milk = master.products['PRD-MILK'];
  const med = master.products['PRD-MED'];

  await seedReceiptWithLots({
    code: 'GR-SEED-001',
    warehouseId: wh.id,
    supplierId: sup.id,
    receiptDate: dateFromNow(-10),
    createdById: users.staff.id,
    confirmedById: users.manager.id,
    items: [
      { productId: p1.id, quantity: 50, unitCost: 12000000, lotCode: 'DEFAULT' },
      { productId: p2.id, quantity: 100, unitCost: 250000, lotCode: 'DEFAULT' },
    ],
  });

  await seedReceiptWithLots({
    code: 'GR-SEED-LOT',
    warehouseId: wh.id,
    supplierId: sup.id,
    receiptDate: dateFromNow(-12),
    createdById: users.staff.id,
    confirmedById: users.manager.id,
    items: [
      { productId: milk.id, lotCode: 'LOT-MILK-001', expiryDate: dateFromNow(10), quantity: 100, unitCost: 28000 },
      { productId: milk.id, lotCode: 'LOT-MILK-002', expiryDate: dateFromNow(90), quantity: 80, unitCost: 28000 },
      { productId: med.id, lotCode: 'LOT-MED-001', expiryDate: dateFromNow(400), quantity: 200, unitCost: 10000 },
    ],
  });

  await seedIssueFefo({
    code: 'GI-SEED-001',
    warehouseId: wh.id,
    customerId: cus.id,
    issueDate: dateFromNow(-5),
    createdById: users.staff.id,
    confirmedById: users.manager.id,
    items: [
      { productId: p1.id, quantity: 10, unitPrice: 15000000 },
      { productId: milk.id, quantity: 30, unitPrice: 35000 },
    ],
  });
}

async function main() {
  if (env.NODE_ENV === 'production') {
    throw new Error('Không chạy seed-demo trên production');
  }

  const { roles, admin } = await runSeedBase(prisma);
  const manager = await ensureUser(prisma, {
    email: 'manager@wms.com',
    fullName: 'Nguyễn Quản Lý',
    password: 'Manager@123',
    roleId: roles.MANAGER.id,
  });
  const staff = await ensureUser(prisma, {
    email: 'staff@wms.com',
    fullName: 'Trần Nhân Viên',
    password: 'Staff@123',
    roleId: roles.STAFF.id,
  });

  const master = await seedMasterData();
  await syncLegacyLots(prisma);
  await seedOperational({ manager: manager.user, staff: staff.user }, master);

  if (admin.created) console.log(`Đã tạo Admin ${admin.user.email}`);
  if (manager.created) console.log('Đã tạo manager@wms.com / Manager@123');
  if (staff.created) console.log('Đã tạo staff@wms.com / Staff@123');
  console.log('Seed demo hoàn tất.');
}

main()
  .catch((e) => {
    console.error('Seed failed:', e.message);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
