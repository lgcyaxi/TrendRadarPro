import type { ReportSection } from '../../domain/entities.js';
import { sanitizeRichText } from '../../security/sanitize-html.js';

export function buildAIAnalysisSection(analysis: string | undefined): ReportSection | null {
  if (!analysis) return null;

  return {
    region: 'ai_analysis',
    title: 'AI 分析',
    emoji: '\uD83E\uDD16',
    groups: [
      {
        name: '分析报告',
        items: [
          {
            // LLM output is untrusted (prompted from attacker-influenced titles);
            // sanitize to safe HTML before it reaches data.json / innerHTML.
            title: sanitizeRichText(analysis),
            sourceName: 'AI',
            sourceId: 'ai',
            url: '',
            count: 0,
            ranks: [],
            firstTime: '',
            lastTime: '',
            timeDisplay: '',
            isNew: false,
            rankTimeline: [],
            weight: 0,
            rankScore: 0,
            frequencyScore: 0,
            hotnessScore: 0,
          },
        ],
      },
    ],
  };
}
