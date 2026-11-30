/**
 * Return `url` only if it is an absolute http(s) URL, otherwise a harmless `'#'`.
 *
 * Defeats `javascript:`/`data:`/`vbscript:` links coming from untrusted upstream
 * item URLs that would otherwise execute when a user clicks a link in the
 * (publicly published) report. Shared by the HTML and future Markdown renderers.
 */
export function safeUrl(url: string | undefined | null): string {
  if (!url) return '#';
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? url : '#';
  } catch {
    return '#';
  }
}
