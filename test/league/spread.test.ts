/**
 * Your play spreads (src/league/insight/spread.ts, play_changes.ts): who took a play you drew, what they grew from it,
 * what it made and who stopped it. Hand-built books and film where the right answer is known.
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_SPREAD_CONFIG } from '../../src/league/spread_config';
import { designsOf, giveDesign, franchiseOf, newDesignId, newWorld, saveDesign } from '../../src/league';
import { DEFAULT_DESIGN_BOOK, leagueProgramOf, designOf, type DesignBookConfig } from '../../src/league/designs';
import { playChanges, playSpread, spreadFilm, spreadLine } from '../../src/league/insight';
import { programOf } from '../../src/league/adapt/design';
import { baseBook, type PlayProgram } from '../../src/league/adapt/program';
import type { AdaptState, PlayLore } from '../../src/league/adapt/learn';
import type { BookEntry } from '../../src/league/adapt/staff';
import { emptyColumns, emptyDictionary, idOf, type Dictionary, type SeasonIndex, type SeasonRollup } from '../../src/league/warehouse';
import type { FranchiseState } from '../../src/franchise/types';
import { forestersDesign } from './design_fixtures';
import { smallFranchise } from './fixtures';
import { rng } from './warehouse_fixtures';

const mine = programOf(forestersDesign('user.1'));
const clone = (p: PlayProgram, id: string): PlayProgram => { const { origin: _o, ...q } = JSON.parse(JSON.stringify(p)) as PlayProgram; return { ...q, id, name: id }; };
const lore = (program: PlayProgram, o: Partial<PlayLore> = {}): PlayLore => ({ program, by: 'a', born: 2030, died: null, teams: 1, peakTeams: 1, snaps: 0, ...o });
const entry = (o: Partial<BookEntry> = {}): BookEntry => ({ program: mine, mastery: 0.5, since: 2030, origin: 'copied', ...o });
const league = (books: Record<string, BookEntry[]>, more: Record<string, PlayLore> = {}): Pick<AdaptState, 'staffs' | 'lore'> => ({
  staffs: Object.fromEntries(Object.entries(books).map(([t, book]) => [t, { teamId: t, book }])) as unknown as AdaptState['staffs'],
  lore: { 'user.1': lore(mine, { user: true }), ...more },
});
/** A season's first snaps of the play: `[team, week]` in order. */
const rollup = (season: number, runs: [string, number][]): SeasonRollup => ({ season, programTeams: { 'p:user.1': runs.map(([t, w], i) => [t, w, i, i]) } }) as unknown as SeasonRollup;

