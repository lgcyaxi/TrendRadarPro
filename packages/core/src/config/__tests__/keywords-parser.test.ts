import { describe, expect, it } from 'vitest';
import { parseKeywords } from '../keywords-parser.js';

describe('parseKeywords', () => {
  it('parses global filters', () => {
    const result = parseKeywords('[GLOBAL_FILTER]\n广告\n推广\n');
    expect(result.globalFilters).toEqual(['广告', '推广']);
    expect(result.wordGroups).toEqual([]);
  });

  it('parses a basic word group', () => {
    const result = parseKeywords('[WORD_GROUPS]\nAI [人工智能]\n+AI\n人工智能\n机器学习\n');
    expect(result.wordGroups).toHaveLength(1);
    const group = result.wordGroups[0];
    expect(group?.name).toBe('AI');
    expect(group?.alias).toBe('人工智能');
    expect(group?.required).toEqual(['AI']);
    expect(group?.keywords).toEqual(['AI', '人工智能', '机器学习']);
  });

  it('parses filter words with ! prefix', () => {
    const result = parseKeywords('[WORD_GROUPS]\nTest\n!excluded\nkeyword1\n');
    const group = result.wordGroups[0];
    expect(group?.filters).toEqual(['excluded']);
    expect(group?.keywords).toEqual(['Test', 'keyword1']);
  });

  it('parses regex patterns', () => {
    const result = parseKeywords('[WORD_GROUPS]\nTest\n/AI.*model/\nkeyword\n');
    const group = result.wordGroups[0];
    expect(group?.regexPatterns).toEqual(['AI.*model']);
    expect(group?.keywords).toEqual(['Test', 'keyword']);
  });

  it('parses => alias syntax', () => {
    const result = parseKeywords('[WORD_GROUPS]\nTest\n=> Display Name\nkeyword\n');
    const group = result.wordGroups[0];
    expect(group?.alias).toBe('Display Name');
  });

  it('parses @N max count', () => {
    const result = parseKeywords('[WORD_GROUPS]\nTest\n@5\nkeyword\n');
    const group = result.wordGroups[0];
    expect(group?.maxCount).toBe(5);
  });

  it('parses multiple groups', () => {
    const input = [
      '[WORD_GROUPS]',
      'AI [人工智能]',
      '+AI',
      'ChatGPT',
      '',
      'Finance [金融]',
      '+股市',
      '基金',
    ].join('\n');
    const result = parseKeywords(input);
    expect(result.wordGroups).toHaveLength(2);
    expect(result.wordGroups[0]?.name).toBe('AI');
    expect(result.wordGroups[1]?.name).toBe('Finance');
    expect(result.wordGroups[1]?.alias).toBe('金融');
  });

  it('parses full file with both sections', () => {
    const input = [
      '[GLOBAL_FILTER]',
      '广告',
      '推广',
      '',
      '[WORD_GROUPS]',
      'AI [人工智能]',
      '+AI',
      '人工智能',
      '机器学习',
      '深度学习',
      '大模型',
      'ChatGPT',
      'GPT',
      'LLM',
    ].join('\n');
    const result = parseKeywords(input);
    expect(result.globalFilters).toEqual(['广告', '推广']);
    expect(result.wordGroups).toHaveLength(1);
    expect(result.wordGroups[0]?.keywords).toEqual([
      'AI',
      '人工智能',
      '机器学习',
      '深度学习',
      '大模型',
      'ChatGPT',
      'GPT',
      'LLM',
    ]);
  });

  it('handles empty input', () => {
    const result = parseKeywords('');
    expect(result.globalFilters).toEqual([]);
    expect(result.wordGroups).toEqual([]);
  });

  it('ignores comment lines', () => {
    const result = parseKeywords('[GLOBAL_FILTER]\n# this is a comment\n广告\n');
    expect(result.globalFilters).toEqual(['广告']);
  });

  it('handles group without alias', () => {
    const result = parseKeywords('[WORD_GROUPS]\nMyGroup\nkeyword1\nkeyword2\n');
    const group = result.wordGroups[0];
    expect(group?.name).toBe('MyGroup');
    expect(group?.alias).toBeUndefined();
    expect(group?.keywords).toEqual(['MyGroup', 'keyword1', 'keyword2']);
  });
});
