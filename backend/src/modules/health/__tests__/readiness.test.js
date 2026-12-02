import express from 'express';
import request from 'supertest';
import { createReadinessHandler } from '../readiness.js';

function appWith(checkDatabase) {
  const app = express();
  app.get('/ready', createReadinessHandler(checkDatabase, { warn: () => {} }));
  return app;
}

describe('readiness check', () => {
  it('reports ready when the database answers', async () => {
    const res = await request(appWith(async () => {})).get('/ready');
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ status: 'ok', database: 'ok' });
  });

  it('returns 503 without leaking the error when the database is down', async () => {
    const res = await request(
      appWith(async () => {
        throw new Error('connect ECONNREFUSED 10.0.0.5:5432 password=secret');
      })
    ).get('/ready');
    expect(res.status).toBe(503);
    expect(res.body.success).toBe(false);
    expect(JSON.stringify(res.body)).not.toMatch(/ECONNREFUSED|secret/);
  });
});
