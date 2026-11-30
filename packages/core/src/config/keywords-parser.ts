import type { KeywordPattern, KeywordsConfig } from './types.js';

type Section = 'none' | 'global_filter' | 'word_groups';
type Group = KeywordsConfig['wordGroups'][number];
type Line =
  | { kind: 'section'; section: Section }
  | { kind: 'blank' | 'comment' | 'invalid' }
  | { kind: 'groupAlias' | 'legacyAlias'; name: string; alias?: string }
  | { kind: 'max'; count: number }
  | { kind: 'word' | 'required' | 'filter'; word: KeywordPattern; display: string };

/** Classify exactly the syntax consumed by the parser and validator. */
export function classifyKeywordLine(raw: string, section: Section, first: boolean): Line {
  const line = raw.trim();
  if (!line) return { kind: 'blank' };
  if (line.startsWith('#')) return { kind: 'comment' };
  if (line === '[GLOBAL_FILTER]') return { kind: 'section', section: 'global_filter' };
  if (line === '[WORD_GROUPS]') return { kind: 'section', section: 'word_groups' };
  if (section === 'none') return { kind: 'invalid' };
  if (section === 'word_groups' && !first && line.startsWith('=>')) {
    const alias = line.slice(2).trim();
    return alias ? { kind: 'groupAlias', name: alias } : { kind: 'invalid' };
  }
  if (section === 'word_groups' && first) {
    const alias = line.match(/^\[(.+)]$/);
    if (alias) return { kind: 'groupAlias', name: alias[1]?.trim() ?? '' };
    const legacy = line.match(/^(.+?)\s+\[(.+)]$/);
    if (legacy)
      return { kind: 'legacyAlias', name: legacy[1]?.trim() ?? '', alias: legacy[2]?.trim() };
  }
  if (line.startsWith('@')) {
    if (section !== 'word_groups' || !/^@[1-9]\d*$/.test(line)) return { kind: 'invalid' };
    return { kind: 'max', count: Number(line.slice(1)) };
  }
  let kind: 'word' | 'required' | 'filter' = 'word';
  let value = line;
  if (line.startsWith('+') || line.startsWith('!')) {
    if (section !== 'word_groups') return { kind: 'invalid' };
    kind = line.startsWith('+') ? 'required' : 'filter';
    value = line.slice(1).trim();
  }
  const [rawWord = '', ...aliasParts] = value.split('=>');
  const word = rawWord.trim();
  const alias = aliasParts.join('=>').trim();
  if (!word) return { kind: 'invalid' };
  if (word.startsWith('/')) {
    const match = word.match(/^\/(.+)\/[a-z]*$/);
    if (!match?.[1]) return { kind: 'invalid' };
    try {
      new RegExp(match[1], 'i');
    } catch {
      return { kind: 'invalid' };
    }
    return { kind, word: { pattern: match[1] }, display: alias || match[1] };
  }
  return { kind, word, display: alias || word };
}

/** Parse keyword sections; malformed lines are skipped and available to validation. */
export function parseKeywordFile(content: string): {
  config: KeywordsConfig;
  invalidLines: number[];
} {
  const config: KeywordsConfig = { globalFilters: [], wordGroups: [] };
  const invalidLines: number[] = [];
  let section: Section = 'none';
  let group: Group | undefined;
  let normalDisplay: string[] = [];
  let requiredDisplay: string[] = [];
  const flush = () => {
    if (group && (group.keywords.length || group.regexPatterns.length || group.required.length)) {
      group.displayName = group.alias || [...normalDisplay, ...requiredDisplay].join(' / ');
      config.wordGroups.push(group);
    }
    group = undefined;
    normalDisplay = [];
    requiredDisplay = [];
  };
  const ensureGroup = () => {
    group ??= { name: '', keywords: [], required: [], filters: [], regexPatterns: [] };
    return group;
  };
  for (const [index, raw] of content.split('\n').entries()) {
    const line = classifyKeywordLine(raw, section, !group);
    if (line.kind === 'invalid') invalidLines.push(index + 1);
    else if (line.kind === 'blank') {
      if (section === 'word_groups') flush();
    } else if (line.kind === 'section') {
      flush();
      section = line.section;
    } else if (line.kind === 'groupAlias') {
      ensureGroup().alias = line.name;
    } else if (line.kind === 'legacyAlias') {
      const current = ensureGroup();
      current.name = line.name;
      current.alias = line.alias;
      current.keywords.push(line.name);
      normalDisplay.push(line.name);
    } else if (line.kind === 'max') ensureGroup().maxCount = line.count;
    else if (line.kind === 'word' || line.kind === 'required' || line.kind === 'filter') {
      if (section === 'global_filter') config.globalFilters.push(line.word);
      else {
        const current = ensureGroup();
        if (!current.name)
          current.name = typeof line.word === 'string' ? line.word : line.word.pattern;
        if (line.kind === 'required') {
          current.required.push(line.word);
          requiredDisplay.push(line.display);
        } else if (line.kind === 'filter') current.filters.push(line.word);
        else {
          if (typeof line.word === 'string') current.keywords.push(line.word);
          else current.regexPatterns.push(line.word.pattern);
          normalDisplay.push(line.display);
        }
      }
    }
  }
  flush();
  return { config, invalidLines };
}

export function parseKeywords(content: string): KeywordsConfig {
  return parseKeywordFile(content).config;
}
