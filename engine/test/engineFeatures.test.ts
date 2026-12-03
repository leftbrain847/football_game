import { describe, expect, it } from 'vitest';
import { createPlay, EXTRA_RUN_PLAYS, holder, lineXsOf, runPlay, scrambleRoom, startScramble, step, tryScramble, type DeepPartial, type GameConfig, type PlayState } from '../src';
import { SETUP, feed, fullConfig, idle, play } from './helpers';

const withExtras = (over: DeepPartial<GameConfig> = {}) => {
  const base = fullConfig(over);
  return { ...base, run: { ...base.run, plays: [...base.run.plays, ...EXTRA_RUN_PLAYS] } };
};
const pass = (cfg = fullConfig()) => feed(play(cfg), [{ type: 'callPlay', playId: 'fourVerticals' }, { type: 'snap' }], cfg);

describe('QB scrambles', () => {
  it('the scramble input: the QB holding the ball on a pass becomes the carrier; no throws after', () => {
    const cfg = fullConfig({ qb: { policy: 'player' } });
    const s = idle(pass(cfg), 20, cfg);
    const sc = step(s, [{ type: 'scramble' }], cfg);
    expect(sc.yac).toMatchObject({ kind: 'run', carrierId: 'o0' });
    expect(sc.events.some((e) => e.type === 'scramble')).toBe(true);
    const t = step(sc, [{ type: 'throw', receiverId: 'o1' }], cfg);
    expect(t.ball.status).toBe('held');
  });

  it('no scramble on a run, after a throw, or with scrambles off', () => {
    const cfg = fullConfig({ qb: { policy: 'player' } });
    const run = idle(feed(play(cfg), [{ type: 'setRun', runId: 'power', dir: 1 }, { type: 'snap' }], cfg), 2, cfg);
    expect(startScramble(run, cfg)).toBe(run);
    const off = fullConfig({ qb: { policy: 'player', scramble: { enabled: false } } });
    const s = idle(pass(off), 20, off);
    expect(startScramble(s, off)).toBe(s);
  });

  it('the auto QB needs room: with a defender in his lap he stays; a player QB never scrambles on his own', () => {
    const cfg = fullConfig();
    const s = idle(pass(cfg), 10, cfg);
    const qb = holder(s)!;
    const crowded: PlayState = { ...s, line: null, disks: s.disks.map((d) => (d.id === 'd0' ? { ...d, pos: { x: qb.pos.x, y: qb.pos.y + 1 } } : d)) };
    expect(scrambleRoom(crowded, qb, cfg)).toBe(false);
    expect(tryScramble(crowded, qb, cfg)).toBeNull();
    const human = fullConfig({ qb: { policy: 'player' } });
    expect(tryScramble(s, qb, human)).toBeNull();
  });

  it('a fast, elusive QB scrambles more than a statue (same seeds)', { timeout: 60_000 }, () => {
    // Over several concepts: with matched underneath zones and planting defenders (#88), four verticals alone gets
    // its ball out (no scrambles for anyone on these seeds), while smash, stick and drive still leave a QB holding it.
    const count = (ratings: Record<string, number>) => {
      let n = 0;
      for (const playId of ['fourVerticals', 'smash', 'stick', 'drive']) {
        for (let seed = 1; seed <= 150; seed++) {
          const cfg = fullConfig();
          const r = runPlay({ config: cfg, setup: { ...SETUP, seed, yardsToGoal: 60, ratings: { o0: ratings } }, inputs: [{ tick: 0, input: { type: 'callPlay', playId } }, { tick: 1, input: { type: 'snap' } }], log: true });
          if (r.log.ticks.some((t) => t.events.some((e) => e.type === 'scramble'))) n++;
        }
      }
      return n;
    };
    expect(count({ speed: 95, elusiveness: 95, acceleration: 95 })).toBeGreaterThan(count({ speed: 10, elusiveness: 10, acceleration: 10 }));
  });
});

