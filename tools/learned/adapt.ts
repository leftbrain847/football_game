/** How much they learn you: a player with one habit plays reps, the tackler practices between them, and both tacklers (before and after) are then tested on the same fresh reps. */
import { readFileSync } from 'node:fs';
import { type PlayState } from '../../engine/src';
import { BACK_OPTIONS, decide, openOptions } from '../../src/game/learned/brain';
import { drawPair } from '../../src/game/learned/matchup';
import { learnedConfig } from '../../src/game/learned/mode';
import { brainDriver, playRep, type Chooser } from '../../src/game/learned/rep';
import { Practice, PRACTICE } from '../../src/game/learned/session';
import { copyNet, unpackNet, type Net } from '../../src/game/learned/net';
const env = (k: string, d: number): number => Number(process.env[k] ?? d);
const cfg = learnedConfig(), trained = JSON.parse(readFileSync(process.argv[2]!, 'utf8'));
const C = { ...PRACTICE, most: env('PRAC', 100), stepsPerRep: env('STEPS', PRACTICE.stepsPerRep), rate: env('RATE', PRACTICE.rate), wander: env('WANDER', PRACTICE.wander), ahead: env('AHEAD', PRACTICE.ahead), top: env('TOP', 0) === 1, warm: env('WARM', PRACTICE.warm), againstYou: env('YOU', PRACTICE.againstYou) };
const at = (id: string): number => BACK_OPTIONS.findIndex((o) => o.id === id);
const near = (s: PlayState): number => { const b = s.disks.find((d) => d.side === 'offense' && d.role !== 'QB')!, t = s.disks.find((d) => d.side === 'defense')!; return Math.hypot(b.pos.x - t.pos.x, b.pos.y - t.pos.y); };
const starNet = unpackNet(trained.back)!;
const HABITS: Record<string, Chooser> = {
  juke_away: (s) => (openOptions(s, cfg, 'back') & (1 << at('juke_away')) && near(s) < 3.2 ? at('juke_away') : 2),
  juke_at: (s) => (openOptions(s, cfg, 'back') & (1 << at('juke_at')) && near(s) < 3.2 ? at('juke_at') : 2),
  straight: () => 2,
  wide: () => 0,
  // A good runner who always does the same thing from the same look: the trained back, never mixing.
  star: (s, side, last) => decide(starNet, s, cfg, side, 0, last, { mixYds: 1e-6, stickYds: 0 }).option,
};
const T = env('TEST', 400);
function against(net: Net, h: Chooser): { m: number; se: number } {
  let a = 0, b = 0;
  for (let i = 0; i < T; i++) { const y = playRep(cfg, 5e8 + i, drawPair(5e8 + i), { back: h, tackler: brainDriver(net, cfg, i) }).yards; a += y; b += y * y; }
  return { m: a / T, se: Math.sqrt((b / T - (a / T) ** 2) / T) };
}
for (const [id, h] of Object.entries(HABITS)) {
  if (id === 'wide' || (process.env['ONLY'] && process.env['ONLY'] !== id)) continue;
  const P = new Practice(cfg, trained, null, 7, C), first = copyNet(P.nets.tackler);
  const f = against(first, h); let line = `${id}: trained ${f.m.toFixed(2)} ±${f.se.toFixed(2)}`, ms = 0, n = 0;
  for (let r = 1; r <= env('N', 40); r++) {
    const s = 7e8 + r, x = playRep(cfg, s, drawPair(s), { back: h, tackler: brainDriver(P.nets.tackler, cfg, s) });
    P.saw(x.driver.traces, 'back', { back: false, tackler: true });
    const t0 = performance.now(); n += P.run(() => false); ms += performance.now() - t0;
    if (r === 5 || r === 10 || r === 20 || r === 40) line += ` | after ${r}: ${against(P.nets.tackler, h).m.toFixed(2)}`;
  }
  console.log(line, `| ${(ms / n).toFixed(1)} ms a practice rep`);
}
