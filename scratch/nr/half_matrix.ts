// The matrix on half its snaps: how well its table agrees with the truth, and how good the call it would pick is. `<season.gz>`
import { readFileSync } from 'node:fs'; import { gunzipSync } from 'node:zlib';
import { afterSeason, ruledOf } from '../../src/league';
import { newLearning } from '../../src/league/learning/config';
import { matrixBench, matrixSummer } from '../../src/league/learning/matrix';
import { DEFAULT_MATRIX_CONFIG as D, type MatrixConfig } from '../../src/league/learning/matrix/config';
import { allCalls } from '../../src/league/learning/matrix/calls';
import { callKey } from '../../src/league/adapt/staff';
import { adaptInUse } from '../../src/league/learning/state';
const { w, season, cfg } = JSON.parse(gunzipSync(readFileSync(process.argv[2]!)).toString()), game = ruledOf(w, cfg).game, config = newLearning(w.franchise)!;
const x = (year: number) => ({ world: w, tape: season.tape, year, game, config }), start = { ...adaptInUse(w)!, matrix: undefined, matrixFilm: undefined } as never as NonNullable<ReturnType<typeof adaptInUse>>;
const y0 = season.year + 1, calls = allCalls(2).map(callKey), TRIES = 120;
const ran = Object.entries(season.tape.plays as Record<string, number[]>).sort((a, b) => b[1][0]! - a[1][0]!).map(([p]) => p), known = new Set(Object.values(start.staffs).flatMap((s) => s.book.map((e) => e.program.id))), plays = ran.filter((p) => known.has(p)).slice(0, 10);
const bench = matrixBench(start, x(y0 + 500)), truth = plays.map((play) => calls.map((call) => bench.play(Array.from({ length: TRIES }, (_, i) => ({ name: `${i}`, play, call, stage: 'truth', i }))).reduce((a, r) => a + r[1], 0) / TRIES));
const mean = (v: readonly number[]) => v.reduce((a, b) => a + b, 0) / v.length, corr = (a: readonly number[], b: readonly number[]) => { const p = mean(a), q = mean(b); return a.reduce((s, v, i) => s + (v - p) * (b[i]! - q), 0) / Math.sqrt(a.reduce((s, v) => s + (v - p) ** 2, 0) * b.reduce((s, v) => s + (v - q) ** 2, 0)); };
const half: MatrixConfig = { ...D, maxSnaps: D.maxSnaps / 2, looks: D.looks / 2, again: D.again / 2, find: { ...D.find, minTries: D.find.minTries / 2, confirm: D.find.confirm / 2, confirmMost: D.find.confirmMost / 2, answerSnaps: D.find.answerSnaps / 2 } };
const arms: Record<string, MatrixConfig> = { full: D, half, look: { ...D, find: { ...D.find, most: 0, answers: 0 } } };
for (const [arm, c] of Object.entries(arms)) for (let rep = 0; rep < 3; rep++) {
  let st = start as Parameters<typeof matrixSummer>[0];
  for (let s = 0; s < 4; s++) {
    const t = performance.now(); st = matrixSummer(st, x(y0 + 20 * rep + s), c); const secs = (performance.now() - t) / 1000, m = st.matrix!.table!;
    if (s !== 0 && s !== 3) continue;
    const at = calls.map((k) => m.calls.indexOf(k)), said = plays.map((p) => at.map((i) => (i < 0 ? 0 : m.plays[p]![i]! + (m.levels?.[i] ?? 0))));
    const flat = (v: number[][]) => v.flatMap((r) => { const q = mean(r); return r.map((z) => z - q); });
    const saved = mean(plays.map((_, i) => { const k = said[i]!.indexOf(Math.min(...said[i]!)); return mean(truth[i]!) - truth[i]![k]!; }));
    console.log(JSON.stringify({ league: process.argv[2], arm, rep, summer: s + 1, secs: +secs.toFixed(1), snaps: m.made.snaps, agree: +corr(flat(said), flat(truth)).toFixed(3), saved: +saved.toFixed(3), real: m.findings.filter((f) => f.real).length, best: +mean(truth.map((r) => mean(r) - Math.min(...r))).toFixed(3) }));
  }
}
void afterSeason;
