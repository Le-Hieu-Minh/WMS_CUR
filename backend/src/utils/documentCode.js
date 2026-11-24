import { prisma } from '../config/database.js';
import { env } from '../config/env.js';
import { zonedYmd } from '../modules/telegram/telegram.datetime.js';

export function buildCodePrefix(type, now = new Date(), timeZone = env.APP_TIMEZONE) {
  const { year, month, day } = zonedYmd(now, timeZone);
  return `${type}-${year}${String(month).padStart(2, '0')}${String(day).padStart(2, '0')}-`;
}

export function formatDocumentCode(prefix, value) {
  return `${prefix}${String(value).padStart(4, '0')}`;
}

/**
 * Sinh mã phiếu theo ngày (GR-YYYYMMDD-0001) bằng bộ đếm nguyên tử trong bảng
 * `document_sequences`. Không phụ thuộc số phiếu hiện có, nên xóa phiếu nháp hay
 * tạo phiếu song song đều không sinh trùng mã.
 *
 * @param {'GR'|'GI'|'ST'|'SA'} type
 */
export async function nextDocumentCode(type, { now = new Date(), tx = prisma } = {}) {
  const prefix = buildCodePrefix(type, now);

  const rows = await tx.$queryRaw`
    INSERT INTO "document_sequences" ("key", "value", "updated_at")
    VALUES (${prefix}, 1, NOW())
    ON CONFLICT ("key")
    DO UPDATE SET "value" = "document_sequences"."value" + 1, "updated_at" = NOW()
    RETURNING "value"
  `;

  return formatDocumentCode(prefix, Number(rows[0].value));
}
