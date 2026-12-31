/** Kicking where stats show: the words, the box score, the depth chart's columns, his page and card in leagues old and new. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { statColumnsFor, type FranchiseState, type StatLine } from '../../../src/franchise';
import { boxWords } from '../../../src/game/pause_menu';
import type { SeasonSummary } from '../../../src/league';
import { leagueFor, withLeague } from '../../../src/league/saved';
import { DEFAULT_KICK_STATS } from '../../../src/league/config';
import { newSeason } from '../../../src/league/season';
import { CHECKPOINT_KEY } from '../../../src/league/store/rewind';
import { careerBoards } from '../../../src/client/roster/leaders';
import { careerWords, statWords } from '../../../src/client/franchise/career';
import { kickingSection, kicksNote } from '../../../src/client/franchise/kicking';
import { retiredPage } from '../../../src/client/franchise/retired';
import { fakePage, type FakeNode } from '../fake_dom';
import { mine, TINY } from '../sim_fixtures';

const line: StatLine = { fga: 27, fgm: 23, fgl: 54, f2a: 8, f2m: 8, f3a: 8, f3m: 7, f4a: 7, f4m: 6, f5a: 4, f5m: 2, xpa: 43, xpm: 41 };
const base = mine(), year = base.clock.year, team = base.league.teams[0]!.id;
const at = (pos: string): string => base.rosters[team]!.active.find((id) => base.players[id]!.position === pos)!;
const k = at('K'), qb = at('QB');
const withYears = (s: FranchiseState, past: [number, boolean][], careers: Record<string, StatLine> = {}): FranchiseState => {
  const l = leagueFor(s);
  return withLeague(s, { ...l, history: past.map(([y, kicks]) => ({ year: y, leaders: kicks ? { fgm: [] } : {} }) as unknown as SeasonSummary),
    careers: Object.fromEntries(Object.entries(careers).map(([id, x]) => [id, { gp: 17, seasons: 1, first: year - 1, last: year - 1, line: x, teams: [team] }])) });
};
const vet = { ...base, players: { ...base.players, [k]: { ...base.players[k]!, experience: 6 } } };

describe('the words', () => {
  it('say his kicking and only what he did', () => {
    expect(statWords(line)).toEqual(['23/27 field goals, long 54', '41/43 extra points']);
    expect(careerWords(line).at(-1)).toBe('By yards: under 30 8/8 · 30–39 7/8 · 40–49 6/7 · 50+ 2/4');
    expect(statWords({ pn: 2, pny: 91, pnl: 50 })).toEqual(['2 punts, 91 yds (45.5 avg), long 50']);
    expect(statWords({ fga: 1, f5a: 1 })).toEqual(['0/1 field goals']);
    expect(careerWords({ ra: 3, ry: 9 })).toEqual(['3 car, 9 yds, 0 TD rushing']);
    expect(boxWords({ pa: 20, pc: 11, py: 140, fga: 2, fgm: 1, fgl: 33, xpa: 1, xpm: 1 })).toBe('11/20 140 yds · FG 1/2, long 33 · XP 1/1');
    expect(boxWords({ pn: 1, pny: 44, pnl: 44 })).toBe('1 punt, 44.0 avg');
  });
  it('the depth chart’s kicker and punter tables have columns once there are kicks', () => {
    expect(statColumnsFor('K', [{ gp: 17, line, snaps: 0 }]).map((c) => c.id)).toEqual(['gp', 'fg', 'fga', 'fgp', 'fgl', 'xp', 'xpp']);
    expect(statColumnsFor('P', [{ gp: 3, line: { pn: 9, pny: 400, pnl: 55 }, snaps: 0 }]).map((c) => c.id)).toEqual(['gp', 'pn', 'pna', 'pnl']);
    expect(statColumnsFor('K', [{ gp: 0, line: {}, snaps: 0 }])).toEqual([]);
  });
});

describe('his card, his page and a retired man’s page', () => {
  let undo: () => void = () => {};
  beforeAll(() => { undo = fakePage().restore; });
  afterAll(() => undo());
  const text = (e: HTMLElement | null): string => (e as unknown as FakeNode | null)?.textContent ?? '';

  it('a quarterback who has kicked has a Kicking section; a man who has not has none', () => {
    const s = withYears(base, [[year - 1, true]], { [qb]: { pa: 300, ...line } });
    expect(text(kickingSection(s, qb, 'x'))).toBe('KickingCareer: 23/27 field goals, long 54 · 41/43 extra pointsBy yards: under 30 8/8 · 30–39 7/8 · 40–49 6/7 · 50+ 2/4');
    expect(kickingSection(s, k, 'x')).toBeNull();
    expect(careerBoards(s).find((b) => b.key === 'fgm')!.leaders[0]).toMatchObject({ id: qb, pos: 'QB', value: 23 });
  });

  it('a league with seasons from before says when counting began, never zeros', () => {
    const was = DEFAULT_KICK_STATS.enabled;
    DEFAULT_KICK_STATS.enabled = true;
    const s = withYears(vet, [[year - 2, false], [year - 1, false]]), said = `This league has counted every kick since ${year}. Earlier ones aren’t all on record.`;
    expect(kicksNote(s, 'K', year - 6)).toBe(said);
    expect(kicksNote(s, 'WR', year - 6)).toBeNull();
    // A receiver who has punted hears it too; a season that began before is said for what it is.
    expect(kicksNote(s, 'WR', year - 6, { pn: 1 })).toBe(said);
    const going = { ...s, extra: { ...s.extra, [CHECKPOINT_KEY]: { kind: 'year-checkpoint', v: 1, year, week: 3, check: 0, season: { ...newSeason(s, TINY), week: 3, kicks: undefined } } } } as unknown as FranchiseState;
    expect(kicksNote(going, 'K', year)).toBe(`This league began counting kicks partway through ${year}. Earlier ones aren’t on record.`);
    expect(kicksNote(withYears(vet, [[year - 1, true]]), 'K', year - 6)).toBeNull();
    expect(text(kickingSection(s, k, 'x'))).toBe(`Kicking${said}`);
    const entry = { id: k, name: 'Ed Roe', pos: 'K' as const, first: year - 1, last: year - 1, gp: 0, line: {}, teams: [team] };
    const page = text(retiredPage({ entry, years: String(year - 1), teams: [], honours: [], moments: [] }, { back: () => {}, backLabel: 'Team', team: null, hall: false, kicks: said }));
    expect(page).toContain('His games weren’t counted');
    expect(page).toContain(said);
    expect(page).not.toContain('No league games on record');
    expect(text(retiredPage({ entry: { ...entry, gp: 17, line }, years: String(year - 1), teams: [], honours: ['Led the league in field goals in 2030'], moments: [] }, { back: () => {}, backLabel: 'Team', team: null, hall: true }))).toContain('23/27 field goals, long 54');
    DEFAULT_KICK_STATS.enabled = was;
  });
});
