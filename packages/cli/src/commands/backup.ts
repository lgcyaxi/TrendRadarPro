import { join } from 'node:path';
import { restoreDatabase, snapshotDatabase } from '@trendradar/core';
import type { Command } from 'commander';
import { getConfig } from '../shared.js';

class WebDav {
  private base: URL;
  private authorization: string;

  constructor() {
    const {
      TRENDRADAR_WEBDAV_URL: url,
      TRENDRADAR_WEBDAV_USERNAME: username,
      TRENDRADAR_WEBDAV_PASSWORD: password,
    } = process.env;
    if (!url || !username || !password)
      throw new Error('WebDAV URL, username and password environment variables are required');
    try {
      this.base = new URL(url);
    } catch {
      throw new Error('Invalid WebDAV URL');
    }
    if (!['http:', 'https:'].includes(this.base.protocol))
      throw new Error('WebDAV URL must use HTTP or HTTPS');
    this.base.username = '';
    this.base.password = '';
    this.base.search = '';
    this.base.hash = '';
    if (!this.base.pathname.endsWith('/')) this.base.pathname += '/';
    this.authorization = `Basic ${Buffer.from(`${username}:${password}`).toString('base64')}`;
  }

  async request(
    method: string,
    name = '',
    body?: Buffer | string,
    headers: Record<string, string> = {},
  ): Promise<Response> {
    let response: Response;
    try {
      response = await fetch(new URL(name, this.base), {
        method,
        headers: { Authorization: this.authorization, ...headers },
        body,
        redirect: 'error',
      });
    } catch {
      throw new Error(`WebDAV ${method} failed: network error`);
    }
    return response;
  }

  check(response: Response, method: string): void {
    if (!response.ok) {
      const descriptions: Record<number, string> = {
        401: 'unauthorized',
        403: 'forbidden',
        404: 'not found',
        507: 'insufficient storage',
      };
      throw new Error(
        `WebDAV ${method} failed: ${response.status} ${descriptions[response.status] ?? 'HTTP error'}`,
      );
    }
  }
}

export async function pushBackup(dataDir: string): Promise<void> {
  const retention = Number(process.env.TRENDRADAR_WEBDAV_RETENTION ?? '7');
  if (!Number.isSafeInteger(retention) || retention < 1)
    throw new Error('WebDAV retention must be a positive integer');
  const dav = new WebDav();
  const data = await snapshotDatabase(join(dataDir, 'trendradar.db'));
  let response = await dav.request('PROPFIND', '', undefined, { Depth: '1' });
  if (response.status === 404) {
    const created = await dav.request('MKCOL');
    dav.check(created, 'MKCOL');
    response = await dav.request('PROPFIND', '', undefined, { Depth: '1' });
  }
  dav.check(response, 'PROPFIND');
  const listing = await response.text();
  const dated = `trendradar-${new Date().toISOString().replace(/[:.]/g, '-')}.db`;
  for (const name of [dated, 'latest.db']) {
    const upload = await dav.request('PUT', name, data, {
      'Content-Type': 'application/octet-stream',
    });
    dav.check(upload, 'PUT');
  }
  const names = new Set(
    [...listing.matchAll(/trendradar-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z\.db/g)].map(
      (match) => match[0],
    ),
  );
  names.add(dated);
  for (const name of [...names].sort().reverse().slice(retention)) {
    const deleted = await dav.request('DELETE', name);
    dav.check(deleted, 'DELETE');
  }
}

export async function pullBackup(
  dataDir: string,
  force: boolean,
  allowMissing: boolean,
): Promise<void> {
  const dav = new WebDav();
  const response = await dav.request('GET', 'latest.db');
  if (response.status === 404 && allowMissing) {
    console.log('No remote backup found');
    return;
  }
  dav.check(response, 'GET');
  restoreDatabase(join(dataDir, 'trendradar.db'), Buffer.from(await response.arrayBuffer()), force);
}

export function registerBackupCommand(program: Command): void {
  const backup = program.command('backup').description('Back up history over WebDAV');
  backup
    .command('push')
    .option('-c, --config <dir>', 'Config directory')
    .action(async (opts: { config?: string }) => {
      await pushBackup(getConfig(opts.config).storage.local.dataDir);
      console.log('Backup uploaded');
    });
  backup
    .command('pull')
    .option('-c, --config <dir>', 'Config directory')
    .option('--force', 'Overwrite local database')
    .option('--allow-missing', 'Succeed if no remote backup exists')
    .action(async (opts: { config?: string; force?: boolean; allowMissing?: boolean }) => {
      await pullBackup(
        getConfig(opts.config).storage.local.dataDir,
        !!opts.force,
        !!opts.allowMissing,
      );
      console.log('Backup pull complete');
    });
}
