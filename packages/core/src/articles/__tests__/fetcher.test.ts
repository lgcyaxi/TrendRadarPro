import { describe, expect, it } from 'vitest';
import { extractArticleText } from '../fetcher.js';

describe('extractArticleText', () => {
  it('removes executable and navigational markup while retaining readable text', () => {
    const text = extractArticleText(`
      <html><head><style>.x{color:red}</style></head>
      <body>
        <nav>Site navigation</nav>
        <script>alert("unsafe")</script>
        <article><h1>AI&nbsp;model</h1><p>The model improves ranking &amp; summaries.</p></article>
        <footer>Copyright</footer>
      </body></html>
    `);

    expect(text).toBe('AI model The model improves ranking & summaries.');
    expect(text).not.toContain('unsafe');
    expect(text).not.toContain('navigation');
    expect(text).not.toContain('Copyright');
  });
});
