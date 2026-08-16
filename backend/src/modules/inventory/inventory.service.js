import { prisma } from '../../config/database.js';
import { buildPagination, parsePagination } from '../../utils/pagination.js';
import { inventoryRepository } from './inventory.repository.js';

function toNumber(value) {
  return Number(value);
}

function mapInventory(item) {
  const quantity = toNumber(item.quantity);
  const minStock = item.product?.minStock ?? 0;
  const costPrice = toNumber(item.product?.costPrice ?? 0);

  return {
    id: item.id,
    warehouseId: item.warehouseId,
    warehouse: item.warehouse,
    productId: item.productId,
    product: item.product,
    quantity,
    minStock,
    isLowStock: quantity <= minStock,
    stockValue: quantity * costPrice,
    updatedAt: item.updatedAt,
    createdAt: item.createdAt,
  };
}

export const inventoryService = {
  async list(query) {
    const { page, limit, skip, sortBy, sortOrder } = parsePagination(query, 'updatedAt');

    const where = {};

    if (query.warehouseId) where.warehouseId = query.warehouseId;
    if (query.productId) where.productId = query.productId;

    if (query.search) {
      where.OR = [
        { product: { name: { contains: query.search, mode: 'insensitive' } } },
        { product: { code: { contains: query.search, mode: 'insensitive' } } },
        { warehouse: { name: { contains: query.search, mode: 'insensitive' } } },
        { warehouse: { code: { contains: query.search, mode: 'insensitive' } } },
      ];
    }

    if (query.lowStock) {
      const all = await prisma.inventory.findMany({
        where,
        include: {
          warehouse: { select: { id: true, code: true, name: true } },
          product: {
            select: {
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
            },
          },
        },
        orderBy: { [sortBy]: sortOrder },
      });

      const filtered = all.map(mapInventory).filter((item) => item.isLowStock);
      const total = filtered.length;
      const items = filtered.slice(skip, skip + limit);

      return {
        items,
        pagination: buildPagination(page, limit, total),
      };
    }

    const [rows, total] = await Promise.all([
      inventoryRepository.findMany({
        where,
        skip,
        take: limit,
        orderBy: { [sortBy]: sortOrder },
      }),
      inventoryRepository.count(where),
    ]);

    return {
      items: rows.map(mapInventory),
      pagination: buildPagination(page, limit, total),
    };
  },

  async listLots(query) {
    const { page, limit, skip, sortBy, sortOrder } = parsePagination(query, 'expiryDate');

    const where = {
      quantity: { gt: 0 },
    };

    if (query.warehouseId) where.warehouseId = query.warehouseId;
    if (query.productId) where.productId = query.productId;

    if (query.search) {
      where.OR = [
        { lotCode: { contains: query.search, mode: 'insensitive' } },
        { product: { name: { contains: query.search, mode: 'insensitive' } } },
        { product: { code: { contains: query.search, mode: 'insensitive' } } },
        { warehouse: { name: { contains: query.search, mode: 'insensitive' } } },
        { warehouse: { code: { contains: query.search, mode: 'insensitive' } } },
      ];
    }

    if (query.expiryStatus === 'NEAR_EXPIRY' || query.expiryStatus === 'EXPIRED') {
      const lots = await inventoryRepository.findLots({
        where,
        orderBy: { expiryDate: 'asc' },
      });

      const filtered = lots
        .map((lot) => inventoryRepository.mapLotRow(lot))
        .filter((lot) => lot.expiryStatus === query.expiryStatus);

      const total = filtered.length;
      const items = filtered.slice(skip, skip + limit);

      return {
        items,
        pagination: buildPagination(page, limit, total),
      };
    }

    const orderBy =
      sortBy === 'quantity'
        ? { quantity: sortOrder }
        : sortBy === 'lotCode'
          ? { lotCode: sortOrder }
          : { expiryDate: sortOrder };

    const [rows, total] = await Promise.all([
      inventoryRepository.findLots({ where, skip, take: limit, orderBy }),
      inventoryRepository.countLots(where),
    ]);

    return {
      items: rows.map((lot) => inventoryRepository.mapLotRow(lot)),
      pagination: buildPagination(page, limit, total),
    };
  },
};
