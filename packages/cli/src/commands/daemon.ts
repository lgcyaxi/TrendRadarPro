import { generateAiInsightSnapshot, resolveScheduledAiInsight } from '@trendradar/core';
import type { Command } from 'commander';
import { createDaemonStats, startHealthServer } from '../daemon-health.js';
import type { RuntimeDeps } from '../runtime.js';
import { buildDeps, initPlugins, runCrawl, runPush, runReport } from '../runtime.js';
import { resolveActions } from '../scheduler.js';

async function runScheduledInsight(deps: RuntimeDeps): Promise<void> {
  if (!deps.config.ai.analysis.enabled || !deps.config.ai.apiKey) {
    deps.logger.debug('Scheduled AI insight skipped: analysis is disabled');
    return;
  }

  const decision = resolveScheduledAiInsight(deps.storage, deps.config, deps.clock.today(), 'day');
  if (!decision.shouldGenerate) {
    deps.logger.debug(
      { period: 'day', endDate: decision.endDate },
      'Scheduled AI insight skipped: target already has a snapshot',
    );
    return;
  }

  const snapshot = await generateAiInsightSnapshot(deps.storage, deps.config, {
    period: 'day',
    endDate: decision.endDate,
  });
  deps.logger.info(
    { period: snapshot.period, endDate: snapshot.endDate, model: snapshot.model },
    'Scheduled AI insight generated',
  );
}

export function registerDaemonCommand(program: Command): void {
  program
    .command('daemon')
    .description('Run in continuous mode with scheduler')
    .option('-c, --config <dir>', 'Config directory')
    .option('--interval <minutes>', 'Check interval in minutes', '30')
    .option(
      '--health-port <port>',
      'Port for the health/status HTTP endpoint (0 to disable)',
      '3001',
    )
    .action(
      async (opts: {
        config?: string;
        interval: string;
        healthPort: string;
      }) => {
        // One dependency bundle (and one DB connection) for the whole daemon lifetime,
        // reused across cycles instead of re-opening the DB every interval.
        const deps = buildDeps(opts.config);
        await initPlugins(deps);
        const { config, clock, logger } = deps;
        const intervalMin = Number.parseInt(opts.interval, 10);
        if (!Number.isFinite(intervalMin) || intervalMin <= 0) {
          // Without this, setInterval(fn, NaN) coerces to 0 → a tight busy-loop.
          throw new Error(
            `Invalid --interval "${opts.interval}": expected a positive number of minutes`,
          );
        }
        const intervalMs = intervalMin * 60 * 1000;
        const healthPort = Number.parseInt(opts.healthPort, 10);
        if (!Number.isFinite(healthPort) || healthPort < 0) {
          throw new Error(`Invalid --health-port "${opts.healthPort}": expected >= 0 (0 disables)`);
        }

        // Whether the timeline drives scheduling at all is a CONFIG-level fact (does any
        // preset define periods?), not a day-filtered snapshot. Snapshotting active
        // periods at startup would bake in the boot day: start on a day no preset covers
        // and the daemon would fall back to "collect every interval" forever — even after
        // the day rolls over. resolveActions() is already day-aware, so let it decide each
        // cycle and only gate on whether any timeline exists.
        const hasTimeline = Object.values(config.timeline.presets).some(
          (preset) => preset.periods.length > 0,
        );
        if (!hasTimeline) {
          logger.warn('No timeline presets configured. Using default: collect every interval');
        }

        logger.info({ intervalMinutes: opts.interval }, 'Daemon started');

        const stats = createDaemonStats(intervalMs);
        let stopHealth: (() => void) | null = null;
        if (healthPort > 0) {
          stopHealth = startHealthServer(stats, healthPort, logger);
        }

        const executeAction = async (action: string) => {
          if (action === 'collect') await runCrawl(deps);
          else if (action === 'analyze') await runReport(deps, { push: true });
          else if (action === 'push') await runPush(deps);
          else if (action === 'insight') await runScheduledInsight(deps);
        };

        let cycleRunning = false;

        const runCycle = async () => {
          if (cycleRunning) {
            logger.warn('Previous cycle still running — skipping this interval');
            return;
          }

          const actions = hasTimeline ? resolveActions(config.timeline, clock) : ['collect'];
          if (actions.length === 0) {
            logger.debug('No actions scheduled for current time');
            stats.nextCycleAt = new Date(Date.now() + intervalMs);
            return;
          }

          cycleRunning = true;
          stats.cycleStatus = 'running';
          stats.totalCycles += 1;

          logger.info({ actions }, 'Running scheduled actions');

          try {
            for (const action of actions) {
              if (action === 'push' && actions.includes('analyze')) continue;
              await executeAction(action);
            }
            stats.lastCycleAt = new Date();
          } catch (err) {
            logger.error({ error: String(err) }, 'Cycle action failed');
            stats.failedCycles += 1;
          } finally {
            cycleRunning = false;
            stats.cycleStatus = 'idle';
            stats.nextCycleAt = new Date(Date.now() + intervalMs);
          }
        };

        stats.nextCycleAt = new Date();
        await runCycle();
        stats.nextCycleAt = new Date(Date.now() + intervalMs);

        const timer = setInterval(() => {
          stats.nextCycleAt = new Date(Date.now() + intervalMs);
          runCycle().catch((err) => logger.error({ error: String(err) }, 'Daemon cycle error'));
        }, intervalMs);

        let shuttingDown = false;
        const shutdown = async () => {
          if (shuttingDown) return; // idempotent (SIGINT + SIGTERM)
          shuttingDown = true;
          logger.info('Daemon shutting down...');
          clearInterval(timer);
          // Let an in-flight cycle finish so we don't interrupt a DB write / partial push.
          const deadline = Date.now() + 30_000;
          while (cycleRunning && Date.now() < deadline) {
            await new Promise((r) => setTimeout(r, 200));
          }
          stopHealth?.();
          deps.storage.close();
          await deps.pluginRegistry.shutdownAll();
          await new Promise((r) => setTimeout(r, 100)); // allow logs to flush
          process.exit(0);
        };
        process.on('SIGINT', () => void shutdown());
        process.on('SIGTERM', () => void shutdown());
      },
    );
}
