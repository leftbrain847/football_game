/** Kicking stats (docs/decisions/kicking_stats.md): every kick on the line of the man who kicked it, and nothing else in the league moves. */
import { describe, expect, it, vi } from 'vitest';
import { addLines, emptyBox, KICK_KEYS, matchLineups, packLine, tallyKick, unpackLine, type GameBox, type StatKey, type StatLine, type TeamLineup } from '../../src/franchise';
import { DEFAULT_LEAGUE_SIM_CONFIG, gameSeed, newSeason, newWorld, nextWeekGames, playGame, simYears, summarize, type GameResult, type LeagueSimConfig, type LeagueWorld } from '../../src/league';
import { DEFAULT_ALMANAC_CONFIG, honoursOf } from '../../src/league/almanac';
import { addCareers, kicksSince, leadersIn, packKicks, type CareerTotals, type SeasonSummary } from '../../src/league/history';
import { COL, PLAY_KINDS } from '../../src/league/playlog';
import { yearsHere } from '../../src/league/mind/stay';
import { dealTerms } from '../../src/league/deals';
import { franchiseOf, leagueOf, withLeague } from '../../src/league/saved';
import { applyWeek, type LeagueSeason } from '../../src/league/season';
import { KICK_COLUMNS, logStatsOf, unmappedStats } from '../../src/league/warehouse/lines';
import { smallFranchise } from './fixtures';
import { TINY } from './stepper_fixtures';

vi.setConfig({ testTimeout: 120_000 });

const cfg = (on: boolean): LeagueSimConfig => ({ ...TINY, game: { ...TINY.game, kickStats: { enabled: on } } });
const isKick = (k: string): boolean => (KICK_KEYS as readonly string[]).includes(k);
const plain = (l: StatLine): StatLine => Object.fromEntries(Object.entries(l).filter(([k]) => !isKick(k)));
/** A result as it was before kicks were counted: the kicking keys out, and any line that held nothing else. */
const without = (r: GameResult): GameResult => ({ ...r, box: { ...r.box, lines: Object.fromEntries(Object.entries(r.box.lines).map(([id, l]) => [id, plain(l)] as const).filter(([, l]) => Object.keys(l).length)) } });
const f = smallFranchise(), [home, away] = f.league.teams.map((t) => t.id) as [string, string];
const full = (on: boolean, o: Parameters<typeof playGame>[4] = {}): GameResult => playGame(f, home, away, 21, { log: true, ...o, config: { ...TINY.game, engine: { clock: { quarterSeconds: 600 } }, kickStats: { enabled: on } } });

describe('tallyKick', () => {
  it('puts field goals (by distance, longest), extra points and punts on the man who kicked them', () => {
    let b: GameBox = emptyBox();
    const fg = (yds: number, good: boolean): void => { b = tallyKick(b, 'qb', { kind: 'fieldGoal', good, distanceYds: yds }); };
    fg(24, true); fg(39.4, true); fg(47, false); fg(44, true); fg(58, false);
    b = tallyKick(tallyKick(b, 'qb', { kind: 'extraPoint', good: true, distanceYds: 33 }), 'qb', { kind: 'extraPoint', good: false, distanceYds: 33 });
    b = tallyKick(tallyKick(tallyKick(b, 'wr', { kind: 'punt', good: true, distanceYds: 44.6 }), 'wr', { kind: 'punt', good: true, distanceYds: 38 }), 'wr', { kind: 'punt', good: false, distanceYds: 0 });
    expect(b.lines['qb']).toEqual({ fga: 5, fgm: 3, fgl: 44, f2a: 1, f2m: 1, f3a: 1, f3m: 1, f4a: 2, f4m: 1, f5a: 1, xpa: 2, xpm: 1 });
    expect(b.lines['wr']).toEqual({ pn: 3, pny: 83, pnl: 45 });
    expect(unpackLine(packLine(b.lines['qb']!))).toEqual(b.lines['qb']);
  });
  it('a kickoff, or a kick with nobody to name, leaves the box alone; two lines keep the longer kick', () => {
    const b = emptyBox();
    expect(tallyKick(b, 'k', { kind: 'kickoff', good: true, distanceYds: 60 })).toBe(b);
    expect(tallyKick(b, undefined, { kind: 'fieldGoal', good: true, distanceYds: 30 })).toBe(b);
    expect(addLines({ fgm: 2, fgl: 51, ry: 3 }, { fgm: 1, fgl: 33, ry: 4 })).toEqual({ fgm: 3, fgl: 51, ry: 7 });
  });
});

