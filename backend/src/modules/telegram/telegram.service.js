import { logger } from '../../config/logger.js';
import { inventoryRepository } from '../inventory/inventory.repository.js';
import { isEnabled, sendMessage } from './telegram.client.js';
import { buildDailyDigest } from './telegram.digest.js';
import { formatCancelled, formatConfirmed, formatLowStock } from './telegram.formatter.js';

function toNumber(value) {
  return Number(value || 0);
}

async function safeSend(text, context) {
  if (!isEnabled()) return { skipped: true };

  try {
    return await sendMessage(text);
  } catch (error) {
    logger.warn({ err: error, context }, 'Telegram notify failed');
    return { failed: true };
  }
}

async function findLowStockRows(warehouseId, productIds) {
  const ids = [...new Set((productIds || []).filter(Boolean))];
  if (!warehouseId || ids.length === 0) return [];

  const rows = await inventoryRepository.findMany({
    where: {
      warehouseId,
      productId: { in: ids },
    },
  });

  return rows
    .map((row) => ({
      product: row.product,
      warehouse: row.warehouse,
      quantity: toNumber(row.quantity),
      minStock: row.product?.minStock ?? 0,
    }))
    .filter((row) => row.quantity <= row.minStock);
}

export const telegramService = {
  async notifyConfirmed(type, doc) {
    return safeSend(formatConfirmed(type, doc), { type, action: 'confirm', code: doc?.code });
  },

  async notifyCancelled(type, doc) {
    return safeSend(formatCancelled(type, doc), { type, action: 'cancel', code: doc?.code });
  },

  async notifyLowStock(doc) {
    const items = doc?.items || [];
    const productIds = items.map((item) => item.productId);
    const lowStock = await findLowStockRows(doc?.warehouseId, productIds);
    if (lowStock.length === 0) return { skipped: true };

    return safeSend(formatLowStock(lowStock, doc.warehouse || lowStock[0]?.warehouse), {
      action: 'low-stock',
      code: doc?.code,
    });
  },

  async sendDailyDigest(now = new Date()) {
    try {
      const text = await buildDailyDigest(now);
      return await safeSend(text, { action: 'daily-digest' });
    } catch (error) {
      logger.warn({ err: error }, 'Telegram daily digest failed');
      return { failed: true };
    }
  },

  afterConfirm(type, doc) {
    void this.notifyConfirmed(type, doc)
      .then(() => {
        if (type === 'goods-issue') {
          return this.notifyLowStock(doc);
        }
        if (type === 'stock-adjustment') {
          const decreaseItems = (doc.items || []).filter((item) => item.type === 'DECREASE');
          if (decreaseItems.length === 0) return undefined;
          return this.notifyLowStock({ ...doc, items: decreaseItems });
        }
        return undefined;
      })
      .catch((error) => {
        logger.warn({ err: error, type, code: doc?.code }, 'Telegram afterConfirm failed');
      });
  },

  afterCancel(type, doc) {
    void this.notifyCancelled(type, doc).catch((error) => {
      logger.warn({ err: error, type, code: doc?.code }, 'Telegram afterCancel failed');
    });
  },
};