describe('who took your play', () => {
  const books = { a: [entry({ origin: 'user' })], b: [entry({ since: 2032, from: 'a' })], c: [entry({ since: 2032, from: 'a' })], d: [], e: [entry({ since: 2033, from: 'b' })], f: [] };
  const rs = [rollup(2030, [['a', 0]]), rollup(2031, [['a', 0], ['d', 5]]), rollup(2032, [['c', 2], ['a', 3], ['b', 4]])];

  it('first on the field comes first; a team that dropped it still counts; one yet to run it comes after', () => {
    const s = playSpread('user.1', league(books), { given: { 'user.1': { whole: true, teams: { a: 2030 } } } }, rs)!;
    expect(s.gave).toEqual(['a']);
    expect(s.takers).toEqual([
      { team: 'd', season: 2031, firstRun: { season: 2031, week: 5 }, from: null, still: false },
      { team: 'c', season: 2032, firstRun: { season: 2032, week: 2 }, from: 'a', still: true },
      { team: 'b', season: 2032, firstRun: { season: 2032, week: 4 }, from: 'a', still: true },
      { team: 'e', season: 2033, firstRun: null, from: 'b', still: true },
    ]);
    expect(s.unsure).toEqual([]);
  });

  it('without a whole list of the teams you gave it to, a team that no longer has it is not called a taker', () => {
    for (const given of [undefined, { 'user.1': { whole: false, teams: { a: 2030 } } }]) {
      const s = playSpread('user.1', league(books), given ? { given } : {}, rs)!;
      expect(s.unsure).toEqual(['d']);
      expect(s.takers.map((t) => t.team)).toEqual(['c', 'b', 'e']);
    }
  });

  it('giving it to a team that had already copied it does not make it yours', () => {
    const both = { ...books, b: [...books.b, entry({ origin: 'user', since: 2034 })] };
    const s = playSpread('user.1', league(both), { given: { 'user.1': { whole: true, teams: { a: 2030, b: 2034, d: 2034 } } } }, rs)!;
    expect(s.gave).toEqual(['a']);
    expect(s.takers.map((t) => [t.team, t.still])).toEqual([['d', false], ['c', true], ['b', true], ['e', true]]);
    // As `giveDesign` leaves it now: one entry, yours, that says who it was copied from.
    const one = { ...books, b: [entry({ origin: 'user', since: 2032, from: 'a' })] };
    expect(playSpread('user.1', league(one), {}, rs)!.takers.map((t) => t.team)).toContain('b');
  });

  it('given, taken back, then copied, in a save that did not keep the giving: no snap from before the copy is called its own', () => {
    const late = { a: books.a, d: [entry({ since: 2035, from: 'a' })] };
    expect(playSpread('user.1', league(late), {}, rs)!.takers).toEqual([{ team: 'd', season: 2035, firstRun: null, from: 'a', still: true }]);
  });

  it('a team that ran it before the first giving on record, on a list that is not whole, is unsure, and nobody is surely first', () => {
    const s = playSpread('user.1', league(books), { given: { 'user.1': { whole: false, teams: { a: 2032, d: 2033 } } } }, rs)!;
    expect(s.gave).toEqual(['a']);
    expect(s.unsure).toEqual(['d']);
    expect(s.firstSure).toBe(false);
    // The same week, a later game: no surer.
    const tie = [rollup(2030, [['a', 0]]), rollup(2032, [['c', 2], ['d', 2]])];
    expect(playSpread('user.1', league(books), { given: { 'user.1': { whole: false, teams: { a: 2030 } } } }, tie)).toMatchObject({ unsure: ['d'], firstSure: false });
    expect(playSpread('user.1', league(books), { given: { 'user.1': { whole: true, teams: { a: 2030 } } } }, rs)!.firstSure).toBe(true);
  });

  it('a team you gave it to and took it back from never took it', () => {
    const s = playSpread('user.1', league(books), { given: { 'user.1': { whole: true, teams: { a: 2030, d: 2031 } } } }, rs)!;
    expect(s.gave).toEqual(['a', 'd']);
    expect(s.takers.map((t) => t.team)).toEqual(['c', 'b', 'e']);
  });

  it('the news after a sim: teams that ran it for the first time in those seasons, and no line when none did', () => {
    const given = { 'user.1': { whole: true, teams: { a: 2030 } } }, words = { team: (t: string) => ({ name: t.toUpperCase(), abbr: t }) };
    const at = (from: number, to: number) => spreadLine(league(books), { given }, rs, { from, to }, words);
    expect(at(2031, 2031)).toMatchObject({ text: 'D took your play Hand-drawn Foresters and ran it for the first time.', target: { k: 'play', id: 'user.1' } });
    expect(at(2031, 2032)!.text).toMatch(/^D and 2 other teams took your play/);
    expect(at(2030, 2030)).toBeNull();
    expect(at(2033, 2040)).toBeNull();
    expect(spreadLine(null, {}, rs, { from: 2030, to: 2040 }, words)).toBeNull();
  });

  it('only your own plays have this story', () => {
    expect(playSpread('user.1', { ...league(books), lore: { 'user.1': lore(mine) } }, {}, rs)).toBeNull();
    expect(playSpread('user.9', league(books), {}, rs)).toBeNull();
    expect(playSpread('user.1', null, {}, rs)).toBeNull();
  });

  it('the plays grown from it, nearest first, each beside the play it grew from', () => {
    const kid = clone(mine, 'b.1'), grandkid = clone(kid, 'c.1');
    kid.formation.qbDepthYds = 1;
    grandkid.formation.qbDepthYds = 1;
    grandkid.pass!.fakeRunId = 'power';
    const s = playSpread('user.1', league(books, { 'c.1': lore(grandkid, { by: 'c', parent: 'b.1', born: 2033 }), 'b.1': lore(kid, { by: 'b', parent: 'user.1', born: 2032 }), 'x.1': lore(kid, { parent: 'base.mesh' }) }), {}, rs)!;
    expect(s.grown.map((g) => [g.id, g.parent, g.steps, g.by, g.changes])).toEqual([
      ['b.1', 'user.1', 1, 'b', ['The quarterback is under center']],
      ['c.1', 'b.1', 2, 'c', ['Fakes a run first (power)']],
    ]);
  });
});

