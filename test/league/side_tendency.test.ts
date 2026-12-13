/**
 * A play and its mirror are one play; the side is its own tendency (src/league/adapt/side.ts, docs/decisions/side_tendency.md):
 * the film counts a flipped call under the play's own id and keeps the side apart (`Tape.sides`, by offense and the
 * flip situation); a defense reads its opponent's side record and leans its run blitz's box safety toward the side
 * that offense favours (`sideLeanLayer`, bounded by `SideConfig`), logged as a layer so the row replays.
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, resolveConfig, type GameConfig } from '../../engine/src';
import { COL, coachingOf, finishGame, mergeTape, newSeason, playJob, replayPlay, startJob, stateCheck, stepSnap, weekJobs, type GameContext, type Tape, type TapeLine } from '../../src/league';
import { AI_FLIP, FLIP_OPTIONS, flipSituation, sideLeanLayer } from '../../src/league/adapt/flip';
import { DEFAULT_SIDE_CONFIG, leanStrength, SIDE_OPTIONS, addSide, leanSide, mirrorShare, sideCounts, sideKey, type SideFilm } from '../../src/league/adapt/side';
import { TINY, adaptedWorld, fingerprint } from './stepper_fixtures';

const line = (n: number): TapeLine => [n, 0, 0, 0, 0, 0];
const resolved = resolveConfig(DEFAULT_GAME_CONFIG as GameConfig);
const off = resolved.defense.runBlitz.boxOffsetYds;
const ALL_SITS = (['run', 'pass'] as const).flatMap((k) => (['field', 'bound', 'mid'] as const).map((s) => flipSituation(k, s)));

/** The adaptive fixture league's first week, with `sides` as the season's film so far. */
function ctxOf(sides?: Tape['sides']): { ctx: GameContext; jobs: ReturnType<typeof weekJobs> } {
  const w = adaptedWorld(), c = coachingOf(w)!;
  const s = newSeason(w.franchise, TINY);
  const film: Tape = sides ? { ...s.tape, sides } : s.tape;
  return { ctx: { franchise: w.franchise, game: TINY.game, coaching: c, film, log: true }, jobs: weekJobs(w.franchise, s) };
}

/** Every team in the fixture league with the same side record. */
const everyTeam = (film: SideFilm): Tape['sides'] => Object.fromEntries(adaptedWorld().franchise.league.teams.map((t) => [t.id, film]));

describe('the side record', () => {
  it('the side options are the flip decision\'s, keyed by situation', () => {
    expect([...SIDE_OPTIONS]).toEqual([...FLIP_OPTIONS]);
    expect(sideKey('run-field', true)).toBe('run-field|flip');
    expect(sideKey('run-field', false)).toBe('run-field|keep');
  });

  it('counts each snap to the side it ran, situations apart, and merges across games', () => {
    const f: SideFilm = {};
    addSide(f, 'pass-bound', true, line(1));
    addSide(f, 'pass-bound', true, line(1));
    addSide(f, 'pass-bound', false, line(1));
    addSide(f, 'run-mid', false, line(1));
    expect(sideCounts(f, 'pass-bound')).toEqual({ snaps: 3, mirrored: 2 });
    expect(sideCounts(f, 'run-mid')).toEqual({ snaps: 1, mirrored: 0 });
    expect(sideCounts(f, 'run-field')).toEqual({ snaps: 0, mirrored: 0 });
    const a = { ...emptyish(), sides: { t1: f } }, b = { ...emptyish(), sides: { t1: { 'pass-bound|flip': line(4) }, t2: { 'run-mid|keep': line(2) } } };
    const m = mergeTape(a, b);
    expect(sideCounts(m.sides!.t1, 'pass-bound')).toEqual({ snaps: 7, mirrored: 6 });
    expect(sideCounts(m.sides!.t2, 'run-mid')).toEqual({ snaps: 2, mirrored: 0 });
    // Neither input changed.
    expect(sideCounts(f, 'pass-bound')).toEqual({ snaps: 3, mirrored: 2 });
  });

  it('the mirror share is shrunk toward the prior: the prior with no film, near the record with a long one', () => {
    expect(mirrorShare({}, 'run-field')).toBeCloseTo(DEFAULT_SIDE_CONFIG.prior, 10);
    const k = DEFAULT_SIDE_CONFIG.shrinkSnaps, p = DEFAULT_SIDE_CONFIG.prior;
    expect(mirrorShare({ 'run-field|flip': line(3), 'run-field|keep': line(1) }, 'run-field')).toBeCloseTo((3 + p * k) / (4 + k), 10);
    expect(mirrorShare({ 'run-field|flip': line(1000) }, 'run-field')).toBeGreaterThan(0.98);
  });
});

