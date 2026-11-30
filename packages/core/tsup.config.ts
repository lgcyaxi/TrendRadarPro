import {
  copyFileSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { build, defineConfig } from 'tsup';

// fs.cpSync fails with EACCES on some bind-mounted filesystems (Docker
// Desktop virtiofs on macOS): it creates a 0-byte write-only file and then
// refuses to stat it. Copy the report templates with plain read/write calls
// instead, which works identically on every supported filesystem.
function copyDir(src: string, dest: string): void {
  mkdirSync(dest, { recursive: true });
  for (const entry of readdirSync(src)) {
    const from = join(src, entry);
    const to = join(dest, entry);
    if (statSync(from).isDirectory()) copyDir(from, to);
    else writeFileSync(to, readFileSync(from));
  }
}

// Two build targets with different platforms:
//  1) the node library (bundled ESM) — the default config below;
//  2) the dashboard's browser client (src/web/client, DOM lib) → a single iife
//     script inlined by getDashboardHtml().
// The client is built in onSuccess (after the node build's `clean` wiped dist and
// wrote index.js) so the clean can never race the client output.
export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm'],
  // tsconfig's composite:true serves the editor and project references, but
  // tsup's DTS pass runs a synthetic project that trips TS6307 on it (the
  // docker build reproduces it deterministically). Standalone DTS needs
  // composite off.
  dts: { compilerOptions: { composite: false } },
  clean: true,
  sourcemap: true,
  target: 'node22',
  onSuccess: async () => {
    copyDir('src/report/templates', 'dist/templates');
    copyFileSync('src/storage/database-check.worker.cjs', 'dist/database-check.worker.cjs');
    await build({
      entry: { 'web/dashboard.client': 'src/web/client/main.ts' },
      format: ['iife'],
      platform: 'browser',
      target: 'es2018',
      outDir: 'dist',
      minify: true,
      sourcemap: false,
      dts: false,
      clean: false,
      config: false, // don't re-read this file (would recurse)
      outExtension: () => ({ js: '.js' }),
    });
  },
});
