import bcrypt from 'bcryptjs';
import { PERMISSIONS, ROLE_DEFINITIONS } from '../src/constants/permissions.js';
import { ADMIN_ROLE_NAME } from '../src/constants/roles.js';
import { passwordPolicy } from '../src/utils/passwordPolicy.js';

const BCRYPT_ROUNDS = 12;
const DEV_ADMIN = { email: 'admin@wms.com', password: 'Admin@123' };

/** Trả về tập mã quyền vừa được tạo mới trong lần chạy này. */
export async function seedPermissions(prisma) {
  const existing = new Set((await prisma.permission.findMany()).map((p) => p.code));

  for (const permission of PERMISSIONS) {
    await prisma.permission.upsert({
      where: { code: permission.code },
      update: { name: permission.name, module: permission.module },
      create: permission,
    });
  }

  return new Set(PERMISSIONS.map((p) => p.code).filter((code) => !existing.has(code)));
}

/**
 * Chỉ thêm, không bao giờ gỡ quyền:
 * - Vai trò chưa có: tạo với đủ quyền mặc định.
 * - Vai trò đã có: giữ nguyên tùy chỉnh, chỉ cấp các quyền mới xuất hiện (Admin luôn được bổ sung đủ).
 */
export async function seedRoles(prisma, newCodes) {
  const roles = {};

  for (const [key, definition] of Object.entries(ROLE_DEFINITIONS)) {
    const existing = await prisma.role.findUnique({ where: { name: definition.name } });
    const role =
      existing ??
      (await prisma.role.create({
        data: { name: definition.name, description: definition.description },
      }));

    const grantAll = !existing || definition.name === ADMIN_ROLE_NAME;
    const codes = grantAll
      ? definition.permissions
      : definition.permissions.filter((code) => newCodes.has(code));

    if (codes.length > 0) {
      const permissions = await prisma.permission.findMany({ where: { code: { in: codes } } });
      await prisma.rolePermission.createMany({
        data: permissions.map((p) => ({ roleId: role.id, permissionId: p.id })),
        skipDuplicates: true,
      });
    }

    roles[key] = role;
  }

  return roles;
}

/** Tạo user nếu chưa có. Không đụng tới mật khẩu, trạng thái, vai trò của user đã tồn tại. */
export async function ensureUser(prisma, { email, fullName, password, roleId }) {
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) return { user: existing, created: false };

  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  const user = await prisma.user.create({
    data: { email, fullName, passwordHash, status: 'ACTIVE', roleId },
  });
  return { user, created: true };
}

export function resolveAdminCredentials(env) {
  const isProduction = env.NODE_ENV === 'production';
  const email = (env.SEED_ADMIN_EMAIL || (isProduction ? '' : DEV_ADMIN.email)).trim().toLowerCase();
  const password = env.SEED_ADMIN_PASSWORD || (isProduction ? '' : DEV_ADMIN.password);

  if (!email || !password) {
    throw new Error('Production cần SEED_ADMIN_EMAIL và SEED_ADMIN_PASSWORD để tạo Admin đầu tiên');
  }
  if (isProduction && password === DEV_ADMIN.password) {
    throw new Error('Không được dùng mật khẩu mặc định cho Admin trên production');
  }

  const check = passwordPolicy.safeParse(password);
  if (!check.success) {
    throw new Error(`SEED_ADMIN_PASSWORD không hợp lệ: ${check.error.issues[0].message}`);
  }

  return { email, password };
}

/** Chỉ tạo Admin khi hệ thống chưa có Admin nào. */
export async function seedAdmin(prisma, adminRole, env) {
  const existingAdmin = await prisma.user.findFirst({ where: { roleId: adminRole.id } });
  if (existingAdmin) return { user: existingAdmin, created: false };

  const { email, password } = resolveAdminCredentials(env);
  const result = await ensureUser(prisma, {
    email,
    fullName: 'System Admin',
    password,
    roleId: adminRole.id,
  });

  if (!result.created) {
    throw new Error(`Email ${email} đã thuộc về một user không phải Admin, hãy đặt SEED_ADMIN_EMAIL khác`);
  }
  return result;
}

export async function seedBase(tx, env = process.env) {
  const newCodes = await seedPermissions(tx);
  const roles = await seedRoles(tx, newCodes);
  const admin = await seedAdmin(tx, roles.ADMIN, env);
  return { newCodes, roles, admin };
}

/** Chạy trọn vẹn hoặc không gì cả: lỗi giữa chừng mà giữ lại quyền thì lần sau không còn biết quyền nào mới. */
export function runSeedBase(prisma, env = process.env) {
  return prisma.$transaction((tx) => seedBase(tx, env), { timeout: 120000 });
}
