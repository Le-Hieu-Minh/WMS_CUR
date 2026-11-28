import { logger } from '../config/logger.js';
import { prisma } from '../config/database.js';
import { deleteFile, extractKeyFromPublicUrl } from './upload.service.js';

async function isReferenced(url) {
  const [users, products] = await Promise.all([
    prisma.user.count({ where: { avatarUrl: url } }),
    prisma.product.count({ where: { imageUrl: url } }),
  ]);
  return users + products > 0;
}

/**
 * Xóa file cũ sau khi bản ghi đã lưu URL mới. URL do client gửi nên không tin cậy:
 * chỉ xóa file đúng thư mục và không còn bản ghi nào dùng, để không ai xóa được file của người khác.
 * Gọi SAU khi cập nhật database. Lỗi xóa không làm hỏng request.
 */
export async function cleanupReplacedFile(
  { oldUrl, newUrl, folder },
  deps = { isReferenced, remove: deleteFile }
) {
  if (!oldUrl || oldUrl === newUrl) return;

  const key = extractKeyFromPublicUrl(oldUrl);
  if (!key || !key.startsWith(`${folder}/`) || key.includes('..')) return;

  try {
    if (await deps.isReferenced(oldUrl)) return;
    await deps.remove(key);
  } catch (error) {
    logger.warn({ err: error, key }, 'Failed to delete replaced file');
  }
}
