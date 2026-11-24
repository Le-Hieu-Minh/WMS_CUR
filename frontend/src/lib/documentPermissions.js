/**
 * Thao tác được phép trên một phiếu, khớp quy tắc của backend (utils/draftGuard.js):
 * có quyền xác nhận thì sửa được mọi nháp, nếu không chỉ sửa nháp do mình tạo.
 */
export function getDraftActions(user, module, row) {
  const permissions = user?.role?.permissions ?? [];
  const has = (action) => permissions.includes(`${module}:${action}`);
  const isDraft = row.status === 'DRAFT';
  const isOwner = Boolean(user?.id) && row.createdBy?.id === user.id;

  return {
    canEdit: isDraft && has('update') && (has('confirm') || isOwner),
    canConfirm: isDraft && has('confirm'),
    canDelete: isDraft && has('delete'),
  };
}
