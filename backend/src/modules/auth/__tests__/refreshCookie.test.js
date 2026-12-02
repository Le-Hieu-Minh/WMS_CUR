import {
  REFRESH_COOKIE,
  readRefreshToken,
  refreshCookieOptions,
  resolveCookieSecure,
} from '../refreshCookie.js';

describe('resolveCookieSecure', () => {
  it('defaults to secure only in production', () => {
    expect(resolveCookieSecure(undefined, 'production')).toBe(true);
    expect(resolveCookieSecure(undefined, 'development')).toBe(false);
    expect(resolveCookieSecure(undefined, 'test')).toBe(false);
  });

  it('follows an explicit setting', () => {
    expect(resolveCookieSecure('false', 'production')).toBe(false);
    expect(resolveCookieSecure('true', 'development')).toBe(true);
  });
});

describe('refreshCookieOptions', () => {
  const config = { secure: true, apiPrefix: '/api/v1', maxAgeMs: 7 * 24 * 3600 * 1000 };

  it('keeps the token away from scripts and other sites', () => {
    expect(refreshCookieOptions(config)).toEqual({
      httpOnly: true,
      secure: true,
      sameSite: 'strict',
      path: '/api/v1/auth',
      maxAge: config.maxAgeMs,
    });
  });

  it('omits the lifetime when clearing the cookie', () => {
    expect(refreshCookieOptions(config, { clear: true })).not.toHaveProperty('maxAge');
  });
});

describe('readRefreshToken', () => {
  it('reads the cookie only', () => {
    expect(readRefreshToken({ cookies: { [REFRESH_COOKIE]: 'abc' } })).toBe('abc');
    expect(readRefreshToken({ cookies: {}, body: { refreshToken: 'abc' } })).toBeNull();
    expect(readRefreshToken({})).toBeNull();
  });
});
