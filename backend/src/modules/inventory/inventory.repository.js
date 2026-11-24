import { prisma } from '../../config/database.js';
import {
  DEFAULT_LOT_CODE,
  getExpiryStatus,
  isLotExpired,
  normalizeLotCode,
  startOfDay,
} from './inventoryLot.utils.js';

const lotProductSelect = {
  id: true,
  code: true,
  name: true,
  unit: true,
  minStock: true,
  costPrice: true,
  price: true,
  status: true,
  trackExpiry: true,
  expiryAlertDays: true,
};

/**
 * Khóa tồn kho của (kho, sản phẩm) tới hết transaction hiện tại bằng advisory lock.
 * Khóa được cả khi chưa có dòng lô nào (lần nhập đầu tiên), và tuần tự hóa mọi thay đổi
 * tồn của cùng một sản phẩm, nên `syncAggregate` luôn đọc được số đã commit.
 * Gọi lại nhiều lần trong cùng transaction là an toàn (advisory lock có thể lồng).
 */
async function lockProductStock(warehouseId, productId, tx) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${warehouseId}), hashtext(${productId}))`;
}

async function syncAggregate(warehouseId, productId, tx) {
  const aggregate = await tx.inventoryLot.aggregate({
    where: { warehouseId, productId },
    _sum: { quantity: true },
  });

  const quantity = aggregate._sum.quantity ?? 0;
  const existing = await tx.inventory.findUnique({
    where: {
      warehouseId_productId: { warehouseId, productId },
    },
  });

  if (existing) {
    return tx.inventory.update({
      where: { id: existing.id },
      data: { quantity },
    });
  }

  if (Number(quantity) <= 0) {
    return null;
  }

  return tx.inventory.create({
    data: { warehouseId, productId, quantity },
  });
}

export const inventoryRepository = {
  /**
   * Khóa trước toàn bộ sản phẩm của một chứng từ, theo thứ tự cố định (sort id),
   * để hai phiếu cùng chứa các sản phẩm A, B không deadlock khi xác nhận song song.
   */
  async lockStock(warehouseId, productIds, tx = prisma) {
    const ids = [...new Set((productIds || []).filter(Boolean))].sort();
    for (const productId of ids) {
      await lockProductStock(warehouseId, productId, tx);
    }
  },

  /**
   * Số lượng "hệ thống" của một lô, dùng cho snapshot kiểm kê và đối chiếu khi xác nhận.
   * Giữ nguyên quy tắc cũ: chưa có lô thì lấy tồn tổng (dữ liệu trước khi có bảng lô).
   */
  async getSystemQty(warehouseId, productId, lotCode, tx = prisma) {
    const lot = await this.findLotByKey(warehouseId, productId, lotCode, tx);
    if (lot) return Number(lot.quantity);
    const inventory = await this.findByWarehouseAndProduct(warehouseId, productId, tx);
    return inventory ? Number(inventory.quantity) : 0;
  },

  findByWarehouseAndProduct(warehouseId, productId, tx = prisma) {
    return tx.inventory.findUnique({
      where: {
        warehouseId_productId: { warehouseId, productId },
      },
    });
  },

  findMany({ where, skip, take, orderBy }) {
    return prisma.inventory.findMany({
      where,
      skip,
      take,
      orderBy,
      include: {
        warehouse: { select: { id: true, code: true, name: true } },
        product: { select: lotProductSelect },
      },
    });
  },

  count(where) {
    return prisma.inventory.count({ where });
  },

  findLots({ where, skip, take, orderBy }) {
    return prisma.inventoryLot.findMany({
      where,
      skip,
      take,
      orderBy,
      include: {
        warehouse: { select: { id: true, code: true, name: true } },
        product: { select: lotProductSelect },
      },
    });
  },

  countLots(where) {
    return prisma.inventoryLot.count({ where });
  },

  findLotByKey(warehouseId, productId, lotCode, tx = prisma) {
    return tx.inventoryLot.findUnique({
      where: {
        warehouseId_productId_lotCode: {
          warehouseId,
          productId,
          lotCode: normalizeLotCode(lotCode),
        },
      },
    });
  },

  findLotsForProduct(warehouseId, productId, tx = prisma) {
    return tx.inventoryLot.findMany({
      where: {
        warehouseId,
        productId,
        quantity: { gt: 0 },
      },
      orderBy: [{ expiryDate: 'asc' }, { receivedAt: 'asc' }],
    });
  },

  async increaseLot(warehouseId, productId, lotCode, expiryDate, quantity, tx = prisma) {
    await lockProductStock(warehouseId, productId, tx);
    const code = normalizeLotCode(lotCode);
    const existing = await this.findLotByKey(warehouseId, productId, code, tx);

    let lot;
    if (existing) {
      lot = await tx.inventoryLot.update({
        where: { id: existing.id },
        data: {
          quantity: { increment: quantity },
          ...(expiryDate !== undefined && { expiryDate: expiryDate ? startOfDay(expiryDate) : null }),
        },
      });
    } else {
      lot = await tx.inventoryLot.create({
        data: {
          warehouseId,
          productId,
          lotCode: code,
          expiryDate: expiryDate ? startOfDay(expiryDate) : null,
          quantity,
        },
      });
    }

    await syncAggregate(warehouseId, productId, tx);
    return lot;
  },

  async setLotQuantity(warehouseId, productId, lotCode, quantity, expiryDate = undefined, tx = prisma) {
    await lockProductStock(warehouseId, productId, tx);
    const code = normalizeLotCode(lotCode);
    const existing = await this.findLotByKey(warehouseId, productId, code, tx);

    let lot;
    if (existing) {
      lot = await tx.inventoryLot.update({
        where: { id: existing.id },
        data: {
          quantity,
          ...(expiryDate !== undefined && { expiryDate: expiryDate ? startOfDay(expiryDate) : null }),
        },
      });
    } else {
      lot = await tx.inventoryLot.create({
        data: {
          warehouseId,
          productId,
          lotCode: code,
          expiryDate: expiryDate ? startOfDay(expiryDate) : null,
          quantity,
        },
      });
    }

    await syncAggregate(warehouseId, productId, tx);
    return lot;
  },

  previewFefoAllocation(warehouseId, productId, quantity, tx = prisma) {
    return this.decreaseLotFefo(warehouseId, productId, quantity, tx, { dryRun: true });
  },

  async decreaseLotFefo(warehouseId, productId, quantity, tx = prisma, options = {}) {
    const { dryRun = false, blockExpired = true } = options;
    if (!dryRun) {
      await lockProductStock(warehouseId, productId, tx);
    }
    const lots = await this.findLotsForProduct(warehouseId, productId, tx);
    let remaining = Number(quantity);
    const allocations = [];
    let available = 0;

    for (const lot of lots) {
      const lotQty = Number(lot.quantity);
      if (lotQty <= 0) continue;

      if (blockExpired && isLotExpired(lot.expiryDate)) {
        continue;
      }

      available += lotQty;

      if (remaining <= 0) continue;

      const take = Math.min(lotQty, remaining);
      if (take <= 0) continue;

      allocations.push({
        inventoryLotId: lot.id,
        lotCode: lot.lotCode,
        expiryDate: lot.expiryDate,
        quantity: take,
      });
      remaining -= take;
    }

    if (remaining > 0) {
      return { ok: false, available, allocations: [] };
    }

    if (dryRun) {
      return { ok: true, available, allocations };
    }

    for (const allocation of allocations) {
      await tx.inventoryLot.update({
        where: { id: allocation.inventoryLotId },
        data: { quantity: { decrement: allocation.quantity } },
      });
    }

    await syncAggregate(warehouseId, productId, tx);
    return { ok: true, available, allocations };
  },

  async increaseStock(warehouseId, productId, quantity, tx = prisma, lotOptions = {}) {
    const lotCode = lotOptions.lotCode ?? DEFAULT_LOT_CODE;
    const expiryDate = lotOptions.expiryDate ?? null;
    await this.increaseLot(warehouseId, productId, lotCode, expiryDate, quantity, tx);

    return tx.inventory.findUnique({
      where: { warehouseId_productId: { warehouseId, productId } },
    });
  },

  async decreaseStock(warehouseId, productId, quantity, tx = prisma, lotOptions = {}) {
    if (lotOptions.lotCode) {
      await lockProductStock(warehouseId, productId, tx);
      const lot = await this.findLotByKey(warehouseId, productId, lotOptions.lotCode, tx);
      const currentQty = lot ? Number(lot.quantity) : 0;
      const decreaseQty = Number(quantity);

      if (!lot || currentQty < decreaseQty) {
        return { ok: false, available: currentQty, allocations: [] };
      }

      if (lotOptions.blockExpired !== false && isLotExpired(lot.expiryDate)) {
        return { ok: false, available: currentQty, allocations: [] };
      }

      await tx.inventoryLot.update({
        where: { id: lot.id },
        data: { quantity: { decrement: decreaseQty } },
      });
      await syncAggregate(warehouseId, productId, tx);

      return {
        ok: true,
        available: currentQty,
        allocations: [
          {
            inventoryLotId: lot.id,
            lotCode: lot.lotCode,
            expiryDate: lot.expiryDate,
            quantity: decreaseQty,
          },
        ],
      };
    }

    return this.decreaseLotFefo(warehouseId, productId, quantity, tx);
  },

  async setStock(warehouseId, productId, quantity, tx = prisma, lotOptions = {}) {
    const lotCode = lotOptions.lotCode ?? DEFAULT_LOT_CODE;
    const expiryDate = lotOptions.expiryDate;

    await this.setLotQuantity(warehouseId, productId, lotCode, quantity, expiryDate, tx);

    return tx.inventory.findUnique({
      where: { warehouseId_productId: { warehouseId, productId } },
    });
  },

  findByWarehouse(warehouseId) {
    return prisma.inventory.findMany({
      where: { warehouseId },
      include: {
        product: {
          select: {
            id: true,
            code: true,
            name: true,
            unit: true,
            status: true,
            trackExpiry: true,
          },
        },
      },
      orderBy: { product: { code: 'asc' } },
    });
  },

  findLotsByWarehouse(warehouseId) {
    return prisma.inventoryLot.findMany({
      where: {
        warehouseId,
        quantity: { gt: 0 },
      },
      include: {
        product: {
          select: {
            id: true,
            code: true,
            name: true,
            unit: true,
            status: true,
            trackExpiry: true,
            expiryAlertDays: true,
            costPrice: true,
          },
        },
      },
      orderBy: [{ product: { code: 'asc' } }, { expiryDate: 'asc' }],
    });
  },

  mapLotRow(lot) {
    const quantity = Number(lot.quantity);
    const alertDays = lot.product?.expiryAlertDays ?? 30;
    const expiryStatus = getExpiryStatus(lot.expiryDate, alertDays);

    return {
      id: lot.id,
      warehouseId: lot.warehouseId,
      warehouse: lot.warehouse,
      productId: lot.productId,
      product: lot.product,
      lotCode: lot.lotCode,
      expiryDate: lot.expiryDate,
      quantity,
      receivedAt: lot.receivedAt,
      expiryStatus,
      isExpired: expiryStatus === 'EXPIRED',
      isNearExpiry: expiryStatus === 'NEAR_EXPIRY',
      stockValue: quantity * Number(lot.product?.costPrice ?? 0),
      updatedAt: lot.updatedAt,
      createdAt: lot.createdAt,
    };
  },

  async countExpiringLots({ warehouseId } = {}) {
    const lots = await prisma.inventoryLot.findMany({
      where: {
        quantity: { gt: 0 },
        ...(warehouseId && { warehouseId }),
        expiryDate: { not: null },
      },
      include: {
        product: { select: { expiryAlertDays: true, costPrice: true } },
      },
    });

    let nearExpiryCount = 0;
    let expiredCount = 0;
    let nearExpiryValue = 0;

    for (const lot of lots) {
      const status = getExpiryStatus(lot.expiryDate, lot.product?.expiryAlertDays ?? 30);
      const value = Number(lot.quantity) * Number(lot.product?.costPrice ?? 0);

      if (status === 'EXPIRED') expiredCount += 1;
      if (status === 'NEAR_EXPIRY') {
        nearExpiryCount += 1;
        nearExpiryValue += value;
      }
    }

    return { nearExpiryCount, expiredCount, nearExpiryValue };
  },
};

export { DEFAULT_LOT_CODE, getExpiryStatus, normalizeLotCode };
