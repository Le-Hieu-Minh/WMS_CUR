import express from 'express';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { env } from '../../config/env.js';
import { createApiLimiter, createLoginLimiter } from '../rateLimit.middleware.js';

function appWith(limiter, handler = (_req, res) => res.json({ ok: true })) {
  const app = express();
  app.set('trust proxy', 1);
  app.use(limiter);
  app.use(handler);
  return app;
}
const tokenOf = (sub) => jwt.sign({}, env.JWT_ACCESS_SECRET, { subject: sub });
const call = (app, { token, ip = '1.1.1.1', path = '/x' } = {}) => {
  const req = request(app).get(path).set('X-Forwarded-For', ip);
  return token ? req.set('Authorization', `Bearer ${token}`) : req;
};

describe('createApiLimiter', () => {
  it('counts each signed-in user separately behind one office IP', async () => {
    const app = appWith(createApiLimiter({ windowMs: 60000, max: 2 }));
    const a = { token: tokenOf('a') };
    expect([(await call(app, a)).status, (await call(app, a)).status, (await call(app, a)).status]).toEqual([200, 200, 429]);
    expect((await call(app, { token: tokenOf('b') })).status).toBe(200);
  });

  it('counts by IP without a valid token, so forged tokens cannot bypass it', async () => {
    const app = appWith(createApiLimiter({ windowMs: 60000, max: 2 }));
    const forged = (n) => ({ token: jwt.sign({}, 'x'.repeat(32), { subject: `u${n}` }) });
    expect((await call(app, forged(1))).status).toBe(200);
    expect((await call(app, forged(2))).status).toBe(200);
    expect((await call(app, forged(3))).status).toBe(429);
    expect((await call(app, { ip: '2.2.2.2' })).status).toBe(200);
  });

  it('does not limit health checks', async () => {
    const app = appWith(createApiLimiter({ windowMs: 60000, max: 1 }));
    for (let i = 0; i < 3; i += 1) {
      expect((await call(app, { path: `${env.API_PREFIX}/health` })).status).toBe(200);
    }
  });
});

describe('createLoginLimiter', () => {
  it('counts only failed attempts', async () => {
    let status = 200;
    const app = appWith(createLoginLimiter({ windowMs: 60000, max: 2 }), (_req, res) => res.status(status).json({}));
    for (let i = 0; i < 4; i += 1) expect((await call(app)).status).toBe(200);
    status = 401;
    expect([(await call(app)).status, (await call(app)).status, (await call(app)).status]).toEqual([401, 401, 429]);
  });
});
