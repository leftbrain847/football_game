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

const ticks1 = (cfg: ResolvedConfig, seed: number): PlayState => feed(play(cfg, { ...SETUP, seed, yardsToGoal: 70 }), [{ type: 'setRun', runId: 'toss', dir: 1 }, { type: 'snap' }], cfg);

describe('wide runs', () => {
  it('a man pulls to the side with one to spare (the tight end\'s); to the other, and inside, the run is blocked as before', () => {
    for (const id of ['sweep', 'toss']) {
      const line = ticks(on, id, 1, 1)[0]!.line!;
      expect(line.pullers).toHaveLength(1);
      expect(line.ru!.wide).toBeDefined();
      const away = ticks(on, id, 1, -1)[0]!.line!;
      expect(away).toEqual(ticks(plain, id, 1, -1)[0]!.line!);
      expect(away.pullers).toBeUndefined();
    }
    for (const id of ['insideZone', 'outsideZone', 'draw']) for (const dir of [1, -1] as const) expect(ticks(on, id, 1, dir)[0]!.line!.pullers).toBeUndefined();
  });

  it('he is outside the back and at the line or past it, near the time the back gets there', () => {
    let ahead = 0, n = 0;
    const dir = 1;
    for (let seed = 1; seed <= 40; seed++) {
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

  it('he blocks a linebacker on most of them, and fewer with no arms to do it', () => {
    const blocks = (cfg: ResolvedConfig): number => {
      let n = 0;
      for (const id of ['sweep', 'toss']) for (let seed = 1; seed <= 40; seed++) {
        const all = ticks(cfg, id, seed, 1), puller = all[0]!.line!.pullers![0]!;
        if (all.some((s) => s.line?.engagements.some((e) => e.blockerIds.includes(puller) && man(s, e.rusherId).role === 'LB'))) n++;
      }
      return n / 80;
    };
    const with_ = blocks(on);
    expect(with_).toBeGreaterThan(0.5);
    expect(with_).toBeGreaterThan(blocks(RU({ lead: { armsYds: 0 } })) + 0.15);
  });

  it('how often a lineman chases on one is its own number', () => {
    const share = (cfg: ResolvedConfig): number => {
      let n = 0, all = 0;
      for (let seed = 1; seed <= 150; seed++) for (const f of Object.values(ticks1(cfg, seed).line!.ru!.fights)) (all++, f === 'chase' && n++);
      return n / all;
    };
    expect(share(RU({ wide: { chase: 1 } }))).toBeGreaterThan(0.99);
    expect(share(RU({ wide: { chase: 0 } }))).toBe(0);
  });

  it('he drops off the line first, runs behind it, and heads for the edge, not for the ball', () => {
    const W = on.next.ru.wide;
    const all = ticks(on, 'toss', 4, 1), puller = all[0]!.line!.pullers![0]!, los = all[0]!.losY;
    const start = man(all[0]!, puller);
    // The first live tick sets his step.
    const stepped = all.find((s) => man(s, puller).vel.y < -1)!;
    expect(stepped.timeMs - all[0]!.timeMs).toBeLessThanOrEqual(3 * on.sim.tickMs);
    expect(man(stepped, puller).vel.x).toBeGreaterThan(W.outYdsPerS * 0.7);
    const depth = (cfg: ResolvedConfig): number => Math.min(...ticks(cfg, 'toss', 4, 1).slice(0, 18).map((s) => man(s, puller).pos.y)) - los;
    expect(depth(on)).toBeLessThan(start.pos.y - los - 0.3);
    expect(depth(RU({ wide: { depthYds: 3 } }))).toBeLessThan(depth(on) - 0.2);
    // Half way there the back is well inside him, and he keeps going out.
    const mid = all[16]!, later = all[20]!;
    expect(man(mid, puller).pos.x).toBeGreaterThan(man(mid, 'o5').pos.x + 1.5);
    expect(man(later, puller).pos.x).toBeGreaterThan(man(mid, puller).pos.x);
  });

  it('no more men pull than `maxPullers`, and the men who lead are never on a double team', () => {
    expect(ticks(RU({ wide: { maxPullers: 0 } }), 'sweep', 1, 1)[0]!.line!.ru!.wide).toBeUndefined();
    const line = ticks(on, 'sweep', 1, 1)[0]!.line!;
    for (const c of line.ru!.combos) for (const p of line.pullers!) expect([c.climberId, c.postId]).not.toContain(p);
    // He has the linebacker nearest the hole.
    const s = ticks(on, 'sweep', 1, 1)[0]!;
    const lbs = line.rushers.map((id) => man(s, id)).filter((d) => d.role === 'LB').sort((a, b) => Math.abs(a.pos.x - line.ru!.wide!) - Math.abs(b.pos.x - line.ru!.wide!));
    expect(line.assignments[line.pullers![0]!]).toBe(lbs[0]!.id);
  });

  it('only the men who lead reach further: with nobody pulling the number changes nothing', () => {
    const far = RU({ lead: { armsYds: 2 } });
    for (const id of ['insideZone', 'outsideZone', 'draw']) expect(JSON.stringify(ticks(far, id, 3, 1).at(-1))).toBe(JSON.stringify(ticks(on, id, 3, 1).at(-1)));
    expect(JSON.stringify(ticks(far, 'sweep', 3, 1).at(-1))).not.toBe(JSON.stringify(ticks(on, 'sweep', 3, 1).at(-1)));
  });

  it('nobody jumps on the way round', () => {
    let worst = 0;
    for (const id of ['sweep', 'toss']) for (let seed = 1; seed <= 8; seed++) {
      const all = ticks(on, id, seed, 1).filter((s) => s.phase === 'live');
      for (let i = 1; i < all.length; i++) for (const d of all[i]!.disks) if (d.role === 'OL') worst = Math.max(worst, distance(d.pos, man(all[i - 1]!, d.id).pos));
    }
    expect(worst).toBeLessThan(0.7);
  });
});
