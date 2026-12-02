// Refresh token nằm trong cookie httpOnly: JavaScript của trang (kể cả mã bị chèn qua XSS) không đọc được.
// SameSite=Strict + Path chỉ /auth: trình duyệt chỉ gửi cookie cho các request auth cùng site.
export const REFRESH_COOKIE = 'wms_refresh';

/** COOKIE_SECURE=true|false nếu có, mặc định chỉ bật Secure ở production (cookie chỉ đi qua HTTPS). */
export function resolveCookieSecure(value, nodeEnv) {
  if (value === 'true') return true;
  if (value === 'false') return false;
  return nodeEnv === 'production';
}

export function refreshCookieOptions({ secure, apiPrefix, maxAgeMs }, { clear = false } = {}) {
  const options = {
    httpOnly: true,
    secure,
    sameSite: 'strict',
    path: `${apiPrefix}/auth`,
  };
  // Xóa cookie phải dùng đúng path/flags lúc đặt, nhưng không kèm thời hạn
  if (!clear) options.maxAge = maxAgeMs;
  return options;
}

/** Chỉ nhận token từ cookie để client không còn lý do lưu nó ở nơi script đọc được. */
export function readRefreshToken(req) {
  return req.cookies?.[REFRESH_COOKIE] || null;
}
