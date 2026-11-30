import { createHash } from 'node:crypto';
import { Dispatcher, type INotificationPlugin, computeBreakout } from '@trendradar/core';
import type { RuntimeDeps } from './runtime.js';

export async function sendBreakoutAlert(deps: RuntimeDeps): Promise<void> {
  const { config, storage, clock, pluginRegistry, logger } = deps;
  const options = config.notification.breakout;
  if (!config.notification.enabled || !options?.enabled) return;
  const date = clock.today();
  const signals = computeBreakout(storage.loadNewsByDate(date), 100)
    .climbers.filter((item) => item.change >= options.minGain && item.latestRank <= options.maxRank)
    .slice(0, options.maxItems);
  if (!signals.length) return;
  const dispatcher = new Dispatcher(config.notification, {
    logger,
    externalChannels: pluginRegistry.getByType<INotificationPlugin>('notification'),
  });
  const key = createHash('sha256')
    .update(JSON.stringify([date, signals]))
    .digest('hex');
  const content = signals
    .map(
      (s) =>
        `↑${s.change} #${s.previousRank} → #${s.latestRank} · ${s.platform}\n${s.title}\n${s.url}\n${s.previousTime} → ${s.latestTime}`,
    )
    .join('\n\n');
  for (const channel of dispatcher.getChannels()) {
    if (storage.hasAlertReceipt(key, channel.name) || !channel.validateConfig().valid) continue;
    try {
      // Separate, bounded message precedes the ordinary report. No claim of
      // provider delivery priority or investment value is inferred from rank.
      if (await channel.send(`↑ 热点快速上升 ${date}`, content))
        storage.saveAlertReceipt(key, channel.name, date);
    } catch {
      logger.warn({ channel: channel.name }, 'Breakout alert failed; will retry next cycle');
    }
  }
}
