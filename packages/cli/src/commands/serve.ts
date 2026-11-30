import { StorageManager, createWebServer } from '@trendradar/core';
import type { Command } from 'commander';
import { getConfig, getConfigDir } from '../shared.js';

export function registerServeCommand(program: Command): void {
  program
    .command('serve')
    .description('Start the web dashboard')
    .option('-p, --port <port>', 'Port to listen on', '3000')
    .option('-c, --config <dir>', 'Config directory')
    .action((opts: { port: string; config?: string }) => {
      const configDir = getConfigDir(opts.config);
      const config = getConfig(configDir);

      const port = Number.parseInt(opts.port, 10);
      if (!Number.isFinite(port) || port <= 0 || port > 65535) {
        throw new Error(`Invalid --port "${opts.port}": expected 1-65535`);
      }

      const host = process.env.TRENDRADAR_WEB_HOST ?? '127.0.0.1';
      const token = process.env.TRENDRADAR_API_TOKEN;
      const consoleMode = process.env.TRENDRADAR_CONSOLE_MODE === 'admin' ? 'admin' : 'review';
      const allowConfigWrite =
        consoleMode === 'admin' && process.env.TRENDRADAR_ALLOW_CONFIG_WRITE === 'true';
      const allowDbWrite =
        consoleMode === 'admin' && process.env.TRENDRADAR_ALLOW_DB_WRITE === 'true';

      const isLoopback = host === '127.0.0.1' || host === 'localhost' || host === '::1';
      if (!isLoopback && !token) {
        throw new Error(
          `Refusing to bind ${host} without a token. Set TRENDRADAR_API_TOKEN, or bind 127.0.0.1 (default).`,
        );
      }

      const storage = new StorageManager(config.storage.local.dataDir);
      const server = createWebServer(storage, config, {
        port,
        configDir,
        host,
        token,
        allowConfigWrite,
        allowDbWrite,
        consoleMode,
      });
      const handle = server.start();

      let shuttingDown = false;
      const shutdown = () => {
        if (shuttingDown) return;
        shuttingDown = true;
        handle.close(() => {
          storage.close();
          process.exit(0);
        });
      };
      process.on('SIGINT', shutdown);
      process.on('SIGTERM', shutdown);
    });
}
