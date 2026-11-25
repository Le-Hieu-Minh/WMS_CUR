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
import { goodsReceiptRepository } from './goodsReceipt.repository.js';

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
    quantity: toNumber(item.quantity),
    unitCost: toNumber(item.unitCost),
    note: item.note,
  };
}

function mapReceipt(receipt) {
  return {
    id: receipt.id,
    code: receipt.code,
    warehouseId: receipt.warehouseId,
    warehouse: receipt.warehouse,
    supplierId: receipt.supplierId,
    supplier: receipt.supplier,
    status: receipt.status,
    receiptDate: receipt.receiptDate,
    note: receipt.note,
    createdBy: receipt.createdBy,
    confirmedBy: receipt.confirmedBy ?? null,
    confirmedAt: receipt.confirmedAt,
    itemCount: receipt._count?.items ?? receipt.items?.length ?? 0,
    items: receipt.items ? receipt.items.map(mapItem) : undefined,
    createdAt: receipt.createdAt,
    updatedAt: receipt.updatedAt,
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
  if (filters.supplierId) where.supplierId = filters.supplierId;

  return where;
}

function parseReceiptDate(value) {
  const date = toDateOnly(value);
  if (!date) {
    throw new ApiError(HttpStatus.BAD_REQUEST, 'Ngày nhập không hợp lệ');
  }
  return date;
}

function normalizeItems(items, productsById, receiptDate) {
  const keys = items.map((item) => itemLotKey(item.productId, item.lotCode));
  if (new Set(keys).size !== keys.length) {
    throw new ApiError(
      HttpStatus.BAD_REQUEST,
      'Không được trùng sản phẩm + mã lô trong cùng phiếu nhập'
    );
  }

  return items.map((item) => {
    const product = productsById.get(item.productId);
    const lotCode = normalizeLotCode(item.lotCode);
    const expiryDate = parseExpiryInput(item.expiryDate);

    if (product?.trackExpiry) {
      if (!item.lotCode || lotCode === DEFAULT_LOT_CODE) {
        throw new ApiError(
          HttpStatus.BAD_REQUEST,
          `Sản phẩm ${product.code} yêu cầu mã lô khi quản lý HSD`
        );
      }
      if (!expiryDate) {
        throw new ApiError(
          HttpStatus.BAD_REQUEST,
          `Sản phẩm ${product.code} yêu cầu ngày hết hạn`
        );
      }
      if (expiryDate < parseReceiptDate(receiptDate)) {
        throw new ApiError(
          HttpStatus.BAD_REQUEST,
          `Ngày hết hạn của ${product.code} không được trước ngày nhập`
        );
      }
    }

    return {
      productId: item.productId,
      lotCode: product?.trackExpiry ? lotCode : DEFAULT_LOT_CODE,
      expiryDate: product?.trackExpiry ? expiryDate : null,
      quantity: item.quantity,
      unitCost: item.unitCost ?? 0,
      note: item.note || null,
    };
  });
}

const formatYmd = (date) => date.toISOString().slice(0, 10);

/**
 * Một lô chỉ có một HSD: nhập thêm vào lô đã có mà khác HSD thì chặn, vì ghi đè sẽ đổi HSD
 * của cả hàng cũ trong lô. Muốn sửa HSD nhập sai thì dùng phiếu điều chỉnh tăng.
 */
async function assertLotExpiryMatches(warehouseId, items, tx = prisma) {
  for (const item of items) {
    if (!item.expiryDate) continue;

    const lot = await inventoryRepository.findLotByKey(warehouseId, item.productId, item.lotCode, tx);
    if (lot?.expiryDate && lot.expiryDate.getTime() !== item.expiryDate.getTime()) {
      throw new ApiError(
        HttpStatus.CONFLICT,
        `Lô ${item.lotCode} đã có HSD ${formatYmd(lot.expiryDate)}, khác HSD ${formatYmd(item.expiryDate)} trên phiếu. Hãy dùng mã lô khác, hoặc sửa HSD của lô bằng phiếu điều chỉnh tăng`
      );
    }
  }
}

function generateCode() {
  return nextDocumentCode('GR');
}

async function assertDraft(receipt) {
  if (!receipt) {
    throw new ApiError(HttpStatus.NOT_FOUND, 'Không tìm thấy phiếu nhập');
  }
  if (receipt.status !== 'DRAFT') {
    throw new ApiError(HttpStatus.CONFLICT, 'Chỉ thao tác được trên phiếu ở trạng thái Nháp');
  }
}

async function validateReferences(payload) {
  const warehouse = await goodsReceiptRepository.findWarehouseById(payload.warehouseId);
  if (!warehouse || warehouse.status !== 'ACTIVE') {
    throw new ApiError(HttpStatus.BAD_REQUEST, 'Kho không tồn tại hoặc đã ngừng hoạt động');
  }

  if (payload.supplierId) {
    const supplier = await goodsReceiptRepository.findSupplierById(payload.supplierId);
    if (!supplier || supplier.status !== 'ACTIVE') {
      throw new ApiError(HttpStatus.BAD_REQUEST, 'Nhà cung cấp không tồn tại hoặc đã ngừng hoạt động');
    }
  }

  const products = await goodsReceiptRepository.findProductsByIds(
    payload.items.map((item) => item.productId)
  );

  if (products.length !== new Set(payload.items.map((item) => item.productId)).size) {
    throw new ApiError(HttpStatus.BAD_REQUEST, 'Có sản phẩm không tồn tại');
  }

  const inactive = products.find((product) => product.status !== 'ACTIVE');
  if (inactive) {
    throw new ApiError(HttpStatus.BAD_REQUEST, `Sản phẩm ${inactive.code} đã ngừng hoạt động`);
  }

  const productsById = new Map(products.map((product) => [product.id, product]));
  const items = normalizeItems(payload.items, productsById, payload.receiptDate);
  await assertLotExpiryMatches(payload.warehouseId, items);
  return items;
}

export const goodsReceiptService = {
  async list(query) {
    const { page, limit, skip, sortBy, sortOrder } = parsePagination(query, 'createdAt');
    const where = buildWhere(query);

    const [items, total] = await Promise.all([
      goodsReceiptRepository.findMany({
        where,
        skip,
        take: limit,
        orderBy: { [sortBy]: sortOrder },
      }),
      goodsReceiptRepository.count(where),
    ]);

    return {
      items: items.map(mapReceipt),
      pagination: buildPagination(page, limit, total),
    };
  },

  async getById(id) {
    const receipt = await goodsReceiptRepository.findById(id);
    if (!receipt) {
      throw new ApiError(HttpStatus.NOT_FOUND, 'Không tìm thấy phiếu nhập');
    }
    return mapReceipt(receipt);
  },

  async create(payload, userId) {
    const items = await validateReferences(payload);
    const code = await generateCode();

    const receipt = await goodsReceiptRepository.create(
      {
        code,
        warehouseId: payload.warehouseId,
        supplierId: payload.supplierId || null,
        receiptDate: parseReceiptDate(payload.receiptDate),
        note: payload.note || null,
        createdById: userId,
        status: 'DRAFT',
      },
      items
    );

    return mapReceipt(receipt);
  },

  async update(id, payload, user) {
    const existing = await goodsReceiptRepository.findById(id);
    await assertDraft(existing);
    assertCanEditDraft(existing, user, 'goods-receipt:confirm');

    const items = await validateReferences(payload);

    const receipt = await runDocumentTransaction(async (tx) => {
      await lockDraft(tx.goodsReceipt, id, 'Không tìm thấy phiếu nhập');
      return goodsReceiptRepository.updateDraft(
        id,
        {
          warehouseId: payload.warehouseId,
          supplierId: payload.supplierId || null,
          receiptDate: parseReceiptDate(payload.receiptDate),
          note: payload.note || null,
        },
        items,
        tx
      );
    });

    return mapReceipt(receipt);
  },

  async confirm(id, userId, meta = {}) {
    const confirmed = await runDocumentTransaction(async (tx) => {
      await lockDraft(tx.goodsReceipt, id, 'Không tìm thấy phiếu nhập');
      const receipt = await goodsReceiptRepository.findById(id, tx);
      await inventoryRepository.lockStock(
        receipt.warehouseId,
        receipt.items.map((item) => item.productId),
        tx
      );
      await assertLotExpiryMatches(receipt.warehouseId, receipt.items, tx);

      for (const item of receipt.items) {
        if (item.product.status !== 'ACTIVE') {
          throw new ApiError(HttpStatus.BAD_REQUEST, `Sản phẩm ${item.product.code} đã ngừng hoạt động`);
        }

        // Nháp lập trước khi sản phẩm bật quản lý HSD
        if (item.product.trackExpiry && !item.expiryDate) {
          throw new ApiError(
            HttpStatus.CONFLICT,
            `Sản phẩm ${item.product.code} đã bật quản lý HSD. Hãy sửa phiếu, bổ sung mã lô và ngày hết hạn`
          );
        }

        await inventoryRepository.increaseLot(
          receipt.warehouseId,
          item.productId,
          item.lotCode,
          item.expiryDate,
          item.quantity,
          tx
        );
      }

      return goodsReceiptRepository.updateStatus(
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
      action: 'GOODS_RECEIPT_CONFIRM',
      module: 'goods-receipt',
      entityType: 'GoodsReceipt',
      entityId: confirmed.id,
      description: `Xác nhận phiếu nhập ${confirmed.code}`,
      newData: { code: confirmed.code, warehouseId: confirmed.warehouseId },
      ...meta,
    });

    const mapped = mapReceipt(confirmed);
    telegramService.afterConfirm('goods-receipt', mapped);
    return mapped;
  },

  async cancel(id) {
    await transitionDraft(prisma.goodsReceipt, id, { status: 'CANCELLED' }, 'Không tìm thấy phiếu nhập');
    const cancelled = await goodsReceiptRepository.findById(id);

    const mapped = mapReceipt(cancelled);
    telegramService.afterCancel('goods-receipt', mapped);
    return mapped;
  },

  async remove(id) {
    await deleteDraft(prisma.goodsReceipt, id, 'Không tìm thấy phiếu nhập');
    return null;
  },
};
