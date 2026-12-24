import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const root = process.cwd();
const privateRoot = `.${'agents'}`;
const privateToken = new RegExp(`\\.${'agents'}(?:/|\\b)`);
const requiredPublicDocs = [
  'docs/agents/workflow.md',
  'docs/agents/code-index.md',
  'docs/agents/conventions.md',
];
const skippedDirectories = new Set([
  '.git',
  '.cache',
  '.config',
  '.pnpm-store',
  '.vscode',
  '.worktree',
  '.idea',
  'coverage',
  'dist',
  'node_modules',
  'output',
  privateRoot,
]);
const forbiddenMarkers = ['.qoder'];
const errors = [];

for (const path of requiredPublicDocs) {
  if (!existsSync(join(root, path))) errors.push(`missing public agent doc: ${path}`);
}

if (readFileSync(join(root, 'CLAUDE.md'), 'utf8').trim() !== '@AGENTS.md') {
  errors.push('CLAUDE.md must contain exactly the @AGENTS.md import');
}

function checkFile(path, relativePath) {
  let text;
  try {
    text = readFileSync(path, 'utf8');
  } catch {
    return;
  }

  if (relativePath === 'scripts/check-agent-boundary.mjs') return;
  if (/\/volume\d+\//.test(text)) errors.push(`${relativePath}: machine-specific volume path`);
  if (relativePath.startsWith('docs/') && /https?:\/\/192\.168\./.test(text))
    errors.push(`${relativePath}: private network URL`);

  for (const marker of forbiddenMarkers) {
    if (text.includes(marker)) errors.push(`${relativePath}: forbidden private marker ${marker}`);
  }

  const overlayReferenceAllowed = relativePath === 'AGENTS.md';
  if (privateToken.test(text) && !overlayReferenceAllowed) {
    errors.push(`${relativePath}: private overlay reference is not allowed in a public file`);
  }
}

function walk(directory) {
  for (const entry of readdirSync(directory)) {
    const path = join(directory, entry);
    const relativePath = relative(root, path);
    if (skippedDirectories.has(entry)) continue;
    const stats = statSync(path);
    if (stats.isDirectory()) {
      walk(path);
      continue;
    }
    if (!/\.(?:md|json|ya?ml|mjs|ts|txt|sh)$/.test(entry)) continue;
    checkFile(path, relativePath);
  }
}

walk(root);

if (errors.length > 0) {
  console.error(errors.join('\n'));
  process.exit(1);
}

console.log('AGENT_BOUNDARY_OK');
