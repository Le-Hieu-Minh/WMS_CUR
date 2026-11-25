import { prisma } from '../../config/database.js';
import { ApiError, HttpStatus } from '../../utils/apiError.js';
import { buildPagination, parsePagination } from '../../utils/pagination.js';
import { runDocumentTransaction } from '../../utils/transaction.js';
import { toDateOnly } from '../../utils/dateOnly.js';
import { nextDocumentCode } from '../../utils/documentCode.js';
import { assertCanEditDraft, deleteDraft, lockDraft, transitionDraft } from '../../utils/draftGuard.js';
import {
  inventoryRepository,
  normalizeLotCode,
} from '../inventory/inventory.repository.js';
import { DEFAULT_LOT_CODE, itemLotKey, parseExpiryInput } from '../inventory/inventoryLot.utils.js';
import { auditService } from '../audit-log/audit.service.js';
import { telegramService } from '../telegram/telegram.service.js';
import { stockAdjustmentRepository } from './stockAdjustment.repository.js';

function toNumber(value) {
  return Number(value);
}

function mapItem(item) {
  return {
    id: item.id,
    productId: item.productId,
    product: item.product,
    lotCode: item.lotCode,
    expiryDate: item.expiryDate,
    type: item.type,
    quantity: toNumber(item.quantity),
    note: item.note,
  };
}

function mapDoc(doc) {
  return {
    id: doc.id,
    code: doc.code,
    warehouseId: doc.warehouseId,
    warehouse: doc.warehouse,
    status: doc.status,
    adjustDate: doc.adjustDate,
    reason: doc.reason,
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
      { reason: { contains: filters.search, mode: 'insensitive' } },
      { note: { contains: filters.search, mode: 'insensitive' } },
    ];
  }
  if (filters.status) where.status = filters.status;
  if (filters.warehouseId) where.warehouseId = filters.warehouseId;
  return where;
}

function parseDate(value) {
  const date = toDateOnly(value);
  if (!date) {
    throw new ApiError(HttpStatus.BAD_REQUEST, 'Ngày điều chỉnh không hợp lệ');
  }
  return date;
}

function generateCode() {
  return nextDocumentCode('SA');
}

async function assertDraft(doc) {
  if (!doc) throw new ApiError(HttpStatus.NOT_FOUND, 'Không tìm thấy phiếu điều chỉnh');
  if (doc.status !== 'DRAFT') {
    throw new ApiError(HttpStatus.CONFLICT, 'Chỉ thao tác được trên phiếu ở trạng thái Nháp');
  }
}

async function validateItems(warehouseId, items) {
  const warehouse = await stockAdjustmentRepository.findWarehouseById(warehouseId);
  if (!warehouse || warehouse.status !== 'ACTIVE') {
    throw new ApiError(HttpStatus.BAD_REQUEST, 'Kho không tồn tại hoặc đã ngừng hoạt động');
  }

  const keys = items.map((item) => itemLotKey(item.productId, item.lotCode));
  if (new Set(keys).size !== keys.length) {
    throw new ApiError(HttpStatus.BAD_REQUEST, 'Không được trùng sản phẩm + mã lô trong cùng phiếu');
  }

  const products = await stockAdjustmentRepository.findProductsByIds(items.map((i) => i.productId));
  const productsById = new Map(products.map((product) => [product.id, product]));

  if (products.length !== new Set(items.map((i) => i.productId)).size) {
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
    let expiryDate = null;

    if (item.quantity === 0) {
      const canFixExpiry = product?.trackExpiry && item.type === 'INCREASE';
      const lot =
        canFixExpiry && (await inventoryRepository.findLotByKey(warehouseId, item.productId, lotCode));
      if (!lot) {
        throw new ApiError(
          HttpStatus.BAD_REQUEST,
          `Sản phẩm ${product?.code}: số lượng phải lớn hơn 0 (chỉ được nhập 0 khi tăng vào lô đã có để sửa HSD)`
        );
      }
    }

    if (product?.trackExpiry && item.type === 'INCREASE') {
      if (!item.lotCode || lotCode === DEFAULT_LOT_CODE) {
        throw new ApiError(HttpStatus.BAD_REQUEST, `Sản phẩm ${product.code} yêu cầu mã lô khi tăng tồn`);
      }
      expiryDate = parseExpiryInput(item.expiryDate);
      if (!expiryDate) {
        throw new ApiError(HttpStatus.BAD_REQUEST, `Sản phẩm ${product.code} yêu cầu ngày hết hạn khi tăng tồn`);
      }
    }

    if (product?.trackExpiry && item.type === 'DECREASE') {
      if (!item.lotCode) {
        throw new ApiError(HttpStatus.BAD_REQUEST, `Sản phẩm ${product.code} cần chọn lô khi giảm tồn`);
      }
      const lot = await inventoryRepository.findLotByKey(warehouseId, item.productId, lotCode);
      if (!lot) {
        throw new ApiError(
          HttpStatus.BAD_REQUEST,
          `Lô ${lotCode} của sản phẩm ${product.code} không có trong kho`
        );
      }
      expiryDate = lot.expiryDate;
    }

    result.push({
      productId: item.productId,
      lotCode,
      expiryDate,
      type: item.type,
      quantity: item.quantity,
      note: item.note || null,
    });
  }

  return result;
}

/**
 * Giảm tồn của một dòng điều chỉnh. Sản phẩm có HSD trừ đúng lô đã chọn, kể cả lô hết hạn
 * (để hủy hàng). Sản phẩm không có HSD trừ theo FEFO như phiếu xuất.
 */
