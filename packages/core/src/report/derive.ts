import type { RankedTitle, ReportSection } from '../domain/entities.js';

/**
 * Derived display values for a report item — the single source of truth for the
 * presentation logic that used to live ONLY in the report's client-side JS
 * (shell.html). Extracting it here lets every renderer (HTML, Markdown, TXT,
 * email) and the dashboard compute identical badges/arrows without re-deriving.
 * Pure and unit-testable.
 */

export type RankTier = 'top1' | 'top2' | 'top3' | null;
export type Trend = 'up' | 'down' | 'stable' | null;

/** Best (lowest-number) rank the item ever held, or null if it has no ranks (e.g. RSS). */
export function bestRank(item: RankedTitle): number | null {
  return item.ranks.length > 0 ? Math.min(...item.ranks) : null;
}

/** Medal tier for the best rank (1/2/3), else null. */
export function rankTier(item: RankedTitle): RankTier {
  switch (bestRank(item)) {
    case 1:
      return 'top1';
    case 2:
      return 'top2';
    case 3:
      return 'top3';
    default:
      return null;
  }
}

/** Direction over the item's lifetime: a *lower* rank number later = trending up. */
export function trend(item: RankedTitle): Trend {
  const { ranks } = item;
  if (ranks.length < 2) return null;
  const first = ranks[0];
  const last = ranks[ranks.length - 1];
  if (first === undefined || last === undefined) return null;
  if (last < first) return 'up';
  if (last > first) return 'down';
  return 'stable';
}

const TREND_ARROWS: Record<'up' | 'down' | 'stable', string> = {
  up: '↑',
  down: '↓',
  stable: '↔',
};

export function trendArrow(item: RankedTitle): string {
  const t = trend(item);
  return t ? TREND_ARROWS[t] : '';
}

/** "HOT" when the item reached top 3. */
export function isHot(item: RankedTitle): boolean {
  const r = bestRank(item);
  return r !== null && r <= 3;
}

export interface ItemDisplay {
  bestRank: number | null;
  rankTier: RankTier;
  trend: Trend;
  trendArrow: string;
  isHot: boolean;
  isNew: boolean;
}

/** All derived display fields for one item, in a single call. */
export function deriveItemDisplay(item: RankedTitle): ItemDisplay {
  return {
    bestRank: bestRank(item),
    rankTier: rankTier(item),
    trend: trend(item),
    trendArrow: trendArrow(item),
    isHot: isHot(item),
    isNew: item.isNew,
  };
}

/** Total item count across a section's groups. */
export function sectionItemCount(section: ReportSection): number {
  return section.groups.reduce((sum, group) => sum + group.items.length, 0);
}
