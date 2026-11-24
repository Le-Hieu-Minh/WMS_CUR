import { PERMISSIONS, ROLE_DEFINITIONS } from '../../src/constants/permissions.js';
import { resolveAdminCredentials, seedBase } from '../seedBase.js';
import { dateFromNow, syncLegacyLots } from '../seedDemoHelpers.js';

// Prisma giả trong bộ nhớ, chỉ đủ các thao tác mà seed nền dùng.
function createFakePrisma() {
  const db = { permission: [], role: [], rolePermission: [], user: [] };
  let nextId = 1;
  const insert = (table, data) => {
    const row = { id: `id-${nextId++}`, ...data };
    db[table].push(row);
    return row;
  };

  return {
    db,
    permission: {
      findMany: async ({ where } = {}) =>
        where ? db.permission.filter((p) => where.code.in.includes(p.code)) : [...db.permission],
      upsert: async ({ where, update, create }) => {
        const row = db.permission.find((p) => p.code === where.code);
        return row ? Object.assign(row, update) : insert('permission', create);
      },
    },
    role: {
      findUnique: async ({ where }) => db.role.find((r) => r.name === where.name) ?? null,
      create: async ({ data }) => insert('role', data),
    },
    rolePermission: {
      createMany: async ({ data }) => {
        for (const row of data) {
          const exists = db.rolePermission.some(
            (x) => x.roleId === row.roleId && x.permissionId === row.permissionId
          );
          if (!exists) db.rolePermission.push(row);
        }
      },
    },
    user: {
      findUnique: async ({ where }) => db.user.find((u) => u.email === where.email) ?? null,
      findFirst: async ({ where }) => db.user.find((u) => u.roleId === where.roleId) ?? null,
      create: async ({ data }) => insert('user', data),
    },
  };
}

function codesOf(prisma, roleName) {
  const role = prisma.db.role.find((r) => r.name === roleName);
  return prisma.db.rolePermission
    .filter((rp) => rp.roleId === role.id)
    .map((rp) => prisma.db.permission.find((p) => p.id === rp.permissionId).code)
    .sort();
}

const DEV = { NODE_ENV: 'development' };

describe('seedBase', () => {
  it('creates permissions, roles with defaults and the first admin', async () => {
    const prisma = createFakePrisma();
    const { newCodes, admin } = await seedBase(prisma, DEV);

    expect(newCodes.size).toBe(PERMISSIONS.length);
    expect(codesOf(prisma, 'Staff')).toEqual([...ROLE_DEFINITIONS.STAFF.permissions].sort());
    expect(admin).toMatchObject({ created: true, user: { email: 'admin@wms.com' } });
  });

  it('keeps passwords and customised role permissions when run again', async () => {
    const prisma = createFakePrisma();
    await seedBase(prisma, DEV);
    prisma.db.user[0].passwordHash = 'changed-by-user';
    const staff = prisma.db.role.find((r) => r.name === 'Staff');
    prisma.db.rolePermission = prisma.db.rolePermission.filter((rp) => rp.roleId !== staff.id);

    const { admin } = await seedBase(prisma, DEV);

    expect(admin.created).toBe(false);
    expect(prisma.db.user).toHaveLength(1);
    expect(prisma.db.user[0].passwordHash).toBe('changed-by-user');
    expect(codesOf(prisma, 'Staff')).toEqual([]);
  });

  it('grants only newly introduced permissions to existing roles', async () => {
    const prisma = createFakePrisma();
    await seedBase(prisma, DEV);
    const added = prisma.db.permission.find((p) => p.code === 'report:read');
    prisma.db.permission = prisma.db.permission.filter((p) => p !== added);
    prisma.db.rolePermission = [];

    await seedBase(prisma, DEV);

    expect(codesOf(prisma, 'Staff')).toEqual(['report:read']);
    expect(codesOf(prisma, 'Admin')).toHaveLength(PERMISSIONS.length);
  });

  it('does not take over an existing non-admin account', async () => {
    const prisma = createFakePrisma();
    prisma.db.user.push({ id: 'u1', email: 'admin@wms.com', roleId: 'other' });

    await expect(seedBase(prisma, DEV)).rejects.toThrow('không phải Admin');
  });
});

describe('resolveAdminCredentials', () => {
  it('requires explicit credentials in production', () => {
    expect(() => resolveAdminCredentials({ NODE_ENV: 'production' })).toThrow('SEED_ADMIN_EMAIL');
  });

  it('rejects default and weak passwords in production', () => {
    const base = { NODE_ENV: 'production', SEED_ADMIN_EMAIL: 'boss@company.vn' };

    expect(() => resolveAdminCredentials({ ...base, SEED_ADMIN_PASSWORD: 'Admin@123' })).toThrow('mặc định');
    expect(() => resolveAdminCredentials({ ...base, SEED_ADMIN_PASSWORD: 'weak' })).toThrow('không hợp lệ');
  });

  it('accepts valid production credentials', () => {
    expect(
      resolveAdminCredentials({
        NODE_ENV: 'production',
        SEED_ADMIN_EMAIL: ' Boss@Company.vn ',
        SEED_ADMIN_PASSWORD: 'Str0ngPassword',
      })
    ).toEqual({ email: 'boss@company.vn', password: 'Str0ngPassword' });
  });
});

describe('dateFromNow', () => {
  it('returns a UTC date relative to the given day', () => {
    expect(dateFromNow(10, new Date('2026-11-24T15:00:00Z')).toISOString()).toBe('2026-12-04T00:00:00.000Z');
  });
});

describe('syncLegacyLots', () => {
  it('creates a DEFAULT lot only for stock that has no lot at all', async () => {
    const created = [];

    await syncLegacyLots({
      inventory: {
        findMany: async () => [
          { warehouseId: 'w', productId: 'legacy', quantity: 5 },
          { warehouseId: 'w', productId: 'milk', quantity: 150 },
        ],
      },
      inventoryLot: {
        count: async ({ where }) => (where.productId === 'milk' ? 2 : 0),
        create: async ({ data }) => created.push(data),
      },
    });

    expect(created).toEqual([{ warehouseId: 'w', productId: 'legacy', lotCode: 'DEFAULT', quantity: 5 }]);
  });
});
