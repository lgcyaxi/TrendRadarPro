import { buildProgram } from './program.js';

// parseAsync awaits async command actions so a failure rejects here and sets a
// non-zero exit code — without this, a failed crawl/push reported success (exit 0)
// to GitHub Actions / cron, masking silent data-collection failures.
buildProgram()
  .parseAsync()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exitCode = 1;
  });
