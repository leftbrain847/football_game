/**
 * The Film Room's query layer (#241 item 3b): every filter and sort against a brute force over the full rows of a
 * real logged three-season league (a rule change before the third), drives and addresses, lineage over a
 * multi-season mutation graph, a season whose rows are gone, a season never graded, cancel, and a top-K bench.
 */
import { describe, expect, it } from 'vitest';
import { generateFranchise } from '../../src/franchise';
import {
  COL, digestSeason, finishYear, KICK_KIND, newDigestState, newWorld, pendingJobs, replayPlay, setRules, startYear, stepYear, yearInfo, yearLog, yearWeeks,
  type LeagueDigestState, type LeagueWorld, type Warehouse, type YearJob,
} from '../../src/league';
import { MCOL, PLAY_KINDS } from '../../src/league/playlog';
import { SERIES_OUTCOMES } from '../../engine/src';
import {
  answer, DEFAULT_INDEX_CONFIG, emptyDictionary, findId, involvedOf, listRows, mergeLists, NO_GRADE, playTypeOf, programName, query, resultsOf, resultValues, RESULT_BITS, unpackSeasonIndex,
  type Dictionary, type ListHit, type ResultKind, type SeasonIndex, type SeasonRollup,
} from '../../src/league/warehouse';
import {
  addressMatches, addressOf, driveColumn, drivesOf, findSnaps, kickoffId, lineageOf, lineageTree, playerMask, ruleEras, ruleEraSeasons,
  type FilmQuery, type FilmSource, type SeasonBookEntries,
} from '../../src/league/filmroom';
import { SMALL } from './fixtures';
import { baseShape, rng, synthSeason } from './warehouse_fixtures';

const TINY = { ...SMALL, calendar: { ...SMALL.calendar, regularSeasonWeeks: 4 }, schedule: { ...SMALL.schedule, gamesPerSeason: 3, byeWindow: { first: 2, last: 3 } }, playoffs: { ...SMALL.playoffs, perConference: 2 } };
const THREE_DOWNS = { sport: { series: { downsPerSeries: 3 } } };

interface Season { season: number; log: Warehouse; packed: Uint8Array; rollup: SeasonRollup; books: SeasonBookEntries }

/** Three logged, digested seasons of a small adaptive league; three downs from the third season on. */
const real: Season[] = ((): Season[] => {
  let w: LeagueWorld = newWorld(generateFranchise(21, { league: { conferences: 1, divisionsPerConference: 2, teamsPerDivision: 2 } }), { adaptive: true });
  let st: LeagueDigestState = newDigestState();
  const out: Season[] = [];
  for (let k = 0; k < 3; k++) {
    if (k === 2) w = setRules(w, THREE_DOWNS);
    const books = Object.fromEntries(Object.entries(w.adapt!.staffs).map(([t, s]) => [t, s.book]));
    let j: YearJob = startYear(w, TINY, { log: true });
    while (pendingJobs(j).length) j = stepYear(j);
    j = finishYear(j);
    const log = yearLog(j)!, season = w.franchise.clock.year;
    const d = digestSeason(log, st, { season, rules: w.rules, weeks: yearWeeks(j), info: yearInfo(j) });
    out.push({ season, log, packed: d.index, rollup: d.rollup, books });
    st = d.state;
    w = j.world!;
  }
  return out;
})();
const seasons = real.map((s) => s.season);

/** A store-like source over the seasons: fresh indexes each read (as a store unpacks them), rows unless evicted. */
function source(o: { evicted?: number[]; ungraded?: number[]; dict?: Dictionary } = {}): FilmSource & { dict: Dictionary } {
  const dict = o.dict ?? emptyDictionary();
  for (const s of real) unpackSeasonIndex(s.packed, dict);
  return {
    id: 'w1', dict,
    seasons: () => seasons,
    rollups: () => real.map((s) => s.rollup),
    dictionary: () => dict,
    index: async (season) => {
      const s = real.find((x) => x.season === season);
      if (!s) return null;
      const idx = unpackSeasonIndex(s.packed, dict);
      if (o.ungraded?.includes(season)) { idx.cols.grade.fill(NO_GRADE); idx.graded = false; }
      return idx;
    },
    rows: async (season) => (o.evicted?.includes(season) ? null : real.find((x) => x.season === season)?.log ?? null),
  };
}

// --- the brute force: every snap straight from the full rows ----------------------------------------------------

const bucket = (v: number, edges: readonly number[]): number => edges.filter((e) => v >= e).length;
const TD = SERIES_OUTCOMES.indexOf('touchdown'), INT = SERIES_OUTCOMES.indexOf('interception'), FUM = SERIES_OUTCOMES.indexOf('fumbleLost');

interface Snap {
  season: number; row: number; week: number; game: number; off: string; def: string; down: number; dist: number; zone: number;
  family: string; call: string; program: string; results: Set<ResultKind>; yards: number; epa: number; grade: number; tryRow: boolean; players: Set<string>; action: Set<string>;
}

