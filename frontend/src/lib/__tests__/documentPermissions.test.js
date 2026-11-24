import { describe, expect, it } from 'vitest';
import { getDraftActions } from '../documentPermissions';

const userWith = (...actions) => ({
  id: 'me',
  role: { permissions: actions.map((action) => `goods-receipt:${action}`) },
});
const draft = (createdBy) => ({ status: 'DRAFT', createdBy: { id: createdBy } });

describe('getDraftActions', () => {
  it('lets staff edit only their own draft', () => {
    const staff = userWith('read', 'create', 'update');
    expect(getDraftActions(staff, 'goods-receipt', draft('me'))).toEqual({
      canEdit: true,
      canConfirm: false,
      canDelete: false,
    });
    expect(getDraftActions(staff, 'goods-receipt', draft('other')).canEdit).toBe(false);
  });

  it('lets a manager act on any draft', () => {
    const manager = userWith('update', 'delete', 'confirm');
    expect(getDraftActions(manager, 'goods-receipt', draft('other'))).toEqual({
      canEdit: true,
      canConfirm: true,
      canDelete: true,
    });
  });

  it('does not allow anything on confirmed documents, other modules or without a user', () => {
    const manager = userWith('update', 'delete', 'confirm');
    const none = { canEdit: false, canConfirm: false, canDelete: false };
    expect(getDraftActions(manager, 'goods-receipt', { ...draft('me'), status: 'CONFIRMED' })).toEqual(none);
    expect(getDraftActions(manager, 'goods-issue', draft('me'))).toEqual(none);
    expect(getDraftActions(null, 'goods-receipt', { status: 'DRAFT' })).toEqual(none);
  });
});
