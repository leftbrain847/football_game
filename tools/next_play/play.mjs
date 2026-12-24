// play.mjs --root <built page> --out <dir> [--modes quick,defense,oklahoma,franchise,learn] [--plays 8] [--off tk,bc] [--next 0]
// Plays the built page (tools/next_play/build.sh) headless with Next gameplay on, at 390x844 and 844x390, and writes
// report.json plus frames. It fails (exit 1) on a page error, a player or ball off the numbers (NaN), a play that
// never ends, or a stage it can't get out of. Inputs come from a seeded stream, so a run can be repeated.
import fs from 'node:fs';
import { serve, launch, open, tapText, inGame, buttons } from './lib.mjs';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : process.argv[i + 1]; };
const ROOT = arg('root', '/home/claude/devpage'), OUT = arg('out', '/home/claude/play_out');
const MODES = arg('modes', 'quick,defense,oklahoma,franchise,learn').split(','), PLAYS = Number(arg('plays', '8'));
const OFF = arg('off', '').split(',').filter(Boolean), NEXT = arg('next', '1') === '1', SEED = Number(arg('seed', '7'));
const SIZES = arg('sizes', 'up,side').split(',').map((s) => ({ up: { id: 'up', width: 390, height: 844 }, side: { id: 'side', width: 844, height: 390 } })[s]);
fs.mkdirSync(OUT, { recursive: true });

const wait = (p, ms) => p.waitForTimeout(ms);
const START = {
  quick: async (p) => { await p.click('.menu-play'); await wait(p, 250); await p.click('.pick-list .team-btn'); await wait(p, 250); await p.click('.pick-list .team-btn'); },
  oklahoma: (p) => tapText(p, /Oklahoma/),
  learn: (p) => tapText(p, /Learn to play/),
  franchise: async (p) => {
    for (const re of [/^League$/, /New franchise/, /Take over/, /[A-Z]{2,3}$/, /^Preseason/, /Start the season/, /^Play ▸/]) {
      for (let i = 0; ; i++) { try { await tapText(p, re); break; } catch (e) { if (i > 40) throw e; await wait(p, 500); } }
      await wait(p, 300);
    }
  },
};
START.defense = START.quick;

// Runs in the page: one play from the snap to the whistle, with seeded inputs, checking every tick.
const drive = ({ seed, side, maxTicks }) => {
  const g = window.__game;
  let s = seed >>> 0;
  const rnd = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
  const sent = [], events = {}, bad = [];
  const moves = ['juke', 'spin', 'truck', 'stiffArm', 'hurdle'];
  let t = 0, thrown = false;
  const before = g.play();
  const throwAt = 25 + Math.floor(rnd() * 55);
  const liveOf = () => { const st = g.stage(); return st.kind === 'live' || (st.kind === 'theirs' && st.step === 'live'); };
  for (; t < maxTicks && liveOf(); t++) {
    const st = g.play();
    if (side === 'offense') {
      if (!thrown && st.phase !== 'dead' && !st.yac && st.call?.kind !== 'run' && t === throwAt) {
        const rec = st.disks.filter((d) => d.side === 'offense' && d.path);
        const r = rec[Math.floor(rnd() * rec.length)];
        if (r) { const i = { type: 'throw', receiverId: r.id, style: rnd() < 0.5 ? 'bullet' : 'touch' }; g.send(i); sent.push([t, i]); }
        thrown = true;
      }
      if (st.yac && t % 12 === 0) { const i = { type: 'steer', x: rnd() * 2 - 1, y: rnd() * 1.2 - 0.2 }; g.send(i); sent.push([t, i]); }
      if (st.yac && rnd() < 0.05) { const i = { type: 'move', move: moves[Math.floor(rnd() * moves.length)], dir: rnd() < 0.5 ? -1 : 1 }; g.send(i); sent.push([t, i]); }
    } else {
      if (t % 10 === 0) { const i = { type: 'defSteer', x: rnd() * 2 - 1, y: rnd() * 2 - 1 }; g.send(i); sent.push([t, i]); }
      if (rnd() < 0.05) { const i = { type: 'defAction' }; g.send(i); sent.push([t, i]); }
    }
    g.ff(1);
    const now = g.play();
    for (const e of now.events) events[e.type] = (events[e.type] ?? 0) + 1;
    const nums = JSON.stringify([now.disks, now.ball], (k, v) => (typeof v === 'number' && !Number.isFinite(v) ? 'BAD' : v));
    if (nums.includes('"BAD"')) { bad.push(`a number that isn't one at tick ${now.tick}`); break; }
  }
  const st = g.play();
  if (liveOf()) bad.push(`no whistle after ${t} ticks (phase ${st.phase})`);
  return { play: st.playId ?? before.playId, ticks: t, result: st.result && { ...st.result, yards: Math.round((st.result.yards ?? 0) * 10) / 10 }, events, bad, sent: bad.length ? sent : sent.length };
};

const stageOf = (p) => p.evaluate(() => window.__game.stage());
async function until(p, ok, ms = 20000) { const t0 = Date.now(); let s; while (Date.now() - t0 < ms) { s = await stageOf(p); if (ok(s)) return s; await wait(p, 120); } throw new Error(`stuck at ${JSON.stringify(s)}; buttons: ${(await buttons(p)).slice(0, 14).join(' / ')}`); }
const clickNext = (p) => p.evaluate(() => { const b = [...document.querySelectorAll('.next, .watch-next, .qr-go')].find((x) => x.offsetParent); b?.click(); return !!b; });

