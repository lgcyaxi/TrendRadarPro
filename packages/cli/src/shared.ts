import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  AIProvider,
  type Clock,
  createClock,
  createLogger,
  loadConfig,
  parseKeywords,
} from '@trendradar/core';
import type { AppConfig, KeywordsConfig, NewsItem } from '@trendradar/core';
import type { Logger } from 'pino';

export function getConfigDir(configDir?: string): string {
  return configDir ?? resolve(process.cwd(), 'config');
}

export function getConfig(configDir?: string): AppConfig {
  return loadConfig(getConfigDir(configDir));
}

export function createAppLogger(config: AppConfig): Logger {
  return createLogger(config.app.logLevel);
}

/** Timezone-aware clock from `app.timezone`. Single construction point for the CLI. */
export function getClock(config: AppConfig): Clock {
  return createClock(config.app.timezone);
}

export function loadKeywords(configDir: string): KeywordsConfig {
  const keywordsPath = resolve(configDir, 'keywords.txt');
  const text = existsSync(keywordsPath) ? readFileSync(keywordsPath, 'utf-8') : '';
  return parseKeywords(text);
}

export async function runAIAnalysis(
  config: AppConfig,
  newsItems: NewsItem[],
  logger: Logger,
): Promise<string | undefined> {
  if (!config.ai.analysis.enabled || !config.ai.apiKey) return undefined;

  logger.info('Running AI analysis...');
  try {
    const aiProvider = new AIProvider(config.ai, logger);
    const result = await aiProvider.analyze([...newsItems], {
      language: config.ai.analysis.language,
      mode: config.ai.analysis.mode,
      maxNews: config.ai.analysis.maxNews,
    });
    logger.info(
      { model: result.model, tokens: result.tokensUsed },
      'AI analysis complete',
    );
    return result.content;
  } catch (err) {
    logger.error({ error: String(err) }, 'AI analysis failed, continuing without it');
    return undefined;
  }
}
