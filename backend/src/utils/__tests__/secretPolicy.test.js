import { findSecretProblems } from '../secretPolicy.js';

const A = 'f3b1c8e09d7a4562b8e1f0c3a9d27e64f3b1c8e09d7a4562b8e1f0c3a9d27e64';
const B = '0a9e8d7c6b5f4e3d2c1b0a9f8e7d6c5b4a3f2e1d0c9b8a7f6e5d4c3b2a1f0e9d';

describe('findSecretProblems', () => {
  it('accepts two different random secrets', () => {
    expect(findSecretProblems({ JWT_ACCESS_SECRET: A, JWT_REFRESH_SECRET: B })).toEqual([]);
  });

  it.each([
    'your-access-secret-change-in-production',
    'test-access-secret-minimum-32-characters-long',
    'my-super-secret-key-for-wms-access-token',
    'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    'short',
  ])('rejects "%s"', (weak) => {
    const problems = findSecretProblems({ JWT_ACCESS_SECRET: weak, JWT_REFRESH_SECRET: B });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('JWT_ACCESS_SECRET');
    expect(problems[0]).not.toContain(weak);
  });

  it('rejects using the same secret twice', () => {
    expect(findSecretProblems({ JWT_ACCESS_SECRET: A, JWT_REFRESH_SECRET: A })).toHaveLength(1);
  });
});
