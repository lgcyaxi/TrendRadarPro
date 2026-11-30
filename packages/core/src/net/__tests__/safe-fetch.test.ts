import { afterEach, describe, expect, it, vi } from 'vitest';
import { safeFetch } from '../safe-fetch.js';

const PRIVATE_OK = { timeoutMs: 1000, allowPrivateHosts: true } as const;

function makeResponse(
  body: string | null,
  init: { status?: number; headers?: Record<string, string> } = {},
): Response {
  return new Response(body, { status: init.status ?? 200, headers: init.headers });
}

afterEach(() => vi.restoreAllMocks());

describe('safeFetch', () => {
  it('rejects credential URLs even with trusted private hosts enabled', async () => {
    const transport = vi.fn();
    vi.stubGlobal('fetch', transport);
    await expect(safeFetch('http://user:secret@localhost/feed', PRIVATE_OK)).rejects.toThrow(
      'Invalid transport URL',
    );
    expect(transport).not.toHaveBeenCalled();
  });
  it('does not follow an authenticated redirect when redirects are disabled', async () => {
    const transport = vi
      .fn()
      .mockResolvedValue(
        makeResponse(null, { status: 302, headers: { location: 'https://other.test/' } }),
      );
    vi.stubGlobal('fetch', transport);
    await expect(
      safeFetch('https://x.test/', {
        ...PRIVATE_OK,
        maxRedirects: 0,
        headers: { Authorization: 'Bearer test' },
      }),
    ).rejects.toThrow('Too many redirects');
    expect(transport).toHaveBeenCalledTimes(1);
  });
  it('returns the body on success', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(makeResponse('hello')));
    const r = await safeFetch('https://x.test/', PRIVATE_OK);
    expect(r.ok).toBe(true);
    expect(r.status).toBe(200);
    expect(r.bodyText).toBe('hello');
  });

  it('retries on a 503 then succeeds', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(makeResponse('busy', { status: 503 }))
      .mockResolvedValueOnce(makeResponse('ok'));
    vi.stubGlobal('fetch', fetchMock);

    const r = await safeFetch('https://x.test/', { ...PRIVATE_OK, maxRetries: 1 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(r.bodyText).toBe('ok');
  });

  it('follows a redirect and returns the final url + body', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        makeResponse(null, { status: 302, headers: { location: 'https://y.test/final' } }),
      )
      .mockResolvedValueOnce(makeResponse('final'));
    vi.stubGlobal('fetch', fetchMock);

    const r = await safeFetch('https://x.test/', PRIVATE_OK);
    expect(r.url).toBe('https://y.test/final');
    expect(r.bodyText).toBe('final');
  });

  it('enforces maxBytes', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(makeResponse('x'.repeat(100))));
    await expect(safeFetch('https://x.test/', { ...PRIVATE_OK, maxBytes: 10 })).rejects.toThrow(
      /maxBytes/,
    );
  });

  it('blocks a private address by default (SSRF) and does not retry it', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await expect(
      safeFetch('http://127.0.0.1/', { timeoutMs: 1000, maxRetries: 3 }),
    ).rejects.toThrow(/private address/);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
