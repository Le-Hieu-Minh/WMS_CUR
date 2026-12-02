import request from 'supertest';
import app from '../../app.js';

export const API_PREFIX = '/api/v1';
export const REFRESH_COOKIE = 'wms_refresh';

export function http() {
  return request(app);
}

export async function loginRequest(email, password) {
  return http().post(`${API_PREFIX}/auth/login`).send({ email, password });
}

export async function loginAs(email, password) {
  const res = await loginRequest(email, password);
  return {
    response: res,
    accessToken: res.body?.data?.accessToken,
    refreshToken: refreshCookieFrom(res),
    user: res.body?.data?.user,
  };
}

/** Giá trị cookie refresh token trong Set-Cookie; undefined nếu không có. */
export function refreshCookieFrom(res) {
  const cookies = [].concat(res.headers?.['set-cookie'] || []);
  const pair = cookies.map((cookie) => cookie.split(';')[0]).find((c) => c.startsWith(`${REFRESH_COOKIE}=`));
  return pair === undefined ? undefined : decodeURIComponent(pair.slice(REFRESH_COOKIE.length + 1));
}

export function rawRefreshCookie(res) {
  return [].concat(res.headers?.['set-cookie'] || []).find((c) => c.startsWith(`${REFRESH_COOKIE}=`));
}

function withRefreshCookie(refreshToken, req) {
  if (refreshToken) req.set('Cookie', `${REFRESH_COOKIE}=${encodeURIComponent(refreshToken)}`);
  return req;
}

export function refreshRequest(refreshToken) {
  return withRefreshCookie(refreshToken, http().post(`${API_PREFIX}/auth/refresh`)).send({});
}

export function logoutRequest(accessToken, refreshToken) {
  return withRefreshCookie(refreshToken, withOptionalAuth(accessToken, http().post(`${API_PREFIX}/auth/logout`))).send({});
}

function withOptionalAuth(token, req) {
  if (token) {
    req.set('Authorization', `Bearer ${token}`);
  }
  return req;
}

export function authGet(token, path) {
  return withOptionalAuth(token, http().get(`${API_PREFIX}${path}`));
}

export function authPost(token, path, body = {}) {
  return withOptionalAuth(token, http().post(`${API_PREFIX}${path}`)).send(body);
}

export function authPut(token, path, body = {}) {
  return withOptionalAuth(token, http().put(`${API_PREFIX}${path}`)).send(body);
}

export function authPatch(token, path, body = {}) {
  return withOptionalAuth(token, http().patch(`${API_PREFIX}${path}`)).send(body);
}

export function authDelete(token, path) {
  return withOptionalAuth(token, http().delete(`${API_PREFIX}${path}`));
}

export function publicPost(path, body = {}) {
  return http().post(`${API_PREFIX}${path}`).send(body);
}

export function publicPut(token, path, body = {}) {
  return withOptionalAuth(token, http().put(`${API_PREFIX}${path}`)).send(body);
}
