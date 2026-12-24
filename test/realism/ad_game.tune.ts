import { it } from 'vitest';
import { deepMerge, type DeepPartial, type LayeredConfig } from '../../engine/src';
import { AdMemory } from '../../src/game/next/ad_plan';
import { base } from '../game/difficulty_harness';
import { addSnap, emptyTally, paired, playSnap, snapOf, type CellSpec, type Tally } from './next/measure';
import { ORDINARY, type Person } from './next/person';

/**
 * Smarter defense against a person with one habit, game after game (docs/decisions/next_ad.md): the scripted people of
 * ./next/person.ts at the default difficulty, `GAMES` games of 30 snaps. Each game starts with a blank film and the
 * defense learns as the screen's does (`AdMemory`); the same snaps are played with the switch off. Read across: what the
 * habit makes in its first ten snaps, its second and its third. `GAMES=30 npm run tune -- test/realism/ad_game`
 * (`FEATURES=tk,cv` puts other Next features on in both; `HABITS=slants:H,power`, `OVER='{...}'` over `next.ad`).
 */
const ON = { next: { ad: { enabled: true, ...JSON.parse(process.env.OVER ?? '{}') } } } as DeepPartial<LayeredConfig>;
const merge = (ls: readonly DeepPartial<LayeredConfig>[]): DeepPartial<LayeredConfig> => ls.reduce<DeepPartial<LayeredConfig>>((a, l) => deepMerge(a, l), {});

it('a habit, thirty snaps a game', { timeout: 7_200_000 }, () => {
  const games = Number(process.env.GAMES ?? 20), seed = Number(process.env.SEED ?? 7301), third = 10;
  const habits = (process.env.HABITS ?? 'insideZone,power,slants:H,mesh:H,stick:Y,fourVerticals:H,paBoot:H,slants+mesh+power+fourVerticals+paBoot').split(',');
  const out: string[] = [];
  for (const h of habits) {
    const plays = h.split('+'), off = [0, 1, 2].map(emptyTally), on = [0, 1, 2].map(emptyTally);
    for (let g = 0; g < games; g++) {
      const memory = new AdMemory();
      for (let k = 0; k < third * 3; k++) {
        const [playId, slot] = plays[(k * 7 + g) % plays.length]!.split(':') as [string, 'H' | undefined], i = 40_000 + g * 100 + k, part = Math.floor(k / third);
        const person: Person = slot ? { id: 'rote', pass: { kind: 'rote', slot, atMs: Number(process.env.MS ?? 1900) }, carry: { kind: 'thumb' } } : ORDINARY, spec: CellSpec = { playId, person, features: process.env.FEATURES ?? '' };
        addSnap(off[part]!, i, playSnap(spec, i, seed));
        const last = memory.lineUp<CellSpec>({ ...spec, extra: ON }, (c) => snapOf(c, i, seed).n, base, (call, ls) => ({ ...spec, ...(call ? { coverage: call.coverage, blitzers: call.blitzers } : {}), extra: merge([ON, ...ls]) }));
        const r = playSnap(last, i, seed);
        addSnap(on[part]!, i, r);
        memory.saw(r.end, r.events, snapOf(last, i, seed).n, playId);
      }
    }
    const cell = (a: Tally, b: Tally) => { const p = paired(a, b); return `${(a.yds / a.n).toFixed(1).padStart(5)} to ${(b.yds / b.n).toFixed(1).padStart(4)}y  ${p.diff >= 0 ? '+' : ''}${p.diff.toFixed(2)} ±${p.se.toFixed(2)}`; };
    out.push(`${h.slice(0, 22).padEnd(24)}${off.map((a, x) => cell(a, on[x]!).padEnd(32)).join('')}`);
  }
  console.log([`${'habit'.padEnd(24)}${['snaps 1-10', '11-20', '21-30'].map((x) => x.padEnd(32)).join('')}`, ...out].join('\n'));
});
