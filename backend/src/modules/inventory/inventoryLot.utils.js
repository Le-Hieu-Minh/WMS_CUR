export const DEFAULT_LOT_CODE = 'DEFAULT';

export function normalizeLotCode(code) {
  if (!code || !String(code).trim()) return DEFAULT_LOT_CODE;
  return String(code).trim().toUpperCase();
}

export function startOfDay(date = new Date()) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

export function parseExpiryDate(value) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return startOfDay(date);
}

export function isLotExpired(expiryDate, today = new Date()) {
  if (!expiryDate) return false;
  return startOfDay(expiryDate) < startOfDay(today);
}

export function getExpiryStatus(expiryDate, alertDays = 30, today = new Date()) {
  if (!expiryDate) return 'OK';

  const exp = startOfDay(expiryDate);
  const now = startOfDay(today);

  if (exp < now) return 'EXPIRED';

  const alertDate = new Date(now);
  alertDate.setDate(alertDate.getDate() + (alertDays || 30));

  if (exp <= alertDate) return 'NEAR_EXPIRY';

  return 'OK';
}

export function itemLotKey(productId, lotCode) {
  return `${productId}:${normalizeLotCode(lotCode)}`;
}
