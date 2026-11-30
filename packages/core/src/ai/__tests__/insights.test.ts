import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { AppConfig } from '../../config/types.js';
import { StorageManager } from '../../storage/manager.js';
import { resolveScheduledAiInsight } from '../insights.js';

let dir: string;
let storage: StorageManager;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'tr-insights-'));
  storage = new StorageManager(dir);
});

afterEach(() => {
  storage.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('resolveScheduledAiInsight', () => {
  it('reuses the target-day snapshot under once_daily cadence', () => {
    storage.saveAiInsight({
      period: 'day',
      startDate: '2026-08-24',
      endDate: '2026-08-24',
      content: 'Existing overview',
      model: 'mock-model',
      tokensUsed: 12,
      generatedAt: '2026-08-24T08:30:00Z',
    });
    const config = { ai: { analysis: { scheduleCadence: 'once_daily' } } } as unknown as AppConfig;

    const decision = resolveScheduledAiInsight(storage, config, '2026-08-24', 'day');
    expect(decision.shouldGenerate).toBe(false);
    expect(decision.endDate).toBe('2026-08-24');
    expect(decision.existing?.content).toBe('Existing overview');
  });

  it('regenerates on every cycle when explicitly configured', () => {
    storage.saveAiInsight({
      period: 'day',
      startDate: '2026-08-24',
      endDate: '2026-08-24',
      content: 'Existing overview',
      model: 'mock-model',
      tokensUsed: 12,
      generatedAt: '2026-08-24T08:30:00Z',
    });
    const config = { ai: { analysis: { scheduleCadence: 'every_cycle' } } } as unknown as AppConfig;

    expect(resolveScheduledAiInsight(storage, config, '2026-08-24', 'day')).toMatchObject({
      shouldGenerate: true,
      endDate: '2026-08-24',
      existing: null,
    });
  });
});
