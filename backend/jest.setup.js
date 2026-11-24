import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import {
  UNREACHABLE_DATABASE_URL,
  assertSafeTestDatabase,
  readMainDatabaseUrl,
} from './src/__tests__/helpers/testDatabase.js';

process.env.NODE_ENV = 'test';

const backendRoot = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(backendRoot, '.env.test') });

// Không bao giờ dùng DATABASE_URL của .env cho test.
const testDatabaseUrl = process.env.TEST_DATABASE_URL;
if (testDatabaseUrl) {
  assertSafeTestDatabase(testDatabaseUrl, [readMainDatabaseUrl(), process.env.DATABASE_URL]);
}
process.env.DATABASE_URL = testDatabaseUrl || UNREACHABLE_DATABASE_URL;

// Đặt rỗng để config/env.js không nạp giá trị thật từ .env: test không chạm R2 hay Telegram.
for (const key of [
  'R2_ACCOUNT_ID',
  'R2_ACCESS_KEY_ID',
  'R2_SECRET_ACCESS_KEY',
  'TELEGRAM_BOT_TOKEN',
  'TELEGRAM_CHAT_ID',
]) {
  process.env[key] = '';
}

// Cả bộ integration chạy từ một IP, vượt giới hạn mặc định 100 request/15 phút.
process.env.RATE_LIMIT_MAX = '100000';

process.env.JWT_ACCESS_SECRET ||= 'test-access-secret-minimum-32-characters-long';
process.env.JWT_REFRESH_SECRET ||= 'test-refresh-secret-minimum-32-characters-long';
