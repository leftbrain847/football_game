// The living version: live/<Project>.html, the current build as one self-contained page. The index's nightly refresh
// finds it on the default branch and links it as the project's current version (its homepage tile opens it), next to
// the frozen day build in snapshots/. Unlike a day snapshot it is rewritten on every change: run `npm run live` and
// commit the file with any change that should show on the site.
import { copyFileSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const { file } = JSON.parse(readFileSync('dist/demo/name.txt', 'utf8'));
// The snapshot is named "YYYY-MM-DD - <Project>"; the living version is the project's name alone.
const project = file.replace(/^\d{4}-\d{2}-\d{2} - /, '');
const page = readFileSync('dist/demo/page.html', 'utf8');
if (!page.includes('<meta name="sprint-public" content="yes">')) {
  console.error('live: the page does not opt in to the public site (app.config.json sprint.public); not writing it');
  process.exit(1);
}
mkdirSync('live', { recursive: true });
const out = join('live', `${project}.html`);
copyFileSync('dist/demo/page.html', out);
console.log(`live: ${out}`);
