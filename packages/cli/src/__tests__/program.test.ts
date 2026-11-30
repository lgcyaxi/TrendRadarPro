import { describe, expect, it } from 'vitest';
import { buildProgram } from '../program.js';

describe('buildProgram', () => {
  it('registers the expected top-level commands', () => {
    const program = buildProgram();
    const commandNames = program.commands.map((command) => command.name());

    expect(commandNames).toEqual([
      'backup',
      'config',
      'crawl',
      'report',
      'push',
      'analyze',
      'start',
      'db',
      'daemon',
      'serve',
    ]);
  });
});