describe('a simmed game', () => {
  const on = full(true), off = full(false);
  it('is the same game with kicks counted or not: score, plays, film, injuries, every other stat and the whole play log', () => {
    expect(JSON.stringify(without(on))).toBe(JSON.stringify(off));
    expect(Object.values(off.box.lines).some((l) => Object.keys(l).some(isKick))).toBe(false);
  });
  it('the box counts the very kicks the play log has, man by man and key by key', () => {
    const { stats } = logStatsOf(on.log!, { home, away });
    const fromLog: Record<string, StatLine> = {}, fromBox: Record<string, StatLine> = {};
    for (const [id, s] of Object.entries(stats)) { const l = Object.fromEntries((Object.entries(KICK_COLUMNS) as [StatKey, keyof typeof s][]).map(([k, c]) => [k, s[c] ?? 0]).filter(([, v]) => v)); if (Object.keys(l).length) fromLog[id] = l; }
    for (const [id, l] of Object.entries(on.box.lines)) { const k = Object.fromEntries(Object.entries(l).filter(([x]) => isKick(x))); if (Object.keys(k).length) fromBox[id] = k; }
    expect(fromBox).toEqual(fromLog);
    expect(Object.keys(fromBox).length).toBeGreaterThanOrEqual(3);
    expect(unmappedStats()).toEqual([]);
    // With the league's Kicking on, a punt run back is two rows in the log and still one punt.
    const back = [1, 2, 3].map((seed) => playGame(f, home, away, seed, { log: true, config: { ...DEFAULT_LEAGUE_SIM_CONFIG.game, kickStats: { enabled: true } } }));
    const rows = (kind: string): number => back.reduce((a, r) => a + r.log!.plays.filter((p) => PLAY_KINDS[p[COL.kind]!] === kind).length, 0);
    expect(back.reduce((a, r) => a + r.kicking!.reduce((x, k) => x + k.punt[0], 0), 0)).toBeGreaterThan(0);
    expect(back.reduce((a, r) => a + Object.values(r.box.lines).reduce((x, l) => x + (l.pn ?? 0), 0), 0)).toBe(rows('punt'));
  });
  it('a quarterback put at kicker and a receiver at punter get them, beside their own', () => {
    const [h, a] = matchLineups(f, home, away)!;
    const qb = h.slots.QB[0]!, wr = h.slots.X[0]!, mine: TeamLineup = { ...h, slots: { ...h.slots, K: [qb], P: [wr] } };
    const r = full(true, { lineups: [mine, a] }), q = r.box.lines[qb.id]!, w = r.box.lines[wr.id]!;
    expect((q.fga ?? 0) + (q.xpa ?? 0)).toBeGreaterThan(0);
    expect(q.pa).toBeGreaterThan(0);
    expect(w.pn).toBeGreaterThan(0);
    expect(r.box.lines[h.slots.K[0]!.id]).toBeUndefined();
  });
});

