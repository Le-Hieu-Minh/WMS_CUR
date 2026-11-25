import { ApiError, HttpStatus } from '../../utils/apiError.js';
import { addDays, toDateOnly, todayDateOnly } from '../../utils/dateOnly.js';

export const DEFAULT_LOT_CODE = 'DEFAULT';

export function normalizeLotCode(code) {
  if (!code || !String(code).trim()) return DEFAULT_LOT_CODE;
  return String(code).trim().toUpperCase();
}

export function parseExpiryDate(value) {
  return toDateOnly(value);
}

/** HSD do người dùng nhập: bỏ trống là null, nhập sai thì báo lỗi thay vì bỏ qua. */
export function parseExpiryInput(value) {
  const date = toDateOnly(value);
  if (value && !date) {
    throw new ApiError(HttpStatus.BAD_REQUEST, `Ngày hết hạn không hợp lệ: ${value}`);
  }
  return date;
}

export function isLotExpired(expiryDate, now = new Date()) {
  const expiry = toDateOnly(expiryDate);
  return expiry !== null && expiry < todayDateOnly(now);
}

export function getExpiryStatus(expiryDate, alertDays = 30, now = new Date()) {
  const expiry = toDateOnly(expiryDate);
  if (!expiry) return 'OK';

  const today = todayDateOnly(now);
  if (expiry < today) return 'EXPIRED';
  if (expiry <= addDays(today, alertDays || 30)) return 'NEAR_EXPIRY';
  return 'OK';
}

export function itemLotKey(productId, lotCode) {
  return `${productId}:${normalizeLotCode(lotCode)}`;
}
