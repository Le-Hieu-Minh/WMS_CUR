import { env } from '../config/env.js';
import { zonedLocalToUtc, zonedYmd } from '../modules/telegram/telegram.datetime.js';

/*
 * Cột DATE (HSD, ngày chứng từ) là ngày lịch, không phải thời điểm.
 * Trong code luôn biểu diễn bằng Date ở 00:00 UTC, đúng dạng Prisma đọc/ghi cột DATE,
 * nên không phụ thuộc múi giờ của server.
 */

const YMD_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MS = 24 * 60 * 60 * 1000;

function fromYmd({ year, month, day }) {
  return new Date(Date.UTC(year, month - 1, day));
}

/**
 * Chuyển về ngày lịch. Trả về null nếu thiếu hoặc không hợp lệ (kể cả 30/02).
 * - "YYYY-MM-DD" hoặc giá trị đọc từ cột DATE (00:00 UTC): giữ nguyên ngày.
 * - Thời điểm cụ thể: lấy ngày theo múi giờ nghiệp vụ.
 */
export function toDateOnly(value, timeZone = env.APP_TIMEZONE) {
  if (!value) return null;

  const match = typeof value === 'string' ? YMD_PATTERN.exec(value.trim()) : null;
  if (match) {
    const [year, month, day] = match.slice(1).map(Number);
    const date = fromYmd({ year, month, day });
    const isRealDay = date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
    return isRealDay ? date : null;
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  if (date.getTime() % DAY_MS === 0) return date;
  return fromYmd(zonedYmd(date, timeZone));
}

/** Ngày hôm nay theo múi giờ nghiệp vụ. */
export function todayDateOnly(now = new Date(), timeZone = env.APP_TIMEZONE) {
  return fromYmd(zonedYmd(now, timeZone));
}

export function addDays(date, days) {
  return new Date(date.getTime() + days * DAY_MS);
}

/** Thời điểm bắt đầu (00:00 giờ nghiệp vụ) của một ngày lịch, để lọc các cột thời điểm như createdAt. */
export function startOfBusinessDay(dateOnly, timeZone = env.APP_TIMEZONE) {
  return zonedLocalToUtc(
    dateOnly.getUTCFullYear(),
    dateOnly.getUTCMonth() + 1,
    dateOnly.getUTCDate(),
    0,
    0,
    0,
    0,
    timeZone
  );
}

/** Ngày đầu tháng, lệch `offset` tháng so với tháng của `date`. */
export function monthStart(date, offset = 0) {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + offset, 1));
}
