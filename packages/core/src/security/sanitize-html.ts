const ENTITIES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

/** Escape the five HTML-significant characters. Safe for text and attribute values. */
export function escapeHtml(input: string): string {
  return input.replace(/[&<>"']/g, (c) => ENTITIES[c] ?? c);
}

/**
 * Render untrusted text (e.g. LLM analysis output) as safe HTML.
 *
 * Everything is escaped FIRST, then a tiny whitelist of inline markdown is
 * applied to the already-escaped text — so the only tags that can appear are the
 * fixed safe ones we insert (`<strong>`, `<code>`, `<br>`). No links, images, or
 * raw HTML survive, which is what makes it safe to publish on GitHub Pages and to
 * `innerHTML` in the report/dashboard. The model is prompted from attacker-
 * influenced news titles, so its output must be treated as untrusted.
 */
export function sanitizeRichText(input: string): string {
  let out = escapeHtml(input);
  out = out.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
  out = out.replace(/`([^`\n]+)`/g, '<code>$1</code>');
  out = out.replace(/\r?\n/g, '<br>');
  return out;
}
