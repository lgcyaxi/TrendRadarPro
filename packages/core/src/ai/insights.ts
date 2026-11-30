import type { AppConfig } from '../config/types.js';
import type { TrendPeriod } from '../domain/entities.js';
import type { StorageManager } from '../storage/manager.js';
import { AIProvider } from './provider.js';

export interface InsightGenerationOptions {
  period?: TrendPeriod;
  endDate?: string;
  provider?: InstanceType<typeof AIProvider>;
  generatedAt?: string;
}

export interface ScheduledInsightDecision {
  shouldGenerate: boolean;
  endDate: string;
  existing: ReturnType<StorageManager['getLatestAiInsight']>;
}

export function resolveScheduledAiInsight(
  storage: StorageManager,
  config: AppConfig,
  requestedEndDate: string,
  period: TrendPeriod = 'day',
): ScheduledInsightDecision {
  const summary = storage.getTrendSummary(period, requestedEndDate);
  const existing =
    config.ai.analysis?.scheduleCadence === 'every_cycle'
      ? null
      : storage.getLatestAiInsight(period, summary.endDate);
  return {
    shouldGenerate: !existing,
    endDate: summary.endDate,
    existing,
  };
}

export async function generateAiInsightSnapshot(
  storage: StorageManager,
  config: AppConfig,
  options: InsightGenerationOptions = {},
) {
  if (!config.ai.analysis?.enabled || !config.ai.apiKey) {
    throw new Error('AI analysis is disabled or missing an API key.');
  }

  const period = options.period ?? 'day';
  if (!['day', 'week', 'month'].includes(period)) {
    throw new Error('period must be day, week, or month.');
  }
  const endDate = options.endDate;
  if (endDate && !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
    throw new Error('end must be YYYY-MM-DD.');
  }

  const summary = storage.getTrendSummary(period, endDate);
  const bodyByTitle = new Map(
    storage
      .getArticleBodies(summary.endDate)
      .map((article) => [article.title, article.contentText.slice(0, 2000)]),
  );
  const provider = options.provider ?? new AIProvider(config.ai);
  const result = await provider.analyze(
    summary.topNews.map((item) => ({
      title: item.title,
      url: item.url,
      bodyText: bodyByTitle.get(item.title),
      sourceId: item.platformId,
      sourceName: item.platformName,
      sourceType: 'hotlist' as const,
      rank: item.bestRank,
      crawlTime: item.lastDate,
      firstCrawlTime: item.firstDate,
      lastCrawlTime: item.lastDate,
      crawlCount: item.appearances,
      matchedKeywords: [],
      isNew: false,
      ranks: [item.bestRank],
      rankTimeline: [],
    })),
    {
      language: config.ai.analysis.language,
      mode: config.ai.analysis.mode,
      maxNews: Math.min(config.ai.analysis.maxNews, summary.topNews.length),
    },
  );

  return storage.saveAiInsight({
    period,
    startDate: summary.startDate,
    endDate: summary.endDate,
    content: result.content,
    model: result.model,
    tokensUsed: result.tokensUsed,
    generatedAt: options.generatedAt ?? new Date().toISOString(),
  });
}
