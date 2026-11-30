import { SsrfError, assertPublicUrl } from './ssrf-guard.js';

export interface SafeFetchOptions {
  signal?: AbortSignal;
  /** Per-request timeout in ms (required). */
  timeoutMs: number;
  /** Retry attempts after the first try (default 0). Exponential backoff + jitter. */
  maxRetries?: number;
  /** Status codes that trigger a retry (default 429/500/502/503/504). */
  retryOn?: number[];
  /** Max response body size in bytes; the stream is aborted past this (default 5 MiB). */
  maxBytes?: number;
  /** Skip the SSRF guard — only for trusted/self-hosted hosts (default false). */
  allowPrivateHosts?: boolean;
  headers?: Record<string, string>;
  /** Max redirect hops, each re-validated by the SSRF guard (default 5). */
  maxRedirects?: number;
}

export interface SafeFetchResult {
  ok: boolean;
  status: number;
  /** Final URL after redirects. */
  url: string;
  bodyText: string;
}

const DEFAULT_RETRY_ON = [429, 500, 502, 503, 504];
const DEFAULT_MAX_BYTES = 5 * 1024 * 1024;

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** Exponential backoff with full jitter; honors a numeric or HTTP-date Retry-After. */
function backoffMs(attempt: number, retryAfter?: string | null): number {
  if (retryAfter) {
    const secs = Number(retryAfter);
    if (Number.isFinite(secs)) return Math.max(0, secs * 1000);
    const when = Date.parse(retryAfter);
    if (!Number.isNaN(when)) return Math.max(0, when - Date.now());
  }
  const base = 500 * 2 ** attempt;
  return base + Math.floor(Math.random() * base);
}

async function readCapped(res: Response, maxBytes: number): Promise<string> {
  if (!res.body) return res.text();
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new Error(`Response body exceeds maxBytes (${maxBytes})`);
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString('utf-8');
}

/**
 * The single hardened network egress for the whole app. Every fetch of an
 * externally-influenced URL (hotlist sources, RSS feeds, article bodies,
 * webhooks) should go through here so SSRF protection, timeouts, bounded
 * retry/backoff and a response-size cap are enforced uniformly.
 */
export async function safeFetch(rawUrl: string, opts: SafeFetchOptions): Promise<SafeFetchResult> {
  const {
    timeoutMs,
    maxRetries = 0,
    retryOn = DEFAULT_RETRY_ON,
    maxBytes = DEFAULT_MAX_BYTES,
    allowPrivateHosts = false,
    headers,
    maxRedirects = 5,
  } = opts;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      let current = rawUrl;
      const requestSignal = opts.signal
        ? AbortSignal.any([opts.signal, AbortSignal.timeout(timeoutMs)])
        : AbortSignal.timeout(timeoutMs);
      let res: Response | undefined;

      for (let hop = 0; ; hop++) {
        const target = new URL(current);
        if (!['http:', 'https:'].includes(target.protocol) || target.username || target.password)
          throw new SsrfError('Invalid transport URL');
        if (!allowPrivateHosts) await assertPublicUrl(current);
        res = await fetch(current, {
          headers,
          redirect: 'manual',
          signal: requestSignal,
        });
        const location = res.status >= 300 && res.status < 400 ? res.headers.get('location') : null;
        if (!location) break;
        await res.body?.cancel();
        if (hop >= maxRedirects) throw new Error('Too many redirects');
        current = new URL(location, current).toString();
      }

      if (!res) throw new Error('No response');

      if (!res.ok && retryOn.includes(res.status) && attempt < maxRetries) {
        await res.body?.cancel();
        await sleep(Math.min(5000, backoffMs(attempt, res.headers.get('retry-after'))));
        continue;
      }

      const bodyText = await readCapped(res, maxBytes);
      return { ok: res.ok, status: res.status, url: current, bodyText };
    } catch (err) {
      // SSRF violations are deterministic — never retry them.
      if (err instanceof SsrfError || opts.signal?.aborted || attempt >= maxRetries) throw err;
      await sleep(backoffMs(attempt));
    }
  }

  throw new Error('safeFetch: exhausted retries'); // unreachable
}
