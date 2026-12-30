/** The line about a followed player on a loading screen (src/client/tips/followed.ts): counted from the save, each game once. */
import { describe, expect, it } from 'vitest';
import { ageOf, careerOf, emptyCareer, overallOf, packLine, withCareer, type FranchiseState, type StatLine } from '../../src/franchise';
import { leagueFor, withLeague } from '../../src/league/saved';
import { newSeason, type LeagueSeason } from '../../src/league/season';
import { CHECKPOINT_KEY } from '../../src/league/store/rewind';
import { countsOf, followedLines } from '../../src/client/tips/followed';
import { mine, TINY } from './sim_fixtures';

const base = mine(), year = base.clock.year, [me, them, other] = base.league.teams.map((t) => t.id) as [string, string, string];
const man = (team: string, i = 0): string => base.rosters[team]!.active[i]!;
const named = (s: FranchiseState, id: string, lastName: string): FranchiseState => ({ ...s, players: { ...s.players, [id]: { ...s.players[id]!, lastName } } });
const follow = (s: FranchiseState, ...ids: string[]): FranchiseState => withCareer(s, { ...careerOf(s), follow: ids });
/** His seasons as the league keeps them. */
const past = (s: FranchiseState, id: string, line: StatLine, gp = 17): FranchiseState => { const l = leagueFor(s); return withLeague(s, { ...l, careers: { ...l.careers, [id]: { ...(l.careers[id] as object), gp, line } as never } }); };
const season = (s: FranchiseState, players: Record<string, StatLine>, games: LeagueSeason['games'] = [], week = 3): FranchiseState => ({
  ...s, extra: { ...s.extra, [CHECKPOINT_KEY]: { kind: 'year-checkpoint', v: 1, year, week, check: 0, season: { ...newSeason(s, TINY), week, games, players: Object.fromEntries(Object.entries(players).map(([id, line]) => [id, { team: me, gp: week, line }])) } } },
});
/** A game you played: `k` its league key, none for an exhibition. */
const played = (s: FranchiseState, id: string, line: StatLine, k?: string): FranchiseState => {
  const c = careerOf(s), g = c.games.length, p = c.players[id] ?? { l: [], sn: {}, m: [] };
  return withCareer(s, { ...c, games: [...c.games, { y: year, h: me, a: them, s: [7, 3], ...(k ? { k } : {}) }], players: { ...c.players, [id]: { ...p, l: [...p.l, [g, 0, ...packLine(line)]] } } });
};

describe('the line about a followed player', () => {
  const isom = man(me), s0 = named(follow(base, isom), isom, 'Isom');

  it('no one followed: no line; nothing counted yet: who he is', () => {
    expect(followedLines(base)).toEqual([]);
    const p = s0.players[isom]!;
    expect(followedLines(s0)).toEqual([`Isom, ${p.position}, is ${ageOf(p, year)} years old and rated ${overallOf(p.position, p.ratings)} overall.`]);
  });

  it('J’s own: "Isom needs 41 rushing yards for 4,000."', () => {
    expect(followedLines(past(s0, isom, { ry: 3959 }))[0]).toBe('Isom needs 41 rushing yards for 4,000.');
    // On the mark itself the next one is a long way off; one short says "yard".
    expect(followedLines(past(s0, isom, { ry: 4000 }))).toEqual(['Isom has 4,000 rushing yards in his career.']);
    expect(followedLines(past(s0, isom, { ry: 3999 }))[0]).toBe('Isom needs 1 rushing yard for 4,000.');
    expect(followedLines(past(s0, isom, { ry: -4 }))).toEqual(followedLines(s0));
  });

  it('changes as the season goes: this year’s weeks count on top of the years before', () => {
    const s = past(s0, isom, { ry: 3500, rt: 21 });
    expect(followedLines(season(s, { [isom]: { ry: 200, rt: 2 } }))).toEqual(['Isom has 200 rushing yards and 2 rushing touchdowns this season.', 'Isom has 3,700 rushing yards and 23 rushing touchdowns in his career.']);
    expect(followedLines(season(s, { [isom]: { ry: 459, rt: 2 } }))[0]).toBe('Isom needs 41 rushing yards for 4,000.');
  });

  it('a game you just played counts at once, and only once when its week is in', () => {
    const k = `${year}:4:${them}@${me}`, s = played(season(past(s0, isom, { ry: 1000 }), { [isom]: { ry: 100 } }), isom, { ry: 60 }, k);
    expect(countsOf(s, isom)).toEqual({ season: { gp: 4, line: { ry: 160 } }, career: { gp: 21, line: { ry: 1160 } } });
    const after = season(s, { [isom]: { ry: 160 } }, [{ id: 'x', week: 4, home: me, away: them, score: [7, 3], ot: false, plays: 1 }], 4);
    expect(countsOf(after, isom)).toEqual({ season: { gp: 4, line: { ry: 160 } }, career: { gp: 21, line: { ry: 1160 } } });
  });

  it('a pause in the playoffs: the rounds played so far count too, yours once', () => {
    const cp = (s: FranchiseState): FranchiseState => s.extra![CHECKPOINT_KEY] as unknown as FranchiseState;
    let s = season(past(s0, isom, { ry: 900 }), { [isom]: { ry: 59 } });
    const round = { home: me, away: them, score: [7, 3], box: { lines: { [isom]: { ry: 100 } }, scores: [] }, snaps: {} };
    s = { ...s, extra: { ...s.extra, [CHECKPOINT_KEY]: { ...cp(s), bracket: { games: [], next: null, results: [round] } } } };
    const want = { season: { gp: 4, line: { ry: 159 } }, career: { gp: 21, line: { ry: 1059 } } };
    expect(countsOf(s, isom)).toEqual(want);
    expect(countsOf(played(s, isom, { ry: 100 }, `${year}:101:${them}@${me}`), isom)).toEqual(want);
  });

  it('an exhibition is in his career and not in his season, as on his page', () => {
    const s = played(season(s0, { [isom]: { ry: 100 } }), isom, { ry: 30 });
    expect(countsOf(s, isom)).toEqual({ season: { gp: 3, line: { ry: 100 } }, career: { gp: 4, line: { ry: 130 } } });
  });

  it('a first season is said once', () => {
    expect(followedLines(season(s0, { [isom]: { ry: 100 } }))).toEqual(['Isom has 100 rushing yards this season.']);
  });

  it('before one game: only men on its two teams', () => {
    const rival = man(them), away = man(other);
    let s = named(named(follow(base, isom, rival, away), isom, 'Isom'), rival, 'Reyes');
    s = past(past(past(named(s, away, 'Holt'), isom, { ry: 3959 }), rival, { sk: 9 }), away, { cy: 2990 });
    expect(followedLines(s).slice(0, 3)).toEqual(['Holt needs 10 receiving yards for 3,000.', 'Reyes needs 1 sack for 10.', 'Isom needs 41 rushing yards for 4,000.']);
    expect(followedLines(s, [me, them]).join(' ')).not.toContain('Holt');
    expect(followedLines(follow(s, away), [me, them])).toEqual([]);
  });

  it('two followed men with one last name go by their full names', () => {
    const two = man(me, 1), s = past(named(named(follow(base, isom, two), isom, 'Isom'), two, 'Isom'), isom, { ry: 3959 });
    expect(followedLines(s)).toContain(`${s.players[isom]!.firstName} Isom needs 41 rushing yards for 4,000.`);
  });

  it('a file with no careers at all is fine', () => {
    expect(followedLines(withCareer(base, emptyCareer()), [me, them])).toEqual([]);
  });
});
