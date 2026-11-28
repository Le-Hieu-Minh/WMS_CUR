import jwt from 'jsonwebtoken';
import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';

const TOO_MANY = { success: false, message: 'Quá nhiều yêu cầu, thử lại sau', errors: null };
const HEALTH_PATH = `${env.API_PREFIX}/health`;

/** Tính theo user đã đăng nhập (token hợp lệ), nếu không thì theo IP: cả văn phòng có thể chung một IP. */
function clientKey(req) {
  const header = req.headers.authorization;
  if (header?.startsWith('Bearer ')) {
    try {
      return `user:${jwt.verify(header.slice(7), env.JWT_ACCESS_SECRET).sub}`;
    } catch {
      // Token sai/hết hạn: tính theo IP
    }
  }
  return `ip:${req.ip}`;
}

export function createApiLimiter({ windowMs, max }) {
  return rateLimit({
    windowMs,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: clientKey,
    skip: (req) => req.path === HEALTH_PATH,
    message: TOO_MANY,
  });
}

/** Chỉ đếm lần đăng nhập thất bại, để nhiều người chung IP vẫn đăng nhập được. */
export function createLoginLimiter({ windowMs, max }) {
  return rateLimit({
    windowMs,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    skipSuccessfulRequests: true,
    message: TOO_MANY,
  });
}