async function game(browser, url, mode, size) {
  const storage = { 'football-game.next-gameplay.v1': JSON.stringify({ on: NEXT, off: OFF }) };
  const { page: p, errors, close } = await open(browser, url, size, storage);
  const out = { mode, size: size.id, plays: [], problems: [] };
  const shot = async (n) => { const f = `${OUT}/${mode}_${size.id}_${n}.jpg`; await p.screenshot({ path: f, type: 'jpeg', quality: 80, timeout: 60000 }).catch((e) => out.problems.push(`no screenshot: ${e.message.split('\n')[0]}`)); };
  try {
    await START[mode](p);
    await inGame(p);
    if (mode === 'defense') await p.evaluate(() => window.__game.theirBall());
    for (let n = 0; n < PLAYS; n++) {
      const seed = SEED * 1000 + n;
      let st = await stageOf(p), t0 = Date.now(), side = 'offense';
      for (;;) {
        if (st.kind === 'final') break;
        if (st.kind === 'live' || (st.kind === 'theirs' && st.step === 'live')) break;
        const card = await p.evaluate(() => { const b = [...document.querySelectorAll('.qr-go')].find((x) => x.offsetParent); b?.click(); return !!b; });
        if (card) { /* the quarter's card */ }
        else if (st.kind === 'call') { const picked = await p.evaluate((n) => { const pts = [...document.querySelectorAll('.try-opt')].filter((x) => x.offsetParent); if (pts.length) { pts[n % pts.length].click(); return -1; } const run = n % 2; const tab = document.querySelector(run ? '.tab-run' : '.tab-pass'); tab?.click(); const c = [...document.querySelectorAll('.play-card')].filter((x) => x.offsetParent); c[Math.floor(n / 2) % Math.max(1, c.length)]?.click(); return c.length; }, n + (size.id === 'side' ? 6 : 0));
          // No cards up: a kick of yours waits for a swing (hold, let go), or for its ball to land.
          if (picked === 0) { const x = size.width / 2, y = size.height * 0.6; await p.mouse.move(x, y); await p.mouse.down(); await wait(p, 500 + (n * 137) % 500); await p.mouse.up(); await wait(p, 700); if (!out.kicks) await shot('kick'); out.kicks = (out.kicks ?? 0) + 1; await clickNext(p); }
        }
        else if (st.kind === 'presnap') { if (n < 3) await shot(`${n}_presnap`); await p.evaluate(() => window.__game.snap()); }
        else if (st.kind === 'theirs' && st.step === 'call') { const b = await p.evaluate(() => { const c = [...document.querySelectorAll('.play-card, .def-card, .hud-panel button')].find((x) => x.offsetParent && !/Sim|Watch|Flip/.test(x.textContent)); c?.click(); return c?.className ?? null; }); if (!b) await p.keyboard.press('1'); }
        else if (st.kind === 'result' || st.step === 'result') await clickNext(p);
        await wait(p, 120);
        if (Date.now() - t0 > 60000) throw new Error(`stuck at ${JSON.stringify(st)}; buttons: ${(await buttons(p)).slice(0, 14).join(' / ')}`);
        st = await stageOf(p);
      }
      if (st.kind === 'final') { out.final = true; break; }
      side = st.kind === 'theirs' ? 'defense' : 'offense';
      if (n < 3) { const mid = await p.evaluate(drive, { seed, side, maxTicks: 45 }); await shot(`${n}_live`); out.plays.push({ part: true, ...mid, bad: mid.bad.filter((b) => !b.startsWith('no whistle')) }); }
      const r = await p.evaluate(drive, { seed: seed + 500, side, maxTicks: 1500 });
      out.plays.push({ n, side, ...r });
      if (r.bad.length) { out.problems.push(`play ${n} (${side}, ${r.play}): ${r.bad.join('; ')}`); if (r.bad.some((b) => b.startsWith('no whistle'))) break; }
      if (n < 3) await shot(`${n}_whistle`);
    }
  } catch (e) { out.problems.push(String(e.message).slice(0, 900)); await shot('stuck'); }
  out.problems.push(...new Set(errors));
  await close().catch(() => {});
  return out;
}

const s = await serve(ROOT), browser = await launch(), all = [];
for (const mode of MODES) for (const size of SIZES) {
  const t0 = Date.now(), r = await game(browser, s.url, mode, size);
  all.push(r);
  const done = r.plays.filter((x) => !x.part);
  console.log(`${r.problems.length ? 'BAD ' : 'ok  '}${mode} ${size.id}: ${done.length} plays${r.kicks ? ` (${r.kicks} kick presses)` : ''}, ${Math.round((Date.now() - t0) / 1000)} s; ${done.map((x) => `${x.play}:${x.result?.kind ?? x.result?.type ?? '?'}${x.result?.yards ?? ''}`).join(' ')}`);
  for (const x of r.problems) console.log(`    ${x}`);
}
fs.writeFileSync(`${OUT}/report.json`, JSON.stringify(all, null, 1));
await browser.close(); s.close();
process.exit(all.some((r) => r.problems.length) ? 1 : 0);
