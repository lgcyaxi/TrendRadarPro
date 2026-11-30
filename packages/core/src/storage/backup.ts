import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import Database from 'better-sqlite3';

export async function snapshotDatabase(path: string): Promise<Buffer> {
  const dir = mkdtempSync(join(tmpdir(), 'trendradar-backup-'));
  try {
    const db = new Database(path, { readonly: true, fileMustExist: true });
    try {
      await db.backup(join(dir, 'snapshot.db'));
    } finally {
      db.close();
    }
    return readFileSync(join(dir, 'snapshot.db'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export function restoreDatabase(path: string, data: Buffer, force: boolean): void {
  mkdirSync(dirname(path), { recursive: true });
  if (existsSync(path) && !force)
    throw new Error('Local database already exists; use --force to overwrite');
  if (existsSync(`${path}-wal`) || existsSync(`${path}-shm`)) {
    throw new Error('Database WAL files exist; stop all database users before restoring');
  }
  const dir = mkdtempSync(join(dirname(path), '.trendradar-restore-'));
  const temp = join(dir, 'snapshot.db');
  try {
    writeFileSync(temp, data);
    const db = new Database(temp, { readonly: true, fileMustExist: true });
    try {
      if (db.pragma('integrity_check', { simple: true }) !== 'ok') {
        throw new Error('Restored database failed integrity_check');
      }
    } finally {
      db.close();
    }
    renameSync(temp, path);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