/** Every non-kick row of every season, read from the rows (the grade from the digest's index: the grade itself is #246's, tested there). */
const snaps: Snap[] = real.flatMap((s) => {
  const d = emptyDictionary(), idx = unpackSeasonIndex(s.packed, d), wh = s.log, ex = DEFAULT_INDEX_CONFIG.explosiveYards;
  const movesBy = new Map<number, number[][]>();
  for (const m of wh.moves ?? []) (movesBy.get(m[MCOL.play]!) ?? movesBy.set(m[MCOL.play]!, []).get(m[MCOL.play]!)!).push(m);
  return wh.plays.flatMap((r, i): Snap[] => {
    if (r[COL.kind]! >= KICK_KIND) return [];
    const g = wh.games[r[COL.game]!]!, home = r[COL.offense] === 0, tryRow = r[COL.kind] === 1, fam = wh.families[r[COL.family]!]!, type = playTypeOf(fam);
    const yards = Math.max(-128, Math.min(127, Math.round(r[COL.yards]! / 100))), o = r[COL.outcome]!, results = new Set<ResultKind>();
    if (!tryRow && o === TD) results.add('td');
    if (o === INT || o === FUM) results.add('turnover');
    if (type === 2 && r[COL.carrier] === -1 && yards < 0 && o !== INT) results.add('sack');
    if ((type === 1 && yards >= ex.run) || (type === 2 && yards >= ex.pass)) results.add('explosive');
    const ids = [...wh.units[r[COL.unitO]!]!, ...wh.units[r[COL.unitD]!]!].filter((k) => k >= 0).map((k) => wh.players[k]!.id);
    return [{
      season: s.season, row: i, week: g.week ?? -1, game: r[COL.game]!, off: home ? g.home : g.away, def: home ? g.away : g.home,
      down: tryRow ? 0 : r[COL.down]!, dist: bucket(r[COL.distance]!, DEFAULT_INDEX_CONFIG.distanceEdges), zone: bucket(r[COL.yardsToGoal]!, DEFAULT_INDEX_CONFIG.zoneEdges),
      family: fam, call: wh.calls[r[COL.call]!]!, program: programName(wh.programs[r[COL.program]!]!), results, yards, epa: r[COL.epa]!,
      grade: idx.cols.grade[i]!, tryRow, players: new Set(ids), action: new Set(involvedOf(wh, i, movesBy.get(i) ?? [])),
    }];
  });
});

const valueOf = (x: Snap, sort: FilmQuery['sort']): number => (sort === 'grade' ? x.grade : sort === 'epa' ? x.epa : sort === 'yards' ? x.yards : x.season);
const rank = (sort: FilmQuery['sort']) => (a: Snap, b: Snap): number => valueOf(b, sort) - valueOf(a, sort) || b.season - a.season || b.row - a.row;

function brute(q: FilmQuery, keep: (x: Snap) => boolean = () => true): string[] {
  const from = q.seasons?.from ?? -Infinity, to = q.seasons?.to ?? Infinity;
  return snaps.filter((x) => x.season >= from && x.season <= to && (q.tries !== false || !x.tryRow) && keep(x))
    .filter((x) => q.sort !== 'grade' && q.minGrade === undefined || x.grade !== NO_GRADE)
    .sort(rank(q.sort)).slice(0, q.limit ?? 50).map((x) => `${x.season}:${x.row}`);
}
const keys = (hits: readonly { address: { season: number; row: number } }[]): string[] => hits.map((h) => `${h.address.season}:${h.address.row}`);
const ALL = { from: seasons[0]!, to: seasons[2]! };

describe('film room: the fixture', () => {
  it('is three real seasons, with drives, sacks, touchdowns and turnovers to find', () => {
    expect(seasons).toHaveLength(3);
    for (const k of ['td', 'turnover', 'sack', 'explosive'] as const) expect(snaps.some((x) => x.results.has(k))).toBe(true);
    expect(snaps.filter((x) => x.grade !== NO_GRADE).length).toBe(snaps.length);
  });
});

describe('film room: the result column (index only) against the rows', () => {
  it('matches the rows bit for bit; a sack is a snap whose replay has a sack that lost yards', () => {
    const d = emptyDictionary();
    for (const s of real) {
      const idx = unpackSeasonIndex(s.packed, d), res = resultsOf(idx);
      for (const x of snaps.filter((y) => y.season === s.season)) {
        const want = [...x.results].reduce((a, k) => a | RESULT_BITS[k], 0);
        expect(res[x.row], `${x.season}:${x.row}`).toBe(want);
      }
    }
    // Against the engine itself: replay the first season's pass snaps.
    const s = real[0]!;
    for (const x of snaps.filter((y) => y.season === s.season && playTypeOf(y.family) === 2)) {
      const sack = replayPlay(s.log, x.row).events.some((e) => e.type === 'sack');
      expect(x.results.has('sack'), `row ${x.row}`).toBe(sack && x.yards < 0);
    }
  });

  it('the aggregate query reads it too (Explore can group by result)', () => {
    const d = emptyDictionary(), idxs = real.map((s) => unpackSeasonIndex(s.packed, d));
    const r = query(idxs, { filters: [{ col: 'result', in: [RESULT_BITS.td, RESULT_BITS.td | RESULT_BITS.explosive] }], measures: ['snaps'] });
    expect(r.rows[0]?.values[0] ?? 0).toBe(snaps.filter((x) => !x.tryRow && x.results.has('td')).length);
  });
});

