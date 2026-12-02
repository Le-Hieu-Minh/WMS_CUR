// Access token (15 phút) lưu trong localStorage để các tab dùng chung.
// Refresh token nằm trong cookie httpOnly do backend đặt, JavaScript không đọc được.
const ACCESS_TOKEN_KEY = 'accessToken';
// Bản cũ lưu refresh token ở đây; xóa đi để không còn bản sao script đọc được
const LEGACY_REFRESH_KEY = 'refreshToken';

export function getAccessToken() {
  return localStorage.getItem(ACCESS_TOKEN_KEY);
}

export function saveSession(accessToken) {
  localStorage.setItem(ACCESS_TOKEN_KEY, accessToken);
  localStorage.removeItem(LEGACY_REFRESH_KEY);
}

export function clearSession() {
  localStorage.removeItem(ACCESS_TOKEN_KEY);
  localStorage.removeItem(LEGACY_REFRESH_KEY);
}
