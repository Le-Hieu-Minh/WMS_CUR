import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

const BACKEND_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

/** DB không kết nối được: unit test lỡ gọi DB sẽ lỗi ngay thay vì chạm DB thật. */
export const UNREACHABLE_DATABASE_URL = 'postgresql://unit:unit@127.0.0.1:1/no_database_in_unit_tests';

function parseDatabaseUrl(url) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    // Không đưa URL vào thông báo: có thể chứa mật khẩu.
    throw new Error('[test-db] Chuỗi kết nối không hợp lệ');
  }

  const host = parsed.hostname.toLowerCase();
  return {
    // Host pooled và direct của Neon cùng trỏ về một database.
    host: host === 'localhost' || host === '[::1]' ? '127.0.0.1' : host.replace(/-pooler(?=\.)/, ''),
    port: parsed.port || '5432',
    name: decodeURIComponent(parsed.pathname.replace(/^\//, '')),
  };
}

export function isSameDatabase(urlA, urlB) {
  const a = parseDatabaseUrl(urlA);
  const b = parseDatabaseUrl(urlB);
  return a.host === b.host && a.port === b.port && a.name === b.name;
}

/** Integration test xóa toàn bộ bảng, nên chỉ chấp nhận DB chắc chắn dành riêng cho test. */
export function assertSafeTestDatabase(testUrl, mainUrls = []) {
  if (!testUrl) {
    throw new Error('[test-db] Thiếu TEST_DATABASE_URL');
  }

  const { name } = parseDatabaseUrl(testUrl);
  if (!/(^|[_-])test([_-]|$)/i.test(name)) {
    throw new Error(`[test-db] Tên database "${name}" phải chứa từ "test" (ví dụ wms_test)`);
  }

  if (mainUrls.filter(Boolean).some((url) => isSameDatabase(testUrl, url))) {
    throw new Error('[test-db] TEST_DATABASE_URL đang trỏ vào database chính (DATABASE_URL)');
  }
}

/** DATABASE_URL khai báo trong backend/.env (đọc file trực tiếp, không phụ thuộc process.env). */
export function readMainDatabaseUrl() {
  const file = path.join(BACKEND_ROOT, '.env');
  return fs.existsSync(file) ? dotenv.parse(fs.readFileSync(file)).DATABASE_URL : undefined;
}

/** Chốt chặn cuối, gọi ngay trước khi xóa dữ liệu. */
export function assertConnectedToTestDatabase() {
  assertSafeTestDatabase(process.env.TEST_DATABASE_URL, [readMainDatabaseUrl()]);
  if (process.env.DATABASE_URL !== process.env.TEST_DATABASE_URL) {
    throw new Error('[test-db] DATABASE_URL đang dùng khác TEST_DATABASE_URL, từ chối xóa dữ liệu');
  }
}
