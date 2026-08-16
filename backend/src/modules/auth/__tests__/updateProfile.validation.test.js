import { updateProfileSchema } from '../auth.validation.js';

describe('updateProfileSchema', () => {
  it('accepts avatarUrl update', () => {
    const result = updateProfileSchema.safeParse({
      body: { avatarUrl: 'https://cdn.example.com/avatars/test.png' },
    });
    expect(result.success).toBe(true);
  });

  it('accepts avatar removal', () => {
    const result = updateProfileSchema.safeParse({
      body: { avatarUrl: null },
    });
    expect(result.success).toBe(true);
  });

  it('rejects empty body', () => {
    const result = updateProfileSchema.safeParse({ body: {} });
    expect(result.success).toBe(false);
  });
});
