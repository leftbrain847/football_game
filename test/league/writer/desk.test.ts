import { describe, expect, it, vi } from 'vitest';
import { trimBook, withWriter, bookOf, columnsOf, factsOf, writerOn, addToYear, emptyYear, putYear, DEFAULT_MEMORY_CONFIG, WRITER_KEY, type WriterBook } from '../../../src/league/writer/store';
import { deskWeek, deskYear, franchiseWas, lostYear, type WriterParts } from '../../../src/league/writer/desk';
import type { Fact } from '../../../src/league/writer/types';
import { checkpointOf, franchiseOf, gameCheckOf, newFileFrom, resumeYear, simYears, snapshotOf, startYear, stepYear, yearWorld, type LeagueSimConfig, type LeagueWorld, type YearJob } from '../../../src/league';
import { mine, TINY } from '../../client/sim_fixtures';

const ON: LeagueSimConfig = { ...TINY, writer: { enabled: true } };
const me = mine(), team = me.userTeamId!;

/** A year with the writer on, played a game at a time; every season state on the way. */
function played(w: LeagueWorld, cfg: LeagueSimConfig): { j: YearJob; weeks: LeagueSeasons } {
  let j = startYear(w, cfg);
  const weeks: LeagueSeasons = [j.season];
  while (j.stage !== 'done') { const at = j.season; j = stepYear(j); if (j.season !== at) weeks.push(j.season); }
  return { j, weeks };
}
type LeagueSeasons = YearJob['season'][];

