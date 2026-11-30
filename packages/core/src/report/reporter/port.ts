import type { ReportData } from '../../domain/entities.js';

export type ReporterFormat = 'markdown' | 'json' | 'txt';

/**
 * A pure `ReportData → string` renderer. HTML stays special (it is client-rendered
 * from data.json via shell.html), so it is NOT a Reporter; these are the
 * server-rendered, side-effect-free formats reusable by files, email, API and MCP.
 */
export interface Reporter {
  readonly format: ReporterFormat;
  readonly extension: string;
  render(data: ReportData): string;
}
