import type { ReportData } from '../../domain/entities.js';
import type { Reporter } from './port.js';

/** The typed ReportData as pretty JSON. Same content the HTML report's data.json holds. */
function render(data: ReportData): string {
  return JSON.stringify(data, null, 2);
}

export const jsonReporter: Reporter = { format: 'json', extension: 'json', render };
