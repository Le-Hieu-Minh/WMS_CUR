/** Tạo bản ghi theo code nếu chưa có, giữ nguyên bản ghi đã tồn tại. */
export function createIfMissing(prisma, model, code, data) {
  return prisma[model].upsert({ where: { code }, update: {}, create: { code, ...data } });
}

/** Ngày (00:00 UTC) cách hôm nay `days` ngày: lô mẫu luôn còn hạn dù seed chạy lúc nào. */
export function dateFromNow(days, now = new Date()) {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + days));
}
