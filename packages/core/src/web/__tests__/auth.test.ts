import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import { tokenAuth } from '../auth.js';

function appWith(token?: string) {
  const app = new Hono();
  app.use('/api/*', tokenAuth(token));
  app.get('/api/x', (c) => c.json({ ok: true }));
  return app;
}

describe('tokenAuth', () => {
  it('allows all requests when no token is configured (loopback mode)', async () => {
    expect((await appWith(undefined).request('/api/x')).status).toBe(200);
  });

  it('401s when a token is configured but none is provided', async () => {
    expect((await appWith('secret').request('/api/x')).status).toBe(401);
  });

  it('401s on a wrong token', async () => {
    const res = await appWith('secret').request('/api/x', {
      headers: { authorization: 'Bearer nope' },
    });
    expect(res.status).toBe(401);
  });

  it('passes with the correct Bearer token', async () => {
    const res = await appWith('secret').request('/api/x', {
      headers: { authorization: 'Bearer secret' },
    });
    expect(res.status).toBe(200);
  });
});
