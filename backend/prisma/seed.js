import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { runSeedBase } from './seedBase.js';

// Seed nền: quyền, vai trò, Admin đầu tiên. Chạy lại an toàn, không ghi đè mật khẩu hay quyền đã tùy chỉnh.
// Dữ liệu mẫu nằm ở seed-demo.js.
const prisma = new PrismaClient();

runSeedBase(prisma)
  .then(({ newCodes, admin }) => {
    console.log(`Quyền mới: ${newCodes.size}`);
    console.log(admin.created ? `Đã tạo Admin ${admin.user.email}` : 'Đã có Admin, giữ nguyên');
  })
  .catch((e) => {
    console.error('Seed failed:', e.message);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
