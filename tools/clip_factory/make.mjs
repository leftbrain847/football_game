// The clip factory: plays a league's season, picks its best snaps and films each as a vertical clip (1080x1920, 6 to
// 15 s, H.264 with sound), with a contact sheet. Nobody chooses by hand, nothing is posted, nothing goes in the repo.
//   node tools/clip_factory/make.mjs --out <dir> [--seeds 2031,77] [--n 5] [--picks <specs.json>] [--only <id,id>] [--stills 4] [--jobs 2]
// `--picks`: film these specs again without playing the season. `--stills K`: K frames a clip instead of a video.
// `--jobs N`: clips filmed at once (2). `--draft`: a rough, quick picture.
// Needs Playwright (as tools/clip/shoot.mjs) and ffmpeg on the machine; neither is a dependency of the app.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { build } from 'esbuild';
import { createServer } from 'vite';
import { soundFor } from './sound.mjs';

const has = (f) => process.argv.includes(f), val = (f, d) => (has(f) ? process.argv[process.argv.indexOf(f) + 1] : d);
const out = resolve(val('--out', 'dist/clips')), n = +val('--n', 5), FPS = 30;
const root = new URL('../../', import.meta.url).pathname;
mkdirSync(out, { recursive: true });

/** The specs: from a file, or each seed's season played (in parallel) and its best snaps put together. */
async function picks() {
  if (has('--picks')) return JSON.parse(readFileSync(val('--picks'), 'utf8'));
  const js = join(out, 'sim.mjs');
  await build({ entryPoints: [join(root, 'tools/clip_factory/sim.ts')], bundle: true, platform: 'node', format: 'esm', outfile: js, logLevel: 'warning', alias: { '3d_engine': join(root, 'vendor/3d_engine') } });
  const files = await Promise.all(val('--seeds', '2031').split(',').map((seed) => new Promise((ok, no) => {
    const file = join(out, `specs_${seed}.json`);
    spawn('node', [js, seed, String(n * 2), file, join(out, `season_${seed}.json`)], { stdio: 'inherit' }).on('exit', (c) => (c ? no(new Error(`league ${seed} failed`)) : ok(file)));
  })));
  return choose(files.flatMap((f) => JSON.parse(readFileSync(f, 'utf8'))));
}

/** Across leagues: the best score first, a kind of play at most once. */
function choose(all) {
  const kinds = new Set(), got = [];
  for (const c of [...all].sort((a, b) => b.score - a.score)) if (got.length < n && !kinds.has(c.kind)) { kinds.add(c.kind); got.push(c); }
  return got;
}

let specs = await picks();
if (has('--only')) specs = specs.filter((s) => val('--only').split(',').includes(s.id));
writeFileSync(join(out, 'specs.json'), JSON.stringify(specs));

let chromium;
try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch { ({ chromium } = createRequire(process.env.PLAYWRIGHT_FROM ?? '/opt/npm-tools/node_modules/')('playwright')); }
// The page's own imports are bundled before it opens: found late, vite would ask for a reload, and nobody is there to do it.
const server = await createServer({ root, logLevel: 'error', optimizeDeps: { entries: ['tools/clip_factory/page.html'], include: ['three'] }, server: { port: 0, host: '127.0.0.1', hmr: false, watch: null } });
await server.listen();
const url = `${server.resolvedUrls.local[0]}tools/clip_factory/page.html`;
// A browser a job: one browser draws everything on one core, however many pages it has.
const launch = () => chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });

async function film(browser, spec) {
  const page = await (await browser.newContext({ viewport: { width: 540, height: 960 }, deviceScaleFactor: 2 })).newPage();
  page.on('console', (m) => { if (m.type() === 'error') console.error('page:', m.text()); });
  page.on('pageerror', (e) => console.error('page:', String(e)));
  await page.goto(has('--draft') ? `${url}?draft=1` : url);
  await page.waitForFunction(() => document.body.dataset.ready, null, { timeout: 180000, polling: 200 });
  const { plan, events } = await page.evaluate((s) => window.__factory.load(s), spec);
  const name = `${spec.id}_${spec.kind}`, frames = Math.round(plan.seconds * FPS), t0 = Date.now();
  console.log(`${name}: ${plan.seconds.toFixed(1)} s, ${frames} frames | ${spec.hook} | ${spec.payoff}`);
  if (has('--stills')) {
    const k = +val('--stills'), every = Math.floor(frames / k);
    for (let i = 0; i < k; i++) {
      await page.evaluate((m) => window.__factory.skip(m), i ? every - 1 : Math.floor(every / 2));
      const b = await page.evaluate(() => window.__factory.next());
      if (b) writeFileSync(join(out, `${name}_${String(i).padStart(2, '0')}.jpg`), Buffer.from(b, 'base64'));
    }
  } else {
    const wav = join(out, `${name}.wav`), mp4 = join(out, `${name}.mp4`);
    writeFileSync(wav, soundFor(plan, events, spec));
    const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg', '-r', String(FPS), '-i', '-', '-i', wav, '-c:v', 'libx264', '-preset', 'slow', '-b:v', '12M', '-maxrate', '16M', '-bufsize', '24M', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '160k', '-shortest', '-movflags', '+faststart', mp4], { stdio: ['pipe', 'inherit', 'inherit'] });
    const done = new Promise((ok, no) => ff.on('exit', (c) => (c ? no(new Error(`ffmpeg ${c}`)) : ok())));
    for (let i = 0; ; i++) {
      const b = await page.evaluate(() => window.__factory.next());
      if (!b) break;
      if (!ff.stdin.write(Buffer.from(b, 'base64'))) await new Promise((ok) => ff.stdin.once('drain', ok));
      if (i % 60 === 59) console.log(`  ${name} ${i + 1}/${frames}, ${((Date.now() - t0) / (i + 1)).toFixed(0)} ms a frame`);
    }
    ff.stdin.end();
    await done;
  }
  await page.context().close();
}
const todo = [...specs];
await Promise.all(Array.from({ length: +val('--jobs', 2) }, async () => { const b = await launch(); while (todo.length) await film(b, todo.shift()); await b.close(); }));
await server.close();
if (!has('--stills')) sheet();

/** One picture: each clip a row, six frames across. */
function sheet() {
  const mp4s = specs.map((s) => join(out, `${s.id}_${s.kind}.mp4`)).filter(existsSync);
  const rows = mp4s.map((f, i) => {
    const s = +spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]).stdout.toString();
    const row = join(out, `row_${i}.png`);
    spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', f, '-vf', `fps=6/${s.toFixed(3)},scale=270:-1,tile=6x1:padding=6`, '-frames:v', '1', row], { stdio: 'inherit' });
    return row;
  });
  if (rows.length < 2) return;
  spawnSync('ffmpeg', ['-y', '-loglevel', 'error', ...rows.flatMap((r) => ['-i', r]), '-filter_complex', `vstack=inputs=${rows.length}`, join(out, 'contact_sheet.png')], { stdio: 'inherit' });
  console.log(`contact sheet: ${join(out, 'contact_sheet.png')}`);
}