describe('what a staff changed', () => {
  it('the same play says nothing', () => { for (const p of [mine, ...baseBook()]) expect(playChanges(p, clone(p, 'x'))).toEqual([]); });

  it('one change, one line', () => {
    const slants = baseBook().find((p) => p.id === 'base.slants')!, run = baseBook().find((p) => p.id === 'base.power')!;
    const edit = (p: PlayProgram, f: (q: PlayProgram) => void): string[] => { const q = clone(p, 'x'); f(q); return playChanges(p, q); };
    const go = baseBook().find((p) => p.id === 'base.fourVerticals')!.pass!.routes.X!;
    expect(edit(slants, (q) => { q.pass!.routes.X = go; })).toEqual(['The receiver wide left runs a go, not a slant']);
    expect(edit(slants, (q) => { delete q.pass!.routes.RB; })).toEqual(['The back no longer has a route']);
    expect(edit(slants, (q) => { q.pass!.reads.reverse(); })).toEqual(['The quarterback looks at his receivers in a different order']);
    expect(edit(slants, (q) => { q.formation = { ...q.formation, receivers: ['WR', 'WR', 'TE', 'TE', 'RB'] }; })).toEqual(['On the field: two wide receivers, two tight ends, one back (was three wide receivers, one tight end, one back)']);
    expect(edit(slants, (q) => { q.pass!.fakeRunId = 'iso'; })).toEqual(['Fakes a run first (iso)']);
    // A route kept for a man who isn't on the field is nobody's route.
    expect(edit(slants, (q) => { q.formation = { ...q.formation, receivers: ['WR', 'WR', 'RB', 'WR', 'RB'] }; q.pass!.routes.Y = go; })).toEqual(['On the field: three wide receivers, two backs (was three wide receivers, one tight end, one back)']);
    // A quarterback drawn at a spot stands there, whatever the depth says.
    expect(playChanges({ ...run, formation: { ...run.formation, qbSpot: { x: 3, y: 4 } } }, { ...run, formation: { ...run.formation, qbDepthYds: 1, qbSpot: { x: 3, y: 4 } } })).toEqual(['A change too small to name']);
    expect(edit(run, (q) => { q.formation = { ...q.formation, unbalanced: 1 }; })).toEqual(['A change too small to name']);
    expect(edit(run, (q) => { q.run!.side = 'weak'; })).toEqual(['Run to the other side']);
    expect(edit(run, (q) => { q.run!.runId = 'draw'; })).toEqual(['Blocked as draw, not power']);
    expect(edit(run, (q) => { q.concept = { play: 'jetSweep' }; q.run!.runId = 'sweep'; })).toHaveLength(1);
  });

  it('drawn routes crossed into a standard formation keep their names', () => {
    const q = clone(mine, 'x');
    delete q.pass!.perPlayer;
    q.formation = { receivers: [...mine.formation.receivers], qbDepthYds: mine.formation.qbDepthYds };
    expect(playChanges(mine, q)).toEqual(['The same men line up in different places']);
  });

  it('a drawn route is named from the side its man lines up on: the same in-breaking route reads the same on both sides', () => {
    const spots = mine.formation.spots!, left = spots.findIndex((s) => s.x < 0), right = spots.findIndex((s) => s.x > 0);
    const inBreak = (i: number): string => {
      const q = clone(mine, 'x'), toMiddle = spots[i]!.x < 0 ? 1 : -1;
      q.pass!.perPlayer![i] = { waypoints: [{ dx: 0, dy: 3 }, { dx: 8 * toMiddle, dy: 10 }], end: 'continue', mirror: false };
      return playChanges(mine, q).join();
    };
    expect(inBreak(left)).toMatch(/runs a slant/);
    expect(inBreak(right)).toMatch(/runs a slant/);
  });
});

