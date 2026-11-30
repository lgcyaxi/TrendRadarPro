import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

/** Allowlist only static reports; never copy databases, config or arbitrary files. */
export function assemblePages(reports, destination) {
  if (existsSync(destination)) throw new Error('Destination must be new');
  const dates = readdirSync(reports)
    .filter(
      (date) =>
        /^\d{4}-\d{2}-\d{2}$/.test(date) &&
        lstatSync(join(reports, date)).isDirectory() &&
        existsSync(join(reports, date, 'index.html')),
    )
    .sort();
  if (!dates.length) throw new Error('No reports to publish');
  mkdirSync(destination, { recursive: true });
  const stylesheet = join(reports, 'report.css');
  if (existsSync(stylesheet) && lstatSync(stylesheet).isFile())
    writeFileSync(join(destination, 'report.css'), readFileSync(stylesheet));
  for (const date of dates) {
    mkdirSync(join(destination, date));
    for (const name of ['index.html', 'data.json', 'report.md', 'report.txt']) {
      const source = join(reports, date, name);
      if (existsSync(source) && lstatSync(source).isFile())
        writeFileSync(join(destination, date, name), readFileSync(source));
    }
  }
  writeFileSync(
    join(destination, 'index.html'),
    `<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=./${dates.at(-1)}/"><a href="./${dates.at(-1)}/">Latest report</a>`,
  );
  writeFileSync(join(destination, '.nojekyll'), '');
  return dates.length;
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  console.log(
    `Published ${assemblePages(resolve(process.argv[2] || 'output/news/reports'), resolve(process.argv[3] || '_site'))} report days`,
  );
}
