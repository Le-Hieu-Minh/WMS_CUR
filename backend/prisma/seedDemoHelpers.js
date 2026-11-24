/** Tạo bản ghi theo code nếu chưa có, giữ nguyên bản ghi đã tồn tại. */
export function createIfMissing(prisma, model, code, data) {
  return prisma[model].upsert({ where: { code }, update: {}, create: { code, ...data } });
}

/** Ngày (00:00 UTC) cách hôm nay `days` ngày: lô mẫu luôn còn hạn dù seed chạy lúc nào. */
export function dateFromNow(days, now = new Date()) {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + days));
}

/**
 * Chuyển tồn tổng cũ (trước khi có bảng lô) sang lô DEFAULT.
 * Chỉ áp dụng khi (kho, sản phẩm) chưa có lô nào, nếu không sẽ nhân đôi tồn.
 */
export async function syncLegacyLots(prisma) {
  const rows = await prisma.inventory.findMany({ where: { quantity: { gt: 0 } } });

  for (const { warehouseId, productId, quantity } of rows) {
    const lotCount = await prisma.inventoryLot.count({ where: { warehouseId, productId } });
    if (lotCount > 0) continue;

    await prisma.inventoryLot.create({
      data: { warehouseId, productId, lotCode: 'DEFAULT', quantity },
    });
  }
}
