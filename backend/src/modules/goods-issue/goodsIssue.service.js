import { prisma } from '../../config/database.js';
import { ApiError, HttpStatus } from '../../utils/apiError.js';
import { buildPagination, parsePagination } from '../../utils/pagination.js';
import { runDocumentTransaction } from '../../utils/transaction.js';
import { toDateOnly } from '../../utils/dateOnly.js';
import { nextDocumentCode } from '../../utils/documentCode.js';
import { assertCanEditDraft, deleteDraft, lockDraft, transitionDraft } from '../../utils/draftGuard.js';
import { auditService } from '../audit-log/audit.service.js';
import { inventoryRepository } from '../inventory/inventory.repository.js';
import { telegramService } from '../telegram/telegram.service.js';
import { goodsIssueRepository } from './goodsIssue.repository.js';

function toNumber(value) {
  return Number(value);
}

function mapLotAllocation(allocation) {
  return {
    inventoryLotId: allocation.inventoryLotId,
    lotCode: allocation.lotCode,
    expiryDate: allocation.expiryDate,
    quantity: toNumber(allocation.quantity),
  };
}

function mapItem(item) {
  return {
    id: item.id,
    productId: item.productId,
    product: item.product,
    quantity: toNumber(item.quantity),
    unitPrice: toNumber(item.unitPrice),
    note: item.note,
    lotAllocations: item.lotAllocations
      ? item.lotAllocations.map((row) => ({
          id: row.id,
          ...mapLotAllocation(row),
          inventoryLot: row.inventoryLot
            ? {
                id: row.inventoryLot.id,
                lotCode: row.inventoryLot.lotCode,
                expiryDate: row.inventoryLot.expiryDate,
              }
            : undefined,
        }))
      : undefined,
  };
}

