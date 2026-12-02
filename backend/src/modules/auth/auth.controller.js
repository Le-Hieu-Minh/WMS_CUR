import { successResponse } from '../../utils/apiResponse.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { env } from '../../config/env.js';
import { authService } from './auth.service.js';
import { REFRESH_COOKIE, readRefreshToken, refreshCookieOptions } from './refreshCookie.js';

const cookieConfig = () => ({
  secure: env.COOKIE_SECURE,
  apiPrefix: env.API_PREFIX,
  maxAgeMs: authService.getExpiresInSeconds(env.JWT_REFRESH_EXPIRES_IN) * 1000,
});

/** Đặt refresh token vào cookie và bỏ nó khỏi body trả về. */
function sendWithRefreshCookie(res, { refreshToken, ...body }, message) {
  res.cookie(REFRESH_COOKIE, refreshToken, refreshCookieOptions(cookieConfig()));
  successResponse(res, body, message);
}

function clearRefreshCookie(res) {
  res.clearCookie(REFRESH_COOKIE, refreshCookieOptions(cookieConfig(), { clear: true }));
}

export const authController = {
  login: asyncHandler(async (req, res) => {
    const { email, password } = req.body;
    const result = await authService.login(email, password, {
      ipAddress: req.ip,
      userAgent: req.get('user-agent'),
    });

    sendWithRefreshCookie(res, result, 'Đăng nhập thành công');
  }),

  refresh: asyncHandler(async (req, res) => {
    try {
      const result = await authService.refresh(readRefreshToken(req), {
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      });
      sendWithRefreshCookie(res, result, 'Token refreshed');
    } catch (error) {
      // Token bị từ chối thì xóa cookie để trình duyệt không gửi lại mãi
      if (error.statusCode === 401 || error.statusCode === 403) clearRefreshCookie(res);
      throw error;
    }
  }),

  logout: asyncHandler(async (req, res) => {
    const refreshToken = readRefreshToken(req);
    if (refreshToken) {
      await authService.logout(refreshToken, req.user?.sub, {
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      });
    }
    clearRefreshCookie(res);
    successResponse(res, null, 'Đăng xuất thành công');
  }),

  me: asyncHandler(async (req, res) => {
    const user = await authService.getMe(req.user.sub);
    successResponse(res, user);
  }),

  changePassword: asyncHandler(async (req, res) => {
    const { currentPassword, newPassword } = req.body;
    await authService.changePassword(
      req.user.sub,
      { currentPassword, newPassword },
      { ipAddress: req.ip, userAgent: req.get('user-agent') }
    );
    clearRefreshCookie(res);
    successResponse(res, null, 'Đổi mật khẩu thành công. Vui lòng đăng nhập lại.');
  }),

  updateProfile: asyncHandler(async (req, res) => {
    const user = await authService.updateProfile(req.user.sub, req.body, {
      ipAddress: req.ip,
      userAgent: req.get('user-agent'),
    });
    successResponse(res, user, 'Cập nhật hồ sơ thành công');
  }),
};