describe('the lean', () => {
  const N = 4000, u = (i: number): number => (i + 0.5) / N;
  const share = (film: SideFilm, drawn: 1 | -1): number => {
    let toMirror = 0;
    for (let i = 0; i < N; i++) if (leanSide(film, 'pass-field', drawn, u(i)) === -drawn) toMirror++;
    return toMirror / N;
  };

  it('no film, no lean (the engine\'s own rule stands)', () => {
    for (let i = 0; i < 50; i++) expect(leanSide({}, 'pass-field', 1, u(i * 80))).toBeNull();
  });

  it('leans toward the side the offense favours, never past maxLean either way', () => {
    const flips = { 'pass-field|flip': line(500) }, keeps = { 'pass-field|keep': line(500) };
    expect(share(flips, 1)).toBeCloseTo(DEFAULT_SIDE_CONFIG.maxLean, 2);
    expect(share(flips, -1)).toBeCloseTo(DEFAULT_SIDE_CONFIG.maxLean, 2);
    expect(share(keeps, 1)).toBeCloseTo(1 - DEFAULT_SIDE_CONFIG.maxLean, 2);
    const even = { 'pass-field|flip': line(50), 'pass-field|keep': line(50) };
    expect(share(even, 1)).toBeCloseTo(0.5, 2);
  });

  it('the whole defense shades toward the guess on every call, in the field frame, up to shadeYds', () => {
    const flips = { 'run-bound|flip': line(500) }, none = { 'run-bound|keep': line(500) };
    const max = DEFAULT_SIDE_CONFIG.shadeYds;
    let toward = 0;
    for (let i = 0; i < N; i++) {
      for (const strong of [1, -1] as const) {
        const dir = leanSide(flips, 'run-bound', strong, u(i))!;
        // Not a run blitz: only the shade, signed directly (not through the engine's box side).
        const l = sideLeanLayer(resolved, false, flips, 'run-bound', strong, u(i))!;
        expect(Object.keys(l.defense!)).toEqual(['shade']);
        const yds = (l.defense as { shade: { yds: number } }).shade.yds;
        expect(Math.sign(yds)).toBe(dir);
        expect(Math.abs(yds)).toBeGreaterThan(0);
        expect(Math.abs(yds)).toBeLessThanOrEqual(max);
        toward += dir === -strong ? 1 : 0;
      }
    }
    expect(toward / (2 * N)).toBeCloseTo(DEFAULT_SIDE_CONFIG.maxLean, 1);
    // A record this lopsided is at the bound: the full shade.
    expect(Math.abs((sideLeanLayer(resolved, false, flips, 'run-bound', 1, 0)!.defense as { shade: { yds: number } }).shade.yds)).toBeCloseTo(max * leanStrength(flips, 'run-bound'), 10);
    // A keep-only record leans to the drawn side, with its own sign.
    expect(((sideLeanLayer(resolved, false, none, 'run-bound', 1, 0.999)!.defense as { shade: { yds: number } }).shade.yds)).toBeGreaterThan(0);
  });

  it('shade grows with how committed the record is, and an even record shades nothing', () => {
    const few = { 'run-bound|flip': line(2), 'run-bound|keep': line(2) }, even = { 'run-bound|flip': line(200), 'run-bound|keep': line(200) }, lop = { 'run-bound|flip': line(500) };
    expect(leanStrength(even, 'run-bound')).toBeLessThan(0.02);
    expect(leanStrength(lop, 'run-bound')).toBeGreaterThan(leanStrength({ 'run-bound|flip': line(12) }, 'run-bound'));
    expect(leanStrength(lop, 'run-bound')).toBeLessThanOrEqual(1);
    expect(leanStrength(few, 'run-bound')).toBe(0);
    // No record at all: no layer. A tied record: a lean with zero shade and no run blitz is no layer either.
    expect(sideLeanLayer(resolved, false, undefined, 'run-bound', 1, 0.3)).toBeNull();
    expect(sideLeanLayer(resolved, false, few, 'run-bound', 1, 0.3)).toBeNull();
    expect(leanStrength(lop, 'run-bound', { ...DEFAULT_SIDE_CONFIG, maxLean: 0.5 })).toBe(0);
  });

  it('a run blitz keeps its box roll when the lean opposes the engine\'s side, and the shade goes with it', () => {
    const flips = { 'run-bound|flip': line(500) };
    let rolled = 0;
    for (let i = 0; i < N; i++) {
      const strong = off > 0 ? 1 : -1;
      const dir = leanSide(flips, 'run-bound', strong, u(i))!;
      const l = sideLeanLayer(resolved, true, flips, 'run-bound', strong, u(i))! as { defense: { runBlitz?: { boxOffsetYds: number }; shade: { yds: number } } };
      expect(Math.sign(l.defense.shade.yds)).toBe(dir);
      if (l.defense.runBlitz) { rolled++; expect(l.defense.runBlitz).toEqual({ boxOffsetYds: -off }); expect(dir).toBe(-Math.sign(off)); }
      else expect(dir).toBe(Math.sign(off));
    }
    // Leaning to the mirror (-strong = the left when the engine rolls right): the safety is mirrored.
    expect(rolled / N).toBeCloseTo(DEFAULT_SIDE_CONFIG.maxLean, 1);
  });
});

