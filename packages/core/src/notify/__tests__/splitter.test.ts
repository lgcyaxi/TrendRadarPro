import { describe, expect, it } from 'vitest';
import { splitMessage } from '../splitter.js';

describe('splitMessage', () => {
  it('returns single chunk for short messages', () => {
    const chunks = splitMessage('hello world', 100);
    expect(chunks).toEqual(['hello world']);
  });

  it('splits on newline boundaries', () => {
    const text = 'line1\nline2\nline3\nline4';
    const chunks = splitMessage(text, 12);
    expect(chunks.length).toBeGreaterThan(1);
    for (const chunk of chunks) {
      expect(Buffer.byteLength(chunk, 'utf-8')).toBeLessThanOrEqual(12);
    }
  });

  it('handles multi-byte characters', () => {
    const text = '你好世界\n测试消息\n更多内容';
    const chunks = splitMessage(text, 20);
    expect(chunks.length).toBeGreaterThan(1);
    for (const chunk of chunks) {
      expect(Buffer.byteLength(chunk, 'utf-8')).toBeLessThanOrEqual(20);
    }
  });

  it('handles empty string', () => {
    expect(splitMessage('', 100)).toEqual(['']);
  });
});
