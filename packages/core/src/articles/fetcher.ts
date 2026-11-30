import type { Logger } from 'pino';
import { safeFetch } from '../net/safe-fetch.js';
import type { StorageManager } from '../storage/manager.js';

export interface ArticleFetchingConfig {
  enabled: boolean;
  maxArticles: number;
  rankLimit: number;
  timeoutMs: number;
  maxBodyBytes: number;
  requestIntervalMs: number;
}

export interface ArticleFetchResult {
  requested: number;
  succeeded: number;
  failed: number;
}

const HTML_ENTITIES: Record<string, string> = {
  amp: '&',
  apos: "'",
  gt: '>',
  lt: '<',
  nbsp: ' ',
  quot: '"',
};

function decodeEntities(value: string): string {
  return value.replace(/&([a-z]+);/gi, (match, entity: string) => {
    const replacement = HTML_ENTITIES[entity.toLowerCase()];
    return replacement ?? match;
  });
}

/** Extract readable text without executing or retaining untrusted markup. */
export function extractArticleText(html: string): string {
  const withoutMetadata = html
    .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
    .replace(
      /<(?:nav|header|footer|aside|form|noscript)\b[\s\S]*?<\/(?:nav|header|footer|aside|form|noscript)>/gi,
      ' ',
    );

  return decodeEntities(withoutMetadata.replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

const sleep = (milliseconds: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, milliseconds));

export async function fetchTopArticleBodies(
  storage: StorageManager,
  date: string,
  config: ArticleFetchingConfig,
  logger?: Logger,
): Promise<ArticleFetchResult | null> {
  if (!config.enabled) return null;

  const candidates = storage.news.getTopArticleCandidates(
    date,
    config.maxArticles,
    config.rankLimit,
  );
  let succeeded = 0;
  let failed = 0;

  for (const [index, candidate] of candidates.entries()) {
    if (index > 0 && config.requestIntervalMs > 0) {
      await sleep(config.requestIntervalMs);
    }

    const fetchedAt = new Date().toISOString();
    try {
      const response = await safeFetch(candidate.url, {
        timeoutMs: config.timeoutMs,
        maxBytes: config.maxBodyBytes,
        maxRetries: 0,
        headers: { Accept: 'text/html,application/xhtml+xml;text/plain;q=0.9,*/*;q=0.1' },
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);

      const contentText = extractArticleText(response.bodyText);
      storage.news.upsertArticleBody({
        newsItemId: candidate.id,
        url: candidate.url,
        finalUrl: response.url,
        contentText,
        wordCount: contentText ? contentText.split(/\s+/).length : 0,
        status: 'success',
        fetchedAt,
      });
      succeeded += 1;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      storage.news.upsertArticleBody({
        newsItemId: candidate.id,
        url: candidate.url,
        finalUrl: candidate.url,
        contentText: '',
        wordCount: 0,
        status: 'error',
        errorMessage: message,
        fetchedAt,
      });
      failed += 1;
      logger?.warn({ url: candidate.url, error: message }, 'Article body fetch failed');
    }
  }

  return { requested: candidates.length, succeeded, failed };
}
