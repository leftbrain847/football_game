import { describe, expect, it } from 'vitest';
import { addMoments, careerOf, generateFranchise, toggleFollow, type FranchiseState } from '../../src/franchise';
import { hallRows, newWorld, removePlayers, simYears, type LeagueSimConfig } from '../../src/league';
import { SMALL } from './fixtures';

const TINY = { ...SMALL, calendar: { ...SMALL.calendar, regularSeasonWeeks: 4 }, schedule: { ...SMALL.schedule, gamesPerSeason: 3, byeWindow: { first: 2, last: 3 } }, playoffs: { ...SMALL.playoffs, perConference: 2 } };
const league = (): FranchiseState => generateFranchise(21, { league: { conferences: 1, divisionsPerConference: 2, teamsPerDivision: 2 } });

describe('hall of famers keep their moments', () => {
  it('removePlayers: the remembered keep their career and follow, the rest lose both', () => {
    const f0 = league(), [a, b] = Object.keys(f0.players).sort();
    let f = addMoments(f0, [[a!, { k: 'starter', y: 2027, pos: 'QB' }], [b!, { k: 'starter', y: 2027, pos: 'RB' }]]);
    f = toggleFollow(toggleFollow(f, a!), b!);
    const out = removePlayers(f, new Set([a!, b!]), new Set([a!]));
    expect(out.players[a!]).toBeUndefined();
    expect(careerOf(out).players[a!]?.m).toEqual([{ k: 'starter', y: 2027, pos: 'QB' }]);
    expect(careerOf(out).players[b!]).toBeUndefined();
    expect(careerOf(out).follow).toEqual([a]);
  });

  it('in a simmed league the hall keeps its moments (shown on the legacy page) and other retirees keep none', () => {
    // Everyone with a league career is notable here, so the hall fills in a few seasons; the bar is the hall's own rule.
    const cfg: LeagueSimConfig = { ...TINY, history: { ...TINY.history, notableGames: 1 } };
    let start = newWorld(league(), { adaptive: false });
    // Something to remember for every player, written before the seasons start.
    start = { ...start, franchise: addMoments(start.franchise, Object.keys(start.franchise.players).map((id) => [id, { k: 'starter' as const, y: 2026, pos: start.franchise.players[id]!.position }] as const)) };
    const w = simYears(start, 6, cfg);
    const hall = new Set(w.hall.map((h) => h.id));
    expect(hall.size).toBeGreaterThan(0);
    const kept = Object.keys(careerOf(w.franchise).players);
    for (const id of kept) expect(!!w.franchise.players[id] || hall.has(id)).toBe(true);
    const rows = hallRows({ franchise: w.franchise, history: w.history, hall: w.hall, adapt: null });
    const withMoments = rows.filter((r) => r.moments.length > 0);
    expect(withMoments.length).toBeGreaterThan(0);
    for (const r of withMoments) expect(r.moments.map((m) => m.text).every((t) => t.length > 0)).toBe(true);
    // A retiree who never made the hall left nothing behind.
    const everyone = new Set(Object.keys(start.franchise.players));
    const gone = [...everyone].filter((id) => !w.franchise.players[id] && !hall.has(id));
    for (const id of gone) expect(careerOf(w.franchise).players[id]).toBeUndefined();
  }, 300_000);
});
