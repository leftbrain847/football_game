/**
 * Do kept ideas beat the best answer, or only the calls their staff met? (branch only) node answers.mjs <league folder> <out.jsonl> (picks up where it stopped)
 * Each kept play and the play it was measured by (the staff's best of its kind that summer), same mastery, same downs, luck
 * and pairs of teams, on fresh snaps, against: the calls the staff met; the matrix's own best call for that play; and the best
 * call found by trying all 33 (found on other snaps than it is scored on).
 */
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { deepMerge, DEFAULT_GAME_CONFIG } from '../../engine/src';
import { DEFAULT_ADAPT_CONFIG as C, studyFilm } from '../../src/league/adapt/learn';
import type { PlayProgram } from '../../src/league/adapt/program';
import { bookMean, callKey, scoreOf } from '../../src/league/adapt/staff';
import { adaptInUse, groupOf, learningNow, withLearning } from '../../src/league/learning/state';
import { metCalls, practiceSnaps } from '../../src/league/learning/practice';
import { allCalls } from '../../src/league/learning/matrix/calls';
import { matrixPrep } from '../../src/league/learning/matrix/practice';
const [dir, out] = [process.argv[2]!, process.argv[3]!], SEEK = 40, N = 300, calls = allCalls(C.caller.maxBlitzers), M = 0.6;
const load = (y: number): any => (existsSync(`${dir}/summer${y}.json.gz`) ? JSON.parse(gunzipSync(readFileSync(`${dir}/summer${y}.json.gz`)).toString()) : null);
const only = (k: number): number[] => calls.map((_, i) => (i === k ? 1 : 0)), mean = (v: number[]): number => v.reduce((a, b) => a + b, 0) / v.length;
const at = (s: any) => { const a = adaptInUse(s.world)!, now = learningNow(s.world, a, s.ruled.game.engine)!, base = deepMerge(deepMerge(DEFAULT_GAME_CONFIG, s.ruled.game.engine), s.world.rules); return { a, now, base }; };
// The play each kept idea had to beat, as of the summer it was drawn up.
const yards = new Map<string, PlayProgram>(), born = new Set<string>(existsSync(out) ? readFileSync(out, 'utf8').split('\n').filter(Boolean).map((l) => (JSON.parse(l) as { id: string }).id) : []);
for (let y = 1; ; y++) {
  const s = load(y); if (!s) break;
  const { a, now, base } = at(s), year = s.season.year;
  const next = load(y + 1);
  if (next) for (const l of Object.values(adaptInUse(next.world)!.lore) as any[]) if (l.by && l.born === year + 1 && !l.user) {
    const st = studyFilm(s.world.franchise.seed, year + 1, withLearning(a.staffs[l.by]!, now), s.season.tape, C.keep, C), bm = bookMean(st, C.caller), score = (p: string): number => scoreOf(st, p, null, C.caller, bm);
    const best = [...st.book].sort((p, q) => score(q.program.id) - score(p.program.id)).find((e) => e.program.kind === l.program.kind);
    if (best) yards.set(l.program.id, best.program);
  }
  // Judged the first season its matrix has tried it.
  const t = a.matrix?.table, prep = matrixPrep(s.world.franchise, s.world.rules, s.ruled.game, { lineups: 4 });
  for (const [id, yard] of yards) {
    if (born.has(id) || !t?.plays[id] || !a.lore[id]) continue;
    born.add(id);
    const team = a.lore[id]!.by!, st = withLearning(a.staffs[team]!, now), row: any = { league: dir.split('/').pop(), id, kind: yard.kind, yard: yard.id, year, ran: s.season.tape.plays[id]?.[0] ?? 0 };
    for (const [who, p] of [['idea', a.lore[id]!.program], ['yard', yard]] as const) {
      const snaps = (shares: readonly number[], stage: string, n: number): number => mean(practiceSnaps(prep, { program: p, mastery: M, calls: shares }, calls, 9, stage, 0, n, a.ep, C));
      const seek = calls.map((_, k) => snaps(only(k), 'seek', SEEK)), best = seek.indexOf(Math.min(...seek)), tried = t.plays[p.id], said = tried ? calls.findIndex((c) => callKey(c) === t.calls[tried.indexOf(Math.min(...tried))]) : -1;
      row[who] = { met: snaps(metCalls(now, st, s.season.tape, groupOf(p.formation.receivers), calls, base, C), 'score', N), best: snaps(only(best), 'score', N), bestCall: callKey(calls[best]!), ...(said >= 0 ? { said: snaps(only(said), 'score', N), saidCall: callKey(calls[said]!) } : {}) };
    }
    appendFileSync(out, JSON.stringify(row) + '\n');
  }
}