function mapIssue(issue) {
  return {
    id: issue.id,
    code: issue.code,
    warehouseId: issue.warehouseId,
    warehouse: issue.warehouse,
    customerId: issue.customerId,
    customer: issue.customer,
    status: issue.status,
    issueDate: issue.issueDate,
    note: issue.note,
    createdBy: issue.createdBy,
    confirmedBy: issue.confirmedBy ?? null,
    confirmedAt: issue.confirmedAt,
    itemCount: issue._count?.items ?? issue.items?.length ?? 0,
    items: issue.items ? issue.items.map(mapItem) : undefined,
    createdAt: issue.createdAt,
    updatedAt: issue.updatedAt,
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
  if (filters.customerId) where.customerId = filters.customerId;

  return where;
}

function parseIssueDate(value) {
  const date = toDateOnly(value);
  if (!date) {
    throw new ApiError(HttpStatus.BAD_REQUEST, 'Ngày xuất không hợp lệ');
  }
  return date;
}

function normalizeItems(items) {
  const productIds = items.map((item) => item.productId);
  if (new Set(productIds).size !== productIds.length) {
    throw new ApiError(HttpStatus.BAD_REQUEST, 'Không được trùng sản phẩm trong cùng phiếu xuất');
  }

  return items.map((item) => ({
    productId: item.productId,
    quantity: item.quantity,
    unitPrice: item.unitPrice ?? 0,
    note: item.note || null,
  }));
}

function generateCode() {
  return nextDocumentCode('GI');
}

async function assertDraft(issue) {
  if (!issue) {
    throw new ApiError(HttpStatus.NOT_FOUND, 'Không tìm thấy phiếu xuất');
  }
  if (issue.status !== 'DRAFT') {
    throw new ApiError(HttpStatus.CONFLICT, 'Chỉ thao tác được trên phiếu ở trạng thái Nháp');
  }
}

async function validateReferences({ warehouseId, customerId, items }) {
  const warehouse = await goodsIssueRepository.findWarehouseById(warehouseId);
  if (!warehouse || warehouse.status !== 'ACTIVE') {
    throw new ApiError(HttpStatus.BAD_REQUEST, 'Kho không tồn tại hoặc đã ngừng hoạt động');
  }

  if (customerId) {
    const customer = await goodsIssueRepository.findCustomerById(customerId);
    if (!customer || customer.status !== 'ACTIVE') {
      throw new ApiError(HttpStatus.BAD_REQUEST, 'Khách hàng không tồn tại hoặc đã ngừng hoạt động');
    }
  }

  const normalizedItems = normalizeItems(items);
  const products = await goodsIssueRepository.findProductsByIds(
    normalizedItems.map((item) => item.productId)
  );

  if (products.length !== normalizedItems.length) {
    throw new ApiError(HttpStatus.BAD_REQUEST, 'Có sản phẩm không tồn tại');
  }

  const inactive = products.find((product) => product.status !== 'ACTIVE');
  if (inactive) {
    throw new ApiError(HttpStatus.BAD_REQUEST, `Sản phẩm ${inactive.code} đã ngừng hoạt động`);
  }

  return normalizedItems;
}

async function buildFefoPreview(issue, tx = prisma) {
  const previewItems = [];

  for (const item of issue.items) {
    const result = await inventoryRepository.previewFefoAllocation(
      issue.warehouseId,
      item.productId,
      item.quantity,
      tx
    );

    previewItems.push({
      productId: item.productId,
      product: item.product,
      requestedQty: toNumber(item.quantity),
      availableQty: result.available,
      canFulfill: result.ok,
      allocations: result.allocations.map(mapLotAllocation),
    });
  }

  return previewItems;
}

export const goodsIssueService = {
  async list(query) {
    const { page, limit, skip, sortBy, sortOrder } = parsePagination(query, 'createdAt');
    const where = buildWhere(query);

    const [items, total] = await Promise.all([
      goodsIssueRepository.findMany({
        where,
        skip,
        take: limit,
        orderBy: { [sortBy]: sortOrder },
      }),
      goodsIssueRepository.count(where),
    ]);

    return {
      items: items.map(mapIssue),
      pagination: buildPagination(page, limit, total),
    };
  },

  async getById(id) {
    const issue = await goodsIssueRepository.findById(id);
    if (!issue) {
      throw new ApiError(HttpStatus.NOT_FOUND, 'Không tìm thấy phiếu xuất');
    }
    return mapIssue(issue);
  },

  async previewFefo(id) {
    const issue = await goodsIssueRepository.findById(id);
    if (!issue) {
      throw new ApiError(HttpStatus.NOT_FOUND, 'Không tìm thấy phiếu xuất');
    }
    if (issue.status !== 'DRAFT') {
      throw new ApiError(HttpStatus.CONFLICT, 'Chỉ xem preview FEFO với phiếu Nháp');
    }

    const items = await buildFefoPreview(issue);
    return {
      issueId: issue.id,
      code: issue.code,
      warehouseId: issue.warehouseId,
      items,
      canConfirm: items.every((item) => item.canFulfill),
    };
  },

  async create(payload, userId) {
    const items = await validateReferences(payload);
    const code = await generateCode();

    const issue = await goodsIssueRepository.create(
      {
        code,
        warehouseId: payload.warehouseId,
        customerId: payload.customerId || null,
        issueDate: parseIssueDate(payload.issueDate),
        note: payload.note || null,
        createdById: userId,
        status: 'DRAFT',
      },
      items
    );

    return mapIssue(issue);
  },

  async update(id, payload, user) {
    const existing = await goodsIssueRepository.findById(id);
    await assertDraft(existing);
    assertCanEditDraft(existing, user, 'goods-issue:confirm');

    const items = await validateReferences(payload);

    const issue = await runDocumentTransaction(async (tx) => {
      await lockDraft(tx.goodsIssue, id, 'Không tìm thấy phiếu xuất');
      return goodsIssueRepository.updateDraft(
        id,
        {
          warehouseId: payload.warehouseId,
          customerId: payload.customerId || null,
          issueDate: parseIssueDate(payload.issueDate),
          note: payload.note || null,
        },
        items,
        tx
      );
    });

    return mapIssue(issue);
  },

  async confirm(id, userId, meta = {}) {
    const confirmed = await runDocumentTransaction(async (tx) => {
      await lockDraft(tx.goodsIssue, id, 'Không tìm thấy phiếu xuất');
      const issue = await goodsIssueRepository.findById(id, tx);
      await inventoryRepository.lockStock(
        issue.warehouseId,
        issue.items.map((item) => item.productId),
        tx
      );

      for (const item of issue.items) {
        if (item.product.status !== 'ACTIVE') {
          throw new ApiError(HttpStatus.BAD_REQUEST, `Sản phẩm ${item.product.code} đã ngừng hoạt động`);
        }

        const result = await inventoryRepository.decreaseLotFefo(
          issue.warehouseId,
          item.productId,
          item.quantity,
          tx
        );

        if (!result.ok) {
          throw new ApiError(
            HttpStatus.CONFLICT,
            `Không đủ tồn kho cho sản phẩm ${item.product.code}. Hiện có: ${result.available}`
          );
        }

        if (result.allocations.length > 0) {
          await tx.goodsIssueItemLot.createMany({
            data: result.allocations.map((allocation) => ({
              goodsIssueItemId: item.id,
              inventoryLotId: allocation.inventoryLotId,
              quantity: allocation.quantity,
            })),
          });
        }
      }

      return goodsIssueRepository.updateStatus(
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
      action: 'GOODS_ISSUE_CONFIRM',
      module: 'goods-issue',
      entityType: 'GoodsIssue',
      entityId: confirmed.id,
      description: `Xác nhận phiếu xuất ${confirmed.code}`,
      newData: { code: confirmed.code, warehouseId: confirmed.warehouseId },
      ...meta,
    });

    const mapped = mapIssue(confirmed);
    telegramService.afterConfirm('goods-issue', mapped);
    return mapped;
  },

  async cancel(id) {
    await transitionDraft(prisma.goodsIssue, id, { status: 'CANCELLED' }, 'Không tìm thấy phiếu xuất');
    const cancelled = await goodsIssueRepository.findById(id);

    const mapped = mapIssue(cancelled);
    telegramService.afterCancel('goods-issue', mapped);
    return mapped;
  },

  async remove(id) {
    await deleteDraft(prisma.goodsIssue, id, 'Không tìm thấy phiếu xuất');
    return null;
  },
};
