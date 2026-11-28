import { jest } from '@jest/globals';
import { env } from '../../config/env.js';
import { cleanupReplacedFile } from '../fileCleanup.service.js';

const original = env.R2_PUBLIC_URL;
beforeAll(() => { env.R2_PUBLIC_URL = 'https://cdn.test'; });
afterAll(() => { env.R2_PUBLIC_URL = original; });

function run(oldUrl, newUrl, { referenced = false, remove = jest.fn() } = {}) {
  return cleanupReplacedFile({ oldUrl, newUrl, folder: 'avatars' }, { isReferenced: async () => referenced, remove })
    .then(() => remove.mock.calls.map(([key]) => key));
}

describe('cleanupReplacedFile', () => {
  it('deletes the replaced file of this record', async () => {
    expect(await run('https://cdn.test/avatars/a.png', 'https://cdn.test/avatars/b.png')).toEqual(['avatars/a.png']);
    expect(await run('https://cdn.test/avatars/a.png', null)).toEqual(['avatars/a.png']);
  });

  it('never deletes a file that another record still uses', async () => {
    expect(await run('https://cdn.test/avatars/victim.png', null, { referenced: true })).toEqual([]);
  });

  it('never deletes outside its own folder or storage', async () => {
    expect(await run('https://cdn.test/products/p.png', null)).toEqual([]);
    expect(await run('https://cdn.test/avatars/../products/p.png', null)).toEqual([]);
    expect(await run('https://evil.test/avatars/a.png', null)).toEqual([]);
  });

  it('does nothing when the file is unchanged or missing', async () => {
    expect(await run('https://cdn.test/avatars/a.png', 'https://cdn.test/avatars/a.png')).toEqual([]);
    expect(await run(null, 'https://cdn.test/avatars/a.png')).toEqual([]);
  });

  it('does not fail the request when storage fails', async () => {
    const remove = jest.fn().mockRejectedValue(new Error('R2 down'));
    await expect(run('https://cdn.test/avatars/a.png', null, { remove })).resolves.toHaveLength(1);
  });
});
