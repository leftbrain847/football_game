import { it } from 'vitest';
import { deepMerge, type DeepPartial, type LayeredConfig } from '../../engine/src';
import { DEFAULT_AD_IDEAS, type AdIdeasConfig } from '../../src/game/next/ad_ideas';
import { AD_WORDS, AdMemory } from '../../src/game/next/ad_plan';
import { base } from '../game/difficulty_harness';
import { addSnap, emptyTally, paired, playSnap, snapOf, type CellSpec, type Tally } from './next/measure';
import { ORDINARY, READER, type Person } from './next/person';

/**
 * Their defense drawing up answers between drives, against a person with one habit (docs/decisions/defenses_learn.md):
 * Pro, every ready Next feature on, `GAMES` games of `SNAPS` snaps with a break every `DRIVE`. Three defenses on the same snaps: none
 * learning, Smarter defense (as shipped), and that plus the ideas. Read across the quarters of the game. `THEN=play:slot:ms` plays each
 * of the last quarter's snaps again with that instead (off the film), to see what the answer opens.
 * `GAMES=20 HABITS=fourVerticals:Z:1400 npm run tune -- test/realism/ad_ideas`; `OVER='{...}'` over the ideas' settings.
 */
const env = process.env, merge = (ls: readonly DeepPartial<LayeredConfig>[]): DeepPartial<LayeredConfig> => ls.reduce<DeepPartial<LayeredConfig>>((a, l) => deepMerge(a, l), {});
const cfg = deepMerge({ ...DEFAULT_AD_IDEAS, enabled: true }, JSON.parse(env.OVER ?? '{}') as DeepPartial<AdIdeasConfig>);

const specOf = (h: string): CellSpec => {
  const [playId, slot, ms] = h.split(':') as [string, 'Z' | 'read' | undefined, string | undefined];
  const person: Person = !slot ? ORDINARY : slot === 'read' ? { id: 'reader', pass: READER, carry: { kind: 'thumb' } } : { id: 'rote', pass: { kind: 'rote', slot, atMs: Number(ms ?? 1400) }, carry: { kind: 'thumb' } };
  return { playId, person, features: env.FEATURES ?? 'ready' };
};

it('a habit, a game at a time', { timeout: 7_200_000 }, () => {
  const games = Number(env.GAMES ?? 12), seed = Number(env.SEED ?? 7301), n = Number(env.SNAPS ?? 40), drive = Number(env.DRIVE ?? 6), Q = 4;
  const out = [`${'habit'.padEnd(26)}${Array.from({ length: Q }, (_, q) => `quarter ${q + 1}`.padEnd(44)).join('')}`], els = (env.THEN ?? '').split(',').filter(Boolean);
  for (const h of (env.HABITS ?? 'fourVerticals:Z:1400,stick:Z:1400,rpoStick:Z:1000').split(',')) {
    const plays = h.split('+').map(specOf), arms = ['off', 'now', 'ideas'] as const, t = Object.fromEntries(arms.map((a) => [a, Array.from({ length: Q }, emptyTally)])) as Record<(typeof arms)[number], Tally[]>;
    const opened = els.map(() => ({ now: emptyTally(), ideas: emptyTally() }));
    let ms = 0, breaks = 0, reps = 0, longest = 0, kept = 0, played = 0, late = 0;
    for (let g = 0; g < games; g++) {
      const mem = { now: new AdMemory(), ideas: new AdMemory(cfg) };
      for (let k = 0; k < n; k++) {
        const i = 40_000 + g * 100 + k, q = Math.floor((k * Q) / n), line = (s: CellSpec, m: AdMemory): CellSpec => m.lineUp<CellSpec>(s, (c) => snapOf(c, i, seed).n, base, (call, ls) => ({ ...s, ...(call ? { coverage: call.coverage, blitzers: call.blitzers } : {}), extra: merge(ls) }));
        const spec = plays[(k * 7 + g) % plays.length]!;
        addSnap(t.off[q]!, i, playSnap({ ...spec, features: (spec.features ?? '') === 'ready' ? 'ready' : spec.features!, extra: { next: { ad: { enabled: false } } } }, i, seed));
        const now = line(spec, mem.now), a = playSnap(now, i, seed);
        addSnap(t.now[q]!, i, a);
        mem.now.saw(a.end, a.events, snapOf(now, i, seed).n, spec.playId);
        const on = line(spec, mem.ideas), drawn = mem.ideas.words() === AD_WORDS.drawn, b = playSnap(on, i, seed);
        if (q === Q - 1) { late++; if (drawn) played++; }
        addSnap(t.ideas[q]!, i, b);
        mem.ideas.saw(b.end, b.events, snapOf(on, i, seed).n, spec.playId);
        if (q === Q - 1) els.forEach((x: string, e: number) => { const s = specOf(x); addSnap(opened[e]!.now, i, playSnap(line(s, mem.now), i, seed)); addSnap(opened[e]!.ideas, i, playSnap(line(s, mem.ideas), i, seed)); });
        if (k % drive === drive - 1) {
          const from = performance.now(), it = mem.ideas.practice(seed + g)!;
          breaks++;
          for (;;) { const s0 = performance.now(), d = it.next().done; longest = Math.max(longest, performance.now() - s0); if (d) break; reps++; }
          ms += performance.now() - from;
        }
      }
      if (mem.ideas.answers.length) kept++;
      if (env.SHOW && g < 3) out.push(...mem.ideas.answers.map((p) => `   ${(p.diff / p.snaps).toFixed(2)} over ${p.snaps.toFixed(0)}: ${p.design.men.map((m, s) => (m.at || m.duty ? `d${s}${m.at ? ` at ${m.at.x},${m.at.y}` : ''}${m.duty?.kind === 'cover' ? ` covers ${p.design.areas![m.duty.area]!.x},${p.design.areas![m.duty.area]!.y}` : ''}` : '')).filter(Boolean).join('; ')}`));
    }
    const y = (a: Tally): string => (a.yds / a.n).toFixed(1).padStart(5), e = (a: Tally): string => (a.epa / a.n).toFixed(2);
    out.push(`${h.slice(0, 25).padEnd(26)}${Array.from({ length: Q }, (_, q) => { const p = paired(t.now[q]!, t.ideas[q]!); return `${y(t.off[q]!)} ${y(t.now[q]!)} ${y(t.ideas[q]!)}y ${p.diff.toFixed(2)}±${p.se.toFixed(2)} (${e(t.ideas[q]!)})`.padEnd(44); }).join('')}`);
    els.forEach((x: string, k: number) => { const o = opened[k]!, p = paired(o.now, o.ideas); out.push(`   in the last quarter, ${x} instead: ${y(o.now)} to ${y(o.ideas)}y ${p.diff.toFixed(2)}±${p.se.toFixed(2)}`); });
    out.push(`   kept something in ${kept}/${games} games, played on ${((100 * played) / Math.max(1, late)).toFixed(0)}% of the last quarter; a break ${(ms / breaks).toFixed(0)} ms (${(reps / breaks).toFixed(0)} snaps), longest slice ${longest.toFixed(0)} ms`);
  }
  console.log(out.join('\n'));
});
