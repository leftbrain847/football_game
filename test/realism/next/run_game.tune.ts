import { it } from 'vitest';
import { deepMerge, type DeepPartial, type LayeredConfig } from '../../../engine/src';
import { DEFAULT_AD_IDEAS } from '../../../src/game/next/ad_ideas';
import { AdMemory } from '../../../src/game/next/ad_plan';
import { base } from '../../game/difficulty_harness';
import { carryScript } from './carry';
import { addSnap, emptyTally, playSnap, snapOf, type CellSpec, type Tally } from './measure';
import { ORDINARY } from './person';

/**
 * A habit on the ground over a whole game, against a defense that learns nothing, Smarter defense as shipped, and that
 * plus the answers it draws up between drives: does the habit still pay once it has been seen? `GAMES` games of `SNAPS`
 * snaps with a break every `DRIVE`, the same snaps for all three.
 * `HABITS=toss|none|sideways 1500` (play, passer, carrier; `&` between plays mixes them),
 * `GAMES=20 npm run tune -- test/realism/next/run_game`. Which way he went wide is in the carrier's own script.
 */
const env = process.env, merge = (ls: readonly DeepPartial<LayeredConfig>[]): DeepPartial<LayeredConfig> => ls.reduce<DeepPartial<LayeredConfig>>((a, l) => deepMerge(a, l), {});

it('a ground habit, a game at a time', { timeout: 7_200_000 }, () => {
  const games = Number(env.GAMES ?? 12), seed = Number(env.SEED ?? 8101), n = Number(env.SNAPS ?? 40), drive = Number(env.DRIVE ?? 6), Q = 4, over = JSON.parse(env.OVER ?? '{}') as DeepPartial<LayeredConfig>;
  const out: string[] = ['habit, then yards and expected points a snap by quarter: no learning | as shipped | with answers drawn up'];
  for (const h of (env.HABITS ?? 'toss|none|sideways 1500').split(',')) {
    const plays = h.split('&').map((x: string): CellSpec => { const [playId, keeper, carry] = x.split('|') as [string, string, string]; return { playId, person: ORDINARY, script: () => carryScript(keeper, carry), features: 'ready', extra: over }; });
    const t = [0, 1, 2].map(() => Array.from({ length: Q }, emptyTally));
    for (let g = 0; g < games; g++) {
      const mems = [null, new AdMemory(), new AdMemory({ ...DEFAULT_AD_IDEAS, enabled: true })];
      for (let k = 0; k < n; k++) {
        const i = 60_000 + g * 100 + k, q = Math.floor((k * Q) / n), spec = plays[(k * 7 + g) % plays.length]!;
        mems.forEach((m, a) => {
          const s = !m ? { ...spec, extra: deepMerge(over, { next: { ad: { enabled: false } } }) } : m.lineUp<CellSpec>(spec, (c) => snapOf(c, i, seed).n, base, (call, ls) => ({ ...spec, ...(call ? { coverage: call.coverage, blitzers: call.blitzers } : {}), extra: merge([over, ...ls]) }));
          const r = playSnap(s, i, seed);
          addSnap(t[a]![q]!, i, r);
          m?.saw(r.end, r.events, snapOf(s, i, seed).n, spec.playId);
        });
        if (k % drive === drive - 1) for (const _ of mems[2]!.practice(seed + g)!) void _;
      }
    }
    const cell = (x: Tally): string => { const m = x.epa / x.n, se = Math.sqrt(Math.max(0, x.epa2 / x.n - m * m) / x.n); return `${(x.yds / x.n).toFixed(1).padStart(5)}y ${m.toFixed(2).padStart(5)}±${se.toFixed(2)}`; };
    out.push(h, ...Array.from({ length: Q }, (_, q) => `   quarter ${q + 1}: ${t.map((a) => cell(a[q]!)).join(' | ')}`));
  }
  console.log(out.join('\n'));
});
