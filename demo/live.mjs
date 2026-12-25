// The living version: live/<the first snapshot's project name>.html, the current build as one self-contained page. The index's nightly refresh
// finds it on the default branch and links it as the project's current version (its homepage tile opens it), next to
// the frozen day build in snapshots/. Unlike a day snapshot it is rewritten on every change: run `npm run live` and
// commit the file with any change that should show on the site.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const { file } = JSON.parse(readFileSync('dist/demo/name.txt', 'utf8'));
// The snapshot is named "YYYY-MM-DD - <Project>"; the living version's title is the project's name alone.
const project = file.replace(/^\d{4}-\d{2}-\d{2} - /, '');
const built = readFileSync('dist/demo/page.html', 'utf8');
// The opt-in must be in the page's head (before its first script), not just anywhere in the text.
const head = built.slice(0, built.search(/<script|<style/i) >>> 0);
if (!head.includes('<meta name="sprint-public" content="yes">')) {
  console.error('live: the page does not opt in to the public site (app.config.json sprint.public); not writing it');
  process.exit(1);
}
mkdirSync('live', { recursive: true });
// The file keeps the name of the game's first day snapshot (docs/decisions/name.md): the index finds the living
// version by that name, and a frozen snapshot is never renamed. The page's own title is the game's name now.
const DAY = /^\d{4}-\d{2}-\d{2} - (.+)\.html$/;
const first = existsSync('snapshots') ? readdirSync('snapshots').filter((f) => DAY.test(f)).sort()[0] : undefined;
const out = join('live', `${first ? DAY.exec(first)[1] : project}.html`);
// Titled with the project alone: the living version is not a day's build.
const esc = project.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const page = built.replace(/<title>[^<]*<\/title>/, `<title>${esc}</title>`);
writeFileSync(out, page);
console.log(`live: ${out}`);
