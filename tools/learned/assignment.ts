/**
 * Does the assignment dial change anything? Every drill, both men at LEVEL (20,000) reps: each man in turn at every
 * setting, the other on full. How often the offense's man did his job, and the offense's EPA a rep. N=400
 * (bundle with esbuild, --alias:3d_engine=./vendor/3d_engine).
 */
import { DRILLS } from '../../src/game/learned/drills';
import { ASSIGNMENTS, type Assignment, type Assignments } from '../../src/game/learned/drill';
import { brainDriver, playRep } from '../../src/game/learned/rep';
import { mindOf, readStages } from '../../src/game/learned/session';
const N = Number(process.env['N'] ?? '400'), LEVEL = Number(process.env['LEVEL'] ?? '20000');
for (const d of DRILLS) {
  const file = await d.trained?.().catch(() => null), st = readStages((file as { default?: unknown } | null)?.default ?? file, d).find((s) => s.reps === LEVEL);
  if (!st) { console.log(`${d.words.title}: no such level`); continue; }
  const back = mindOf(st.back, 'back', d)!, tackler = mindOf(st.tackler, 'tackler', d)!;
  const play = (asks: Assignments): string => {
    let made = 0, epa = 0;
    for (let i = 0; i < N; i++) {
      const s = 920_000_000 + i, r = d.draw(s, null), x = playRep(s, r, (c) => ({ back: brainDriver(back, c, s), tackler: brainDriver(tackler, c, s) }), asks, d);
      made += d.tell(x.state, r.sit, d.men(x.state)).made ? 1 : 0; epa += x.epa;
    }
    return `${Math.round((100 * made) / N)}% ${epa / N >= 0 ? '+' : ''}${(epa / N).toFixed(2)}`;
  };
  console.log(`${d.words.title}: ${ASSIGNMENTS.join(' | ')}`);
  console.log(`  ${d.words.man.back}:`, ASSIGNMENTS.map((a: Assignment) => play({ back: a, tackler: 'line' })).join(' | '));
  console.log(`  ${d.words.man.tackler}:`, ASSIGNMENTS.map((a: Assignment) => play({ back: 'line', tackler: a })).join(' | '));
}