async function decreaseStockForItem(warehouseId, item, tx) {
  const { product } = item;

  if (!product.trackExpiry) {
    const result = await inventoryRepository.decreaseLotFefo(warehouseId, item.productId, item.quantity, tx);
    if (!result.ok) {
      throw new ApiError(
        HttpStatus.CONFLICT,
        `Không đủ tồn kho cho sản phẩm ${product.code}. Hiện có: ${result.available}`
      );
    }
    return;
  }

  const lot = await inventoryRepository.findLotByKey(warehouseId, item.productId, item.lotCode, tx);
  if (!lot && item.lotCode === DEFAULT_LOT_CODE) {
    // Nháp lập trước khi có chức năng chọn lô
    throw new ApiError(
      HttpStatus.CONFLICT,
      `Dòng giảm tồn của sản phẩm ${product.code} chưa chọn lô. Hãy sửa phiếu và chọn lô rồi xác nhận lại`
    );
  }

  const result = await inventoryRepository.decreaseStock(warehouseId, item.productId, item.quantity, tx, {
    lotCode: item.lotCode,
    blockExpired: false,
  });
  if (!result.ok) {
    throw new ApiError(
      HttpStatus.CONFLICT,
      `Không đủ tồn ở lô ${item.lotCode} của sản phẩm ${product.code}. Hiện có: ${result.available}`
    );
  }
}

export const stockAdjustmentService = {
  async list(query) {
    const { page, limit, skip, sortBy, sortOrder } = parsePagination(query, 'createdAt');
    const where = buildWhere(query);
    const [items, total] = await Promise.all([
      stockAdjustmentRepository.findMany({ where, skip, take: limit, orderBy: { [sortBy]: sortOrder } }),
      stockAdjustmentRepository.count(where),
    ]);
    return { items: items.map(mapDoc), pagination: buildPagination(page, limit, total) };
  },

  async getById(id) {
    const doc = await stockAdjustmentRepository.findById(id);
    if (!doc) throw new ApiError(HttpStatus.NOT_FOUND, 'Không tìm thấy phiếu điều chỉnh');
    return mapDoc(doc);
  },

  async create(payload, userId) {
    const items = await validateItems(payload.warehouseId, payload.items);
    const code = await generateCode();
    const doc = await stockAdjustmentRepository.create(
      {
        code,
        warehouseId: payload.warehouseId,
        adjustDate: parseDate(payload.adjustDate),
        reason: payload.reason.trim(),
        note: payload.note || null,
        createdById: userId,
        status: 'DRAFT',
      },
      items
    );
    return mapDoc(doc);
  },

  async update(id, payload, user) {
    const existing = await stockAdjustmentRepository.findById(id);
    await assertDraft(existing);
    assertCanEditDraft(existing, user, 'stock-adjustment:confirm');
    const items = await validateItems(payload.warehouseId, payload.items);
    const doc = await runDocumentTransaction(async (tx) => {
      await lockDraft(tx.stockAdjustment, id, 'Không tìm thấy phiếu điều chỉnh');
      return stockAdjustmentRepository.updateDraft(
        id,
        {
          warehouseId: payload.warehouseId,
          adjustDate: parseDate(payload.adjustDate),
          reason: payload.reason.trim(),
          note: payload.note || null,
        },
        items,
        tx
      );
    });
    return mapDoc(doc);
  },

  async confirm(id, userId, meta = {}) {
    const confirmed = await runDocumentTransaction(async (tx) => {
      await lockDraft(tx.stockAdjustment, id, 'Không tìm thấy phiếu điều chỉnh');
      const doc = await stockAdjustmentRepository.findById(id, tx);
      await inventoryRepository.lockStock(
        doc.warehouseId,
        doc.items.map((item) => item.productId),
        tx
      );

      for (const item of doc.items) {
        if (item.product.status !== 'ACTIVE') {
          throw new ApiError(HttpStatus.BAD_REQUEST, `Sản phẩm ${item.product.code} đã ngừng hoạt động`);
        }

        if (item.type === 'INCREASE') {
          await inventoryRepository.increaseLot(
            doc.warehouseId,
            item.productId,
            item.lotCode,
            item.expiryDate,
            item.quantity,
            tx
          );
        } else {
          await decreaseStockForItem(doc.warehouseId, item, tx);
        }
      }

      return stockAdjustmentRepository.updateStatus(
        id,
        { status: 'CONFIRMED', confirmedById: userId, confirmedAt: new Date() },
        tx
      );
    });

    await auditService.log({
      userId,
      action: 'STOCK_ADJUSTMENT_CONFIRM',
      module: 'stock-adjustment',
      entityType: 'StockAdjustment',
      entityId: confirmed.id,
      description: `Xác nhận phiếu điều chỉnh ${confirmed.code}`,
      newData: { code: confirmed.code, warehouseId: confirmed.warehouseId },
      ...meta,
    });

    const mapped = mapDoc(confirmed);
    telegramService.afterConfirm('stock-adjustment', mapped);
    return mapped;
  },

  async cancel(id) {
    await transitionDraft(prisma.stockAdjustment, id, { status: 'CANCELLED' }, 'Không tìm thấy phiếu điều chỉnh');
    const mapped = mapDoc(await stockAdjustmentRepository.findById(id));
    telegramService.afterCancel('stock-adjustment', mapped);
    return mapped;
  },

  async remove(id) {
    await deleteDraft(prisma.stockAdjustment, id, 'Không tìm thấy phiếu điều chỉnh');
    return null;
  },
};
