import { describe, expect, it } from 'vitest';
import { generateFranchise, type FranchiseState } from '../../src/franchise';
import { playGame } from '../../src/league/match';
import { DEFAULT_INJURY_CONFIG, type InjuryConfig } from '../../src/league/config';
import { liveInjuries } from '../../src/league/myseason';
import { SMALL } from './fixtures';

const franchise = (): FranchiseState => { const f = generateFranchise(21, { league: { conferences: 1, divisionsPerConference: 2, teamsPerDivision: 2 } }); return { ...f, userTeamId: f.league.teams[0]!.id }; };
/** Every contact's base chance × `k` (a game shows injuries without playing hundreds). */
const scaled = (k: number): InjuryConfig => ({ ...DEFAULT_INJURY_CONFIG, contact: Object.fromEntries(Object.entries(DEFAULT_INJURY_CONFIG.contact).map(([c, v]) => [c, { ...v, base: v.base * k }])) as InjuryConfig['contact'] });

describe('injuries in a game you play', () => {
  const f = franchise(), [a, b] = [f.league.teams[0]!.id, f.league.teams[1]!.id];
  const games = [11, 12, 13, 14].map((seed) => ({ seed, r: playGame(f, a, b, seed, { config: { ...SMALL.game, injury: scaled(20) }, log: {} }) }));

  it('the league’s own rule on the snaps of the game’s log: the right teams, the same game the same injuries, none at zero', () => {
    for (const { seed, r } of games) {
      const hurt = liveInjuries(f, r.log!, [a, b], seed, scaled(20));
      expect(liveInjuries(f, r.log!, [a, b], seed, scaled(20))).toEqual(hurt);
      expect(liveInjuries(f, r.log!, [a, b], seed, scaled(0))).toEqual([]);
      for (const i of hurt) {
        expect(f.players[i.id]).toBeTruthy();
        expect(f.rosters[i.team]!.active).toContain(i.id);
        expect(i.vs).toBe(i.team === a ? b : a);
        expect(i.weeks).toBeGreaterThanOrEqual(0);
      }
      expect(new Set(hurt.map((i) => i.id)).size).toBe(hurt.length);
    }
  }, 120_000);

  it('about as many as the sim rolls on the same games', () => {
    const live = games.reduce((n, { seed, r }) => n + liveInjuries(f, r.log!, [a, b], seed, scaled(20)).length, 0);
    const sim = games.reduce((n, { r }) => n + r.injuries.length, 0);
    expect(sim).toBeGreaterThan(4);
    // Same contacts, other draws; the sim also takes a hurt man out (no more contacts for him), the screen can't.
    expect(live).toBeGreaterThan(sim * 0.5);
    expect(live).toBeLessThan(sim * 2);
  }, 120_000);
});
