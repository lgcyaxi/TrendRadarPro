import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { expect, it } from 'vitest';

it('masks secrets and requires opt-in to apply configuration and keywords', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'trendradar-config-mcp-'));
  const file = join(dir, 'config.yaml');
  writeFileSync(file, 'app:\n  timezone: UTC\nai:\n  api_key: fixture-secret\n');
  writeFileSync(join(dir, 'keywords.txt'), '[WORD_GROUPS]\nold\n');
  const connect = async (write: boolean) => {
    const client = new Client({ name: 'fixture', version: '1' });
    await client.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: [resolve('dist/index.js'), dir],
        cwd: dir,
        env: {
          PATH: process.env.PATH ?? '',
          TRENDRADAR_DATA_DIR: dir,
          TRENDRADAR_MCP_CONFIG_WRITE: write ? '1' : '0',
        },
      }),
    );
    return client;
  };
  const call = async (client: Client, name: string, args: Record<string, unknown>) =>
    client.callTool({ name, arguments: args });
  let client: Client | undefined;
  try {
    client = await connect(false);
    const read = JSON.stringify(await call(client, 'get_config', { section: 'ai' }));
    expect(read).toContain('***');
    expect(read).not.toContain('fixture-secret');
    const original = readFileSync(file, 'utf8');
    expect(
      (
        await call(client, 'validate_config_change', {
          section: 'app',
          values: { timezone: 'Asia/Shanghai' },
        })
      ).isError,
    ).not.toBe(true);
    expect(readFileSync(file, 'utf8')).toBe(original);
    expect(
      (
        await call(client, 'apply_config_change', {
          section: 'app',
          values: { timezone: 'Asia/Shanghai' },
        })
      ).isError,
    ).toBe(true);
    expect((await call(client, 'apply_keywords', { text: '[WORD_GROUPS]\nnew\n' })).isError).toBe(
      true,
    );
    await client.close();
    client = await connect(true);
    expect(
      (
        await call(client, 'apply_config_change', {
          section: 'ai',
          values: { apiKey: 'forbidden' },
        })
      ).isError,
    ).toBe(true);
    expect(
      (
        await call(client, 'apply_config_change', {
          section: 'app',
          values: { timezone: 'Asia/Shanghai' },
        })
      ).isError,
    ).not.toBe(true);
    expect(readFileSync(file, 'utf8')).toContain('Asia/Shanghai');
    expect(
      (await call(client, 'apply_keywords', { text: '[WORD_GROUPS]\nnew\n' })).isError,
    ).not.toBe(true);
    expect(readFileSync(join(dir, 'keywords.txt'), 'utf8')).toContain('new');
  } finally {
    await client?.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
