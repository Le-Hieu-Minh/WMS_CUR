import { prisma } from '../config/database.js';

/*
 * Xác nhận/sửa phiếu chạy nhiều truy vấn mỗi dòng và có thể phải chờ khóa tồn kho của phiếu khác,
 * nên giới hạn 5 giây mặc định của Prisma là không đủ khi database ở xa.
 */
const DOCUMENT_TX_OPTIONS = { maxWait: 10000, timeout: 30000 };

export function runDocumentTransaction(work) {
  return prisma.$transaction(work, DOCUMENT_TX_OPTIONS);
}