describe('film room: every filter and sort against the brute force', () => {
  const src = source(), team = snaps[0]!.off, other = snaps.find((x) => x.off !== team)!.off;
  const fam = snaps[3]!.family, call = snaps[5]!.call, player = [...snaps[10]!.players][3]!, ballPlayer = [...snaps.find((x) => x.action.size > 1)!.action][0]!;
  const prog = snaps.find((x) => x.program.startsWith('p:'))!.program;
  const cases: [string, FilmQuery, (x: Snap) => boolean][] = [
    ['all seasons by grade', { seasons: ALL, sort: 'grade' }, () => true],
    ['by points added', { seasons: ALL, sort: 'epa', limit: 30 }, () => true],
    ['by yards', { seasons: ALL, sort: 'yards', limit: 30 }, () => true],
    ['newest', { seasons: ALL, sort: 'newest', limit: 20 }, () => true],
    ['one season', { seasons: { from: seasons[1]!, to: seasons[1]! }, sort: 'epa' }, () => true],
    ['week', { seasons: ALL, weeks: [1], sort: 'epa' }, (x) => x.week === 1],
    ['one game', { game: { season: seasons[1]!, game: 2 }, sort: 'newest', limit: 500 }, (x) => x.season === seasons[1] && x.game === 2],
    ['team on offense', { seasons: ALL, team: { team, side: 'off' }, sort: 'yards' }, (x) => x.off === team],
    ['team on defense', { seasons: ALL, team: { team, side: 'def' }, sort: 'yards' }, (x) => x.def === team],
    ['team either side', { seasons: ALL, team: { team: other, side: 'either' }, sort: 'grade', limit: 80 }, (x) => x.off === other || x.def === other],
    ['player on the field', { seasons: ALL, player: { id: player }, sort: 'grade' }, (x) => x.players.has(player)],
    ['player in the action', { seasons: ALL, player: { id: ballPlayer, how: 'action' }, sort: 'epa' }, (x) => x.action.has(ballPlayer)],
    ['down', { seasons: ALL, downs: [3, 4], sort: 'epa' }, (x) => x.down === 3 || x.down === 4],
    ['distance band', { seasons: ALL, distances: [3], sort: 'yards' }, (x) => x.dist === 3],
    ['field zone', { seasons: ALL, zones: [0, 1], sort: 'grade' }, (x) => x.zone <= 1],
    ['play family', { seasons: ALL, families: [fam], sort: 'grade' }, (x) => x.family === fam],
    ['defensive call', { seasons: ALL, calls: [call], sort: 'epa' }, (x) => x.call === call],
    ['touchdowns', { seasons: ALL, results: ['td'], sort: 'grade' }, (x) => x.results.has('td')],
    ['turnovers or sacks', { seasons: ALL, results: ['turnover', 'sack'], sort: 'epa' }, (x) => x.results.has('turnover') || x.results.has('sack')],
    ['explosive', { seasons: ALL, results: ['explosive'], sort: 'yards' }, (x) => x.results.has('explosive')],
    ['minimum grade', { seasons: ALL, minGrade: 60, sort: 'newest', limit: 500 }, (x) => x.grade >= 60],
    ['programs', { seasons: ALL, programs: [prog.slice(2)], sort: 'grade' }, (x) => x.program === prog],
    ['with tries', { seasons: ALL, tries: true, downs: [0], sort: 'epa' }, (x) => x.down === 0],
    ['everything at once', { seasons: ALL, team: { team, side: 'off' }, downs: [1, 2, 3], zones: [2, 3, 4], minGrade: 20, sort: 'grade' }, (x) => x.off === team && x.down >= 1 && x.down <= 3 && x.zone >= 2 && x.grade >= 20],
    ['a name nobody knows', { seasons: ALL, families: ['nope'], sort: 'grade' }, () => false],
  ];
  for (const [name, q, keep] of cases) {
    it(name, async () => {
      const r = await findSnaps(src, q);
      const want = brute(q, keep);
      expect(keys(r.hits)).toEqual(want);
      expect(r.matched).toBe(brute({ ...q, limit: 1e9 }, keep).length);
      expect(r.rebuild).toEqual([]);
      expect(r.cancelled).toBe(false);
    });
  }

  it('hits carry the address, grade, points, yards and names; addresses match their rows', async () => {
    const r = await findSnaps(src, { seasons: ALL, sort: 'grade', limit: 10 });
    for (const h of r.hits) {
      const x = snaps.find((y) => y.season === h.address.season && y.row === h.address.row)!;
      expect(h.grade).toBe(x.grade);
      expect(h.epa).toBeCloseTo(x.epa / 100, 6);
      expect([h.yards, h.off, h.def, h.family, h.address.week, h.address.game, h.address.world]).toEqual([x.yards, x.off, x.def, x.family, x.week, x.game, 'w1']);
      expect(h.address.drive).toBeGreaterThan(0);
      expect(h.value).toBe(x.grade);
    }
  });
});

