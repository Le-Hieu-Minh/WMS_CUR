import { spawnSync } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import {
  assertSafeTestDatabase,
  readMainDatabaseUrl,
} from '../src/__tests__/helpers/testDatabase.js';

// Áp migration vào DB test. Prisma CLI tự đọc DATABASE_URL trong .env (DB chính),
// nên phải kiểm tra và truyền tường minh TEST_DATABASE_URL.
const backendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
dotenv.config({ path: path.join(backendRoot, '.env.test') });

const testUrl = process.env.TEST_DATABASE_URL;
assertSafeTestDatabase(testUrl, [readMainDatabaseUrl()]);

const result = spawnSync(
  process.execPath,
  [path.join(backendRoot, '../node_modules/prisma/build/index.js'), 'migrate', 'deploy'],
  { cwd: backendRoot, stdio: 'inherit', env: { ...process.env, DATABASE_URL: testUrl } }
);

process.exit(result.status ?? 1);
