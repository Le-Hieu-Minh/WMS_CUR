import axios from 'axios';
import { env } from '@/config/env';

const api = axios.create({
  baseURL: env.apiBaseUrl,
  headers: {
    'Content-Type': 'application/json',
  },
  withCredentials: true,
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('accessToken');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Các endpoint mà 401 có nghĩa là thông tin gửi lên sai, không phải phiên hết hạn
const NO_REFRESH_PATHS = ['/auth/login', '/auth/refresh'];
const REFRESH_LOCK = 'wms-token-refresh';

let refreshing = null;

async function requestNewTokens(staleAccessToken) {
  // Tab khác vừa làm mới xong thì dùng luôn, refresh token cũ đã hết hiệu lực
  const current = localStorage.getItem('accessToken');
  if (current && current !== staleAccessToken) return current;

  const refreshToken = localStorage.getItem('refreshToken');
  if (!refreshToken) throw Object.assign(new Error('No refresh token'), { sessionEnded: true });

  const { data } = await axios.post(`${env.apiBaseUrl}/auth/refresh`, { refreshToken });
  localStorage.setItem('accessToken', data.data.accessToken);
  localStorage.setItem('refreshToken', data.data.refreshToken);
  return data.data.accessToken;
}

/** Refresh token chỉ dùng được một lần: gộp các request cùng tab và khóa giữa các tab. */
function refreshTokens(staleAccessToken) {
  refreshing ??= (
    navigator.locks
      ? navigator.locks.request(REFRESH_LOCK, () => requestNewTokens(staleAccessToken))
      : requestNewTokens(staleAccessToken)
  ).finally(() => {
    refreshing = null;
  });
  return refreshing;
}

function endSession() {
  localStorage.removeItem('accessToken');
  localStorage.removeItem('refreshToken');
  if (!window.location.pathname.startsWith('/login')) {
    window.location.href = '/login';
  }
}

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;

    const canRefresh = !NO_REFRESH_PATHS.some((path) => originalRequest?.url?.startsWith(path));

    if (error.response?.status === 401 && canRefresh && !originalRequest._retry) {
      originalRequest._retry = true;
      const staleAccessToken = String(originalRequest.headers?.Authorization || '').replace('Bearer ', '');

      try {
        const accessToken = await refreshTokens(staleAccessToken);
        originalRequest.headers.Authorization = `Bearer ${accessToken}`;
        return api(originalRequest);
      } catch (refreshError) {
        // Mất mạng hay server lỗi thì giữ phiên, chỉ đăng xuất khi token thật sự bị từ chối
        const status = refreshError.response?.status;
        if (refreshError.sessionEnded || status === 401 || status === 403) endSession();
      }
    }

    return Promise.reject(error);
  }
);

export default api;
