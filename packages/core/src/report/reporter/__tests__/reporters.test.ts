import { describe, expect, it } from 'vitest';
import type { RankedTitle, ReportData } from '../../../domain/entities.js';
import { jsonReporter } from '../json.js';
import { markdownReporter } from '../markdown.js';
import { textReporter } from '../text.js';

function item(overrides: Partial<RankedTitle> = {}): RankedTitle {
  return {
    title: 'Some headline',
    sourceName: '微博',
    sourceId: 'weibo',
    url: 'https://example.com/a',
    count: 1,
    ranks: [1],
    firstTime: '08:00',
    lastTime: '08:00',
    timeDisplay: '08:00',
    isNew: true,
    rankTimeline: [],
    weight: 0,
    rankScore: 0,
    frequencyScore: 0,
    hotnessScore: 0,
    ...overrides,
  };
}

const data: ReportData = {
  date: '2026-06-09',
  crawlTime: '08:00',
  mode: 'daily',
  modeLabel: '每日报告',
  displayMode: 'keyword',
  stats: { totalPlatforms: 2, totalItems: 3, totalKeywords: 1, newItems: 1, crawlTime: '08:00' },
  sections: [
    {
      region: 'hotlist',
      title: '热榜',
      emoji: '🔥',
      groups: [{ name: 'AI', items: [item()] }],
    },
  ],
  aiAnalysis: 'Trend: **up**. <script>alert(1)</script>',
};

describe('markdownReporter', () => {
  it('renders a linked, badged item and an H1', () => {
    const md = markdownReporter.render(data);
    expect(md).toContain('# TrendRadar 每日报告 — 2026-06-09');
    expect(md).toContain('[Some headline](https://example.com/a)');
    expect(md).toContain('`NEW`');
    expect(md).toContain('`HOT`'); // rank 1 → HOT
  });
  it('neutralizes inline HTML in AI text', () => {
    const md = markdownReporter.render(data);
    expect(md).not.toContain('<script>');
    expect(md).toContain('&lt;script&gt;');
    expect(md).toContain('**up**'); // markdown emphasis preserved
  });
  it('blocks javascript: links', () => {
    const md = markdownReporter.render({
      ...data,
      sections: [
        { region: 'hotlist', title: 'x', emoji: '', groups: [{ name: 'g', items: [item({ url: 'javascript:alert(1)' })] }] },
      ],
    });
    expect(md).not.toContain('javascript:alert(1)');
  });
  it('escapes link-breaking chars in the URL so a crawled URL cannot inject a spoofed link', () => {
    const md = markdownReporter.render({
      ...data,
      sections: [
        {
          region: 'hotlist',
          title: 'x',
          emoji: '',
          groups: [
            {
              name: 'g',
              items: [item({ url: 'https://example.com/a)[EVIL](https://evil.example)' })],
            },
          ],
        },
      ],
    });
    expect(md).not.toContain('[EVIL](https://evil.example)'); // the spoofed link is neutralized
    expect(md).toContain('%29'); // the breaking ) was percent-encoded
  });
});

describe('textReporter', () => {
  it('renders plain text without markdown markers', () => {
    const txt = textReporter.render(data);
    expect(txt).toContain('TrendRadar 每日报告 — 2026-06-09');
    expect(txt).toContain('Some headline (微博)');
    expect(txt).not.toContain('**'); // emphasis stripped from AI text
    expect(txt).toContain('Trend: up.');
  });
});

describe('jsonReporter', () => {
  it('round-trips ReportData', () => {
    expect(JSON.parse(jsonReporter.render(data)).date).toBe('2026-06-09');
  });
});
