import { prisma } from '../../config/database.js';
import { ApiError, HttpStatus } from '../../utils/apiError.js';
import { buildPagination, parsePagination } from '../../utils/pagination.js';
import { runDocumentTransaction } from '../../utils/transaction.js';
import { toDateOnly } from '../../utils/dateOnly.js';
import { nextDocumentCode } from '../../utils/documentCode.js';
import { assertCanEditDraft, deleteDraft, lockDraft, transitionDraft } from '../../utils/draftGuard.js';
import { auditService } from '../audit-log/audit.service.js';
import {
  DEFAULT_LOT_CODE,
  inventoryRepository,
  normalizeLotCode,
} from '../inventory/inventory.repository.js';
import { itemLotKey, parseExpiryInput } from '../inventory/inventoryLot.utils.js';
import { telegramService } from '../telegram/telegram.service.js';
import { stockTakeRepository } from './stockTake.repository.js';

function toNumber(value) {
  return Number(value);
}

function mapItem(item) {
  const systemQty = toNumber(item.systemQty);
  const countedQty = toNumber(item.countedQty);

  return {
    id: item.id,
    productId: item.productId,
    product: item.product,
    lotCode: item.lotCode,
    expiryDate: item.expiryDate,
    systemQty,
    countedQty,
    variance: countedQty - systemQty,
    note: item.note,
  };
}