describe('film room: seasons', () => {
  it('rule eras come from the rollups: before and after the three-down change', async () => {
    expect(ruleEras(real.map((s) => s.rollup))).toEqual([{ from: seasons[0], to: seasons[1], change: null }, { from: seasons[2], to: seasons[2], change: seasons[2] }]);
    expect(ruleEraSeasons(real.map((s) => s.rollup), seasons[2]!, 'before')).toEqual({ from: seasons[0], to: seasons[1] });
    expect(ruleEraSeasons(real.map((s) => s.rollup), seasons[1]!, 'after')).toBeNull();
    const src = source();
    const after = await findSnaps(src, { ruleEra: { change: seasons[2]!, side: 'after' }, sort: 'epa' });
    expect(after.range).toEqual({ from: seasons[2], to: seasons[2] });
    expect(keys(after.hits)).toEqual(brute({ seasons: { from: seasons[2]!, to: seasons[2]! }, sort: 'epa' }));
    const before = await findSnaps(src, { ruleEra: { change: seasons[2]!, side: 'before' }, sort: 'epa' });
    expect(keys(before.hits)).toEqual(brute({ seasons: { from: seasons[0]!, to: seasons[1]! }, sort: 'epa' }));
    expect((await findSnaps(src, { ruleEra: { change: seasons[1]!, side: 'after' }, sort: 'epa' })).hits).toEqual([]);
  });

  it('with no seasons asked: the latest decade', async () => {
    const d = emptyDictionary(), syn = Array.from({ length: 14 }, (_, i) => synthSeason(100 + i, d, baseShape(300)));
    const src: FilmSource = { id: 'syn', seasons: () => syn.map((x) => x.season), rollups: () => [], dictionary: () => d, index: async (s) => syn.find((x) => x.season === s) ?? null };
    const r = await findSnaps(src, { sort: 'newest', limit: 1 });
    expect(r.range).toEqual({ from: 104, to: 113 });
    expect(r.seasons).toEqual(Array.from({ length: 10 }, (_, i) => 104 + i));
  });
});

describe('film room: what can\'t be answered until a rebuild', () => {
  it('a player filter over a season whose rows are gone (index only): that season is listed to rebuild, the rest answer', async () => {
    const player = [...snaps.find((x) => x.season === seasons[1])!.players][0]!;
    const r = await findSnaps(source({ evicted: [seasons[0]!] }), { seasons: ALL, player: { id: player }, sort: 'grade' });
    expect(r.rebuild).toEqual([{ season: seasons[0], why: 'rows' }]);
    expect(keys(r.hits)).toEqual(brute({ seasons: { from: seasons[1]!, to: seasons[2]! }, sort: 'grade' }, (x) => x.players.has(player)));
    // The index alone still answers everything else in that season.
    const all = await findSnaps(source({ evicted: [seasons[0]!] }), { seasons: ALL, sort: 'epa' });
    expect(all.rebuild).toEqual([]);
    expect(keys(all.hits)).toEqual(brute({ seasons: ALL, sort: 'epa' }));
  });

  it('a grade sort or minimum over a season never graded: listed to rebuild; other sorts still read it', async () => {
    const src = source({ ungraded: [seasons[1]!] });
    const by = await findSnaps(src, { seasons: ALL, sort: 'grade' });
    expect(by.rebuild).toEqual([{ season: seasons[1], why: 'grade' }]);
    expect(keys(by.hits)).toEqual(brute({ seasons: ALL, sort: 'grade' }, (x) => x.season !== seasons[1]));
    const min = await findSnaps(src, { seasons: ALL, minGrade: 50, sort: 'yards' });
    expect(min.rebuild).toEqual([{ season: seasons[1], why: 'grade' }]);
    const yards = await findSnaps(src, { seasons: ALL, sort: 'yards' });
    expect(yards.rebuild).toEqual([]);
    expect(keys(yards.hits)).toEqual(brute({ seasons: ALL, sort: 'yards' }));
    for (const h of yards.hits) expect(h.grade === null).toBe(h.address.season === seasons[1]);
  });
});