describe('seasons and careers', () => {
  it('a man who only kicked has played the game', () => {
    const s0 = newSeason(f, cfg(true)), games = nextWeekGames(s0);
    const s = applyWeek(f, s0, games.map((g) => playGame(f, g.home, g.away, gameSeed(f, s0.year, g.id), { config: { ...cfg(true).game, engine: { clock: { quarterSeconds: 300 } } } })));
    const kickers = Object.entries(s.players).filter(([id]) => ['K', 'P'].includes(f.players[id]!.position));
    expect(kickers.length).toBeGreaterThan(4);
    for (const [, p] of kickers) expect([p.gp, p.kicked]).toEqual([1, 1]);
    const sum = summarize(f, s, cfg(true)).leaders;
    expect(sum.fgm!.length + sum.xpm!.length).toBeGreaterThan(1);
    expect(sum.pny!.length).toBeGreaterThan(1);
    // Not counted, or only from partway through: no board at all, so a reader can tell it from a season where nobody made one.
    const { kicks: _k, ...half } = s;
    expect(summarize(f, half, cfg(true)).leaders).not.toHaveProperty('fgm');
    expect(newSeason(f, cfg(false))).not.toHaveProperty('kicks');
  });

  it('the history keeps the four boards as one list of men, and gives each back as it was', () => {
    const l = (id: string, value: number, pos: 'K' | 'P' | 'QB', team = home) => ({ id, name: `Man ${id}`, pos, team, value, gp: 9 });
    const records = Object.fromEntries(f.league.teams.map((t) => [t.id, [0, 0, 0, 0, 0, 0] as [number, number, number, number, number, number]]));
    const leaders = { py: [l('q', 900, 'QB')], fgm: [l('b', 9, 'K'), l('a', 7, 'K', away), l('c', 7, 'K')], fgl: [l('q', 61, 'QB'), l('b', 55, 'K')], xpm: [], pny: [l('p', 800, 'P')] }, kept = packKicks({ leaders, records });
    for (const k of ['py', 'fgm', 'fgl', 'xpm', 'pny'] as const) { expect(leadersIn(kept, k), k).toEqual(leaders[k]); expect(leadersIn({ leaders, records }, k), k).toEqual(leaders[k]); }
    expect(JSON.stringify(kept).length).toBeLessThan(JSON.stringify({ leaders, records }).length - 200);
    // Packed once; and a season of punts alone isn't taken for a packed one.
    expect(packKicks(kept)).toBe(kept);
    const punts = { leaders: { ...leaders, fgm: [], fgl: [] }, records };
    for (const x of [punts, packKicks(punts)]) expect(leadersIn(x, 'pny')).toEqual(leaders.pny);
    // A season that counted no kicks has no boards, and is kept as it is.
    const none = { leaders: { py: leaders.py }, records };
    expect(packKicks(none)).toBe(none);
    expect(leadersIn(none, 'fgm')).toBeUndefined();
    expect(kicksSince([{ year: 2030, ...none }, { year: 2031, ...kept }], 2032)).toBe(2031);
  });

  it('two seasons and two summers of an adaptive league come out the same, counted or not: only the record holds more', () => {
    const run = (on: boolean): LeagueWorld => simYears(newWorld(smallFranchise(), { adaptive: true }), 2, cfg(on));
    const a = run(true), b = run(false);
    const bare = (w: LeagueWorld): unknown => { const { careers: _c, history, ...rest } = w; return { ...rest, history: history.map((h) => ({ ...h, leaders: Object.fromEntries(Object.entries(h.leaders).filter(([k]) => !isKick(k))) })) }; };
    expect(JSON.stringify(bare(a))).toBe(JSON.stringify(bare(b)));
    // Careers: every man's other numbers, and what a man's say reads, as before; the kickers are the ones added.
    for (const [id, c] of Object.entries(b.careers)) { const x = a.careers[id]!; expect({ gp: x.gp - (x.kicked ?? 0), first: x.first, seasons: x.field?.seasons ?? x.seasons, line: plain(x.line) }, id).toEqual({ gp: c.gp, first: c.first, seasons: c.seasons, line: c.line }); }
    const added = Object.keys(a.careers).filter((id) => !b.careers[id]);
    expect(added.length).toBeGreaterThan(4);
    expect(added.every((id) => Object.keys(a.careers[id]!.line).every(isKick) && a.careers[id]!.field!.seasons === 0)).toBe(true);
    const years = (w: LeagueWorld) => yearsHere({ careers: w.careers, season: w.franchise.clock.year - 1, franchise: w.franchise });
    for (const [t, r] of Object.entries(a.franchise.rosters)) for (const id of r.active) expect(years(a)(id, t), id).toEqual(years(b)(id, t));
  });

  it('a season he only kicked in, between two he played: his say reads the two', () => {
    const season = (year: number, team: string, p: Partial<LeagueSeason['players'][string]>): LeagueSeason => ({ ...newSeason(f, TINY), year, players: { x: { team, gp: 5, line: {}, ...p } } });
    let c = addCareers({}, season(2030, 'A', {}));
    c = addCareers(c, season(2031, 'B', { kicked: 5, line: { fgm: 9 } }));
    expect(c['x']).toMatchObject({ gp: 10, seasons: 2, last: 2031, teams: ['A', 'B'], field: { seasons: 1, last: 2030, teams: ['A'] } });
    c = addCareers(c, season(2032, 'A', { kicked: 2 }));
    expect(c['x']).toMatchObject({ gp: 15, seasons: 3, teams: ['A', 'B', 'A'], kicked: 7, field: { seasons: 2, last: 2032, teams: ['A'] }, line: { fgm: 9 } });
  });
});

it('games he only kicked in prove nothing in a trade: his price stays what it was', () => {
  const s0 = franchiseOf(newWorld(f, { adaptive: false }), home), k = s0.rosters[home]!.active.find((id) => s0.players[id]!.position === 'K')!;
  const games = (c: Partial<CareerTotals>): number => dealTerms(withLeague(s0, { ...leagueOf(s0)!, careers: { [k]: { gp: 17, seasons: 1, first: 2027, last: 2027, line: {}, teams: [home], ...c } } }), home).games(k);
  expect(games({})).toBe(17);
  expect(games({ kicked: 17 })).toBe(0);
});

describe('leagues from before', () => {
  const y = (year: number, leaders: SeasonSummary['leaders']): Pick<SeasonSummary, 'year' | 'leaders'> => ({ year, leaders });
  it('says when counting began only when some seasons have no kicks', () => {
    expect(kicksSince([], 2030)).toBeNull();
    expect(kicksSince([y(2028, { fgm: [] })], 2030)).toBeNull();
    expect(kicksSince([y(2027, {}), y(2028, { fgm: [] }), y(2029, { fgm: [] })], 2030)).toBe(2028);
    expect(kicksSince([y(2027, {}), y(2028, {})], 2029)).toBe(2029);
  });
  it('a kicker’s honours read as words, and every board has its leaders kept', () => {
    const top = (id: string): SeasonSummary['leaders'] => ({ fgm: [{ id, name: 'K', pos: 'K', team: 'A', value: 30, gp: 17 }], fgl: [{ id, name: 'K', pos: 'K', team: 'A', value: 57, gp: 17 }] });
    expect(honoursOf([{ year: 2030, leaders: top('k') } as unknown as SeasonSummary], 'k')).toEqual(['Led the league in field goals in 2030', 'Kicked the longest field goal in the league in 2030']);
    expect(DEFAULT_ALMANAC_CONFIG.leaders.filter((l) => isKick(l.key)).map((l) => l.key)).toEqual(['fgm', 'fgl', 'xpm', 'pny']);
  });
});
