import { describe, expect, it } from 'vitest';
import { escapeHtml, sanitizeRichText } from '../sanitize-html.js';

describe('escapeHtml', () => {
  it('escapes the five significant characters', () => {
    expect(escapeHtml(`<a href="x" onclick='y'>&`)).toBe(
      '&lt;a href=&quot;x&quot; onclick=&#39;y&#39;&gt;&amp;',
    );
  });
});

describe('sanitizeRichText', () => {
  it('neutralizes raw HTML / scripts', () => {
    const out = sanitizeRichText('<script>alert(1)</script>');
    expect(out).not.toContain('<script>');
    expect(out).toContain('&lt;script&gt;');
  });

  it('renders only a safe whitelist of inline markdown', () => {
    expect(sanitizeRichText('**bold** and `code`')).toBe('<strong>bold</strong> and <code>code</code>');
  });

  it('converts newlines to <br>', () => {
    expect(sanitizeRichText('a\nb')).toBe('a<br>b');
  });

  it('never produces an anchor from markdown link syntax', () => {
    const out = sanitizeRichText('[click](javascript:alert(1))');
    expect(out).not.toContain('<a');
  });
});
