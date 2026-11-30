import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { Logger } from 'pino';

export interface DaemonStats {
  startedAt: Date;
  lastCycleAt: Date | null;
  nextCycleAt: Date | null;
  cycleStatus: 'idle' | 'running';
  totalCycles: number;
  failedCycles: number;
  intervalMs: number;
}

export function createDaemonStats(intervalMs: number): DaemonStats {
  return {
    startedAt: new Date(),
    lastCycleAt: null,
    nextCycleAt: null,
    cycleStatus: 'idle',
    totalCycles: 0,
    failedCycles: 0,
    intervalMs,
  };
}

function buildResponse(stats: DaemonStats) {
  const now = Date.now();
  return {
    status: 'ok',
    uptime_seconds: Math.floor((now - stats.startedAt.getTime()) / 1000),
    cycle_status: stats.cycleStatus,
    last_cycle_at: stats.lastCycleAt?.toISOString() ?? null,
    next_cycle_at: stats.nextCycleAt?.toISOString() ?? null,
    stats: {
      total_cycles: stats.totalCycles,
      failed_cycles: stats.failedCycles,
      interval_minutes: stats.intervalMs / 60_000,
    },
  };
}

function handleRequest(req: IncomingMessage, res: ServerResponse, stats: DaemonStats): void {
  if (req.method !== 'GET' || (req.url !== '/' && req.url !== '/health')) {
    res.writeHead(404);
    res.end('Not Found');
    return;
  }
  const body = JSON.stringify(buildResponse(stats));
  res.writeHead(200, { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) });
  res.end(body);
}

/**
 * Start a lightweight HTTP health server on the given port.
 * Returns a stop function to close the server gracefully.
 */
export function startHealthServer(
  stats: DaemonStats,
  port: number,
  logger: Logger,
): () => void {
  const server = createServer((req, res) => handleRequest(req, res, stats));

  // Loopback only — the health endpoint exposes operational status and needs no
  // network exposure. Use a reverse proxy if remote health checks are required.
  const host = process.env.TRENDRADAR_HEALTH_HOST ?? '127.0.0.1';
  server.listen(port, host, () => {
    logger.info({ port, host }, 'Health endpoint listening');
  });

  server.on('error', (err) => {
    logger.warn({ error: String(err) }, 'Health server error');
  });

  return () => {
    server.close();
  };
}
