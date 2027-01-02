/**
 * Is the full play football? Every core play on its first part of the field, everyone on the same dial, N snaps: what
 * came of it, and when the passer threw. N=60 DEFENSE=zone WHO=qb (bundle with esbuild, --alias:3d_engine=./vendor/3d_engine).
 */
import { step } from '../../engine/src';
import { CORE_PLAYS, CORE_MEN, partsOf } from '../../src/game/learned/core_plays';
import { groupOf, setDials, type GroupId, type Learning } from '../../src/game/learned/full/dials';
import { DialMinds, loadLibrary } from '../../src/game/learned/full/minds';
import { FullSession, readFull } from '../../src/game/learned/full/session';
const N = Number(process.env['N'] ?? '60'), lib = await loadLibrary();
const only = process.env['PLAYS']?.split(','), levels: Learning[] = (process.env['LEVELS'] ?? 'ai,100,1000,5000,20000').split(',').map((x) => (x === 'ai' ? 'ai' : (Number(x) as Learning)));
const all = new Map<string, number[]>();
console.log('play | level | yards | epa | caught or reached | lost ball | sacks | throw s | whistle s');
for (const p of CORE_PLAYS.filter((x) => !only || only.includes(x.id))) for (const l of levels) {
  const S = readFull({ play: p.id, part: process.env['PART'] ?? partsOf(p)[0], defense: process.env['DEFENSE'] ?? 'zone', same: false, down: Number(process.env['DOWN'] ?? '1'), distance: Number(process.env['TOGO'] ?? '10') });
  const F = new FullSession(S, 4242, new DialMinds(lib));
  // WHO=<groups of the screen, commas between>: only they are learned, the rest stay on today's AI.
  const who = process.env['WHO']?.split(',').flatMap((g) => groupOf(g as GroupId, F.spots)) ?? CORE_MEN;
  S.dials = l === 'ai' ? {} : setDials({}, who, { learning: l, strength: 'line', keeps: false });
  let yards = 0, epa = 0, ok = 0, lost = 0, sacks = 0, threw = 0, throws = 0, secs = 0;
  for (let i = 0; i < N; i++) {
    F.begin();
    let s = F.fresh;
    s = step(s, [...F.inputs(s), { type: 'snap' }], F.config);
    let at = -1;
    for (let k = 0; k < 600 && s.phase !== 'resolved'; k++) { s = step(s, F.inputs(s), F.config); if (at < 0 && s.events.some((e) => (e.type as string) === 'throw')) at = (s.timeMs - (s.snapTimeMs ?? 0)) / 1000; }
    const r = F.end(s), why = s.result?.reason ?? 'never ended';
    yards += r.yards; epa += r.epa; ok += r.outcome !== 'incomplete' && r.yards > 0 ? 1 : 0;
    lost += /intercept|fumble|turnover/i.test(`${why} ${r.outcome}`) ? 1 : 0; sacks += /sack/i.test(`${why} ${r.outcome}`) ? 1 : 0;
    if (at >= 0) { threw += at; throws++; }
    secs += (s.timeMs - (s.snapTimeMs ?? 0)) / 1000;
  }
  const a = all.get(`${p.type} ${l}`) ?? [0, 0, 0, 0]; [yards, epa, ok, N].forEach((v, i) => (a[i]! += v)); all.set(`${p.type} ${l}`, a);
  if (!process.env['SHORT']) console.log([p.label, l, (yards / N).toFixed(1), (epa / N).toFixed(2), `${Math.round((100 * ok) / N)}%`, lost, sacks, throws ? `${(threw / throws).toFixed(1)} (${throws})` : '-', (secs / N).toFixed(1)].join(' | '));
}
for (const [k, [y, e, o, n]] of all) console.log(`all ${k}: ${(y! / n!).toFixed(1)} yards, ${(e! / n!).toFixed(2)} epa, ${Math.round((100 * o!) / n!)}%`);