describe('film room: drives and addresses', () => {
  const d = emptyDictionary(), idxs = real.map((s) => unpackSeasonIndex(s.packed, d));

  /** Drives from the rows: the same rule, read off the full rows (offense, kind, down, outcome). */
  function rowDrives(wh: Warehouse): number[] {
    const st = new Map<number, { n: number; open: boolean; off: number }>(), out: number[] = [];
    const kickoff = PLAY_KINDS.indexOf('kickoff'), safety = SERIES_OUTCOMES.indexOf('safety');
    wh.plays.forEach((r) => {
      const g = r[COL.game]!, s = st.get(g) ?? { n: 0, open: false, off: -1 };
      st.set(g, s);
      const team = r[COL.offense] === 0 ? wh.games[g]!.home : wh.games[g]!.away, teamId = d.teams.indexOf(team);
      if (r[COL.kind]! >= KICK_KIND) { out.push(r[COL.kind] === kickoff || !s.open ? 0 : s.n); s.open = false; return; }
      if (!s.open || teamId !== s.off) { s.n++; s.open = true; s.off = teamId; }
      out.push(s.n);
      if (r[COL.kind] === 1 || r[COL.outcome] === safety) s.open = false;
    });
    return out;
  }

  it('each row\'s drive from the index equals the rows\', and every drive has one offense', () => {
    real.forEach((s, k) => {
      const idx = idxs[k]!, col = driveColumn(idx, kickoffId(d));
      expect(Array.from(col)).toEqual(rowDrives(s.log));
      for (let g = 0; g < s.log.games.length; g++) {
        const drives = drivesOf(idx, g, d);
        expect(drives.map((x) => x.drive)).toEqual(drives.map((_, i) => i + 1));
        for (const x of drives) expect(new Set(x.rows.filter((i) => idx.cols.type[i] !== 3).map((i) => idx.cols.off[i]))).toEqual(new Set([x.off]));
        // A game has a sensible number of drives (short quarters in the fixture) and they hand the ball back and forth.
        expect(drives.length).toBeGreaterThanOrEqual(2);
        const changes = drives.slice(1).filter((x, i) => x.off !== drives[i]!.off).length;
        expect(changes).toBeGreaterThanOrEqual(Math.floor((drives.length - 1) / 2));
      }
    });
  });

  it('an address carries the week, game and drive; with rows, n and check, which hold it to the same play', () => {
    const s = real[1]!, idx = idxs[1]!, row = snaps.find((x) => x.season === s.season && x.down === 2)!.row;
    const a = addressOf('w1', idx, row, d, s.log);
    expect([a.season, a.row, a.game, a.week, a.n, a.check]).toEqual([s.season, row, s.log.plays[row]![COL.game], s.log.games[s.log.plays[row]![COL.game]!]!.week, s.log.plays[row]![COL.n], s.log.plays[row]![COL.check]]);
    expect(addressMatches(s.log, a)).toBe(true);
    expect(addressMatches(s.log, { ...a, check: a.check! + 1 })).toBe(false);
    expect(addressMatches(real[0]!.log, a)).toBe(real[0]!.log.plays[row]?.[COL.game] === a.game && real[0]!.log.plays[row]?.[COL.n] === a.n && real[0]!.log.plays[row]?.[COL.check] === a.check);
    const bare = addressOf('w1', idx, row, d);
    expect(bare.n).toBeUndefined();
    expect(addressMatches(s.log, bare)).toBe(true);
  });

  it('a player filter\'s hits carry n and check (their rows were read)', async () => {
    const player = [...snaps[0]!.players][0]!;
    const r = await findSnaps(source(), { seasons: ALL, player: { id: player }, sort: 'epa', limit: 5 });
    for (const h of r.hits) expect(addressMatches(real.find((s) => s.season === h.address.season)!.log, h.address) && h.address.check !== undefined).toBe(true);
  });

  it('playerMask: the 22 on the field, or only those in the action', () => {
    const wh = real[0]!.log, p = [...snaps[0]!.players][0]!;
    const field = playerMask(wh, p), action = playerMask(wh, p, 'action');
    for (let i = 0; i < wh.plays.length; i++) if (action[i]) expect(field[i]).toBe(1);
    expect(playerMask(wh, 'nobody').every((v) => v === 0)).toBe(true);
  });
});

