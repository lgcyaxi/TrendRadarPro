/**
 * Title/URL normalization for duplicate detection.
 *
 * Shared key used to recognize "the same story". Today it powers the
 * non-destructive duplicate *detection* surface (DB management); the live
 * `deduplicateItems` is intentionally left unchanged because merging across
 * platforms while preserving source attribution needs the multi-source data
 * model (M2) — see docs/planning/08 §4.5.
 */

/** NFKC-fold, trim, collapse whitespace, drop trailing punctuation/symbols, lowercase. */
export function normalizeTitle(title: string): string {
  return title
    .normalize('NFKC')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[\p{P}\p{S}]+$/u, '')
    .trim()
    .toLowerCase();
}

const TRACKING_PARAM = /^(utm_|spm|fbclid|gclid|ref$|from$|source$)/i;

/** Strip common tracking params + fragment so the same article has one key. */
export function normalizeUrl(url: string): string {
  try {
    const u = new URL(url);
    for (const key of [...u.searchParams.keys()]) {
      if (TRACKING_PARAM.test(key)) u.searchParams.delete(key);
    }
    u.hash = '';
    const search = u.searchParams.toString();
    return `${u.protocol}//${u.host}${u.pathname}${search ? `?${search}` : ''}`;
  } catch {
    return url.trim();
  }
}

/**
 * Dedup key. Hotlist items for one story carry different per-platform URLs, so
 * the normalized *title* is the identity; pass a URL only when comparing the same
 * article (e.g. RSS/article bodies).
 */
export function normalizeKey(title: string, url?: string): string {
  return url ? normalizeUrl(url) : normalizeTitle(title);
}