describe('in a game', () => {
  it('a flipped call is the same play on the film; its side goes to the offense\'s side record, one line per staff-called snap', () => {
    const { ctx, jobs } = ctxOf(), j = jobs[0]!;
    const a = playJob(ctx, j), wh = a.log!, mirror = JSON.stringify(AI_FLIP);
    const snaps = wh.plays.map((_, i) => i).filter((i) => wh.plays[i]![COL.kind] === 0);
    const flipped = snaps.filter((i) => wh.plays[i]![COL.layer]! >= 0 && wh.layers[wh.plays[i]![COL.layer]!]!.includes(mirror));
    expect(flipped.length).toBeGreaterThan(0);
    // One play: the film's play keys are the program ids, flipped or not (no second key for a mirror).
    const ids = new Set(Object.keys(a.tape.plays));
    for (const i of flipped) {
      const d = wh.programs[wh.plays[i]![COL.program]!]!;
      expect(ids.has(d.kind === 'program' ? d.program.id : d.id)).toBe(true);
    }
    // The side apart: every side line's snaps add up to the plays' lines, and the mirrored ones to the flipped rows.
    const sides = Object.values(a.tape.sides ?? {}), total = (f: SideFilm, end: string): number => Object.entries(f).filter(([k]) => k.endsWith(end)).reduce((x, [, l]) => x + l[0]!, 0);
    const sideSnaps = sides.reduce((x, f) => x + total(f, '|flip') + total(f, '|keep'), 0);
    const playSnaps = Object.values(a.tape.teams).reduce((x, f) => x + Object.values(f).reduce((y, l) => y + l[0]!, 0), 0);
    expect(sideSnaps).toBeGreaterThan(0);
    expect(sideSnaps).toBe(playSnaps);
    expect(sides.reduce((x, f) => x + total(f, '|flip'), 0)).toBe(flipped.length);
  });

  it('a defense that has seen an offense mirror its calls rolls its run blitz toward the mirror\'s side; the rows replay; same seed, same game', () => {
    const flipAll: SideFilm = Object.fromEntries(ALL_SITS.map((s) => [sideKey(s, true), line(500)]));
    const lean = `"boxOffsetYds":${-off}`;
    let leaned = 0, seen = 0;
    const { ctx } = ctxOf(everyTeam(flipAll)), { ctx: none, jobs } = ctxOf();
    // A run blitz is a rare call in the fixture's short games: play seeds until a few have leaned.
    for (let seed = 1; seed <= 40 && leaned < 3; seed++) {
      const j = { ...jobs[0]!, seed };
      const a = playJob(ctx, j);
      expect(fingerprint(playJob(ctx, j))).toBe(fingerprint(a));
      const wh = a.log!;
      const rows = wh.plays.map((_, i) => i).filter((i) => wh.plays[i]![COL.kind] === 0 && wh.plays[i]![COL.layer]! >= 0 && wh.layers[wh.plays[i]![COL.layer]!]!.includes(lean));
      for (const i of rows) expect(stateCheck(replayPlay(wh, i).state)).toBe(wh.plays[i]![COL.check]);
      leaned += rows.length;
      seen++;
      // No side film, no lean: the same job without it carries no lean layer.
      const plain = playJob(none, j).log!;
      expect(plain.layers.some((t) => t.includes(lean))).toBe(false);
    }
    expect(leaned, `games played: ${seen}`).toBeGreaterThan(0);
  });

  it('a shaded snap is on every call, logged as a layer, and its row replays bit for bit', () => {
    const flipAll: SideFilm = Object.fromEntries(ALL_SITS.map((s) => [sideKey(s, true), line(500)]));
    const { ctx } = ctxOf(everyTeam(flipAll)), { ctx: none, jobs } = ctxOf();
    const j = { ...jobs[0]!, seed: 1 };
    const a = playJob(ctx, j), wh = a.log!;
    expect(fingerprint(playJob(ctx, j))).toBe(fingerprint(a));
    const rows = wh.plays.map((_, i) => i).filter((i) => wh.plays[i]![COL.kind] === 0 && wh.plays[i]![COL.layer]! >= 0 && wh.layers[wh.plays[i]![COL.layer]!]!.includes('"shade"'));
    expect(rows.length).toBeGreaterThan(5);
    for (const i of rows) {
      expect(stateCheck(replayPlay(wh, i).state)).toBe(wh.plays[i]![COL.check]);
      const m = /"shade":\{"yds":(-?[\d.]+)\}/.exec(wh.layers[wh.plays[i]![COL.layer]!]!);
      expect(m).not.toBeNull();
      expect(Math.abs(Number(m![1]))).toBeLessThanOrEqual(DEFAULT_SIDE_CONFIG.shadeYds);
    }
    // No side film, no shade layer anywhere.
    expect(playJob(none, j).log!.layers.some((t) => t.includes('"shade"'))).toBe(false);
  });

  /** The rows of a game's log that carry the lean layer, with the team (0 home, 1 away) that had the ball on each. */
  const leanOffenses = (wh: NonNullable<ReturnType<typeof playJob>['log']>): number[] => {
    const lean = `"boxOffsetYds":${-off}`;
    return wh.plays.filter((r) => r[COL.kind] === 0 && r[COL.layer]! >= 0 && wh.layers[r[COL.layer]!]!.includes(lean)).map((r) => r[COL.offense]!);
  };

  it('a defense reads the record of the offense it faces: the home team\'s record leans only the away defense, and the other way round', () => {
    const flipAll: SideFilm = Object.fromEntries(ALL_SITS.map((s) => [sideKey(s, true), line(500)]));
    const { jobs } = ctxOf(), home = jobs[0]!.home, away = jobs[0]!.away;
    for (const [owner, offense] of [[home, 0], [away, 1]] as const) {
      // Only `owner` has a record; the other team has none (so its offense is never leaned on).
      const { ctx } = ctxOf({ [owner]: flipAll });
      let leaned = 0;
      for (let seed = 1; seed <= 40 && leaned < 3; seed++) {
        const offenses = leanOffenses(playJob(ctx, { ...jobs[0]!, seed }).log!);
        for (const o of offenses) expect(o).toBe(offense);
        leaned += offenses.length;
      }
      expect(leaned).toBeGreaterThan(0);
    }
  });

  it('a defensive call the player makes himself never leans (his call is played as he made it)', () => {
    const flipAll: SideFilm = Object.fromEntries(ALL_SITS.map((s) => [sideKey(s, true), line(500)]));
    const { ctx, jobs } = ctxOf(everyTeam(flipAll));
    // The home team's defense is the player's: a run blitz every snap, the lean's own call. The away defense is the staff's.
    const call = { team: 0 as const, defense: { packageId: 'nickel', coverage: 'runBlitz' as const, blitzers: 0 } };
    let staff = 0;
    for (let seed = 1; seed <= 40 && staff < 3; seed++) {
      const run = startJob(ctx, { ...jobs[0]!, seed });
      while (!stepSnap(run, call).done);
      const offenses = leanOffenses(finishGame(run).log!);
      expect(offenses.filter((o) => o === 1)).toEqual([]);
      staff += offenses.length;
    }
    // The control: the staff's own defense (away, facing the home offense) did lean in these games.
    expect(staff).toBeGreaterThan(0);
  });

  it('the history keeps a season\'s film without its side record (a defense reads it only within its own season)', () => {
    const w = adaptedWorld();
    expect(w.history.length).toBeGreaterThan(0);
    for (const h of w.history) {
      expect(h.tape.sides).toBeUndefined();
      expect(Object.keys(h.tape.plays).length).toBeGreaterThan(0);
    }
  });
});

function emptyish(): Tape {
  return { plays: {}, defense: {}, carriers: {}, teams: {}, matchups: {}, sits: {}, defSits: {}, ep: {} };
}
