/** How good are a summer's ideas, really? Every staff's ideas and their yardsticks over many snaps (branch only). node study.mjs <summer.json.gz> <snaps> <rounds> <out.jsonl> */
import { appendFileSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { applySandbox, sandboxOf } from '../../src/league/sandbox';
import { DEFAULT_ADAPT_CONFIG as C, practicePrep, studyFilm } from '../../src/league/adapt/learn';
import { deepMerge, DEFAULT_GAME_CONFIG } from '../../engine/src';
import { ideaFrom } from '../../src/league/adapt/mutate';
import { programLegal } from '../../src/league/adapt/legality/view';
import { bookMean, scoreOf } from '../../src/league/adapt/staff';
import { learningNow, groupOf, withLearning } from '../../src/league/learning/state';
import { metCalls, practiceSnaps, type Trier } from '../../src/league/learning/practice';
import { allCalls } from '../../src/league/learning/matrix/calls';
import { deriveSeed } from '../../src/franchise/seeds';
import { seeded } from '../../src/teams';
const [file, N, K, out] = [process.argv[2]!, Number(process.argv[3]), Number(process.argv[4]), process.argv[5]!];
const s = JSON.parse(gunzipSync(readFileSync(file)).toString());
const w = applySandbox(s.world, { ...sandboxOf(s.world.franchise), learning: { system: 'new' } }), now = learningNow(w)!, game = s.ruled.game, calls = allCalls(C.caller.maxBlitzers), year = s.season.year + 1;
for (const t of w.franchise.league.teams.map((x: { id: string }) => x.id)) {
  const st = studyFilm(w.franchise.seed, year, withLearning(w.adapt!.staffs[t]!, now), s.season.tape, C.keep, C), bm = bookMean(st, C.caller), score = (p: string): number => scoreOf(st, p, null, C.caller, bm);
  const prep = practicePrep(w.franchise, t, w.rules, game), base = deepMerge(deepMerge(DEFAULT_GAME_CONFIG, game.engine), w.rules), field = { base: prep.base, rc: prep.rc, pairs: [prep.lineups!], lineupId: t, spotX: base.sport.field.widthYds / 2 };
  const ranked = [...st.book].sort((a, b) => score(b.program.id) - score(a.program.id)), parents = ranked.slice(0, Math.max(4, Math.ceil(ranked.length / 2))).map((e) => e.program);
  const tr = (program: any, mastery: number): Trier => ({ program, mastery, calls: metCalls(now, st, s.season.tape, groupOf(program.formation.receivers), calls, base, C) });
  const Y: Record<string, number[]> = {};
  for (let i = 0; i < K; i++) {
    const rand = seeded(deriveSeed(77, 'study', year, t, i)), m = ideaFrom(parents, rand, C.mutate, base);
    if (!m || !programLegal(m, base)) continue;
    const y = ranked.find((e) => e.program.kind === m.kind)!, yv = (Y[m.kind] ??= practiceSnaps(field, tr(y.program, y.mastery), calls, 5, 'study', 0, N, w.adapt!.ep, C));
    const v = practiceSnaps(field, tr({ ...m, id: `i${i}`, name: '' }, C.mastery.invented), calls, 5, 'study', 0, N, w.adapt!.ep, C);
    appendFileSync(out, JSON.stringify({ file: file.split('/').slice(-2).join('/'), t, i, kind: m.kind, group: groupOf(m.formation.receivers), d: v.map((x, k) => +(x - yv[k]!).toFixed(3)), v: v.map((x) => +x.toFixed(3)), y: yv.map((x) => +x.toFixed(3)) }) + '\n');
  }
}
