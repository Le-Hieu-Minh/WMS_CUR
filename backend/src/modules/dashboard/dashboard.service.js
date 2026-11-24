import { prisma } from '../../config/database.js';
import { env } from '../../config/env.js';
import {
  getZonedDayRange,
  zonedLocalToUtc,
  zonedYmd,
} from '../telegram/telegram.datetime.js';
import { inventoryRepository } from '../inventory/inventory.repository.js';

function toNumber(value) {
  return Number(value || 0);
}

// Mọi mốc "hôm nay" / "tháng" tính theo múi giờ nghiệp vụ (APP_TIMEZONE),
// không theo giờ của server (server cloud thường chạy UTC, lệch 7 tiếng với VN).
function todayRange() {
  const { start, end } = getZonedDayRange(env.APP_TIMEZONE, 0);
  return { gte: start, lte: end };
}

function monthKeyFromYmd({ year, month }) {
  return `${year}-${String(month).padStart(2, '0')}`;
}

function monthKey(date) {
  return monthKeyFromYmd(zonedYmd(date, env.APP_TIMEZONE));
}

function buildLast12Months(now = new Date()) {
  const current = zonedYmd(now, env.APP_TIMEZONE);
  const months = [];
  for (let i = 11; i >= 0; i -= 1) {
    const index = current.year * 12 + (current.month - 1) - i;
    const ymd = { year: Math.floor(index / 12), month: (index % 12) + 1 };
    months.push({
      key: monthKeyFromYmd(ymd),
      label: `${String(ymd.month).padStart(2, '0')}/${ymd.year}`,
      start: zonedLocalToUtc(ymd.year, ymd.month, 1, 0, 0, 0, 0, env.APP_TIMEZONE),
    });
  }
  return months;
}

async function getSummary() {
  const [totalProducts, totalWarehouses, inventories, receiptsToday, issuesToday] =
    await Promise.all([
      prisma.product.count({ where: { status: 'ACTIVE' } }),
      prisma.warehouse.count({ where: { status: 'ACTIVE' } }),
      prisma.inventory.findMany({
        select: {
          quantity: true,
          product: { select: { costPrice: true } },
        },
      }),
      prisma.goodsReceipt.count({
        where: {
          status: 'CONFIRMED',
          receiptDate: todayRange(),
        },
      }),
      prisma.goodsIssue.count({
        where: {
          status: 'CONFIRMED',
          issueDate: todayRange(),
        },
      }),
    ]);

  let totalStockQty = 0;
  let totalStockValue = 0;

  for (const item of inventories) {
    const qty = toNumber(item.quantity);
    const cost = toNumber(item.product?.costPrice);
    totalStockQty += qty;
    totalStockValue += qty * cost;
  }

  return {
    totalProducts,
    totalWarehouses,
    totalStockQty,
    totalStockValue,
    receiptsToday,
    issuesToday,
  };
}

async function getLowStock(limit = 10) {
  const inventories = await prisma.inventory.findMany({
    include: {
      warehouse: { select: { id: true, code: true, name: true } },
      product: {
        select: {
          id: true,
          code: true,
          name: true,
          unit: true,
          minStock: true,
        },
      },
    },
  });

  return inventories
    .map((item) => ({
      id: item.id,
      warehouse: item.warehouse,
      product: item.product,
      quantity: toNumber(item.quantity),
      minStock: item.product.minStock,
    }))
    .filter((item) => item.quantity <= item.minStock)
    .sort((a, b) => a.quantity - b.quantity)
    .slice(0, limit);
}

async function getTopProducts(type, limit = 5) {
  const isReceipt = type === 'receipt';
  const table = isReceipt ? 'goods_receipt_items' : 'goods_issue_items';
  const parent = isReceipt ? 'goods_receipts' : 'goods_issues';
  const fk = isReceipt ? 'goods_receipt_id' : 'goods_issue_id';

  const safeLimit = Math.min(Math.max(Number(limit) || 5, 1), 20);

  const rows = await prisma.$queryRawUnsafe(`
    SELECT
      p.id,
      p.code,
      p.name,
      p.unit,
      SUM(i.quantity)::float AS total_quantity
    FROM ${table} i
    INNER JOIN ${parent} d ON d.id = i.${fk}
    INNER JOIN products p ON p.id = i.product_id
    WHERE d.status = 'CONFIRMED'
    GROUP BY p.id, p.code, p.name, p.unit
    ORDER BY total_quantity DESC
    LIMIT ${safeLimit}
  `);

  return rows.map((row) => ({
    productId: row.id,
    code: row.code,
    name: row.name,
    unit: row.unit,
    totalQuantity: toNumber(row.total_quantity),
  }));
}

async function getMonthlyChart() {
  const months = buildLast12Months();
  const from = months[0].start;

  const [receipts, issues] = await Promise.all([
    prisma.goodsReceipt.findMany({
      where: {
        status: 'CONFIRMED',
        receiptDate: { gte: from },
      },
      select: { receiptDate: true },
    }),
    prisma.goodsIssue.findMany({
      where: {
        status: 'CONFIRMED',
        issueDate: { gte: from },
      },
      select: { issueDate: true },
    }),
  ]);

  const receiptMap = Object.fromEntries(months.map((m) => [m.key, 0]));
  const issueMap = Object.fromEntries(months.map((m) => [m.key, 0]));

  for (const row of receipts) {
    const key = monthKey(new Date(row.receiptDate));
    if (key in receiptMap) receiptMap[key] += 1;
  }

  for (const row of issues) {
    const key = monthKey(new Date(row.issueDate));
    if (key in issueMap) issueMap[key] += 1;
  }

  return months.map((m) => ({
    month: m.label,
    receipts: receiptMap[m.key],
    issues: issueMap[m.key],
  }));
}

export const dashboardService = {
  async getOverview() {
    const [summary, lowStock, topReceived, topIssued, monthlyChart, expiryStats] = await Promise.all([
      getSummary(),
      getLowStock(10),
      getTopProducts('receipt', 5),
      getTopProducts('issue', 5),
      getMonthlyChart(),
      inventoryRepository.countExpiringLots(),
    ]);

    return {
      summary: {
        ...summary,
        nearExpiryLots: expiryStats.nearExpiryCount,
        expiredLots: expiryStats.expiredCount,
        nearExpiryValue: expiryStats.nearExpiryValue,
      },
      lowStock,
      topReceived,
      topIssued,
      monthlyChart,
      expiryStats,
    };
  },
};
