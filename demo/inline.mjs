// Fold the demo build into one self-contained page: dist/demo/page.html, titled `YYYY-MM-DD - <title>` (the
// sprint date in app.config.json's sprint.timeZone, or DEMO_DATE). It has no doctype/html/head/body of its own,
// because the Claude artifact host wraps the page. Publish it as the day's artifact; `npm run snapshot` commits it.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const app = JSON.parse(readFileSync('app.config.json', 'utf8'));
const sprint = { timeZone: 'America/New_York', public: true, ...app.sprint };
const day = process.env.DEMO_DATE ?? new Intl.DateTimeFormat('en-CA', { timeZone: sprint.timeZone }).format(new Date());
if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error(`inline: DEMO_DATE must be YYYY-MM-DD, got ${day}`);
const name = `${day} - ${app.title}`;
const file = name.replace(/[\\/:*?"<>|]/g, '-');   // the snapshot's file name: safe on every OS

const dir = 'dist/demo';
const html = readFileSync(join(dir, 'index.html'), 'utf8');
const css = /<link rel="stylesheet"[^>]*href="\.\/([^"]+)"/.exec(html)?.[1];
const js = /<script type="module"[^>]*src="\.\/([^"]+)"/.exec(html)?.[1];
const body = /<div id="app">.*?<\/div>/s.exec(html)?.[0];
if (!css || !js || !body?.includes('boot-tips')) throw new Error('inline: the demo build is missing its script, stylesheet, #app or its tips');
// Words only: a nested div would be cut short here, and a link or picture would escape the network scan below.
if (/<div|<img|<script|:\/\//i.test(body.slice(4))) throw new Error('inline: #app in demo/index.html holds more than words');
const extra = readdirSync(join(dir, 'assets')).filter((f) => `assets/${f}` !== css && `assets/${f}` !== js);
if (extra.length) throw new Error(`inline: the page must stand alone, but the build also wrote ${extra.join(', ')}`);
const style = readFileSync(join(dir, css), 'utf8');
if (/<\/style/i.test(style)) throw new Error('inline: the stylesheet contains "</style", which would end the page\'s <style> early');
// Nothing in the page may reach the network: it runs as an artifact and on the public sprint site.
const script = readFileSync(join(dir, js), 'utf8');
const NETWORK = ['fetch(', 'XMLHttpRequest', 'sendBeacon', 'EventSource', '/api/'];
const found = NETWORK.filter((n) => script.includes(n));
if (found.length) throw new Error(`inline: the demo script has network code (${found.join(', ')}); the demo must run with no server`);
const escape = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const page = [
  // First, within the first 1024 bytes: without it a page opened from a file (or served with no charset) is read as
  // Latin-1, and any non-ASCII text in the script or style (a regex's character range, a "·") breaks or garbles.
  '<meta charset="utf-8">',
  `<title>${escape(name)}</title>`,
  // Without it phones lay the page out at desktop width (980 px) and shrink it.
  '<meta name="viewport" content="width=device-width, initial-scale=1">',
  '<meta name="claude:viewport-fit-sides" content="cover">',
  // The index repo publishes a discovered day on the public sprint site only if the page carries this opt-in.
  ...(sprint.public ? ['<meta name="sprint-public" content="yes">'] : []),
  `<style>\n${style}</style>`,
  // With what the build's own page shows while the script below, by far most of the file, is still coming.
  body,
  // The tips take turns by themselves (styles.css); which comes first goes by the clock, so it isn't the same every time.
  `<script>{const t=document.querySelector('.boot-tips');for(let n=Math.floor(Date.now()/1000)%t.children.length;n--;)t.append(t.firstElementChild)}</script>`,
  `<script type="module">\n${script.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--')}</script>`,
  '',
].join('\n');
writeFileSync(join(dir, 'page.html'), page);
writeFileSync(join(dir, 'name.txt'), JSON.stringify({ file, day, today: new Intl.DateTimeFormat('en-CA', { timeZone: sprint.timeZone }).format(new Date()) }));
console.log(`wrote ${join(dir, 'page.html')} (${page.length} bytes): "${name}"`);
