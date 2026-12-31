import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, runPlay, type SimEvent } from '../../../engine/src';
import { coachingOf, newWorld, newSeason, staffsOf, startGame, emptyTape } from '../../../src/league';
import { applySandbox } from '../../../src/league/sandbox';
import type { LeagueSpeed } from '../../../src/league/adapt/speed';
import { franchiseOf } from '../../../src/league/saved';
import { AdMemory } from '../../../src/game/next/ad_plan';
import { DEFAULT_AD_IDEAS } from '../../../src/game/next/ad_ideas';
import { leagueCheck, smartLeaguePlay } from '../../../src/game/next/ao_calls';
import { liveStaffOf } from '../../../src/game/staff_calls';
import { newGame, nextPlay } from '../../../src/game/session';
import { seasonStaffOf } from '../../../src/client/franchise/season';
import { SMALL, smallFranchise } from '../../league/fixtures';

/** The games you play in a league whose sides adapt at different speeds (docs/decisions/adaptation_speed.md). */

const base = DEFAULT_GAME_CONFIG;
const watched = (rate: number | undefined, n = 8): AdMemory => {
  const m = new AdMemory({ ...DEFAULT_AD_IDEAS, enabled: true }, {}, rate);
  for (let i = 0; i < n; i++) {
    const np = nextPlay(newGame(900 + i, base), base), events: SimEvent[] = [];
    const r = runPlay({ config: np.config, setup: np.setup, inputs: [{ tick: 0, input: { type: 'callPlay', playId: 'power' } }, { tick: 1, input: { type: 'snap' } }], inputsAt: (s) => (events.push(...s.events), []), log: false });
    m.saw(r.state, [...events, ...r.state.events], np, 'power');
  }
  return m;
};
const world = (speed: LeagueSpeed) => applySandbox(newWorld(smallFranchise(11), { adaptive: true }), { speed });

describe('their defense on you', () => {
  it('puts every snap on film at Normal and Fast, every other one at Slow, none at Off, when it practices nothing either', () => {
    const n = watched(undefined).seen.length;
    expect(n).toBeGreaterThan(5);
    expect(watched(2).seen.length).toBe(n);
    expect(watched(0.5).seen.length).toBe(Math.ceil(n / 2));
    expect(watched(0).seen).toEqual([]);
    expect(watched(0).practice(1)).toBeNull();
    expect(watched(1).practice(1)).not.toBeNull();
  });
});

describe('their offense against you', () => {
  it('a staff knows its league’s speed; Normal says nothing', () => {
    const w = world({ defense: 'slow' }), t = w.franchise.league.teams.map((x) => x.id);
    expect(liveStaffOf(franchiseOf(w, t[0]!), t[0]!, t[1]!)!.rates).toEqual({ offense: 1, defense: 0.5 });
    expect(liveStaffOf(franchiseOf(world({}), t[0]!), t[0]!, t[1]!)).not.toHaveProperty('rates');
    // With the season's film on it too (the screen's own loop).
    const f = franchiseOf(w, t[0]!), s = { ...newSeason(f, SMALL), tape: emptyTape() };
    expect(seasonStaffOf(f, s, t[0]!, t[1]!)!.rates).toEqual({ offense: 1, defense: 0.5 });
  });

  it('at Off its staff’s own call stands and it checks out of nothing; at any other speed it reads you as ever', () => {
    const run = (speed: LeagueSpeed) => {
      const w = world(speed), t = w.franchise.league.teams.map((x) => x.id), c = coachingOf(w)!;
      const g = startGame(w.franchise, t[0]!, t[1]!, 5, { config: SMALL.game, log: true, staffs: staffsOf(c, t[0]!, t[1]!, emptyTape())!, ep: c.ep });
      for (let i = 0; i < 6; i++) g.step();
      let p = g.peek();
      while (p && p.kind !== 'snap') { g.step(); p = g.peek(); }
      return { call: smartLeaguePlay(g.view(), p!), check: leagueCheck(g.view(), p!) };
    };
    expect(run({ offense: 'off' })).toEqual({ call: null, check: { saw: false, play: null } });
    expect(run({ offense: 'slow', defense: 'off' }).call).not.toBeNull();
  });
});
