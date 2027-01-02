/**
 * The minds the play test would load, judged: every stage against a side that stands, its equal and today's AI, on full, half
 * and EPA only. EPA a snap for the offense. `node dist/judge_plays.mjs` (the game's own files), or
 * `PLAYS=dist/learned SEED=2 WHO=run_block.back,tackle.back LEAST=1000` for a run of `train_plays.ts`. N snaps a number.
 */
import { existsSync, readFileSync } from 'node:fs';
import type { Assignment, Side } from '../../src/game/learned/drill';
import { IN_PLAY } from '../../src/game/learned/full/in_play';
import { playSnap, snapAt, type Library } from '../../src/game/learned/full/practice';
import { COACH, freshNets, mindOf, type Stage } from '../../src/game/learned/session';
import type { MatchupId } from '../../src/game/learned/record';
const IDS = Object.keys(IN_PLAY) as MatchupId[], N = Number(process.env.N ?? '240'), DIR = process.env.FROM ?? 'src/game/learned/trained', { PLAYS, SEED = '1', WHO = '', LEAST = '0' } = process.env;
const json = (p: string): unknown => JSON.parse(readFileSync(p, 'utf8'));
function at(r: number): Library {
  return Object.fromEntries(IDS.map((m) => {
    const d = IN_PLAY[m]!.drill;
    if (!r) return [m, freshNets(1, COACH.hidden, d)];
    const stage = (p: string): Stage => (json(p) as { stages: Stage[] }).stages.find((s) => s.reps === r)!, own = stage(`${DIR}/${d.id}.json`), both = `${DIR}/plays/${d.id}.json`;
    let x = !PLAYS && existsSync(both) ? stage(both) : own;
    if (PLAYS && r >= Number(LEAST)) { const t = (json(`${PLAYS}/plays_${r}_${SEED}.json`) as Record<MatchupId, Stage>)[m]; const w = WHO.split(','); x = { reps: r, back: (w.includes(`${m}.back`) ? t : own).back, tackler: (w.includes(`${m}.tackler`) ? t : own).tackler }; }
    const back = mindOf(x.back, 'back', d), tackler = mindOf(x.tackler, 'tackler', d);
    if (!back || !tackler) throw new Error(`${m} at ${r}: a mind that doesn't fit`);
    return [m, { back, tackler }];
  }));
}
function meet(off: Library | null, def: Library | null, ask: Assignment, part: string, play?: string): number {
  let epa = 0, k = 0;
  for (let i = 0; k < N; i++) { const x = snapAt(i, 820_000_000 + i); if (x.part !== part || (play && x.play !== play)) continue; k++; epa += playSnap(x, (_: string, side: Side) => { const L = side === 'back' ? off : def; return L && { ask, wander: 0, learns: false, mind: (m: MatchupId, s: Side) => L[m]?.[s] ?? null }; }).epa; }
  return epa / N;
}
const f = (x: number): string => x.toFixed(2), empty = at(0), name = { no_lines: 'Passes, 7 on 7', lines: 'Runs, only the lines', full: 'All 22' } as const;
console.log(`today's AI on both sides: ${(Object.keys(name) as (keyof typeof name)[]).map((p) => `${name[p]} ${f(meet(null, null, 'line', p))}`).join(', ')}`);
for (const p of (process.env.PARTS ?? 'no_lines,lines,full').split(',') as (keyof typeof name)[]) for (const ask of (process.env.ASK ?? 'line,q50,epa').split(',') as Assignment[]) for (const r of (process.env.STAGES ?? '100,1000,5000,20000').split(',').map(Number)) {
  const L = at(r);
  console.log(`| ${name[p]} | ${{ line: 'full', q50: '50%', epa: 'EPA only' }[ask as 'line']} | ${r} | ${f(meet(L, empty, ask, p))} | ${f(meet(L, L, ask, p))} | ${f(meet(L, null, ask, p))} | ${f(meet(null, L, ask, p))} |`);
}
if (process.env.EACH) for (const play of [...new Set(Array.from({ length: 8 }, (_, i) => snapAt(i, i).play))]) console.log(`${play}: ${[100, 1000, 5000, 20000].map((r) => { const L = at(r), part = snapAt(Array.from({ length: 8 }, (_, i) => i).find((i) => snapAt(i, i).play === play)!, 0).part; return `${r} ${f(meet(L, null, 'line', part, play))}`; }).join('  ')}`);
