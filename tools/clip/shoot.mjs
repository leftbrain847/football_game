// Frames of one replayed snap, headless, for looking at the graphics (dev/clip.html; never part of the app).
//   npx vite --port 5199 &        (the dev server; the page is /football-game/dev/clip.html)
//   node tools/clip/shoot.mjs <out dir> [--kind pass|run] [--n 0] [--seed 31] [--at 0,400,800 | --around throw] [--step 100] [--count 8]
//        [--yaw deg] [--pitch deg] [--zoom x] [--close] [--follow QB|o3] [--look broadcast|toy] [--size 1280x720] [--phone] [--dpr 2.6] [--url http://127.0.0.1:5199]
// Times are sim ms from the lined-up state; `--around throw` centres them on the release. The camera flags are the
// replay's free camera (src/game/free_cam.ts). Software GPU: slow, and the look is this machine's, not a phone's.
// Needs Playwright (PLAYWRIGHT_FROM: a folder it resolves from); it is not a dependency of the app.
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
const req = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = req('playwright')); } catch { ({ chromium } = createRequire(process.env.PLAYWRIGHT_FROM ?? '/opt/npm-tools/node_modules/')('playwright')); }
const out = process.argv[2];
const has = (f) => process.argv.includes(f), val = (f, d) => (has(f) ? process.argv[process.argv.indexOf(f) + 1] : d);
const [W, H] = val('--size', '1280x720').split('x').map(Number);
mkdirSync(out, { recursive: true });
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
// --phone: a phone's user agent, touch and pixel ratio, so the page takes its phone budgets (3d_engine `PHONE`).
const PHONE_UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';
const page = await (await b.newContext(has('--phone') ? { viewport: { width: W, height: H }, deviceScaleFactor: +val('--dpr', 2.6), hasTouch: true, isMobile: true, userAgent: PHONE_UA } : { viewport: { width: W, height: H }, deviceScaleFactor: 1 })).newPage();
page.on('pageerror', (e) => console.error('pageerror', String(e)));
page.on('console', (m) => { if (m.type() === 'error') console.error('console', m.text()); });
// --stage '<json>': StageConfig overrides (dev/clip.ts).
const q = new URLSearchParams({ kind: val('--kind', 'pass'), n: val('--n', '0'), seed: val('--seed', '31'), game: val('--game', '0') });
if (has('--look')) await page.addInitScript((l) => localStorage.setItem('football-game.field-look.v1', l), val('--look'));
if (has('--stage')) q.set('stage', val('--stage'));
await page.goto(`${val('--url', 'http://127.0.0.1:5199')}/football-game/dev/clip.html?${q}`);
await page.waitForFunction(() => document.body.dataset.ready, null, { timeout: 180000 });
await page.waitForFunction(() => window.__replay && window.__replay.ready(), null, { timeout: 180000, polling: 200 });
if (!has('--standins')) {
  // The real players come in at a restart once they are sewn (slow on a software GPU).
  for (let i = 0; i < 600 && !(await page.evaluate(() => window.__replay.real())); i++) { await page.waitForTimeout(500); await page.evaluate(() => window.__replay.restart()); }
  await page.evaluate(() => window.__replay.restart());
}
await page.evaluate((s) => window.__replay.speed(s), +val('--speed', 0.25));
const clip = await page.evaluate(() => window.__clip);
console.log(JSON.stringify({ ...clip, players: undefined, events: undefined }), clip.events.map((e) => `${e.type}@${e.ms}`).join(' '));
const step = +val('--step', 100), count = +val('--count', 8);
let times;
if (has('--at')) times = val('--at').split(',').map(Number);
else {
  // --around throw | <event type> (its first time) | <ms>
  const ar = val('--around', 'throw'), ev = clip.events.find((e) => e.type === ar);
  const mid = ev ? ev.ms : ar === 'throw' && clip.throwMs != null ? clip.throwMs : +ar || 0;
  times = Array.from({ length: count }, (_, i) => Math.round(mid + (i - Math.floor(count / 2)) * step));
}
await page.evaluate((c) => { if (c.close) document.querySelector('.r3d-closeup')?.click(); window.__replay.free.set({ yawDeg: c.yaw, pitchDeg: c.pitch, zoom: c.zoom }); }, { yaw: +val('--yaw', 0), pitch: +val('--pitch', 0), zoom: +val('--zoom', 1), close: has('--close') });
let followId = null;
if (has('--follow')) { const f = val('--follow'); const id = f === 'ball' ? 'ball' : clip.players.find((p) => p.id === f || p.role === f)?.id; followId = id; await page.evaluate((id) => window.__replay.follow(id), id); }
await page.addStyleTag({ content: '.r3d-top,.r3d-bar,.r3d-view,.r3d-hint{display:none!important}' });
for (const t of times) {
  // Play on to `t` at the replay's own pace (animation is driven frame by frame), then hold and draw.
  await page.evaluate((t) => window.__replay.until(t), t);
  await page.waitForFunction(() => !window.__replay.clock().playing, null, { timeout: 900000, polling: 'raf' });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const at = Math.round(await page.evaluate(() => window.__replay.clock().at));
  await page.screenshot({ path: join(out, `t${String(at).padStart(5, '0')}.png`) });
  console.log('shot', at, JSON.stringify(await page.evaluate((id) => ({ cam: window.__replay.camera(), who: id && id !== 'ball' ? window.__replay.standOf(id) : null }), followId), (k, v) => (typeof v === 'number' ? +v.toFixed(2) : v)));
}
await b.close();
