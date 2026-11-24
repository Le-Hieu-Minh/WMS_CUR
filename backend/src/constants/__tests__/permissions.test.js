import { PERMISSIONS, ROLE_DEFINITIONS } from '../permissions.js';

const DOCUMENTS = ['goods-receipt', 'goods-issue', 'stock-take', 'stock-adjustment'];
const granted = (role, code) => ROLE_DEFINITIONS[role].permissions.includes(code);

describe('default role permissions', () => {
  it('has unique permission codes', () => {
    const codes = PERMISSIONS.map((p) => p.code);
    expect(new Set(codes).size).toBe(codes.length);
  });

  it.each(DOCUMENTS)('only Admin and Manager can confirm %s', (module) => {
    expect(granted('ADMIN', `${module}:confirm`)).toBe(true);
    expect(granted('MANAGER', `${module}:confirm`)).toBe(true);
    expect(granted('STAFF', `${module}:confirm`)).toBe(false);
  });

  it.each(['goods-receipt', 'goods-issue', 'stock-take'])('Staff drafts %s without deleting', (module) => {
    expect(granted('STAFF', `${module}:create`)).toBe(true);
    expect(granted('STAFF', `${module}:update`)).toBe(true);
    expect(granted('STAFF', `${module}:delete`)).toBe(false);
  });

  it('Staff has no access to users, roles or audit logs', () => {
    const forbidden = ROLE_DEFINITIONS.STAFF.permissions.filter((code) => /^(user|role|audit-log):/.test(code));
    expect(forbidden).toEqual([]);
  });

  it('Staff only views stock adjustments and master data', () => {
    expect(granted('STAFF', 'stock-adjustment:read')).toBe(true);
    expect(granted('STAFF', 'stock-adjustment:create')).toBe(false);
    expect(granted('STAFF', 'product:update')).toBe(false);
  });
});
