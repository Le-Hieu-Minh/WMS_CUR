import axios from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import api from '../axios';

const unauthorized = (config) =>
  Promise.reject(Object.assign(new Error('401'), { config, response: { status: 401, data: {} } }));

let refreshPost;

beforeEach(() => {
  localStorage.setItem('accessToken', 'old');
  refreshPost = vi.spyOn(axios, 'post').mockImplementation(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
    return { data: { data: { accessToken: 'new' } } };
  });
  api.defaults.adapter = async (config) =>
    config.headers.Authorization === 'Bearer new'
      ? { data: 'ok', status: 200, statusText: 'OK', headers: {}, config }
      : unauthorized(config);
});

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('token refresh', () => {
  it('refreshes through the httpOnly cookie and retries', async () => {
    const res = await api.get('/x');
    expect(res.data).toBe('ok');
    expect(localStorage.getItem('accessToken')).toBe('new');
    expect(localStorage.getItem('refreshToken')).toBeNull();

    const [url, body, config] = refreshPost.mock.calls[0];
    expect(url).toMatch(/\/auth\/refresh$/);
    expect(body).toEqual({});
    expect(config).toMatchObject({ withCredentials: true });
  });

  it('refreshes once for many simultaneous failures', async () => {
    const results = await Promise.all([api.get('/a'), api.get('/b'), api.get('/c')]);
    expect(results.map((res) => res.data)).toEqual(['ok', 'ok', 'ok']);
    expect(refreshPost).toHaveBeenCalledTimes(1);
  });

  it('uses the token another tab already refreshed', async () => {
    const pending = api.get('/x');
    localStorage.setItem('accessToken', 'new');
    expect((await pending).data).toBe('ok');
    expect(refreshPost).not.toHaveBeenCalled();
  });

  it('keeps the session when the server is unreachable', async () => {
    refreshPost.mockRejectedValue(Object.assign(new Error('network'), { request: {} }));
    await expect(api.get('/x')).rejects.toBeTruthy();
    expect(localStorage.getItem('accessToken')).toBe('old');
  });

  it('clears the session when the refresh cookie is rejected', async () => {
    refreshPost.mockRejectedValue(Object.assign(new Error('401'), { response: { status: 401 } }));
    window.history.pushState({}, '', '/login');
    await expect(api.get('/x')).rejects.toBeTruthy();
    expect(localStorage.getItem('accessToken')).toBeNull();
  });

  it('does not refresh when the login itself is rejected', async () => {
    await expect(api.post('/auth/login', {})).rejects.toMatchObject({ response: { status: 401 } });
    expect(refreshPost).not.toHaveBeenCalled();
    expect(localStorage.getItem('accessToken')).toBe('old');
  });
});