/** Snaps of `user.1`, each `[offense, defense, call, points added]`, as one season's index. */
function film(season: number, dict: Dictionary, snaps: [string, string, string, number][]): SeasonIndex {
  const c = emptyColumns(snaps.length);
  snaps.forEach(([off, def, call, epa], i) => {
    c.off[i] = idOf(dict, 'teams', off); c.def[i] = idOf(dict, 'teams', def); c.call[i] = idOf(dict, 'calls', call);
    c.program[i] = idOf(dict, 'programs', 'p:user.1'); c.epa[i] = Math.round(epa * 100); c.down[i] = 1;
  });
  return { season, rows: snaps.length, cols: c };
}
/** `n` snaps whose points swing a point either side of `mean`. */
const snaps = (n: number, off: string, def: string, call: string, mean: number): [string, string, string, number][] => Array.from({ length: n }, (_, i) => [off, def, call, mean + (i % 2 ? 1 : -1)]);

describe('what it made and who stopped it', () => {
  it('counts yours and theirs apart, and names a defense only for a gap luck can\'t explain', () => {
    const d = emptyDictionary();
    const idx = [film(2030, d, [...snaps(60, 'a', 'x', 'c1', 0.4), ...snaps(60, 'a', 'y', 'c1', 0.4)]), film(2031, d, [...snaps(60, 'b', 'x', 'c1', 0.4), ...snaps(60, 'b', 'z', 'c2', -0.8)])];
    const f = spreadFilm('user.1', ['a'], idx, d)!;
    expect(f.yours.snaps).toBe(120);
    expect(f.yours.epa).toBeCloseTo(0.4);
    expect(f.theirs.epa).toBeCloseTo(-0.2);
    expect(f.bySeason.map((s) => [s.season, s.yours.snaps, s.theirs.snaps])).toEqual([[2030, 120, 0], [2031, 0, 120]]);
    expect(f.defense).toMatchObject({ key: 'z', snaps: 60, sure: true });
    expect(f.defense!.epa).toBeCloseTo(-0.8);
    expect(f.defense!.rest).toBeCloseTo(0.4);
    expect(f.call).toMatchObject({ key: 'c2', sure: true });
    // No other plays on record to compare with: no claim.
    expect(f.turnedTo).toBeNull();
  });

  it('a call defenses turned to is one they turned to more than against other plays', () => {
    const d = emptyDictionary(), mineAt = (y: number, c2: number) => [...snaps(100 - c2, 'a', 'x', 'c1', 0), ...snaps(c2, 'a', 'x', 'c2', 0)].map((s) => [y, ...s] as const);
    const season = (y: number, c2: number, league: number): SeasonIndex => {
      const own = mineAt(y, c2).map(([, ...s]) => s as [string, string, string, number]);
      const idx = film(y, d, [...own, ...snaps(1000 - league, 'b', 'x', 'c1', 0), ...snaps(league, 'b', 'x', 'c2', 0)]);
      idx.cols.type.fill(2);
      for (let i = own.length; i < idx.rows; i++) idx.cols.program[i] = idOf(d, 'programs', 'p:other');
      return idx;
    };
    const turned = (league: number, from = 100, was = 10, now = 50) => spreadFilm('user.1', ['a'], [season(2030, was, from), season(2031, now, league)], d)!.turnedTo;
    expect(turned(120)).toMatchObject({ call: 'c2', from: 0.1, to: 0.5, first: 2030, last: 2031, others: { kind: 'pass', from: 0.1, to: 0.12 } });
    // The whole league took it up: not an answer to this play.
    expect(turned(500)).toBeNull();
    // The league gave it up while a snap or two of it came against this play: nobody turned to it.
    expect(turned(10, 200, 0, 1)).toBeNull();
  });

  it('a small gap is only the best so far; too few snaps are not named; a try is not counted', () => {
    const d = emptyDictionary(), cfg = DEFAULT_SPREAD_CONFIG;
    const idx = film(2030, d, [...snaps(40, 'a', 'x', 'c1', 0.3), ...snaps(40, 'a', 'y', 'c1', 0.1), ...snaps(cfg.minSnaps - 2, 'a', 'z', 'c1', -0.2), ['a', 'x', 'c1', 90]]);
    idx.cols.down[idx.rows - 1] = 0;
    const f = spreadFilm('user.1', ['a'], [idx], d)!;
    expect(f.yours.snaps).toBe(80 + cfg.minSnaps - 2);
    expect(f.defense).toMatchObject({ key: 'y', sure: false });
    expect(f.call).toBeNull();
    expect(f.turnedTo).toBeNull();
    expect(f.theirs).toEqual({ snaps: 0, epa: null });
  });

  it('few snaps in the last season: luck is seldom called an answer', () => {
    // 30 calls, never a real change: 1,000 snaps, then 25.
    const rand = rng(7), d = emptyDictionary(), one = (off: string): [string, string, string, number] => [off, 'x', `c${Math.floor(rand() * 30)}`, 0];
    let claims = 0;
    for (let trial = 0; trial < 150; trial++) {
      const idx = ([[2030, 1000], [2031, 25]] as const).map(([y, n]) => {
        const x = film(y, d, Array.from({ length: n + 2000 }, () => one('a')));
        x.cols.type.fill(2);
        x.cols.program.fill(idOf(d, 'programs', 'p:other'), n);
        return x;
      });
      if (spreadFilm('user.1', ['a'], idx, d)!.turnedTo) claims++;
    }
    expect(claims / 150).toBeLessThan(0.05);
  });

  it('a play never run has no film', () => { expect(spreadFilm('user.1', ['a'], [], emptyDictionary())).toBeNull(); });
});

