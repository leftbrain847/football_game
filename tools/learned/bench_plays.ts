/** One set of minds against fixed opponents, fast: `FROM=… node dist/bench_plays.mjs name=plays_5000_1.json …` (`d5000`: the drills' own). Offense v today's AI and v the 5,000-rep drill minds, then defense v the same two; EPA a snap for the OFFENSE. */
import { readFileSync } from 'node:fs';
import type { Assignment, Side } from '../../src/game/learned/drill';
import { IN_PLAY } from '../../src/game/learned/full/in_play';
import { playSnap, snapAt, type Library } from '../../src/game/learned/full/practice';
import type { MatchupId } from '../../src/game/learned/record';
import { mindOf, type Stage } from '../../src/game/learned/session';
const IDS = Object.keys(IN_PLAY) as MatchupId[], from = process.env.FROM ?? 'src/game/learned/trained', N = Number(process.env.N ?? '150');
const pick = (x: Partial<Record<MatchupId, Stage>>): Library => Object.fromEntries(IDS.map((m) => { const d = IN_PLAY[m]!.drill; return [m, { back: mindOf(x[m]!.back, 'back', d)!, tackler: mindOf(x[m]!.tackler, 'tackler', d)! }]; }));
const drills = (r: number): Library => pick(Object.fromEntries(IDS.map((m) => [m, (JSON.parse(readFileSync(`${from}/${IN_PLAY[m]!.drill.id}.json`, 'utf8')) as { stages: Stage[] }).stages.find((s) => s.reps === r)!])));
const lib = (f: string): Library => (/^d\d+$/.test(f) ? drills(Number(f.slice(1))) : pick(JSON.parse(readFileSync(f, 'utf8')) as Partial<Record<MatchupId, Stage>>));
function meet(off: Library | null, def: Library | null, ask: Assignment, part: string): number {
  let epa = 0, k = 0;
  for (let i = 0; k < N; i++) { const x = snapAt(i, 810_000_000 + i); if (x.part !== part) continue; k++; epa += playSnap(x, (_: string, side: Side) => { const L = side === 'back' ? off : def; return L && { ask, wander: 0, learns: false, mind: (m: MatchupId, s: Side) => L[m]?.[s] ?? null }; }).epa; }
  return epa / N;
}
/** `file@run_block,tackle.back@5000`: those matchups (or one side of one) from the file, the rest the drills' at so many reps. */
const mixed = (f: string): Library => { const [file, only, r] = f.split('@'); if (!only) return lib(f); const a = lib(file!), b = drills(Number(r)), on = only.split(','); return Object.fromEntries(IDS.map((m) => [m, { back: (on.includes(m) || on.includes(`${m}.back`) ? a : b)[m]!.back, tackler: (on.includes(m) || on.includes(`${m}.tackler`) ? a : b)[m]!.tackler }])); };
const yard = drills(5000);
for (const a of process.argv.slice(2)) {
  const [name, file] = a.includes('=') ? a.split('=') as [string, string] : [a, a], L = mixed(file);
  for (const ask of ['line', 'epa'] as Assignment[]) console.log(`${name.padEnd(12)} ${ask.padEnd(5)}` + (process.env.PARTS ?? 'no_lines,lines,full').split(',').map((p) => `  ${p}: off ${meet(L, null, ask, p).toFixed(2)} ${meet(L, yard, ask, p).toFixed(2)} def ${meet(null, L, ask, p).toFixed(2)} ${meet(yard, L, ask, p).toFixed(2)}`).join(' |'));
}
