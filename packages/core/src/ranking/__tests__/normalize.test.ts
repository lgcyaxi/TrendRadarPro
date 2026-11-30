import { describe, expect, it } from 'vitest';
import { normalizeKey, normalizeTitle, normalizeUrl } from '../normalize.js';

describe('normalizeTitle', () => {
  it('folds width, collapses whitespace, strips trailing punctuation, lowercases', () => {
    expect(normalizeTitle('AI 大模型发布！')).toBe('ai 大模型发布');
    expect(normalizeTitle('AI　大模型  发布')).toBe('ai 大模型 发布'); // full-width space + dup spaces
    expect(normalizeTitle('Hello World...')).toBe('hello world');
  });
  it('treats near-duplicates as equal', () => {
    expect(normalizeTitle('Breaking: News!')).toBe(normalizeTitle('breaking: news'));
  });
});

describe('normalizeUrl', () => {
  it('strips tracking params and fragment', () => {
    expect(normalizeUrl('https://x.com/a?utm_source=z&id=5#frag')).toBe('https://x.com/a?id=5');
    expect(normalizeUrl('https://x.com/a?fbclid=abc')).toBe('https://x.com/a');
  });
  it('returns the input unchanged when not a URL', () => {
    expect(normalizeUrl('not a url')).toBe('not a url');
  });
});

describe('normalizeKey', () => {
  it('uses the title by default, the url when given', () => {
    expect(normalizeKey('Some Title!')).toBe('some title');
    expect(normalizeKey('t', 'https://x.com/a?utm_source=z')).toBe('https://x.com/a');
  });
});