describe('the writer at his desk', () => {
  it('is on as shipped (J, 2026-12-30)', () => {
    expect(writerOn({})).toBe(true);
    expect(bookOf(withWriter(me))?.team).toBe(team);
  });

  it('off, he is nowhere: not in a save, not in a season, and the world is the same as with him on', () => {
    const OFF = { ...TINY, writer: { enabled: false } };
    expect(writerOn(OFF)).toBe(false);
    expect(withWriter(me, false)).toBe(me);
    const off = simYears(yearWorld(me), 1, OFF), on = simYears(yearWorld(withWriter(me, true)), 1, ON);
    expect(off.franchise.extra?.[WRITER_KEY]).toBeUndefined();
    const { [WRITER_KEY]: book, ...extra } = on.franchise.extra!;
    expect(bookOf(on.franchise)?.team).toBe(team);
    expect(book).toBeDefined();
    expect(JSON.stringify({ ...on, franchise: { ...on.franchise, extra } })).toBe(JSON.stringify(off));
  }, 120_000);

  it('a fault in him costs his page, never the season: the league goes on as it would without him', () => {
    const w1 = simYears(yearWorld(withWriter(me, true)), 1, ON), book = bookOf(w1.franchise)!;
    // One row of his record damaged, as a bad write or a bug of his could leave it.
    const years = book.years.map((y, i) => (i ? y : { ...y, facts: { ...y.facts, rows: [5, ...y.facts.rows.slice(1)] } })) as unknown as WriterBook['years'];
    const hurt = { ...w1, franchise: { ...w1.franchise, extra: { ...w1.franchise.extra, [WRITER_KEY]: { ...book, years } } } };
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {}), on = simYears(hurt, 1, ON), told = warn.mock.calls.length;
    warn.mockRestore();
    expect(told).toBeGreaterThan(0);
    const bare = (w: typeof on): string => { const { [WRITER_KEY]: _b, ...extra } = w.franchise.extra!; return JSON.stringify({ ...w, franchise: { ...w.franchise, extra } }); };
    expect(bare(on)).toBe(bare(simYears(hurt, 1, { ...TINY, writer: { enabled: false } })));
  }, 120_000);

  it('after a year he could not write up, he looks at the roster afresh, so nobody is called new who only came that summer', () => {
    const w1 = simYears(yearWorld(withWriter(me, true)), 1, ON), book = bookOf(w1.franchise)!;
    expect(book.seen).toBeDefined();
    const { seen: _s, ...rest } = book;
    expect(bookOf(lostYear(w1).franchise)).toEqual(rest);
    expect(lostYear(yearWorld(me))).toEqual(yearWorld(me));
  }, 120_000);

  // One season with him on, told by a stand-in for his parts: a fact a week, a column on it, a count in his memory.
  const w0 = yearWorld(withWriter(me, true)), year = w0.franchise.clock.year;
  const fact = (y: number, week: number, kind: string, data: Fact['data'] = {}): Fact => ({ id: `${team}.${y}.${week}.${kind}`, when: { year: y, week }, kind, team, players: [], data, weight: kind === 'small' ? 0.1 : 0.9 });
  const say = (f: Fact, n: number) => ({ when: f.when, headline: { text: `Column ${n}`, facts: [f.id], players: [] }, items: [] });
  const n = (m: Readonly<Record<string, unknown>>): number => Number(m['n'] ?? 0);
  const PARTS: WriterParts = {
    week: ({ past, mind, after, was }) => { const f = fact(after.year, after.week, 'told', { past: past.length, was: !!was }); return { facts: [f, fact(after.year, after.week, 'small')], mind: { n: n(mind) + 1 }, column: say(f, n(mind) + 1) }; },
    playoff: ({ season, game, box, mind }) => ({ facts: [fact(season.year, 100 + game.round, 'told', { lines: Object.keys(box.lines).length })], mind: { n: n(mind) + 1 } }),
    season: ({ season }) => ({ facts: [fact(season.year, 199, 'season', { champion: season.champion === team })] }),
    offseason: ({ world }) => ({ facts: [fact(world.franchise.clock.year, 0, 'summer')] }),
    needs: () => new Set(),
  };
  const { j } = played(w0, ON), done = j.world!;
  /** The season's weeks written up in order from `from`, as `weekStep` does. */
  const written = (upTo = Infinity): LeagueSeasons => {
    const { weeks } = played2, out: LeagueSeasons = [weeks[0]!];
    for (let i = 1; i < weeks.length; i++) if (weeks[i]!.week > weeks[i - 1]!.week && weeks[i]!.week <= upTo) out.push(deskWeek(w0, out[out.length - 1]!, weeks[i]!, PARTS));
    return out;
  };
  const played2 = played(yearWorld(me), TINY);

  it('writes each week from what stands before it, and closes the year into the book', () => {
    const weeks = written(), last = weeks[weeks.length - 1]!;
    expect(last.writer!.year.columns).toHaveLength(last.week);
    const book0 = bookOf(w0.franchise)!;
    expect(factsOf(book0, last.writer).filter((f) => f.kind === 'told').map((f) => f.data['past'])).toEqual(weeks.slice(1).map((_, i) => 2 * i));
    // The season it closes with is the whole one: the desk rides on it to the end, the team's playoff boxes with it.
    const end = { ...j.season, writer: { ...last.writer!, ...(j.season.writer?.boxes ? { boxes: j.season.writer.boxes } : {}) } };
    const book = bookOf(deskYear(w0, end, done, PARTS).franchise)!, mine = j.season.playoffs.filter((g) => g.home === team || g.away === team).length;
    expect(book.years.map((y) => y.facts.year)).toEqual([year, year + 1]);
    expect(n(book.mind)).toBe(last.week + mine);
    expect(factsOf(book).map((f) => f.kind)).toEqual([...weeks.slice(1).flatMap(() => ['told', 'small']), ...Array(mine).fill('told'), 'season', 'summer']);
    expect(columnsOf(book).map((c) => c.headline.text)).toEqual(weeks.slice(1).map((_, i) => `Column ${i + 1}`));
  });

  it('a season stopped after any week and picked up again is the same, writer and all', () => {
    let a = startYear(w0, ON);
    while (a.season.week < 2) a = stepYear(a);
    const cp = JSON.parse(JSON.stringify(checkpointOf(a, 0)!));
    let b = resumeYear(w0, ON, cp.season);
    while (b.stage !== 'done') b = stepYear(b);
    expect(b.season.writer).toEqual(j.season.writer);
    expect(JSON.stringify(b.world)).toBe(JSON.stringify(done));
  }, 60_000);

  it('going back to a season gives the book as it was then', async () => {
    const file = franchiseOf(done, team), later = franchiseOf(simYears(yearWorld(file), 1, ON), team);
    const snap = JSON.parse(JSON.stringify(snapshotOf(yearWorld(file), ON, team)));
    const back = await newFileFrom(snap, later, { key: 'x' });
    expect(bookOf(back.state)).toEqual(bookOf(file));
  }, 60_000);

  it('notices a trade the person makes between two games, and who came from where', () => {
    const f = w0.franchise, other = f.league.teams.find((t) => t.id !== team)!.id, out = f.rosters[team]!.active[0]!, came = f.rosters[other]!.active[0]!;
    const seen = { men: [...f.rosters[team]!.active, ...f.rosters[team]!.practice, ...f.rosters[team]!.reserve], slots: f.depthCharts[team]!.slots };
    expect(franchiseWas(f, team, seen)).toBeUndefined();
    const swap = (ids: readonly string[], a: string, b: string): string[] => ids.map((id) => (id === a ? b : id));
    const now = { ...f, rosters: { ...f.rosters, [team]: { ...f.rosters[team]!, active: swap(f.rosters[team]!.active, out, came) }, [other]: { ...f.rosters[other]!, active: swap(f.rosters[other]!.active, came, out) } },
      extra: { ...f.extra, career: { games: [], follow: [], players: { [came]: { l: [], sn: {}, m: [{ k: 'traded', y: year, from: other, to: team, for: [] }] } } } } };
    const was = franchiseWas(now, team, seen)!;
    expect([...was.rosters[team]!.active].sort()).toEqual([...seen.men].sort());
    expect(was.rosters[other]!.active).toContain(came);
    expect(was.rosters[other]!.active).not.toContain(out);
  });

  it('his book is nothing a game reads: a week written up never counts as a change to the year', () => {
    const w = yearWorld(me);
    expect(gameCheckOf(yearWorld(withWriter(me, true)))).toBe(gameCheckOf(w));
  });

  it('keeps the newest years whole and an old one down to what is still pointed at', () => {
    let book: WriterBook = { kind: 'writer', v: 1, team, years: [], mind: {} };
    for (let y = 2030; y < 2035; y++) {
      const told = fact(y, 1, 'told'), cited = { ...fact(y, 2, 'small') }, loose = fact(y, 3, 'small'), needed = fact(y, 4, 'small');
      book = putYear(book, addToYear(emptyYear(y, team), [told, cited, loose, needed], say(cited, y)));
    }
    const now = 2030 + DEFAULT_MEMORY_CONFIG.trimAt[0]!, trimmed = trimBook(book, now, new Set([`${team}.2030.4.small`]), new Set());
    expect(factsOf(trimmed).filter((f) => f.when.year === 2030).map((f) => f.when.week)).toEqual([1, 2, 4]);
    expect(trimmed.years.slice(1)).toEqual(book.years.slice(1));
    expect(columnsOf(trimmed)).toEqual(columnsOf(book));
  });

  it('keeps a man\'s years while he is on the team, and his first start for good', () => {
    const about = (id: string, kind: string): Fact => ({ ...fact(2030, 1, kind), id: `${team}.2030.1.${kind}.${id}`, players: [id], weight: 0.1 });
    const book = putYear({ kind: 'writer', v: 1, team, years: [], mind: {} }, addToYear(emptyYear(2030, team), ['p1', 'p2'].flatMap((id) => [about(id, 'big_game'), about(id, 'first_start')])));
    const left = trimBook(book, 2030 + DEFAULT_MEMORY_CONFIG.trimAt[0]!, new Set(), new Set(['p1']));
    expect(factsOf(left).map((f) => `${f.players[0]} ${f.kind}`)).toEqual(['p1 big_game', 'p1 first_start', 'p2 first_start']);
    // A line printed years later about a man long gone keeps what it stands on.
    const later = putYear(book, addToYear(emptyYear(2032, team), [], { when: { year: 2032, week: 1 }, headline: { text: 'He had', facts: [`${team}.2030.1.big_game.p2`], players: ['p2'] }, items: [] }));
    expect(factsOf(trimBook(later, 2030 + DEFAULT_MEMORY_CONFIG.trimAt[0]!, new Set(), new Set())).map((f) => `${f.players[0]} ${f.kind}`)).toEqual(['p1 first_start', 'p2 big_game', 'p2 first_start']);
    expect(trimBook(left, 2031 + DEFAULT_MEMORY_CONFIG.trimAt[0]!, new Set(), new Set())).toBe(left);
  });

  it('keeps the seasons and deals of a man who was ever named in print, wherever he is now', () => {
    const about = (id: string, kind: string): Fact => ({ ...fact(2030, 1, kind), id: `${team}.2030.1.${kind}.${id}`, players: [id], weight: 0.1 });
    const year = addToYear(emptyYear(2030, team), ['p1', 'p2'].flatMap((id) => [about(id, 'player_season'), about(id, 'kept')]), { when: { year: 2030, week: 1 }, headline: { text: 'P1', facts: [], players: ['p1'] }, items: [] });
    const left = trimBook(putYear({ kind: 'writer', v: 1, team, years: [], mind: {} }, year), 2030 + DEFAULT_MEMORY_CONFIG.trimAt[0]!, new Set(), new Set());
    expect(factsOf(left).map((f) => `${f.players[0]} ${f.kind}`)).toEqual(['p1 player_season', 'p1 kept']);
  });

  it('starts afresh with a new team and keeps what was printed about the old one', () => {
    const book = putYear(bookOf(withWriter(me, true))!, addToYear(emptyYear(year, team), [fact(year, 1, 'told')], say(fact(year, 1, 'told'), 1)));
    const other = me.league.teams.find((t) => t.id !== team)!.id;
    const moved = bookOf(withWriter({ ...me, userTeamId: other, extra: { ...me.extra, [WRITER_KEY]: book } }, true))!;
    expect(moved.team).toBe(other);
    expect(factsOf(moved)).toEqual([]);
    expect(columnsOf(moved)).toHaveLength(1);
  });
});