function mapStockTake(doc) {
  return {
    id: doc.id,
    code: doc.code,
    warehouseId: doc.warehouseId,
    warehouse: doc.warehouse,
    status: doc.status,
    takeDate: doc.takeDate,
    note: doc.note,
    createdBy: doc.createdBy,
    confirmedBy: doc.confirmedBy ?? null,
    confirmedAt: doc.confirmedAt,
    itemCount: doc._count?.items ?? doc.items?.length ?? 0,
    items: doc.items ? doc.items.map(mapItem) : undefined,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

function buildWhere(filters) {
  const where = {};

  if (filters.search) {
    where.OR = [
      { code: { contains: filters.search, mode: 'insensitive' } },
      { note: { contains: filters.search, mode: 'insensitive' } },
    ];
  }

  if (filters.status) where.status = filters.status;
  if (filters.warehouseId) where.warehouseId = filters.warehouseId;

  return where;
}

function parseTakeDate(value) {
  const date = toDateOnly(value);
  if (!date) {
    throw new ApiError(HttpStatus.BAD_REQUEST, 'Ngày kiểm kê không hợp lệ');
  }
  return date;
}

function generateCode() {
  return nextDocumentCode('ST');
}

async function assertDraft(doc) {
  if (!doc) {
    throw new ApiError(HttpStatus.NOT_FOUND, 'Không tìm thấy phiếu kiểm kê');
  }
  if (doc.status !== 'DRAFT') {
    throw new ApiError(HttpStatus.CONFLICT, 'Chỉ thao tác được trên phiếu ở trạng thái Nháp');
  }
}

async function buildItemsWithSnapshot(warehouseId, items) {
  const keys = items.map((item) => itemLotKey(item.productId, item.lotCode));
  if (new Set(keys).size !== keys.length) {
    throw new ApiError(HttpStatus.BAD_REQUEST, 'Không được trùng sản phẩm + mã lô trong cùng phiếu kiểm kê');
  }

  const products = await stockTakeRepository.findProductsByIds(items.map((item) => item.productId));
  const productsById = new Map(products.map((product) => [product.id, product]));

  if (products.length !== new Set(items.map((item) => item.productId)).size) {
    throw new ApiError(HttpStatus.BAD_REQUEST, 'Có sản phẩm không tồn tại');
  }

  const inactive = products.find((p) => p.status !== 'ACTIVE');
  if (inactive) {
    throw new ApiError(HttpStatus.BAD_REQUEST, `Sản phẩm ${inactive.code} đã ngừng hoạt động`);
  }

  const result = [];
  for (const item of items) {
    const product = productsById.get(item.productId);
    const lotCode = product?.trackExpiry
      ? normalizeLotCode(item.lotCode)
      : DEFAULT_LOT_CODE;

    if (product?.trackExpiry && (!item.lotCode || lotCode === DEFAULT_LOT_CODE)) {
      throw new ApiError(HttpStatus.BAD_REQUEST, `Sản phẩm ${product.code} yêu cầu mã lô`);
    }

    const expiryInput = parseExpiryInput(item.expiryDate);
    const lot = await inventoryRepository.findLotByKey(warehouseId, item.productId, lotCode);

    if (product?.trackExpiry && !lot && !expiryInput) {
      throw new ApiError(
        HttpStatus.BAD_REQUEST,
        `Lô ${lotCode} của sản phẩm ${product.code} chưa có trong kho, cần nhập ngày hết hạn`
      );
    }

    result.push({
      productId: item.productId,
      lotCode,
      expiryDate: lot?.expiryDate ?? expiryInput,
      systemQty: lot ? toNumber(lot.quantity) : 0,
      countedQty: item.countedQty,
      note: item.note || null,
    });
  }

  return result;
}

const QTY_EPSILON = 1e-9;

/**
 * Kiểm kê ghi đè tồn bằng số đếm thực tế. Nếu từ lúc tạo/lưu phiếu (lúc chụp systemQty)
 * đã có phiếu khác làm thay đổi tồn, ghi đè sẽ xóa mất biến động đó → chặn bằng 409,
 * người dùng mở phiếu và lưu lại để chụp số hệ thống mới rồi đếm lại.
 */
async function assertSnapshotUnchanged(doc, tx) {
  const changed = [];

  for (const item of doc.items) {
    const currentQty = await inventoryRepository.getSystemQty(
      doc.warehouseId,
      item.productId,
      item.lotCode,
      tx
    );
    const snapshotQty = toNumber(item.systemQty);

    if (Math.abs(currentQty - snapshotQty) > QTY_EPSILON) {
      const lotLabel = item.lotCode && item.lotCode !== DEFAULT_LOT_CODE ? ` (lô ${item.lotCode})` : '';
      changed.push(`${item.product.code}${lotLabel}: lúc tạo phiếu ${snapshotQty}, hiện tại ${currentQty}`);
    }
  }

  if (changed.length > 0) {
    throw new ApiError(
      HttpStatus.CONFLICT,
      `Tồn kho đã thay đổi kể từ khi tạo phiếu kiểm kê. Hãy mở phiếu, lưu lại để cập nhật số hệ thống và kiểm đếm lại. ${changed.join('; ')}`,
      changed
    );
  }
}

export const stockTakeService = {
  async list(query) {
    const { page, limit, skip, sortBy, sortOrder } = parsePagination(query, 'createdAt');
    const where = buildWhere(query);

    const [items, total] = await Promise.all([
      stockTakeRepository.findMany({
        where,
        skip,
        take: limit,
        orderBy: { [sortBy]: sortOrder },
      }),
      stockTakeRepository.count(where),
    ]);

    return {
      items: items.map(mapStockTake),
      pagination: buildPagination(page, limit, total),
    };
  },

  async getById(id) {
    const doc = await stockTakeRepository.findById(id);
    if (!doc) {
      throw new ApiError(HttpStatus.NOT_FOUND, 'Không tìm thấy phiếu kiểm kê');
    }
    return mapStockTake(doc);
  },

  async getWarehouseProducts(warehouseId) {
    const warehouse = await stockTakeRepository.findWarehouseById(warehouseId);
    if (!warehouse || warehouse.status !== 'ACTIVE') {
      throw new ApiError(HttpStatus.BAD_REQUEST, 'Kho không tồn tại hoặc đã ngừng hoạt động');
    }

    const lots = await inventoryRepository.findLotsByWarehouse(warehouseId);

    return lots
      .filter((row) => row.product.status === 'ACTIVE')
      .map((row) => ({
        productId: row.productId,
        product: row.product,
        lotCode: row.lotCode,
        expiryDate: row.expiryDate,
        systemQty: toNumber(row.quantity),
        countedQty: toNumber(row.quantity),
      }));
  },

  async create(payload, userId) {
    const warehouse = await stockTakeRepository.findWarehouseById(payload.warehouseId);
    if (!warehouse || warehouse.status !== 'ACTIVE') {
      throw new ApiError(HttpStatus.BAD_REQUEST, 'Kho không tồn tại hoặc đã ngừng hoạt động');
    }

    const items = await buildItemsWithSnapshot(payload.warehouseId, payload.items);
    const code = await generateCode();

    const doc = await stockTakeRepository.create(
      {
        code,
        warehouseId: payload.warehouseId,
        takeDate: parseTakeDate(payload.takeDate),
        note: payload.note || null,
        createdById: userId,
        status: 'DRAFT',
      },
      items
    );

    return mapStockTake(doc);
  },

  async update(id, payload, user) {
    const existing = await stockTakeRepository.findById(id);
    await assertDraft(existing);
    assertCanEditDraft(existing, user, 'stock-take:confirm');

    const warehouse = await stockTakeRepository.findWarehouseById(payload.warehouseId);
    if (!warehouse || warehouse.status !== 'ACTIVE') {
      throw new ApiError(HttpStatus.BAD_REQUEST, 'Kho không tồn tại hoặc đã ngừng hoạt động');
    }

    const items = await buildItemsWithSnapshot(payload.warehouseId, payload.items);

    const doc = await runDocumentTransaction(async (tx) => {
      await lockDraft(tx.stockTake, id, 'Không tìm thấy phiếu kiểm kê');
      return stockTakeRepository.updateDraft(
        id,
        {
          warehouseId: payload.warehouseId,
          takeDate: parseTakeDate(payload.takeDate),
          note: payload.note || null,
        },
        items,
        tx
      );
    });

    return mapStockTake(doc);
  },

  async confirm(id, userId, meta = {}) {
    const confirmed = await runDocumentTransaction(async (tx) => {
      await lockDraft(tx.stockTake, id, 'Không tìm thấy phiếu kiểm kê');
      const doc = await stockTakeRepository.findById(id, tx);
      await inventoryRepository.lockStock(
        doc.warehouseId,
        doc.items.map((item) => item.productId),
        tx
      );

      await assertSnapshotUnchanged(doc, tx);

      for (const item of doc.items) {
        if (item.product.status !== 'ACTIVE') {
          throw new ApiError(HttpStatus.BAD_REQUEST, `Sản phẩm ${item.product.code} đã ngừng hoạt động`);
        }

        await inventoryRepository.setLotQuantity(
          doc.warehouseId,
          item.productId,
          item.lotCode,
          item.countedQty,
          item.expiryDate,
          tx
        );
      }

      return stockTakeRepository.updateStatus(
        id,
        {
          status: 'CONFIRMED',
          confirmedById: userId,
          confirmedAt: new Date(),
        },
        tx
      );
    });

    await auditService.log({
      userId,
      action: 'STOCK_TAKE_CONFIRM',
      module: 'stock-take',
      entityType: 'StockTake',
      entityId: confirmed.id,
      description: `Xác nhận phiếu kiểm kê ${confirmed.code}`,
      newData: { code: confirmed.code, warehouseId: confirmed.warehouseId },
      ...meta,
    });

    const mapped = mapStockTake(confirmed);
    telegramService.afterConfirm('stock-take', mapped);
    return mapped;
  },

  async cancel(id) {
    await transitionDraft(prisma.stockTake, id, { status: 'CANCELLED' }, 'Không tìm thấy phiếu kiểm kê');
    const cancelled = await stockTakeRepository.findById(id);

    const mapped = mapStockTake(cancelled);
    telegramService.afterCancel('stock-take', mapped);
    return mapped;
  },

  async remove(id) {
    await deleteDraft(prisma.stockTake, id, 'Không tìm thấy phiếu kiểm kê');
    return null;
  },
};
