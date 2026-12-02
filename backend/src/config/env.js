import dotenv from 'dotenv';
import { z } from 'zod';
import { findSecretProblems } from '../utils/secretPolicy.js';
import { resolveCookieSecure } from '../modules/auth/refreshCookie.js';

dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().default(3000),
  API_PREFIX: z.string().default('/api/v1'),
  DATABASE_URL: z.string().min(1),
  JWT_ACCESS_SECRET: z.string().min(32),
  JWT_REFRESH_SECRET: z.string().min(32),
  JWT_ACCESS_EXPIRES_IN: z.string().default('15m'),
  JWT_REFRESH_EXPIRES_IN: z.string().default('7d'),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  // Cookie refresh token chỉ gửi qua HTTPS; mặc định bật ở production
  COOKIE_SECURE: z.preprocess((v) => (v === '' ? undefined : v), z.enum(['true', 'false']).optional()),
  R2_ACCOUNT_ID: z.string().optional(),
  R2_ACCESS_KEY_ID: z.string().optional(),
  R2_SECRET_ACCESS_KEY: z.string().optional(),
  R2_BUCKET_NAME: z.string().default('wms-files'),
  R2_PUBLIC_URL: z.string().optional(),
  MAX_FILE_SIZE: z.coerce.number().default(5242880),
  ALLOWED_FILE_TYPES: z.string().default('image/jpeg,image/png,image/webp,application/pdf'),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().default(900000),
  RATE_LIMIT_MAX: z.coerce.number().default(1000),
  // Số lớp proxy phía trước (Nginx, load balancer). 0 = client kết nối thẳng.
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),
  TELEGRAM_BOT_TOKEN: z.string().optional(),
  TELEGRAM_CHAT_ID: z.string().optional(),
  TELEGRAM_DIGEST_CRON: z.string().default('0 7 * * *'),
  TELEGRAM_TIMEZONE: z.string().default('Asia/Ho_Chi_Minh'),
  APP_TIMEZONE: z.string().optional(),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('Invalid environment variables:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

if (parsed.data.NODE_ENV === 'production') {
  const problems = findSecretProblems(parsed.data);
  if (problems.length > 0) {
    console.error('Insecure configuration:', problems);
    process.exit(1);
  }
}

export const env = {
  ...parsed.data,
  // Múi giờ nghiệp vụ (mã phiếu theo ngày, dashboard "hôm nay"). Mặc định theo TELEGRAM_TIMEZONE.
  APP_TIMEZONE: parsed.data.APP_TIMEZONE || parsed.data.TELEGRAM_TIMEZONE,
  COOKIE_SECURE: resolveCookieSecure(parsed.data.COOKIE_SECURE, parsed.data.NODE_ENV),
};
