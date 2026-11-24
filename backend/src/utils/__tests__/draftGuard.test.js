import { deleteDraft, lockDraft, transitionDraft } from '../draftGuard.js';

function mockDelegate({ count = 1, exists = true } = {}) {
  const calls = { updateMany: [], deleteMany: [] };
  return {
    calls,
    async updateMany(args) {
      calls.updateMany.push(args);
      return { count };
    },
    async deleteMany(args) {
      calls.deleteMany.push(args);
      return { count };
    },
    async findUnique() {
      return exists ? { id: 'doc-1' } : null;
    },
  };
}

describe('draftGuard', () => {
  it('transitions only rows that are still DRAFT', async () => {
    const delegate = mockDelegate();
    await transitionDraft(delegate, 'doc-1', { status: 'CANCELLED' }, 'not found');
    expect(delegate.calls.updateMany).toEqual([{
      where: { id: 'doc-1', status: 'DRAFT' },
      data: { status: 'CANCELLED' },
    }]);
  });

  it('throws 409 when the document exists but is no longer DRAFT', async () => {
    const delegate = mockDelegate({ count: 0, exists: true });
    await expect(lockDraft(delegate, 'doc-1', 'not found')).rejects.toMatchObject({ statusCode: 409 });
  });

  it('throws 404 when the document does not exist', async () => {
    const delegate = mockDelegate({ count: 0, exists: false });
    await expect(deleteDraft(delegate, 'doc-1', 'not found')).rejects.toMatchObject({
      statusCode: 404,
      message: 'not found',
    });
  });
});
