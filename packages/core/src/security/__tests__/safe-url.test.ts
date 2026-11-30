import { describe, expect, it } from 'vitest';
import { safeUrl } from '../safe-url.js';

describe('safeUrl', () => {
  it('passes absolute http(s) URLs through', () => {
    expect(safeUrl('https://example.com/x?y=1')).toBe('https://example.com/x?y=1');
    expect(safeUrl('http://example.com')).toBe('http://example.com');
  });

  it('blocks dangerous schemes', () => {
    expect(safeUrl('javascript:alert(1)')).toBe('#');
    expect(safeUrl('data:text/html,<script>alert(1)</script>')).toBe('#');
    expect(safeUrl('vbscript:msgbox(1)')).toBe('#');
  });

  it('blocks empty, relative, or malformed URLs', () => {
    expect(safeUrl('')).toBe('#');
    expect(safeUrl(undefined)).toBe('#');
    expect(safeUrl(null)).toBe('#');
    expect(safeUrl('/relative/path')).toBe('#');
    expect(safeUrl('not a url')).toBe('#');
  });
});
