import { timingSafeEqual } from 'node:crypto';
import type { MiddlewareHandler } from 'hono';

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ab.length !== bb.length) return false;
  return timingSafeEqual(ab, bb);
}

/**
 * Require `Authorization: Bearer <token>` when a token is configured.
 *
 * When no token is set the middleware allows the request — but the serve command
 * refuses to bind a non-loopback host without a token, so "no token" implies
 * localhost-only. This single middleware is reused by the dashboard API and the
 * future MCP-over-HTTP endpoint.
 */
export function tokenAuth(token: string | undefined): MiddlewareHandler {
  return async (c, next) => {
    if (!token) return next();
    const header = c.req.header('authorization') ?? '';
    const provided = header.startsWith('Bearer ') ? header.slice(7) : '';
    if (!provided || !safeEqual(provided, token)) {
      return c.json({ error: 'Unauthorized' }, 401);
    }
    return next();
  };
}
