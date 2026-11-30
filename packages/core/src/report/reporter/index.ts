import { jsonReporter } from './json.js';
import { markdownReporter } from './markdown.js';
import type { Reporter, ReporterFormat } from './port.js';
import { textReporter } from './text.js';

export type { Reporter, ReporterFormat } from './port.js';
export { markdownReporter } from './markdown.js';
export { textReporter } from './text.js';
export { jsonReporter } from './json.js';

export const REPORTERS: Record<ReporterFormat, Reporter> = {
  markdown: markdownReporter,
  json: jsonReporter,
  txt: textReporter,
};