describe('film room: lineage', () => {
  it('a play and every copy or mutation of it, over a multi-season graph', () => {
    const e = (id: string, parent?: string) => ({ program: { id }, ...(parent ? { parent } : {}) });
    const books: SeasonBookEntries[] = [
      { A: [e('base.slant'), e('A.1.0', 'base.slant')], B: [e('base.slant')] },
      { A: [e('A.1.0', 'base.slant'), e('A.2.0', 'A.1.0')], B: [e('A.1.0', 'base.slant'), e('B.2.0', 'base.dive')] },
      { C: [e('A.2.0', 'A.1.0'), e('C.3.1', 'A.2.0'), e('C.3.2', 'B.2.0')] },
    ];
    const tree = lineageTree(books);
    expect(lineageOf(tree, 'base.slant')).toEqual(['A.1.0', 'A.2.0', 'C.3.1', 'base.slant']);
    expect(lineageOf(tree, 'A.2.0')).toEqual(['A.2.0', 'C.3.1']);
    expect(lineageOf(tree, 'base.dive')).toEqual(['B.2.0', 'C.3.2', 'base.dive']);
    expect(lineageOf(tree, 'C.3.1')).toEqual(['C.3.1']);
  });

  it('over the real league\'s books: finds every snap of the lineage (copies are the same program on another team)', async () => {
    const tree = lineageTree(real.map((s) => s.books));
    const root = [...new Set(tree.values())].find((p) => snaps.some((x) => x.program === `p:${p}`)) ?? snaps.find((x) => x.program.startsWith('p:'))!.program.slice(2);
    const ids = lineageOf(tree, root), names = new Set(ids.map((i) => `p:${i}`));
    const r = await findSnaps(source(), { seasons: ALL, programs: ids, sort: 'grade', limit: 500 });
    expect(keys(r.hits)).toEqual(brute({ seasons: ALL, sort: 'grade', limit: 500 }, (x) => names.has(x.program)));
    expect(r.hits.length).toBeGreaterThan(0);
  });
});

describe('film room: streaming', () => {
  it('reports progress, and cancel stops between chunks with the best so far', async () => {
    const shares: number[] = [];
    const signal = { aborted: false };
    const r = await findSnaps(source(), { seasons: ALL, sort: 'grade' }, { cfg: { limit: 50, maxLimit: 500, defaultSeasons: 10, chunk: 1 }, signal, onProgress: (p) => { shares.push(p); if (shares.length === 2) signal.aborted = true; } });
    expect(shares).toEqual([1 / 3, 2 / 3]);
    expect(r.cancelled).toBe(true);
    expect(r.seasons).toEqual(seasons.slice(0, 2));
    expect(keys(r.hits)).toEqual(brute({ seasons: { from: seasons[0]!, to: seasons[1]! }, sort: 'grade' }));
  });

  it('a pluggable scan (a worker\'s) gets plain data: the listing as the page would run it', async () => {
    const seen: unknown[] = [];
    const r = await findSnaps(source(), { seasons: ALL, sort: 'epa', limit: 7 }, { scan: async (idxs, q) => { seen.push(structuredClone(q)); return listRows(idxs, q); } });
    expect(keys(r.hits)).toEqual(brute({ seasons: ALL, sort: 'epa', limit: 7 }));
    expect(seen.length).toBe(1);
  });
});

describe('film room: top-K bench', () => {
  it('600 seasons by grade, streamed through the listing (time reported, not asserted)', async () => {
    const d = emptyDictionary(), r = rng(7);
    const syn: SeasonIndex[] = Array.from({ length: 600 }, (_, i) => {
      const x = synthSeason(2000 + i, d, baseShape(2500));
      for (let k = 0; k < x.rows; k++) x.cols.grade[k] = Math.floor(r() * 101);
      x.graded = true;
      return x;
    });
    const src: FilmSource = { id: 'bench', seasons: () => syn.map((x) => x.season), rollups: () => [], dictionary: () => d, index: async (s) => syn[s - 2000] ?? null };
    const t0 = performance.now();
    const res = await findSnaps(src, { seasons: { from: 2000, to: 2599 }, sort: 'grade', limit: 50, tries: false, team: { team: 'T3', side: 'either' } });
    const ms = performance.now() - t0;
    console.log(`film room bench: ${res.scanned} rows over 600 seasons (team either side, top 50 by grade) in ${ms.toFixed(0)} ms`);
    // The same by brute force.
    const t3 = findId(d, 'teams', 'T3'), all: ListHit[] = [];
    for (const x of syn) for (let k = 0; k < x.rows; k++) if (x.cols.down[k]! >= 1 && x.cols.type[k] !== 3 && (x.cols.off[k] === t3 || x.cols.def[k] === t3)) all.push({ season: x.season, row: k, value: x.cols.grade[k]! });
    all.sort((a, b) => b.value - a.value || b.season - a.season || b.row - a.row);
    expect(res.hits.map((h) => `${h.address.season}:${h.address.row}`)).toEqual(all.slice(0, 50).map((h) => `${h.season}:${h.row}`));
    expect(res.matched).toBe(all.length);
    expect(res.scanned).toBe(600 * 2500);
  }, 120_000);
});

