/** Where throws come down goes on a defense's film (src/league/adapt/landing.ts), and changes nothing else. */
import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, landingOf, resolveConfig, runPlay, type SimEvent } from '../../engine/src';
import { emptyTape, mergeTape, newSeason, startJob, weekJobs, type Tape } from '../../src/league';
import { DEFAULT_LANDING_CONFIG, hitSpots, landKey } from '../../src/league/adapt/landing';
import { SMALL, smallFranchise } from './fixtures';

const game = (on: boolean) => {
  const f = smallFranchise(11), job = weekJobs(f, newSeason(f, SMALL))[0]!;
  const run = startJob({ franchise: f, game: { ...SMALL.game, engine: { clock: { quarterSeconds: 300 } }, landing: { ...DEFAULT_LANDING_CONFIG, enabled: on } } }, job);
  while (!run.step().done);
  return { job, r: run.finish() };
};

describe('where throws come down', () => {
  it('a throw is marked where it was aimed, and a flipped play is the same spot', () => {
    const mark = (mirror: boolean) => {
      const config = resolveConfig(DEFAULT_GAME_CONFIG, { formation: { mirror } }), events: SimEvent[] = [];
      const { state } = runPlay({ config, setup: { seed: 5, down: 1, distance: 10, yardsToGoal: 60 }, inputs: [{ tick: 0, input: { type: 'callPlay', playId: 'fourVerticals' } }, { tick: 0, input: { type: 'snap' } }], inputsAt: (s) => { events.push(...s.events); return []; } });
      const all = [...events, ...state.events], t = all.find((e) => e.type === 'throw');
      return { l: landingOf(state, all), t: t?.type === 'throw' ? t.target : null, state };
    };
    const { l, t, state } = mark(false), m = mark(true);
    expect(l).not.toBeNull();
    expect(Math.abs(l!.x)).toBeCloseTo(Math.abs(t!.x - state.spotX), 0);
    expect(l!.y).toBeCloseTo(t!.y - state.losY, 0);
    expect(l!.atMs).toBeGreaterThan(0);
    // The same man on the mirrored play: the same side of the formation.
    if (m.l && m.l.to === l!.to) expect(Math.sign(m.l.x)).toBe(Math.sign(l!.x));
  });

  it('squares count from the ball, and the film lists the ones that cost most first', () => {
    expect(landKey({ x: 22, y: 27 })).toBe('3,3');
    expect(landKey({ x: -1, y: -2 })).toBe('0,-1');
    const spots = hitSpots({ '0,0': [4, 12, 1, 0, 0, -100], '3,3': [2, 50, 2, 1, 0, 600] });
    expect(spots[0]).toEqual({ x: 24, y: 28, throws: 2, yards: 50, epa: 6 });
    expect(spots).toHaveLength(2);
  });

  it('a game with it on is the same game, with both defenses\' throws on the tape; seasons add up', () => {
    const off = game(false), on = game(true), { landings, ...rest } = on.r.tape;
    expect(off.r.tape.landings).toBeUndefined();
    expect(rest).toEqual(off.r.tape);
    expect(on.r.score).toEqual(off.r.score);
    expect(Object.keys(landings!).sort()).toEqual([off.job.home, off.job.away].sort());
    const n = (t: Tape): number => Object.values(t.landings ?? {}).flatMap((m) => Object.values(m)).reduce((a, l) => a + l[0], 0);
    expect(n(on.r.tape)).toBeGreaterThan(10);
    expect(n(mergeTape(mergeTape(emptyTape(), on.r.tape), on.r.tape))).toBe(2 * n(on.r.tape));
  }, 60_000);
});
