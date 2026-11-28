import { prisma } from '../../config/database.js';
import { ApiError, HttpStatus } from '../../utils/apiError.js';

async function getRoleCodes(roleId) {
  const rows = await prisma.rolePermission.findMany({
    where: { roleId },
    select: { permission: { select: { code: true } } },
  });
  return rows.map((row) => row.permission.code);
}

/** Quyền hiện tại trong database, không dùng quyền trong token vì có thể đã cũ. */
async function getActorCodes(actorId) {
  const actor = await prisma.user.findUnique({ where: { id: actorId }, select: { roleId: true, status: true } });
  if (!actor || actor.status !== 'ACTIVE') return new Set();
  return new Set(await getRoleCodes(actor.roleId));
}

/** Người thao tác phải có đủ mọi quyền trong danh sách, nếu không họ có thể tự nâng quyền. */
export async function assertActorHasPermissions(actorId, codes) {
  const actorCodes = await getActorCodes(actorId);
  if (!codes.every((code) => actorCodes.has(code))) {
    throw new ApiError(HttpStatus.FORBIDDEN, 'Không thể cấp hoặc thay đổi quyền cao hơn quyền của bạn');
  }
}

/** Dùng khi gán một vai trò, hoặc thao tác lên người dùng đang giữ vai trò đó. */
export async function assertActorCoversRole(actorId, roleId) {
  await assertActorHasPermissions(actorId, await getRoleCodes(roleId));
}
