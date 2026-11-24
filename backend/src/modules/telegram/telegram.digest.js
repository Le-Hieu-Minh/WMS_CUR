import { prisma } from '../../config/database.js';
import { env } from '../../config/env.js';
import { dashboardService } from '../dashboard/dashboard.service.js';
import { getZonedDayRange } from './telegram.datetime.js';
import { formatDailyDigest, formatDigestDate } from './telegram.formatter.js';

async function countConfirmedYesterday(timeZone, now) {
  const { start, end } = getZonedDayRange(timeZone, -1, now);
  const where = { status: 'CONFIRMED', confirmedAt: { gte: start, lte: end } };

  const [receipts, issues, stockTakes, adjustments] = await Promise.all([
    prisma.goodsReceipt.count({ where }),
    prisma.goodsIssue.count({ where }),
    prisma.stockTake.count({ where }),
    prisma.stockAdjustment.count({ where }),
  ]);

  return { receipts, issues, stockTakes, adjustments };
}

export async function buildDailyDigest(now = new Date()) {
  const [overview, yesterday] = await Promise.all([
    dashboardService.getOverview(),
    countConfirmedYesterday(env.TELEGRAM_TIMEZONE, now),
  ]);

  return formatDailyDigest({
    date: formatDigestDate(now, env.TELEGRAM_TIMEZONE),
    summary: overview.summary,
    yesterday,
    lowStock: overview.lowStock,
  });
}