describe('film room: review fixes (#251)', () => {
  const d = emptyDictionary(), idxs = real.map((s) => unpackSeasonIndex(s.packed, d));

  for (const limit of [0, -5, NaN, -Infinity]) {
    it(`a limit of ${limit} lists no hits and doesn't throw (still counts what matched)`, async () => {
      const r = listRows(idxs, { sort: 'grade', limit });
      expect(r.hits).toEqual([]);
      expect(r.matched).toBe(snaps.filter((x) => !x.tryRow).length);
      const f = await findSnaps(source(), { seasons: ALL, sort: 'epa', limit, tries: false });
      expect(f.hits).toEqual([]);
      expect(f.matched).toBe(r.matched);
    });
  }

  it('a limit of Infinity: every match in listRows, up to maxLimit in findSnaps', async () => {
    const all = snaps.filter((x) => !x.tryRow).length;
    expect(listRows(idxs, { sort: 'grade', limit: Infinity }).hits).toHaveLength(all);
    const f = await findSnaps(source(), { seasons: ALL, sort: 'epa', limit: Infinity }, { cfg: { limit: 50, maxLimit: 40, defaultSeasons: 10, chunk: 4 } });
    expect(keys(f.hits)).toEqual(brute({ seasons: ALL, sort: 'epa', limit: 40 }));
  });

  it('the result cache: a structuredClone of the config (the worker path) hits; a config changed in place does not get the old column', () => {
    const idx = unpackSeasonIndex(real[0]!.packed, emptyDictionary());
    const cfg = { ...DEFAULT_INDEX_CONFIG, explosiveYards: { run: 3, pass: 5 } };
    const a = resultsOf(idx, cfg);
    expect(resultsOf(idx, structuredClone(cfg))).toBe(a);
    const before = Array.from(a);
    cfg.explosiveYards.run = 30; cfg.explosiveYards.pass = 50;
    const b = resultsOf(idx, cfg);
    expect(b).not.toBe(a);
    expect(Array.from(b)).toEqual(Array.from(resultsOf(unpackSeasonIndex(real[0]!.packed, emptyDictionary()), { ...DEFAULT_INDEX_CONFIG, explosiveYards: { run: 30, pass: 50 } })));
    expect(Array.from(b).filter((v) => v & RESULT_BITS.explosive).length).toBeLessThan(before.filter((v) => v & RESULT_BITS.explosive).length);
    // listRows with a cloned config answers the same as with the original.
    const filters = [{ col: 'result' as const, in: resultValues(['explosive']) }];
    const c2 = { ...DEFAULT_INDEX_CONFIG, explosiveYards: { run: 3, pass: 5 } };
    expect(listRows(idxs, { sort: 'yards', limit: 20, filters }, structuredClone(c2))).toEqual(listRows(idxs, { sort: 'yards', limit: 20, filters }, c2));
  });

  it('queryMoves and answer() read a custom config too', () => {
    const cfg = { ...DEFAULT_INDEX_CONFIG, explosiveYards: { run: 3, pass: 5 } };
    const filters = [{ col: 'result' as const, in: resultValues(['explosive']) }];
    const moves = (c?: typeof cfg): number => query(idxs, { table: 'moves', filters, measures: ['snaps'] }, c).rows[0]?.values[0] ?? 0;
    // By brute force: carrier moves aimed at a man on scrimmage snaps whose play is explosive under each threshold.
    const count = (run: number, pass: number): number => idxs.reduce((n, x) => {
      let k = 0;
      for (let j = 0; j < (x.moves?.rows ?? 0); j++) {
        const i = x.moves!.cols.row[j]!, t = x.cols.type[i]!, y = x.cols.yards[i]!;
        if (x.cols.down[i]! >= 1 && ((t === 1 && y >= run) || (t === 2 && y >= pass))) k++;
      }
      return n + k;
    }, 0);
    expect(moves(cfg)).toBe(count(3, 5));
    expect(moves()).toBe(count(10, 20));
    expect(count(3, 5)).toBeGreaterThan(count(10, 20));
    const ans = (c?: typeof cfg): number => answer({ filters, measures: ['snaps'] }, { indexes: idxs, ...(c ? { cfg: c } : {}) }).rows[0]!.values[0]!;
    expect(ans(cfg)).toBe(query(idxs, { filters, measures: ['snaps'] }, cfg).rows[0]!.values[0]);
    expect(ans(cfg)).toBeGreaterThan(ans());
  });

  it('a season whose index doesn\'t come back is listed to rebuild (why: index); the rest answer', async () => {
    const src = source(), inner = src.index;
    const r = await findSnaps({ ...src, index: (s) => (s === seasons[1] ? Promise.resolve(null) : inner(s)) }, { seasons: ALL, sort: 'epa' });
    expect(r.rebuild).toEqual([{ season: seasons[1], why: 'index' }]);
    expect(r.seasons).toEqual([seasons[0], seasons[2]]);
    expect(keys(r.hits)).toEqual(brute({ seasons: ALL, sort: 'epa' }, (x) => x.season !== seasons[1]));
  });

  it('sack: "no carrier" is body 0, so a pass loss by a carrier with no recorded body reads as a sack (documented); the real log records every carrier\'s body', () => {
    const syn = synthSeason(1, emptyDictionary(), baseShape(4));
    syn.cols.type.set([2, 2, 2, 1]); syn.cols.body.set([0, 23, 0, 0]); syn.cols.yards.set([-3, -3, 0, -3]); syn.cols.outcome.fill(0); syn.cols.down.fill(1);
    expect(Array.from(resultsOf(syn)).map((v) => v & RESULT_BITS.sack)).toEqual([RESULT_BITS.sack, 0, 0, 0]);
    for (const s of real) s.log.plays.forEach((r) => {
      const c = r[COL.carrier]!;
      if (r[COL.kind]! < KICK_KIND && c >= 0 && c < 11) expect(s.log.players[s.log.units[r[COL.unitO]!]![c]!]!.body).toBeDefined();
    });
  });

  it('a custom explosiveYards reaches the result filter (listRows, query and findSnaps)', async () => {
    const cfg = { ...DEFAULT_INDEX_CONFIG, explosiveYards: { run: 3, pass: 5 } };
    const want = snaps.filter((x) => !x.tryRow && ((playTypeOf(x.family) === 1 && x.yards >= 3) || (playTypeOf(x.family) === 2 && x.yards >= 5)));
    expect(want.length).toBeGreaterThan(snaps.filter((x) => !x.tryRow && x.results.has('explosive')).length);
    const filters = [{ col: 'result' as const, in: [RESULT_BITS.explosive, RESULT_BITS.explosive | RESULT_BITS.td, RESULT_BITS.explosive | RESULT_BITS.turnover, RESULT_BITS.explosive | RESULT_BITS.td | RESULT_BITS.turnover] }];
    expect(listRows(idxs, { sort: 'yards', limit: 1e6, filters }, cfg).matched).toBe(want.length);
    expect(query(idxs, { filters, measures: ['snaps'] }, cfg).rows[0]!.values[0]).toBe(want.length);
    // The default still reads the default (the cache is per thresholds).
    expect(listRows(idxs, { sort: 'yards', limit: 1e6, filters }).matched).toBe(snaps.filter((x) => !x.tryRow && x.results.has('explosive')).length);
    const f = await findSnaps(source(), { seasons: ALL, results: ['explosive'], sort: 'yards', limit: 500 }, { index: cfg });
    expect(f.matched).toBe(want.length);
  });

  it('a long gain that ends in a lost fumble is explosive and a turnover', () => {
    const syn = synthSeason(1, emptyDictionary(), baseShape(2));
    syn.cols.type.set([1, 2]); syn.cols.body.set([23, 23]); syn.cols.yards.set([25, 30]); syn.cols.down.fill(2);
    syn.cols.outcome.set([SERIES_OUTCOMES.indexOf('fumbleLost'), SERIES_OUTCOMES.indexOf('fumbleLost')]);
    expect(Array.from(resultsOf(syn))).toEqual([RESULT_BITS.explosive | RESULT_BITS.turnover, RESULT_BITS.explosive | RESULT_BITS.turnover]);
  });

  it('mergeLists: best first, newer on ties, no repeats, limits, sums and ungraded seasons', () => {
    const a = { sort: 'grade' as const, hits: [{ season: 5, row: 1, value: 90 }, { season: 4, row: 9, value: 70 }], scanned: 10, matched: 2, ungraded: [3] };
    const b = { sort: 'grade' as const, hits: [{ season: 6, row: 0, value: 70 }, { season: 5, row: 1, value: 90 }, { season: 2, row: 2, value: 10 }], scanned: 5, matched: 3, ungraded: [1, 3] };
    const m = mergeLists(a, b, 3);
    expect(m.hits).toEqual([{ season: 5, row: 1, value: 90 }, { season: 6, row: 0, value: 70 }, { season: 4, row: 9, value: 70 }]);
    expect([m.scanned, m.matched, m.ungraded]).toEqual([15, 5, [1, 3]]);
    expect(mergeLists(a, b, 0).hits).toEqual([]);
    expect(mergeLists(a, b, NaN).hits).toEqual([]);
  });

  it('lineage: a cycle ends, and a parent no book holds still roots its line', () => {
    const e = (id: string, parent?: string) => ({ program: { id }, ...(parent ? { parent } : {}) });
    const tree = lineageTree([{ A: [e('x', 'y'), e('y', 'x'), e('z', 'y')] }, { B: [e('k', 'gone')] }]);
    expect(lineageOf(tree, 'x')).toEqual(['x', 'y', 'z']);
    expect(lineageOf(tree, 'gone')).toEqual(['gone', 'k']);
    expect(lineageOf(tree, 'nobody')).toEqual(['nobody']);
  });

  it('cancel before the first chunk: nothing read, nothing listed', async () => {
    let reads = 0;
    const src = source(), inner = src.index;
    const r = await findSnaps({ ...src, index: (s) => { reads++; return inner(s); } }, { seasons: ALL, sort: 'grade' }, { signal: { aborted: true } });
    expect([r.cancelled, r.hits, r.seasons, reads]).toEqual([true, [], [], 0]);
  });

  it('either side with a team nobody knows: no hits, no throw', async () => {
    const r = await findSnaps(source(), { seasons: ALL, team: { team: 'Nobody FC', side: 'either' }, sort: 'grade' });
    expect([r.hits, r.matched, r.rebuild]).toEqual([[], 0, []]);
  });
});
