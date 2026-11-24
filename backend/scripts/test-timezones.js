import { spawnSync } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';

// Chạy toàn bộ test như đang ở các server khác múi giờ (TZ phải đặt trước khi Node khởi động).
const backendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const jest = path.join(backendRoot, '../node_modules/jest/bin/jest.js');

for (const TZ of ['UTC', 'Asia/Ho_Chi_Minh', 'America/New_York']) {
  console.log(`\n=== TZ=${TZ} ===`);
  const { status } = spawnSync(
    process.execPath,
    ['--experimental-vm-modules', jest, ...process.argv.slice(2)],
    { cwd: backendRoot, stdio: 'inherit', env: { ...process.env, TZ } }
  );
  if (status !== 0) process.exit(status ?? 1);
}
