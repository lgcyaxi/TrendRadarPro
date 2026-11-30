import pino from 'pino';
import type { LogLevel } from '../domain/enums.js';

export function createLogger(level: LogLevel = 'info') {
  return pino({
    level,
    transport: {
      target: 'pino/file',
      options: { destination: 1 },
    },
  });
}
