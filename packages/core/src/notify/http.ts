export const NOTIFY_TIMEOUT_MS = 10000;

/**
 * fetch with a hard per-request timeout. Dispatch is sequential, so without this
 * a single unresponsive endpoint would stall every remaining channel forever.
 */
export function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = NOTIFY_TIMEOUT_MS,
): Promise<Response> {
  return fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
}

/**
 * Several providers (Feishu/DingTalk/WeChat) return HTTP 200 with an error
 * envelope (e.g. `{ "errcode": 19021, "errmsg": "..." }`). Treat the response as
 * success only when a known code field equals 0; if no recognized field is
 * present, fall back to the HTTP status. Prevents silently-dropped notifications
 * from being reported as delivered.
 */
export async function isJsonSuccess(response: Response, codeFields: string[]): Promise<boolean> {
  if (!response.ok) return false;
  try {
    const data = (await response.json()) as Record<string, unknown>;
    let sawField = false;
    for (const field of codeFields) {
      if (field in data) {
        sawField = true;
        if (data[field] === 0) return true;
      }
    }
    return !sawField; // no recognized code field → trust the 200
  } catch {
    return true; // 200 with a non-JSON body → success
  }
}
