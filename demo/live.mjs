// The living version: live/<Project>.html, the current build as one self-contained page. The index's nightly refresh
// finds it on the default branch and links it as the project's current version (its homepage tile opens it), next to
// the frozen day build in snapshots/. Unlike a day snapshot it is rewritten on every change: run `npm run live` and
// commit the file with any change that should show on the site.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const { file } = JSON.parse(readFileSync('dist/demo/name.txt', 'utf8'));
// The snapshot is named "YYYY-MM-DD - <Project>"; the living version is the project's name alone.
const project = file.replace(/^\d{4}-\d{2}-\d{2} - /, '');
const built = readFileSync('dist/demo/page.html', 'utf8');
// The opt-in must be in the page's head (before its first script), not just anywhere in the text.
const head = built.slice(0, built.search(/<script|<style/i) >>> 0);
if (!head.includes('<meta name="sprint-public" content="yes">')) {
  console.error('live: the page does not opt in to the public site (app.config.json sprint.public); not writing it');
  process.exit(1);
}
mkdirSync('live', { recursive: true });
const out = join('live', `${project}.html`);
// Titled with the project alone: the living version is not a day's build.
const esc = project.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const page = built.replace(/<title>[^<]*<\/title>/, `<title>${esc}</title>`);
writeFileSync(out, page);
console.log(`live: ${out}`);
