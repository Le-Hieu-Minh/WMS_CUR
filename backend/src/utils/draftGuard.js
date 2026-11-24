import { ApiError, HttpStatus } from './apiError.js';

export const DRAFT_ONLY_MESSAGE = 'Chỉ thao tác được trên phiếu ở trạng thái Nháp';

export const DRAFT_OWNER_MESSAGE = 'Bạn chỉ được sửa phiếu nháp do mình tạo';

/** Người có quyền xác nhận sửa được mọi nháp, người khác chỉ sửa nháp của mình. */
export function assertCanEditDraft(doc, user, confirmPermission) {
  if (user?.permissions?.includes(confirmPermission)) return;
  if (doc.createdById === user?.sub) return;
  throw new ApiError(HttpStatus.FORBIDDEN, DRAFT_OWNER_MESSAGE);
}

async function throwNotDraft(delegate, id, notFoundMessage) {
  const exists = await delegate.findUnique({ where: { id }, select: { id: true } });
  if (!exists) {
    throw new ApiError(HttpStatus.NOT_FOUND, notFoundMessage);
  }
  throw new ApiError(HttpStatus.CONFLICT, DRAFT_ONLY_MESSAGE);
}

/**
 * Chuyển trạng thái phiếu một cách nguyên tử: chỉ thành công khi phiếu đang DRAFT.
 * Trong transaction, câu UPDATE giữ row lock tới khi commit, nên request song song
 * (bấm xác nhận 2 lần, xác nhận + hủy cùng lúc) sẽ chờ rồi nhận 409 thay vì chạy trùng.
 *
 * @param delegate Prisma delegate, ví dụ `tx.goodsIssue`
 */
export async function transitionDraft(delegate, id, data, notFoundMessage) {
  const { count } = await delegate.updateMany({
    where: { id, status: 'DRAFT' },
    data,
  });

  if (count === 0) {
    await throwNotDraft(delegate, id, notFoundMessage);
  }
}

/** Khóa phiếu DRAFT trong transaction hiện tại (không đổi trạng thái). */
export function lockDraft(delegate, id, notFoundMessage) {
  return transitionDraft(delegate, id, { updatedAt: new Date() }, notFoundMessage);
}

/** Xóa phiếu chỉ khi còn DRAFT. */
export async function deleteDraft(delegate, id, notFoundMessage) {
  const { count } = await delegate.deleteMany({ where: { id, status: 'DRAFT' } });
  if (count === 0) {
    await throwNotDraft(delegate, id, notFoundMessage);
  }
}
