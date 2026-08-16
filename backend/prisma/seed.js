import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';
import { PERMISSIONS, ROLE_DEFINITIONS } from '../src/constants/permissions.js';
import { inventoryRepository } from '../src/modules/inventory/inventory.repository.js';

const prisma = new PrismaClient();
const TX_OPTS = { timeout: 120000 };

async function seedPermissions() {
  for (const permission of PERMISSIONS) {
    await prisma.permission.upsert({
      where: { code: permission.code },
      update: { name: permission.name, module: permission.module },
      create: permission,
    });
  }
}

async function seedRoles() {
  const roles = {};
  for (const [key, roleDef] of Object.entries(ROLE_DEFINITIONS)) {
    const role = await prisma.role.upsert({
      where: { name: roleDef.name },
      update: { description: roleDef.description },
      create: { name: roleDef.name, description: roleDef.description },
    });
    await prisma.rolePermission.deleteMany({ where: { roleId: role.id } });
    const permissions = await prisma.permission.findMany({
      where: { code: { in: roleDef.permissions } },
    });
    if (permissions.length > 0) {
      await prisma.rolePermission.createMany({
        data: permissions.map((p) => ({ roleId: role.id, permissionId: p.id })),
      });
    }
    roles[key] = role;
  }
  return roles;
}

async function seedUser({ email, fullName, password, roleId }) {
  const passwordHash = await bcrypt.hash(password, 12);
  return prisma.user.upsert({
    where: { email },
    update: { fullName, passwordHash, status: 'ACTIVE', roleId, failedLoginAttempts: 0, lockedUntil: null },
    create: { email, fullName, passwordHash, status: 'ACTIVE', roleId },
  });
}

async function upsertByCode(model, code, data) {
  return prisma[model].upsert({ where: { code }, update: data, create: { code, ...data } });
}

async function seedMasterData() {
  await upsertByCode('warehouse', 'WH-001', {
    name: 'Kho chính Hà Nội', address: '123 Đường ABC, Hà Nội', phone: '0241234567', status: 'ACTIVE',
  });
  await upsertByCode('warehouse', 'WH-002', {
    name: 'Kho phụ TP.HCM', address: '456 Đường XYZ, TP.HCM', phone: '0287654321', status: 'ACTIVE',
  });

  const products = [
    { code: 'PRD-001', name: 'Laptop Dell Inspiron 15', category: 'Điện tử', unit: 'pcs', price: 15000000, costPrice: 12000000, minStock: 5, trackExpiry: false },
    { code: 'PRD-002', name: 'Chuột không dây Logitech', category: 'Phụ kiện', unit: 'pcs', price: 350000, costPrice: 250000, minStock: 20, trackExpiry: false },
    { code: 'PRD-003', name: 'Giấy A4 Double A', category: 'Văn phòng phẩm', unit: 'ream', price: 65000, costPrice: 50000, minStock: 50, trackExpiry: false },
    { code: 'PRD-MILK', name: 'Sữa tươi TH true MILK 1L', category: 'Thực phẩm', unit: 'hộp', price: 35000, costPrice: 28000, minStock: 50, trackExpiry: true, expiryAlertDays: 14 },
    { code: 'PRD-MED', name: 'Paracetamol 500mg', category: 'Dược phẩm', unit: 'vỉ', price: 15000, costPrice: 10000, minStock: 100, trackExpiry: true, expiryAlertDays: 60 },
  ];
  for (const product of products) await upsertByCode('product', product.code, { ...product, status: 'ACTIVE' });

  await upsertByCode('supplier', 'SUP-001', {
    name: 'Công ty TNHH ABC Supply', contactPerson: 'Nguyễn Văn A', phone: '0901234567', email: 'contact@abc.com', status: 'ACTIVE',
  });
  await upsertByCode('supplier', 'SUP-002', {
    name: 'Công ty CP XYZ Trading', contactPerson: 'Trần Thị B', phone: '0912345678', email: 'info@xyz.com', status: 'ACTIVE',
  });
  await upsertByCode('customer', 'CUS-001', {
    name: 'Công ty CP Alpha', contactPerson: 'Lê Văn C', phone: '0923456789', email: 'sales@alpha.com', status: 'ACTIVE',
  });
  await upsertByCode('customer', 'CUS-002', {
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

async function syncLegacyLots() {
  const rows = await prisma.inventory.findMany({ where: { quantity: { gt: 0 } } });
  for (const row of rows) {
    const existing = await prisma.inventoryLot.findUnique({
      where: {
        warehouseId_productId_lotCode: {
          warehouseId: row.warehouseId,
          productId: row.productId,
          lotCode: 'DEFAULT',
        },
      },
    });
    if (!existing) {
      await prisma.inventoryLot.create({
        data: {
          warehouseId: row.warehouseId,
          productId: row.productId,
          lotCode: 'DEFAULT',
          quantity: row.quantity,
        },
      });
    }
  }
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
    receiptDate: new Date('2026-01-10'),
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
    receiptDate: new Date('2026-01-08'),
    createdById: users.staff.id,
    confirmedById: users.manager.id,
    items: [
      { productId: milk.id, lotCode: 'LOT-MILK-001', expiryDate: new Date('2026-02-28'), quantity: 100, unitCost: 28000 },
      { productId: milk.id, lotCode: 'LOT-MILK-002', expiryDate: new Date('2026-03-15'), quantity: 80, unitCost: 28000 },
      { productId: med.id, lotCode: 'LOT-MED-001', expiryDate: new Date('2027-06-30'), quantity: 200, unitCost: 10000 },
    ],
  });

  await seedIssueFefo({
    code: 'GI-SEED-001',
    warehouseId: wh.id,
    customerId: cus.id,
    issueDate: new Date('2026-01-15'),
    createdById: users.staff.id,
    confirmedById: users.manager.id,
    items: [
      { productId: p1.id, quantity: 10, unitPrice: 15000000 },
      { productId: milk.id, quantity: 30, unitPrice: 35000 },
    ],
  });
}

async function main() {
  console.log('Seeding permissions...');
  await seedPermissions();
  console.log('Seeding roles...');
  const roles = await seedRoles();
  console.log('Seeding users...');
  const users = {
    admin: await seedUser({ email: 'admin@wms.com', fullName: 'System Admin', password: 'Admin@123', roleId: roles.ADMIN.id }),
    manager: await seedUser({ email: 'manager@wms.com', fullName: 'Nguyễn Quản Lý', password: 'Manager@123', roleId: roles.MANAGER.id }),
    staff: await seedUser({ email: 'staff@wms.com', fullName: 'Trần Nhân Viên', password: 'Staff@123', roleId: roles.STAFF.id }),
  };
  console.log('Seeding master data...');
  const master = await seedMasterData();
  console.log('Seeding operational data...');
  await syncLegacyLots();
  await seedOperational(users, master);
  console.log('Seed completed.');
  console.log('Accounts: admin@wms.com / Admin@123 | manager@wms.com / Manager@123 | staff@wms.com / Staff@123');
}

main()
  .catch((e) => { console.error('Seed failed:', e); process.exit(1); })
  .finally(async () => { await prisma.$disconnect(); });
