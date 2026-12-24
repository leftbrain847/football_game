// How smooth a game is, headless: plays from the picker through the whistle, both sides of the ball, with real taps, and
// reports each stage's frame gaps and the page's own work per frame, then the worst gaps and what was going on.
//   NODE_ENV=development npx vite build --mode development --outDir /tmp/site --minify false --base ./
//   node tools/smoothness/measure.mjs /tmp/site /tmp/run.json [--nodraw] [--plays N] [--landscape] [--profile] [--next]
//   node tools/smoothness/hitches.mjs /tmp/run.json [min ms] [functions] [--steady]     (after --profile)
// --nodraw: the draw calls do nothing, so the times are the page's own work and not the software GPU's. The numbers are
// this machine's, for before and after: never a phone's. Needs Playwright (PLAYWRIGHT_FROM: a folder it resolves from);
// it is not a dependency of the app.
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, extname } from 'node:path';
const { chromium } = createRequire(process.env.PLAYWRIGHT_FROM ?? '/opt/npm-tools/node_modules/')('playwright');
const [dir, out] = process.argv.slice(2), has = (f) => process.argv.includes(f), val = (f, d) => (has(f) ? process.argv[process.argv.indexOf(f) + 1] : d);
const PLAYS = +val('--plays', 8), NODRAW = has('--nodraw'), LAND = has('--landscape');
const mime = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.woff2': 'font/woff2', '.json': 'application/json' };
const srv = createServer((q, r) => { const f = join(dir, decodeURIComponent(new URL(q.url, 'http://x').pathname).replace(/\/$/, '/index.html')); if (!existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': mime[extname(f)] ?? 'application/octet-stream' }); r.end(readFileSync(f)); }).listen(0);
const port = srv.address().port;
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const vp = LAND ? { width: 844, height: 390 } : { width: 390, height: 844 };
const ctx = await b.newContext({ viewport: vp, deviceScaleFactor: 1, hasTouch: true, isMobile: true });
const page = await ctx.newPage();
const errs = []; page.on('pageerror', (e) => errs.push(String(e))); page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
await page.addInitScript(({ NODRAW, next }) => {
  if (next) localStorage.setItem('football-game.next-gameplay.v1', JSON.stringify({ on: true, off: [] }));
  // No drawing: the draw calls do nothing, so a frame's time is the page's own work, not the software GPU's.
  if (NODRAW) for (const C of [WebGL2RenderingContext, WebGLRenderingContext]) for (const k of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced', 'clear']) if (C.prototype[k]) C.prototype[k] = function () {};
  const L = (window.__log = { frames: [], marks: [], long: [] });
  const raf = window.requestAnimationFrame.bind(window);
  let batch = null;
  window.requestAnimationFrame = (f) => raf((t) => {
    const a = performance.now(); f(t); const d = performance.now() - a;
    if (batch && batch.t === t) { batch.d += d; return; }
    const g = window.__game; batch = { t, a, d, s: g ? g.stage().kind + (g.stage().step ? ':' + g.stage().step : '') : 'menu', p: g ? g.play().phase : '', k: g ? g.play().tick : 0 };
    L.frames.push(batch);
  });
  new PerformanceObserver((l) => { for (const e of l.getEntries()) L.long.push({ t: e.startTime, d: e.duration }); }).observe({ entryTypes: ['longtask'] });
}, { NODRAW, next: has('--next') });
const mark = (n) => page.evaluate((n) => window.__log.marks.push({ t: performance.now(), n }), n);
const tap = async (sel) => { const l = page.locator(sel).first(); await l.waitFor({ state: 'visible', timeout: 60000 }); await l.dispatchEvent('click').catch(() => {}); };
const cdp = await ctx.newCDPSession(page);
await page.goto(`http://127.0.0.1:${port}/`);
await page.waitForTimeout(400);
if (await page.locator('.intro-skip').count()) await tap('.intro-skip');
await tap('.menu-play'); await page.waitForTimeout(300);
await tap('.pick-list .team-btn'); await page.waitForTimeout(300);
if (has('--profile')) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 400 }); await cdp.send('Profiler.start'); }
const t0 = await page.evaluate(() => performance.now());
await tap('.pick-list .team-btn'); await mark('team');
await page.waitForFunction(() => window.__game, null, { timeout: 60000 });
const G = (f, a) => page.evaluate(f, a);
const until = (f, ms = 60000) => page.waitForFunction(f, null, { timeout: ms, polling: 50 }).catch(() => mark('timeout ' + f));
const hike = async () => { const c = await G(() => window.__game.flick().hike ?? null); const at = Array.isArray(c) ? c[0]?.at ?? c[0] : c?.at ?? c; const box = await page.locator('.hike-spot-moves').first().boundingBox().catch(() => null); const p = box ? { x: box.x + box.width / 2, y: box.y + box.height / 2 } : at; await page.touchscreen.tap(p.x, p.y); };
for (let i = 0; i < PLAYS; i++) {
  if (i === Math.floor(PLAYS * 0.7)) { await G(() => window.__game.theirBall()); await mark('their ball'); }
  await until(() => ['call', 'theirs', 'presnap'].includes(window.__game.stage().kind));
  const st = await G(() => window.__game.stage());
  if (st.kind === 'call') {
    const run = i % 2 === 0; await page.waitForTimeout(600);
    await mark(`${i} pick ${run ? 'run' : 'pass'}`);
    if (await page.locator('.play-card').count() === 0) { await mark('no cards'); }
    await tap(run ? '.tab-run' : '.tab-pass').catch(() => mark('no tab')); await page.waitForTimeout(250);
    await tap('.play-card').catch(() => mark('no card')); await mark(`${i} called`); await page.waitForTimeout(1500);
    await hike(); await mark(`${i} hike`);
    await until(() => window.__game.play().phase !== 'presnap', 8000);
    if (!run) { await page.waitForTimeout(1500); await page.touchscreen.tap(vp.width * 0.5, vp.height * 0.4); await mark(`${i} throw tap`); }
  } else if (st.kind === 'theirs') {
    await page.waitForTimeout(400); await mark(`${i} defense`);
    if (await page.locator('.play-card').count()) await tap('.play-card');
  }
  await until(() => window.__game.play().phase === 'resolved'); await mark(`${i} whistle`);
  await page.waitForTimeout(2500);
  if (await page.locator('.next').count()) await tap('.next');
  else if (await page.locator('.try-opt').count()) await tap('.try-opt');
  await mark(`${i} next`); await page.waitForTimeout(300);
}
const log = await G(() => window.__log);
if (has('--profile')) { const { profile } = await cdp.send('Profiler.stop'); writeFileSync(out.replace('.json', '.cpuprofile'), JSON.stringify(profile)); }
log.info = await G(() => window.__game.detail()); log.errs = errs; log.t0 = t0;
writeFileSync(out, JSON.stringify(log));
await page.screenshot({ path: out.replace('.json', '.png') });
await b.close(); srv.close();
const q = (a, p) => a.length ? a.slice().sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))] : 0, f1 = (x) => x.toFixed(1);
const fr = log.frames.map((f, i, a) => ({ ...f, gap: i ? f.t - a[i - 1].t : 0 })).filter((f) => f.s !== 'menu');
console.log('stage               n  js50  js95  jsMax | gap50 gap95 gapMax  gaps>34 >50 >100');
for (const s of [...new Set(fr.map((f) => f.s))]) { const x = fr.filter((f) => f.s === s), d = x.map((f) => f.d), g = x.map((f) => f.gap); console.log(s.padEnd(16), String(x.length).padStart(5), ...[q(d, .5), q(d, .95), Math.max(...d)].map((v) => f1(v).padStart(6)), '|', ...[q(g, .5), q(g, .95), Math.max(...g)].map((v) => f1(v).padStart(6)), '  ', g.filter((v) => v > 34).length, g.filter((v) => v > 50).length, g.filter((v) => v > 100).length); }
const lm = (t) => { let r = ''; for (const m of log.marks) if (m.t <= t) r = `${m.n} +${Math.round(t - m.t)}`; return r; };
console.log('worst gaps:'); for (const f of fr.slice().sort((x, y) => y.gap - x.gap).slice(0, 18)) console.log(`  ${f1(f.gap).padStart(7)} ms js ${f1(f.d).padStart(6)}  ${f.s} ${f.p}  t=${Math.round(f.t)}  (${lm(f.t)})`);
console.log('long tasks after team:', log.long.filter((l) => l.t > t0).length, 'marks with trouble:', log.marks.filter((m) => /timeout|no /.test(m.n)).map((m) => m.n).join(' | '), 'errors:', errs.slice(0, 4), JSON.stringify(log.info));
