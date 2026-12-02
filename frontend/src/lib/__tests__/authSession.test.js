import { afterEach, describe, expect, it } from 'vitest';
import { clearSession, getAccessToken, saveSession } from '../authSession';

afterEach(() => localStorage.clear());

describe('auth session storage', () => {
  it('keeps only the access token in the browser', () => {
    localStorage.setItem('refreshToken', 'legacy');
    saveSession('access-1');
    expect(getAccessToken()).toBe('access-1');
    expect(localStorage.getItem('refreshToken')).toBeNull();
  });

  it('clears the access token and any legacy refresh token', () => {
    localStorage.setItem('accessToken', 'a');
    localStorage.setItem('refreshToken', 'legacy');
    clearSession();
    expect(getAccessToken()).toBeNull();
    expect(localStorage.getItem('refreshToken')).toBeNull();
  });
});
