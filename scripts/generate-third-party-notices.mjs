#!/usr/bin/env node
// Run after pnpm install --frozen-lockfile, on the release platform.
import { execFileSync } from 'node:child_process';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const groups = JSON.parse(
  execFileSync('pnpm', ['licenses', 'list', '--prod', '--json'], { cwd: root, encoding: 'utf8' }),
);
const packages = new Map();
for (const item of Object.values(groups).flat()) {
  for (const path of item.paths) {
    const manifest = JSON.parse(await readFile(join(path, 'package.json'), 'utf8'));
    packages.set(`${manifest.name}@${manifest.version}`, { path, manifest });
  }
}
if (!packages.size) throw new Error('No production packages found; run frozen install first');
const sections = [];
const fallbacks = [];
const unknown = [];
for (const [spec, { path, manifest }] of [...packages].sort(([a], [b]) => a.localeCompare(b))) {
  const license = typeof manifest.license === 'string' ? manifest.license : '';
  if (!license) {
    unknown.push(spec);
    continue;
  }
  const filenames = (await readdir(path))
    .filter((name) => /^(?:licen[cs]e|copying|notice)(?:[.-].*)?$/i.test(name))
    .sort();
  const texts = [];
  for (const name of filenames) texts.push([name, await readFile(join(path, name), 'utf8')]);
  if (!texts.length) {
    const chosen = license.replace(/[()]/g, '').split(/\s+OR\s+/)[0];
    if (!/^[A-Za-z0-9.-]+$/.test(chosen))
      throw new Error(`Unsupported SPDX expression for ${spec}: ${license}`);
    const response = await fetch(
      `https://raw.githubusercontent.com/spdx/license-list-data/v3.26.0/text/${chosen}.txt`,
      { signal: AbortSignal.timeout(30000) },
    );
    if (!response.ok) throw new Error(`SPDX text unavailable for ${spec}: ${chosen}`);
    const people = [manifest.author, ...(manifest.contributors || [])]
      .filter(Boolean)
      .map((person) => (typeof person === 'string' ? person : person.name))
      .filter(Boolean);
    const holder = people.length ? people.join(', ') : 'copyright holder not stated by the package';
    texts.push([
      `standard ${chosen} text; the package ships no license file; ${holder}`,
      await response.text(),
    ]);
    fallbacks.push(spec);
  }
  if (manifest.name === 'better-sqlite3') {
    const sqlite = await readFile(join(path, 'deps/sqlite3/sqlite3.c'), 'utf8');
    const notice = sqlite.indexOf('The author disclaims copyright to this source code.');
    const start = sqlite.lastIndexOf('/*', notice);
    const end = sqlite.indexOf('*/', notice);
    if (notice < 0 || start < 0 || end < 0) throw new Error('SQLite copyright disclaimer missing');
    texts.push(['SQLite copyright disclaimer', sqlite.slice(start, end + 2)]);
  }
  sections.push(
    `## ${spec}\n\nLicense: ${license}\n\n${texts
      .map(
        ([name, text]) =>
          `### ${name}\n\n\`\`\`text\n${text
            .replace(/\r\n/g, '\n')
            .replace(/[ \t]+$/gm, '')
            .trim()}\n\`\`\`\n`,
      )
      .join('\n')}`,
  );
}
if (unknown.length)
  throw new Error(`Production packages without a declared license: ${unknown.join(', ')}`);
const header = `# Third-party notices\n\nGenerated from the frozen pnpm lockfile using the installed production dependency tree on the release platform. The source repository itself redistributes no node_modules. Development-only dependencies are outside this notice's scope.\n\n## Packages without a shipped license file\n\nThe following entries use clearly labelled standard SPDX text; package-supplied authors or contributors are shown where available, not asserted as copyright holders.\n\n${fallbacks.length ? fallbacks.map((name) => `- ${name}`).join('\n') : 'None.'}\n\n`;
await writeFile(join(root, 'THIRD_PARTY_NOTICES.md'), header + sections.join('\n'));
console.log(
  `Generated notices for ${packages.size} production package versions; ${fallbacks.length} standard-text fallbacks`,
);
