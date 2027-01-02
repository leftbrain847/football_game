/**
 * Does more learning make a man better? Every drill with trained levels: each level of one man against the other man
 * empty and at 20,000 reps, full assignment, nobody trying things out. N=200 (bundle with esbuild, --alias:3d_engine=./vendor/3d_engine).
 */
import { DRILLS } from '../../src/game/learned/drills';
import { brainDriver, playRep } from '../../src/game/learned/rep';
import { freshNets, mindOf, readStages } from '../../src/game/learned/session';
import type { Net } from '../../src/game/learned/net';
const N = Number(process.env['N'] ?? '200'), asks = { back: 'line', tackler: 'line' } as const;
for (const d of DRILLS) {
  const file = await d.trained?.().catch(() => null), stages = readStages((file as { default?: unknown } | null)?.default ?? file, d);
  if (!stages.length) { console.log(`${d.words.title}: no trained levels`); continue; }
  const none = freshNets(1, undefined, d), net = (reps: number, side: 'back' | 'tackler'): Net => (reps ? mindOf(stages.find((s) => s.reps === reps)![side], side, d)! : none[side]);
  const rate = (b: number, t: number): number => {
    let made = 0;
    for (let i = 0; i < N; i++) {
      const s = 910_000_000 + i, x = playRep(s, d.draw(s, null), (c) => ({ back: brainDriver(net(b, 'back'), c, s), tackler: brainDriver(net(t, 'tackler'), c, s) }), asks, d);
      made += d.tell(x.state, d.draw(s, null).sit, d.men(x.state)).made ? 1 : 0;
    }
    return Math.round((100 * made) / N);
  };
  const levels = [0, ...stages.map((s) => s.reps).filter((r) => r)], top = levels.at(-1)!;
  console.log(`${d.words.title} (any goal; ${d.words.man.back} succeeds, %)`);
  console.log('  level            ', levels.join('  '));
  console.log(`  ${d.words.man.back} v empty   `, levels.map((l) => rate(l, 0)).join('  '));
  console.log(`  ${d.words.man.back} v ${top} `, levels.map((l) => rate(l, top)).join('  '));
  console.log(`  ${top} v ${d.words.man.tackler} at level`, levels.map((l) => rate(top, l)).join('  '));
}
