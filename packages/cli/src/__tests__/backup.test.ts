import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { type Server, createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { StorageManager } from '@trendradar/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { pullBackup, pushBackup } from '../commands/backup.js';

describe('WebDAV backups', () => {
  let server: Server;
  let root: string;
  let folder: boolean;
  let files: Map<string, Buffer>;

  beforeEach(async () => {
    root = mkdtempSync(join(tmpdir(), 'webdav-test-'));
    folder = false;
    files = new Map();
    server = createServer(async (req, res) => {
      if (req.headers.authorization !== `Basic ${Buffer.from('user:secret').toString('base64')}`) {
        res.writeHead(401).end();
        return;
      }
      const name = decodeURIComponent((req.url ?? '').split('/').pop() ?? '');
      if (req.method === 'MKCOL') {
        folder = true;
        res.writeHead(201).end();
      } else if (req.method === 'PROPFIND') {
        if (!folder) res.writeHead(404).end();
        else
          res
            .writeHead(207)
            .end([...files.keys()].map((key) => `<href>/backups/${key}</href>`).join(''));
      } else if (req.method === 'PUT') {
        const chunks: Buffer[] = [];
        for await (const chunk of req) chunks.push(Buffer.from(chunk));
        files.set(name, Buffer.concat(chunks));
        res.writeHead(201).end();
      } else if (req.method === 'GET') {
        const data = files.get(name);
        if (data) res.writeHead(200).end(data);
        else res.writeHead(404).end();
      } else if (req.method === 'DELETE') {
        files.delete(name);
        res.writeHead(204).end();
      } else res.writeHead(405).end();
    });
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('No server address');
    process.env.TRENDRADAR_WEBDAV_URL = `http://127.0.0.1:${address.port}/backups/`;
    process.env.TRENDRADAR_WEBDAV_USERNAME = 'user';
    process.env.TRENDRADAR_WEBDAV_PASSWORD = 'secret';
    process.env.TRENDRADAR_WEBDAV_RETENTION = '1';
  });

  afterEach(async () => {
    await new Promise<void>((done, reject) => server.close((err) => (err ? reject(err) : done())));
    rmSync(root, { recursive: true, force: true });
    for (const key of ['URL', 'USERNAME', 'PASSWORD', 'RETENTION'])
      delete process.env[`TRENDRADAR_WEBDAV_${key}`];
  });

  it('creates the folder, retains newest snapshot, and restores a valid database', async () => {
    const source = join(root, 'source');
    const storage = new StorageManager(source);
    storage.close();
    await pushBackup(source);
    expect(folder).toBe(true);
    expect(files.has('latest.db')).toBe(true);
    expect(files.size).toBe(2);
    files.set('trendradar-2000-01-01T00-00-00-000Z.db', Buffer.from('old'));
    await pushBackup(source);
    expect(files.has('trendradar-2000-01-01T00-00-00-000Z.db')).toBe(false);
    expect(files.size).toBe(2);
    const target = join(root, 'target');
    await pullBackup(target, false, false);
    await expect(pullBackup(target, false, false)).rejects.toThrow('already exists');
    await pullBackup(target, true, false);
    const restored = new StorageManager(target, { readonly: true });
    expect(restored.getStorageInfo().totalItems).toBe(0);
    restored.close();
  });

  it('handles missing remote and reports authentication failure without secrets', async () => {
    await pullBackup(join(root, 'target'), false, true);
    await expect(pullBackup(join(root, 'target'), false, false)).rejects.toThrow('404');
    const cli = resolve('dist/index.js');
    const result = await new Promise<{ code: number | null; output: string }>((done) => {
      const child = spawn(process.execPath, [cli, 'backup', 'pull'], {
        cwd: root,
        env: { ...process.env, TRENDRADAR_WEBDAV_PASSWORD: 'wrong-secret' },
      });
      let output = '';
      child.stderr.on('data', (chunk) => {
        output += chunk;
      });
      child.stdout.on('data', (chunk) => {
        output += chunk;
      });
      child.on('close', (code) => done({ code, output }));
    });
    expect(result.code).not.toBe(0);
    expect(result.output).toContain('401');
    expect(result.output).not.toContain('wrong-secret');
  });
});
