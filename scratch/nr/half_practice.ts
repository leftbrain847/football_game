// Honest practice on half its snaps: ideas the staffs really draw up, each one's true edge over its yardstick from many fresh snaps, and how often practice of each size would keep it. `<season.gz> <ideas>`
import { readFileSync } from 'node:fs'; import { gunzipSync } from 'node:zlib';
import { afterSeason, ruledOf } from '../../src/league';
import { adaptOffseason, practicePrep, DEFAULT_ADAPT_CONFIG as A } from '../../src/league/adapt/learn';
import type { PlayProgram } from '../../src/league/adapt/program';
import { withLearning, adaptInUse, groupOf, learningNow } from '../../src/league/learning/state';
import { metCalls, practiceIdea, practiceSnaps, DEFAULT_HONEST as H, type HonestConfig } from '../../src/league/learning/practice';
import { allCalls } from '../../src/league/learning/matrix/calls';
import { gapOf } from '../../src/league/learning/matrix/find';
import { summerEp } from '../../src/league/learning/matrix';
import { DEFAULT_GAME_CONFIG, deepMerge } from '../../engine/src';
const { w, season, cfg } = JSON.parse(gunzipSync(readFileSync(process.argv[2]!)).toString()), want = Number(process.argv[3]), game = ruledOf(w, cfg).game, st = adaptInUse(w)!, now = learningNow(w, st, game.engine)!, N = 640;
type Idea = { team: string; program: PlayProgram; mastery: number; yard: string; yardMastery: number };
const ideas: Idea[] = [];
// Practice that never plays a snap: every idea is cut at its first look, and what was asked is kept.
class Ask extends Map<string, number> { override get(k: string): number | undefined { if (!k.startsWith('honest|')) return undefined; const cut = k.lastIndexOf('|'), what = k.slice(cut + 1), p = k.slice(0, cut).split('|'); if (what === 'gap') { const program = JSON.parse(p.slice(7).join('|')) as PlayProgram; ideas.push({ team: program.id.split('.')[0]!, program, mastery: Number(p[6]), yard: p[4]!, yardMastery: Number(p[5]) }); } return what === 'gap' ? -9 : 0; } }
for (let y = 0; ideas.length < want && y < 40; y++) adaptOffseason({ ...w.franchise }, st, season.tape, season.year + 1 + y, w.rules, game, A, { practice: new Ask(), learning: now });
ideas.length = Math.min(ideas.length, want);
const base = deepMerge(deepMerge(DEFAULT_GAME_CONFIG, game.engine as never), w.rules), calls = allCalls(A.caller.maxBlitzers), ep = summerEp(st, season.tape, game), book = new Map(Object.values(st.lore).map((l) => [l.program.id, l.program]));
const fields = new Map<string, Parameters<typeof practiceSnaps>[0]>();
const sets = ideas.map((x, n) => {
  let f = fields.get(x.team); if (!f) { const p = practicePrep(w.franchise, x.team, w.rules, game); fields.set(x.team, (f = { base: p.base, rc: p.rc, pairs: p.lineups ? [p.lineups] : [], lineupId: x.team, spotX: (base as never as { sport: { field: { widthYds: number } } }).sport.field.widthYds / 2 })); }
  const staff = withLearning(st.staffs[x.team]!, now), met = (p: PlayProgram) => metCalls(now, staff, season.tape, groupOf(p.formation.receivers), calls, base as never, A, H.groupDoubt), yard = book.get(x.yard)!;
  const a = practiceSnaps(f, { program: x.program, mastery: x.mastery, calls: met(x.program) }, calls, 77, `truth ${n}`, 0, N, ep, A), b = practiceSnaps(f, { program: yard, mastery: x.yardMastery, calls: met(yard) }, calls, 77, `truth ${n}`, 0, N, ep, A);
  return { a, b, edge: a.reduce((s, v, i) => s + v - b[i]!, 0) / N };
});
// A seeded draw, so the table is the same every time.
let z = 12345; const rnd = (): number => { z = (Math.imul(z, 1103515245) + 12345) >>> 0; return z / 4294967296; };
const sizes: Record<string, HonestConfig> = { full: H, half: { ...H, look: H.look / 2, confirm: H.confirm / 2 }, 'half confirm': { ...H, confirm: H.confirm / 2 } };
const out = sets.map((s) => ({ edge: s.edge, ...Object.fromEntries(Object.entries(sizes).map(([k, h]) => {
  let kept = 0, snaps = 0;
  for (let r = 0; r < 300; r++) {
    const ran = new Map<string, number[]>(), pick = (stage: string, n: number): number[] => { const had = ran.get(stage) ?? []; while (had.length < n) had.push(Math.floor(rnd() * N)); ran.set(stage, had); return had.slice(0, n); };
    const d = practiceIdea((stage, m) => { const n = Math.max(2, Math.round(m * A.invent.snaps)), i = pick(stage, n); return { ...gapOf(i.map((q) => s.a[q]!), i.map((q) => s.b[q]!)), mine: 0 }; }, A.invent.keepMargin, h);
    kept += d?.kept ? 1 : 0; snaps += [...ran.values()].reduce((v, q) => v + q.length, 0);
  }
  return [k, [kept / 300, snaps / 300]];
})) })) as ({ edge: number } & Record<string, [number, number]>)[];
console.log(JSON.stringify({ league: process.argv[2], ideas: out.length, out: out.map((o) => [+o.edge.toFixed(3), ...Object.keys(sizes).map((k) => (o as never as Record<string, [number, number]>)[k]!.map((v) => +v.toFixed(3)))]) }));
void afterSeason;