describe('who you gave it to, kept in the save', () => {
  const start = (): { s: FranchiseState; me: string; other: string } => {
    const w = newWorld(smallFranchise(), { adaptive: true }), s0 = franchiseOf(w, w.franchise.league.teams[0]!.id), n = newDesignId(s0);
    // A file from before the switch.
    return { s: saveDesign(n.state, forestersDesign(n.id), off0), me: s0.userTeamId!, other: s0.league.teams[3]!.id };
  };
  const on = { ...DEFAULT_DESIGN_BOOK, keepGiven: true }, off0 = { ...on, keepGiven: false };
  const give = (s: FranchiseState, t: string[], cfg: DesignBookConfig = on): FranchiseState => { const r = giveDesign(s, 'user.1', t, cfg); if (!r.ok) throw new Error(r.reasons.join()); return r.state; };

  it('ships on: the save keeps who you gave a play to; switched off it is as it was', () => {
    expect(DEFAULT_SPREAD_CONFIG.enabled).toBe(true);
    const { s, me } = start();
    expect(designsOf(give(s, [me], DEFAULT_DESIGN_BOOK))).toHaveProperty('given');
    expect(designsOf(give(s, [me], off0))).not.toHaveProperty('given');
  });

  it('on: every team, each by its first season, through a save and a load; a play given before is not whole', () => {
    const { s: old, me, other } = start(), year = old.clock.year, s = saveDesign({ ...old, extra: { ...old.extra, designs: { v: 1, next: 1, plays: [] } } }, forestersDesign('user.1'), on);
    const a = give(s, [me]), b = give({ ...a, clock: { ...a.clock, year: year + 2 } }, [me, other]);
    const back = JSON.parse(JSON.stringify(b)) as FranchiseState;
    expect(designsOf(back).given).toEqual({ 'user.1': { whole: true, teams: { [me]: year, [other]: year + 2 } } });
    expect(leagueProgramOf(back, designOf(back, 'user.1')!).id).toBe('user.1');
    // Switched off again, the list that was begun is still kept up; a new save of the same play doesn't empty it.
    const off = giveDesign(a, 'user.1', [other], off0);
    expect(off.ok && designsOf(off.state).given!['user.1']!.teams).toEqual({ [me]: year, [other]: year });
    // A play from before the switch: even one the league has forgotten may have been given before.
    const late = give(old, [other]);
    expect(designsOf(late).given).toEqual({ 'user.1': { whole: false, teams: { [other]: year } } });
  });
});
