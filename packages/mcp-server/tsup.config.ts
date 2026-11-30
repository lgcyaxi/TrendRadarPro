import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm'],
  // Same TS6307 trap as packages/core: composite:true is for the editor,
  // tsup's standalone DTS pass needs it off.
  dts: { compilerOptions: { composite: false } },
  clean: true,
  sourcemap: true,
  target: 'node22',
  external: ['@trendradar/core', 'better-sqlite3'],
  banner: { js: '#!/usr/bin/env node' },
});
