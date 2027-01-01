import { it } from 'vitest';
import { deepMerge, type DeepPartial, type LayeredConfig } from '../../engine/src';
import { DEFAULT_DIFFICULTY, readsOf, type DifficultyId } from '../../src/game/difficulty';
import { READS_AS_BUILT, type ReadLevels } from '../../src/game/next/ad_level';
import { AD_WORDS, AdMemory } from '../../src/game/next/ad_plan';
import { NEXT_FEATURES } from '../../src/game/next';
import { base } from '../game/difficulty_harness';
import { addSnap, emptyTally, playSnap, snapOf, type CellSpec, type Tally } from './next/measure';
import { ORDINARY, type Person } from './next/person';

/**
 * How Smarter defense reads you at each difficulty (docs/decisions/difficulty.md): scripted people (./next/person.ts), `GAMES` games of 30
 * snaps, each with a blank film, on the game screen's path with every ready Next feature on. The same snaps three ways: Smarter defense
 * off, as built (every level the same), and by the level. Yards a snap with a standard error, and the snap at which the line first says
 * they are onto you, and at which they first send a man, in the middle game (none: in fewer than half).
 * `GAMES=20 LEVELS=pro HABITS=power npm run tune -- test/realism/ad_level` (`PRACTICE=0`: nothing drawn up between drives).
 */
const merge = (ls: readonly DeepPartial<LayeredConfig>[]): DeepPartial<LayeredConfig> => ls.reduce<DeepPartial<LayeredConfig>>((a, l) => deepMerge(a, l), {});
const AD = NEXT_FEATURES.find((f) => f.id === 'ad')!.layer, REST = NEXT_FEATURES.filter((f) => f.ready && f.id !== 'ad').map((f) => f.id).join(',');
const SNAPS = 30, DRIVE = 6;

it('a habit at each level', { timeout: 14_400_000 }, () => {
  const games = Number(process.env.GAMES ?? 20), seed = Number(process.env.SEED ?? 5113), practice = process.env.PRACTICE !== '0';
  const levels = (process.env.LEVELS ?? DEFAULT_DIFFICULTY.levels.map((l) => l.id).join(',')).split(',') as DifficultyId[];
  const habits = (process.env.HABITS ?? 'power,slants:H,slants+mesh+power+fourVerticals+insideZone+stick').split(',');
  for (const h of habits) for (const level of levels) {
    const plays = h.split('+'), arms: [string, ReadLevels | null][] = [['off', null], ['as built', READS_AS_BUILT], ['by level', readsOf({ run: level, pass: level })]];
    const out = arms.map(([name, reads]) => {
      const t = emptyTally(), per: number[] = [], said: number[] = [], man: number[] = [];
      let swaps = 0;
      for (let g = 0; g < games; g++) {
        const m = new AdMemory();
        let yds = 0, s1 = Infinity, m1 = Infinity;
        for (let k = 0; k < SNAPS; k++) {
          const [playId, slot] = plays[(k * 7 + g) % plays.length]!.split(':') as [string, 'H' | undefined], i = 40_000 + g * 100 + k;
          const person: Person = slot ? { id: 'rote', pass: { kind: 'rote', slot, atMs: 1900 }, carry: { kind: 'thumb' } } : ORDINARY, spec: CellSpec = { playId, person, level, features: REST };
          const last = reads ? m.lineUp<CellSpec>({ ...spec, extra: AD }, (c) => snapOf(c, i, seed).n, base, (call, ls) => ({ ...spec, ...(call ? { coverage: call.coverage, blitzers: call.blitzers } : {}), extra: merge([AD, ...ls]) }), undefined, reads) : spec;
          const words = reads ? m.words() : null;
          if (reads && m.answered()?.swapped) swaps++;
          if (words && (Object.values(AD_WORDS.key) as string[]).includes(words)) s1 = Math.min(s1, k + 1);
          if (words && (Object.values(AD_WORDS.on) as string[]).includes(words)) m1 = Math.min(m1, k + 1);
          const r = playSnap(last, i, seed);
          addSnap(t, i, r);
          yds += r.end.result!.yards;
          if (!reads) continue;
          m.saw(r.end, r.events, snapOf(last, i, seed).n, playId);
          if (practice && k % DRIVE === DRIVE - 1) for (const _ of m.practice(seed + g * 31 + k) ?? []) void _;
        }
        per.push(yds / SNAPS); said.push(s1); man.push(m1);
      }
      const mean = per.reduce((a, b) => a + b, 0) / games, se = Math.sqrt(per.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, games - 1) / games);
      const mid = (a: number[]): string => { const v = [...a].sort((x, y) => x - y)[Math.floor((a.length - 1) / 2)]!; return v === Infinity ? 'none' : String(v); };
      return { per, t: t as Tally, line: `${name} ${mean.toFixed(2)} ±${se.toFixed(2)}${reads ? ` (said ${mid(said)}, man ${mid(man)}, swaps ${Math.round((100 * swaps) / (games * SNAPS))}%)` : ''}` };
    });
    // The same snaps, so the change is known much better than either number.
    const d = out[2]!.per.map((y, g) => y - out[1]!.per[g]!), dm = d.reduce((a, b) => a + b, 0) / games, dse = Math.sqrt(d.reduce((a, b) => a + (b - dm) ** 2, 0) / Math.max(1, games - 1) / games);
    console.log(`${h.slice(0, 24).padEnd(25)}${level.padEnd(11)}${out.map((o) => o.line).join('  |  ')}  |  change ${dm >= 0 ? '+' : ''}${dm.toFixed(2)} ±${dse.toFixed(2)}`);
  }
});
