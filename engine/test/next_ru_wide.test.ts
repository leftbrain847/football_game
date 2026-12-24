/** Wide runs with `next.ru.wide` (lane RU): the line pins down, the spare man pulls round the edge and is out in front. */
import { describe, expect, it } from 'vitest';
import { distance, step, type DeepPartial, type GameConfig, type PlayState, type ResolvedConfig, type Stone } from '../src';
import { SETUP, feed, fullConfig, play } from './helpers';

const RU = (ru: DeepPartial<GameConfig['next']['ru']>): ResolvedConfig => fullConfig({ next: { ru: { enabled: true, ...ru } } });
const on = RU({}), plain = RU({ wide: { enabled: false } });
const man = (s: PlayState, id: string): Stone => s.disks.find((d) => d.id === id)!;

function ticks(cfg: ResolvedConfig, runId: string, seed: number, dir: 1 | -1): PlayState[] {
  let s = feed(play(cfg, { ...SETUP, seed, yardsToGoal: 70 }), [{ type: 'setRun', runId, dir }, { type: 'snap' }], cfg);
  const out = [s];
  for (let k = 0; k < 400 && s.phase === 'live'; k++) out.push((s = step(s, [], cfg)));
  return out;
}

describe('wide runs', () => {
  it('a man pulls on sweep and toss, both ways, and nobody does on a run inside', () => {
    for (const dir of [1, -1] as const) {
      for (const id of ['sweep', 'toss']) {
        const line = ticks(on, id, 1, dir)[0]!.line!;
        expect(line.pullers?.length).toBeGreaterThan(0);
        expect(line.ru!.wide).toBeDefined();
        expect(new Set(line.pullers).size).toBe(line.pullers!.length);
      }
      for (const id of ['insideZone', 'outsideZone', 'draw']) expect(ticks(on, id, 1, dir)[0]!.line!.pullers).toBeUndefined();
    }
  });

  it('he is outside the back and at the line or past it, near the time the back gets there', () => {
    let ahead = 0, n = 0;
    for (const dir of [1, -1] as const) for (let seed = 1; seed <= 20; seed++) {
      const all = ticks(on, 'toss', seed, dir);
      const pullers = all[0]!.line!.pullers!;
      const at = all.find((s) => s.yac && man(s, s.yac.carrierId).pos.y > s.losY - 0.5);
      if (!at) continue;
      n++;
      const back = man(at, at.yac!.carrierId);
      if (pullers.some((id) => (man(at, id).pos.x - back.pos.x) * dir > 0 && man(at, id).pos.y > at.losY - 1)) ahead++;
    }
    expect(n).toBeGreaterThan(25);
    expect(ahead / n).toBeGreaterThan(0.6);
  });

  it('linebackers are blocked more often on a toss than without it', () => {
    const blocked = (cfg: ResolvedConfig): number => {
      let n = 0;
      for (const dir of [1, -1] as const) for (let seed = 1; seed <= 30; seed++) {
        const hit = new Set<string>();
        for (const s of ticks(cfg, 'toss', seed, dir)) for (const e of s.line?.engagements ?? []) if (man(s, e.rusherId).role === 'LB') hit.add(e.rusherId);
        n += hit.size;
      }
      return n;
    };
    expect(blocked(on)).toBeGreaterThan(blocked(plain) * 1.2);
  });

  it('nobody jumps on the way round', () => {
    let worst = 0;
    for (const id of ['sweep', 'toss']) for (let seed = 1; seed <= 8; seed++) {
      const all = ticks(on, id, seed, seed % 2 ? 1 : -1).filter((s) => s.phase === 'live');
      for (let i = 1; i < all.length; i++) for (const d of all[i]!.disks) if (d.role === 'OL') worst = Math.max(worst, distance(d.pos, man(all[i - 1]!, d.id).pos));
    }
    expect(worst).toBeLessThan(0.7);
  });
});
