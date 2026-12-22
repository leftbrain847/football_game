import { describe, expect, it } from 'vitest';
import { generateLeague, teamName, validateLeague, withTeamIn, type TeamSpec } from '../../src/teams';

// Your own team in a new league (J, 2026-12-22: starting a franchise offers a team you made or one to take over).
describe('a team of yours takes a place in a league', () => {
  const league = generateLeague(11), other = generateLeague(987);
  const mine: TeamSpec = { ...other.teams[3]!, id: 'my_team', city: 'Quartz Hollow', nickname: 'Lanterns', abbreviation: league.teams[5]!.abbreviation };

  it('keeps the place (id, division) and your name and look; a clashing abbreviation changes for the other team', () => {
    const old = league.teams[0]!, r = withTeamIn(league, old.id, mine);
    if (!r.ok) throw new Error(r.error);
    expect(validateLeague(r.league)).toEqual({ ok: true, errors: [] });
    expect(r.league.conferences).toEqual(league.conferences);
    expect(r.team).toEqual({ ...mine, id: old.id });
    expect(r.league.teams[0]).toBe(r.team);
    expect(r.league.teams[5]!.abbreviation).not.toBe(mine.abbreviation);
    expect(teamName(r.league.teams[5]!)).toBe(teamName(league.teams[5]!));
  });
  it('leaves the league and your saved team as they were', () => {
    const before = JSON.stringify([league, mine]);
    withTeamIn(league, league.teams[1]!.id, mine);
    expect(JSON.stringify([league, mine])).toBe(before);
  });
  it('refuses a second team of the same name, unless it takes that team’s place', () => {
    const twin = { ...mine, city: league.teams[2]!.city, nickname: league.teams[2]!.nickname };
    expect(withTeamIn(league, league.teams[0]!.id, twin)).toMatchObject({ ok: false });
    expect(withTeamIn(league, league.teams[2]!.id, twin).ok).toBe(true);
    expect(withTeamIn(league, 'nobody', mine)).toMatchObject({ ok: false });
  });
});