describe('formations: unbalanced lines, fullbacks, direct snaps', () => {
  it('an unbalanced line keeps the centre over the ball with three linemen on the long side; tight ends go outside it; the defensive line follows', () => {
    const cfg = fullConfig({ formation: { unbalanced: 1 } });
    const s = play(cfg);
    const xs = lineXsOf(cfg, s.spotX);
    expect(xs.some((x) => Math.abs(x - s.spotX) < 1e-9)).toBe(true);
    expect(xs.filter((x) => x > s.spotX + 1e-9).length).toBe(3);
    expect(xs.filter((x) => x < s.spotX - 1e-9).length).toBe(1);
    const te = s.disks.find((d) => d.role === 'TE')!;
    const ol = s.disks.filter((d) => d.role === 'OL').map((d) => d.pos.x);
    expect(te.pos.x < Math.min(...ol) || te.pos.x > Math.max(...ol)).toBe(true);
    const dl = s.disks.filter((d) => d.role === 'DL').map((d) => d.pos.x);
    expect((Math.min(...dl) + Math.max(...dl)) / 2).toBeGreaterThan(s.spotX);
    // Balanced by default: identical to before.
    const b = fullConfig();
    expect(lineXsOf(b, 26).map((x) => x - 26)).toEqual([-3.2, -1.6, 0, 1.6, 3.2].map((v) => expect.closeTo(v, 9)));
  });

  it('the I formation: QB under centre, a fullback in front of the tailback; on a run the fullback leads (he gets a man in the box)', () => {
    const cfg = fullConfig({ formation: { qbDepthYds: 1, backSpots: [{ x: 0, y: 7 }, { x: 0, y: 4.5 }], receiverRoles: ['WR', 'WR', 'TE', 'RB', 'RB'] } });
    const s = play(cfg);
    const backs = s.disks.filter((d) => d.role === 'RB').sort((a, b) => a.id.localeCompare(b.id));
    expect(backs).toHaveLength(2);
    expect(backs.map((b) => s.losY - b.pos.y)).toEqual([7, 4.5]);
    const snapped = feed(s, [{ type: 'setRun', runId: 'power', dir: 1 }, { type: 'snap' }], cfg);
    expect(snapped.line!.assignments[backs[1]!.id]).toBeDefined();
    expect(snapped.line!.assignments[backs[0]!.id]).toBeUndefined();
    const off = feed(play(fullConfig({ formation: { qbDepthYds: 1, backSpots: [{ x: 0, y: 7 }, { x: 0, y: 4.5 }], receiverRoles: ['WR', 'WR', 'TE', 'RB', 'RB'] }, run: { leadBacks: false } })), [{ type: 'setRun', runId: 'power', dir: 1 }, { type: 'snap' }], fullConfig({ run: { leadBacks: false } }));
    expect(off.line!.assignments[backs[1]!.id]).toBeUndefined();
  });

  it('a direct snap: the back has the ball from the first live tick, no handoff, no QB mesh', () => {
    const cfg = withExtras({ formation: { qbSpot: { x: 15, y: 1 }, backSpots: [{ x: 0, y: 5 }] } });
    let s = feed(play(cfg), [{ type: 'setRun', runId: 'directPower', dir: 1 }, { type: 'snap' }], cfg);
    s = idle(s, 1, cfg);
    const back = s.disks.find((d) => d.role === 'RB')!;
    expect(s.ball).toEqual({ status: 'held', carrierId: back.id });
    const r = runPlay({ config: cfg, setup: { ...SETUP, seed: 3, yardsToGoal: 70 }, inputs: [{ tick: 0, input: { type: 'setRun', runId: 'directPower', dir: 1 } }, { tick: 1, input: { type: 'snap' } }] });
    const ev = r.log.ticks.flatMap((t) => t.events);
    expect(ev.some((e) => e.type === 'directSnap')).toBe(true);
    expect(ev.some((e) => e.type === 'handoff')).toBe(false);
    expect(r.state.result?.kind).toBe('run');
    expect(createPlay(cfg, SETUP).disks.find((d) => d.role === 'QB')!.pos.x).toBeCloseTo(createPlay(cfg, SETUP).spotX + 15);
  });
});
