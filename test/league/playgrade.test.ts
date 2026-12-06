import { describe, expect, it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { gzip } from '../../src/client/plays/store';
import { generateFranchise } from '../../src/franchise';
import {
  COL, DEFAULT_WORTH_CONFIG, digestSeason, finishYear, markSeen, worthALook, MCOL, newDigestState, newWorld, pendingJobs, PLAY_KINDS, playKeyId, recallPlay, snapshotOf, startYear, stepYear,
  unpackWarehouse, yearInfo, yearLog, yearWeeks, type KeptPlays, type LeagueWorld, type RecallParts, type SeasonSnapshot, type Warehouse, type YearJob,
} from '../../src/league';
import { DEFAULT_GRADE_CONFIG, DEFAULT_KEEP_CONFIG, GRADE_PARTS, gradeSeason, keepPicks, winChance, involvedOf, seasonFlags, emptySeen, rollupOf, buildSeasonIndex, emptyDictionary } from '../../src/league/warehouse';
import { createPlay, step, type PlayerInput } from '../../engine/src';
import { stateCheck } from '../../src/league/playlog';
import { SMALL } from './fixtures';

const gzKb = async (v: unknown): Promise<string> => ((await gzip(new TextEncoder().encode(JSON.stringify(v)))).length / 1024).toFixed(0);

const TINY = { ...SMALL, calendar: { ...SMALL.calendar, regularSeasonWeeks: 4 }, schedule: { ...SMALL.schedule, gamesPerSeason: 3, byeWindow: { first: 2, last: 3 } }, playoffs: { ...SMALL.playoffs, perConference: 2 } };
const start = (): LeagueWorld => newWorld(generateFranchise(21, { league: { conferences: 1, divisionsPerConference: 2, teamsPerDivision: 2 } }), { adaptive: true });
const stored = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

function wholeYear(w: LeagueWorld): YearJob {
  let j = startYear(w, TINY, { log: true });
  while (pendingJobs(j).length) j = stepYear(j);
  return finishYear(j);
}

const w0 = start(), y = wholeYear(w0), log = yearLog(y)!, season = w0.franchise.clock.year;
const snap: SeasonSnapshot = stored(snapshotOf(w0, TINY));
// A player to follow: the carrier on the season's 40th scrimmage snap with one.
const someCarrier = ((): string => {
  const r = log.plays.filter((x) => x[COL.kind] === 0 && x[COL.carrier]! >= 0 && x[COL.carrier]! < 11)[40]!;
  return log.players[log.units[r[COL.unitO]!]![r[COL.carrier]!]!]!.id;
})();
const people = { follow: [someCarrier], team: w0.franchise.userTeamId ?? null };
const d = digestSeason(log, newDigestState(), { season, rules: w0.rules, weeks: yearWeeks(y), info: yearInfo(y), people });
const dict = emptyDictionary();
const flags = seasonFlags(rollupOf(buildSeasonIndex(log, dict, { season }), dict, { rules: w0.rules }), emptySeen());
const grades = gradeSeason(log, { flags, people });

describe('the play grade: 0–100 from counted facts, with reasons in words', () => {
  it('grades every snap in range; kicks get none; the parts add up', () => {
    expect(grades.length).toBe(log.plays.length);
    for (const g of grades) {
      expect(g.score).toBeGreaterThanOrEqual(0);
      expect(g.score).toBeLessThanOrEqual(100);
      expect(g.parts.length).toBe(GRADE_PARTS.length);
      g.parts.forEach((p, k) => expect(p).toBeLessThanOrEqual(DEFAULT_GRADE_CONFIG.weights[GRADE_PARTS[k]!] + 1e-9));
      expect(Math.abs(g.score - Math.min(100, g.parts.reduce((a, b) => a + b, 0)))).toBeLessThanOrEqual(1);
      expect(g.reasons.length).toBeLessThanOrEqual(DEFAULT_GRADE_CONFIG.maxReasons);
      if (log.plays[g.row]![COL.kind]! >= PLAY_KINDS.indexOf('kickoff')) expect(g.score).toBe(0);
    }
    // The grade spreads: most snaps are ordinary, the best stand out.
    const s = grades.filter((g) => log.plays[g.row]![COL.kind] === 0).map((g) => g.score).sort((a, b) => a - b);
    expect(s[Math.floor(s.length / 2)]!).toBeLessThan(25);
    expect(s[s.length - 1]!).toBeGreaterThan(50);
  });

  it('the best snaps say why, and the season\'s biggest play is graded high with its record', () => {
    const top = [...grades].sort((a, b) => b.score - a.score)[0]!;
    expect(top.reasons.length).toBeGreaterThan(0);
    expect(top.reasons.every((r) => r.words.length > 0)).toBe(true);
    const big = flags.find((f) => f.kind === 'biggestEpa')!;
    const g = grades[big.row]!;
    expect(g.score).toBeGreaterThanOrEqual(90);
    // Its record counts in full, and is named unless `maxReasons` bigger reasons outrank it: with bodies (2026-12-06) the
    // season's biggest play is also a game-winner (win chance 60% → 96%, 5.7 points, won it with 0:31 left), which
    // fill the three places ahead of the record's 15.
    expect(g.parts[GRADE_PARTS.indexOf('firsts')]).toBe(DEFAULT_GRADE_CONFIG.weights.firsts);
    const named = g.reasons.some((r) => r.words === 'The biggest play of the season' || r.words === 'The longest play of the season');
    expect(named || (g.reasons.length === DEFAULT_GRADE_CONFIG.maxReasons && g.reasons.every((r) => r.points >= DEFAULT_GRADE_CONFIG.weights.firsts))).toBe(true);
  });

  it('a snap with a followed player says so; a game-winner is the only one in its game', () => {
    const mine = grades.filter((g) => involvedOf(log, g.row).includes(someCarrier) && log.plays[g.row]![COL.kind]! < 2);
    expect(mine.length).toBeGreaterThan(0);
    expect(mine.every((g) => g.parts[GRADE_PARTS.indexOf('people')]! === DEFAULT_GRADE_CONFIG.weights.people)).toBe(true);
    const winners = new Map<number, number>();
    for (const g of grades) if (g.reasons.some((r) => r.words.startsWith('Won the game'))) { const k = log.plays[g.row]![COL.game]!; winners.set(k, (winners.get(k) ?? 0) + 1); }
    expect([...winners.values()].every((n) => n === 1)).toBe(true);
  });

  it('win chance: even at the start, certain at the end, a lead counts more late', () => {
    expect(winChance(0, 1200, 1200, 13)).toBeCloseTo(0.5, 6);
    expect(winChance(3, 0, 1200, 13)).toBe(1);
    expect(winChance(3, 60, 1200, 13)).toBeGreaterThan(winChance(3, 1200, 1200, 13));
  });
});

describe('what the store keeps: the best of every game, week and season, within the budget', () => {
  it('keeps the flagged plays and the graded picks, with their grades', () => {
    const picks = keepPicks(log, grades);
    expect(picks.every((r) => d.keep.rows.includes(r))).toBe(true);
    expect(d.keep.grades?.length).toBe(d.keep.rows.length);
    expect(d.keep.grades!.every((g, k) => g.row === d.keep.rows[k])).toBe(true);
    const games = log.games.length, weeks = new Set(log.games.map((g) => g.week)).size, K = DEFAULT_KEEP_CONFIG;
    expect(picks.length).toBeLessThanOrEqual(Math.min(K.maxPerSeason, games * K.perGame + weeks * K.perWeek + K.perSeason));
    expect(picks.every((r) => grades[r]!.score >= K.minScore)).toBe(true);
    // Every game keeps its best snap when it grades high enough.
    for (let g = 0; g < games; g++) {
      const best = grades.filter((x) => log.plays[x.row]![COL.game] === g && log.plays[x.row]![COL.kind]! < 2).sort((a, b) => b.score - a.score || a.row - b.row)[0];
      if (best && best.score >= K.minScore) expect(picks).toContain(best.row);
    }
  });

  it('the cap holds whatever the league: a tight budget keeps the best', () => {
    const cfg = { ...DEFAULT_KEEP_CONFIG, maxPerSeason: 5 };
    const p = keepPicks(log, grades, cfg);
    expect(p.length).toBe(5);
    const min = Math.min(...p.map((r) => grades[r]!.score));
    const pool = new Set(keepPicks(log, grades));
    expect([...pool].filter((r) => !p.includes(r)).every((r) => grades[r]!.score <= min)).toBe(true);
  });
});

describe('recall any play, exactly as it played out', () => {
  const rowsOf = (wh: Warehouse | null): RecallParts => ({
    keep: async () => stored(d.keep) as KeptPlays,
    rows: async () => (wh ? stored(wh) : null),
    snapshot: async () => snap,
  });
  // A snap with moves (to hold every move's result), one that is kept and one that isn't.
  const withMoves = log.plays.findIndex((r, i) => r[COL.kind] === 0 && log.moves.filter((m) => m[MCOL.play] === i).length >= 2);
  const notKept = log.plays.findIndex((r, i) => r[COL.kind] === 0 && !d.keep.rows.includes(i) && i > withMoves);
  const kept = d.keep.rows.find((r) => log.plays[r]![COL.kind] === 0)!;

  it('from the kept plays: exact, with its grade', async () => {
    const r = await recallPlay(rowsOf(null), { season, row: kept });
    expect(r.from).toBe('keep');
    expect(r.exact).toBe(true);
    expect(r.grade?.row).toBe(kept);
    expect(r.final.result?.outcome).toBeDefined();
  });

  it('from the rows, and re-simmed from the snapshot when the rows are gone: the same states, events and moves', async () => {
    expect(withMoves).toBeGreaterThanOrEqual(0);
    const key = { season, row: withMoves };
    const a = await recallPlay({ ...rowsOf(log), keep: async () => null }, key);
    const progress: number[] = [];
    const b = await recallPlay({ ...rowsOf(null), keep: async () => null }, key, { onProgress: (p) => { if (p.stage === 'regenerate') progress.push(p.share); } });
    expect(a.from).toBe('rows');
    expect(b.from).toBe('regenerated');
    expect(a.exact && b.exact).toBe(true);
    // Only as far as the play: the re-sim stopped before the season's end.
    expect(b.wh.plays.length).toBeLessThan(log.plays.length);
    expect(progress.length).toBeGreaterThan(0);
    expect(b.states.length).toBe(a.states.length);
    expect(JSON.stringify(b.events)).toBe(JSON.stringify(a.events));
    expect(JSON.stringify(b.final)).toBe(JSON.stringify(a.final));
    // Every move: the logged outcome is the replayed one.
    expect(a.moves.logged.length).toBeGreaterThanOrEqual(2);
    expect(a.moves.replayed.slice(0, a.moves.logged.length)).toEqual(a.moves.logged);
    expect(b.moves.logged).toEqual(a.moves.logged);
    // A host stepping the engine itself from the recalled snap (the screen's playback) gets every state the same.
    let s = createPlay(b.snap.config, b.snap.setup);
    const by = new Map<number, PlayerInput[]>();
    for (const x of b.snap.inputs) by.set(x.tick, [...(by.get(x.tick) ?? []), x.input]);
    const mine = [s];
    while (s.phase !== 'resolved' && mine.length < b.states.length) { s = step(s, by.get(s.tick) ?? [], b.snap.config); mine.push(s); }
    expect(mine.map(stateCheck)).toEqual(b.states.map(stateCheck));
  });

  it('a play the store keeps nothing of but its snapshot still comes back; a tampered row is caught', async () => {
    const r = await recallPlay({ keep: async () => null, rows: async () => null, snapshot: async () => snap }, { season, row: notKept });
    expect(r.exact).toBe(true);
    expect(playKeyId(r.key)).toBe(`${season}:${notKept}`);
    const bad = stored(log);
    bad.plays[notKept]![COL.check] = bad.plays[notKept]![COL.check]! + 1;
    expect((await recallPlay({ keep: async () => null, rows: async () => bad, snapshot: async () => null }, { season, row: notKept })).exact).toBe(false);
    await expect(recallPlay({ keep: async () => null, rows: async () => null, snapshot: async () => null }, { season, row: 0 })).rejects.toThrow(/no snapshot/);
  });

  it('the kept plays unpack to rows that are the season\'s', () => {
    const k = unpackWarehouse(d.keep.plays);
    d.keep.rows.forEach((row, i) => expect(k.plays[i]![COL.check]).toBe(log.plays[row]![COL.check]));
  });
});

// LONG=1: a real season (the default 32-team adaptive league): the grade's spread and what the keep chunk costs.
describe.skipIf(!process.env['LONG'])('measured on a default season', () => {
  it("grade distribution and keep size", async () => {
    const w = newWorld(generateFranchise(7), { adaptive: true });
    let j = startYear(w, undefined, { log: true });
    while (pendingJobs(j).length) j = stepYear(j);
    const wh = yearLog(j)!, yr = w.franchise.clock.year;
    const dg = digestSeason(wh, newDigestState(), { season: yr, rules: w.rules, weeks: yearWeeks(j), info: yearInfo(j), people: { team: w.franchise.userTeamId ?? null } });
    const g = gradeSeason(wh).filter((x) => wh.plays[x.row]![COL.kind]! < 2).map((x) => x.score).sort((a, b) => a - b);
    const q = (p: number): number => g[Math.min(g.length - 1, Math.floor(p * g.length))]!;
    const bands = [0, 10, 20, 30, 40, 50, 60, 70, 80, 90].map((b) => `${b}-${b + 9}: ${g.filter((s) => s >= b && s < b + 10).length}`);
    const keepBytes = JSON.stringify(dg.keep).length, rowsBytes = JSON.stringify(dg.rows).length;
    const report = (`plays ${wh.plays.length}, snaps ${g.length}, games ${wh.games.length}\nquantiles p50 ${q(0.5)} p90 ${q(0.9)} p99 ${q(0.99)} p99.9 ${q(0.999)} max ${g[g.length - 1]}\n${bands.join(' | ')}\nkept ${dg.keep.rows.length} rows (${dg.keep.flags.length} flags), keep chunk ${(keepBytes / 1024).toFixed(0)} KB JSON vs rows ${(rowsBytes / 1024).toFixed(0)} KB\ntop: ${JSON.stringify(dg.keep.grades!.slice().sort((a, b) => b.score - a.score).slice(0, 5))}`);
    if (process.env["MEASURE_OUT"]) writeFileSync(process.env["MEASURE_OUT"], `${report}\nkeep gzip ${await gzKb(dg.keep)} KB, rows gzip ${await gzKb(dg.rows)} KB\n`);
    expect(dg.keep.rows.length).toBeLessThanOrEqual(DEFAULT_KEEP_CONFIG.maxPerSeason + dg.keep.flags.length);
  }, 3_600_000);
});

describe('worth a look: the best kept plays not yet seen', () => {
  const k = (season: number, scores: number[]): KeptPlays => ({ kind: 'kept-plays', season, rows: scores.map((_, i) => i), flags: [], plays: d.keep.plays, grades: scores.map((score, row) => ({ row, score, reasons: [`r${season}.${row}`] })) });
  it('best first, newest among equals, a few per season, none seen, none below the floor', () => {
    const kept = [k(2030, [90, 80, 70, 60, 30]), k(2031, [90, 41, 39])];
    const p = worthALook(kept, new Set(), { ...DEFAULT_WORTH_CONFIG, count: 10 });
    expect(p.map((x) => `${x.season}:${x.row}`)).toEqual(['2031:0', '2030:0', '2030:1', '2030:2', '2031:1']);
    expect(p[0]!.reasons).toEqual(['r2031.0']);
    const seen = markSeen([], { season: 2031, row: 0 });
    expect(worthALook(kept, new Set(seen))[0]).toMatchObject({ season: 2030, row: 0 });
    expect(markSeen(seen, { season: 2031, row: 0 })).toEqual(seen);
    expect(markSeen(Array.from({ length: 5 }, (_, i) => `1:${i}`), { season: 2, row: 0 }, { ...DEFAULT_WORTH_CONFIG, seenMax: 3 })).toEqual(['1:3', '1:4', '2:0']);
  });
  it('the real season suggests its top kept plays, with reasons', () => {
    const p = worthALook([d.keep], new Set());
    expect(p.length).toBeGreaterThan(0);
    expect(p.every((x) => x.reasons.length > 0 && x.score >= DEFAULT_WORTH_CONFIG.minScore)).toBe(true);
  });
});
