/**
 * Every attribute of a player is evaluated (src/league/usage/attributes.ts; J, 2026-12-26: "EVERY attribute about a
 * player/play/formation should always be getting evaluated"). The guard: a number added to the engine's `Body` or
 * `Ratings`, or any field added to the franchise's `Player`, fails here (and the typecheck) until it is in the
 * evaluated list or has a written reason it is not a football attribute. And the regression really reads them: a
 * season in which height alone pays makes height worth points, on the chart, in a man's worth and on the board.
 */
import { SHIPPED } from './attributes_on';
import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, RATING_KEYS, type Body, type RatingKey, type Ratings } from '../../engine/src';
import { overall, type FranchiseState, type Player, type PlayerId } from '../../src/franchise';
import { boardsFor, draftOf, startDraft, withRatingPrefs } from '../../src/franchise/draft';
import { ATTRIBUTE_KEYS, BODY_KEYS, PLAYER_FIELDS, featuresOf, isBodyKey } from '../../src/league/usage/attributes';
import { DEFAULT_USAGE_CONFIG, type UsageConfig } from '../../src/league/usage/config';
import { usageScore } from '../../src/league/usage/depth';
import { evaluatedKeys, learnUsage, ratingFit, ratingStatsLength } from '../../src/league/usage/learn';
import { usageModel } from '../../src/league/usage/model';
import { emptyUsage, type UsageTape } from '../../src/league/usage/record';
import { smallFranchise } from './fixtures';

const C = DEFAULT_USAGE_CONFIG;
/** The bins off, so the regression alone is under test (with them on it reads what they leave: see height_value.test.ts). */
const NO_BINS: UsageConfig = { ...C, heights: { ...C.heights, enabled: false } };
const RATINGS_ONLY: UsageConfig = { ...C, ratings: { ...C.ratings, measures: { ...C.ratings.measures, enabled: false } } };
const f0 = smallFranchise(31);
const everyone = Object.values(f0.players);

// Compile-time guards: these lines stop compiling when a type gains a field the lists do not have.
type Numbers<T> = { [K in keyof T]-?: NonNullable<T[K]> extends number ? K : never }[keyof T];
const BODY_NUMBERS: Record<Numbers<Body>, true> = { heightIn: true, weightLb: true };
const A_BODY: Body = { heightIn: 72, weightLb: 200 };
const PLAYER_KEYS: Record<keyof Required<Player>, true> = Object.fromEntries(Object.keys(PLAYER_FIELDS).map((k) => [k, true])) as Record<keyof Required<Player>, true>;

describe('the guard: nothing about a player is left out without a reason', () => {
  it('the evaluated list is every rating and every body measure, each once', () => {
    expect([...ATTRIBUTE_KEYS]).toEqual([...RATING_KEYS, ...BODY_KEYS]);
    expect(new Set(ATTRIBUTE_KEYS).size).toBe(ATTRIBUTE_KEYS.length);
    expect(evaluatedKeys()).toBe(ATTRIBUTE_KEYS);
  });
  it('every rating on the engine\'s Ratings is in the engine\'s list: a new rating fails the typecheck here until it is listed', () => {
    // Typed by the engine's own Ratings, so a rating added there and not here does not compile.
    const EVERY_RATING: Record<RatingKey, true> = { speed: true, acceleration: true, agility: true, strength: true, passBlock: true, runBlock: true, passRush: true, blockShedding: true, tackling: true, hands: true, routeRunning: true, coverage: true, awareness: true, throwPower: true, throwAccuracy: true, ballSecurity: true, elusiveness: true, kickPower: true, kickAccuracy: true, jumping: true };
    expect(Object.keys(EVERY_RATING).sort()).toEqual([...RATING_KEYS].sort());
  });
  it('every number on the engine\'s Body is a body measure', () => {
    expect(Object.keys(A_BODY).sort()).toEqual([...BODY_KEYS].sort());
    expect(Object.keys(BODY_NUMBERS).sort()).toEqual([...BODY_KEYS].sort());
    // Every role's neutral body in the engine's config, field by field.
    for (const b of Object.values(DEFAULT_GAME_CONFIG.body.neutral)) for (const [k, v] of Object.entries(b)) if (typeof v === 'number') expect(BODY_KEYS, `Body.${k}`).toContain(k);
  });
  it('every rating a real player carries is in the list (and nothing in the list is missing from him)', () => {
    for (const p of everyone) {
      for (const [k, v] of Object.entries(p.ratings as unknown as Record<string, unknown>)) { expect(typeof v, `ratings.${k}`).toBe('number'); expect(ATTRIBUTE_KEYS, `ratings.${k}`).toContain(k); }
      for (const k of RATING_KEYS) expect(typeof (p.ratings as Ratings)[k], `ratings.${k}`).toBe('number');
      for (const k of BODY_KEYS) expect(typeof p[k], k).toBe('number');
    }
  });
  it('every field of a real player is classified: evaluated, or a written reason it is not a football attribute', () => {
    expect(Object.keys(PLAYER_KEYS).length).toBe(Object.keys(PLAYER_FIELDS).length);
    const seen = new Set<string>();
    for (const p of everyone) for (const k of Object.keys(p)) seen.add(k);
    for (const k of seen) {
      const use = (PLAYER_FIELDS as Record<string, (typeof PLAYER_FIELDS)[keyof typeof PLAYER_FIELDS] | undefined>)[k];
      expect(use, `Player.${k} is in neither list (src/league/usage/attributes.ts)`).toBeDefined();
      expect((use!.evaluated ? use!.how : use!.why).length, `Player.${k} needs its reason`).toBeGreaterThanOrEqual(5);
    }
    // Every body measure and the ratings are marked evaluated; nothing is marked evaluated that the film does not read.
    for (const k of BODY_KEYS) expect(PLAYER_FIELDS[k].evaluated, k).toBe(true);
    expect(PLAYER_FIELDS.ratings.evaluated).toBe(true);
    expect(Object.entries(PLAYER_FIELDS).filter(([, u]) => u.evaluated).map(([k]) => k).sort()).toEqual(['heightIn', 'position', 'ratings', 'weightLb']);
    // A plain number on a player that is not evaluated is one of these, each with its reason above: nothing else.
    const numbers = new Set<string>();
    for (const p of everyone) for (const [k, v] of Object.entries(p)) if (typeof v === 'number') numbers.add(k);
    expect([...numbers].filter((k) => !(PLAYER_FIELDS as Record<string, { evaluated: boolean }>)[k]!.evaluated).sort()).toEqual(['birthYear', 'experience', 'jersey', 'potential']);
  });
  it('as shipped it is all on, at bar 2.5 (J, 2026-12-27): the four switches and the three bars (these tests set their own config, ./attributes_on.ts)', () => {
    expect(SHIPPED.heights.enabled).toBe(true);
    expect(SHIPPED.ratings.measures.enabled).toBe(true);
    expect(SHIPPED.bodies.byPlayers.enabled).toBe(true);
    expect(SHIPPED.ratings.enabled).toBe(true);
    expect([SHIPPED.heights.minZ, SHIPPED.ratings.minZ, SHIPPED.bodies.byPlayers.minZ]).toEqual([2.5, 2.5, 2.5]);
    // The config these tests run under, whatever ships: the height bins (bar 2) and the measures on, the regression's bar and the weight bins by players off.
    expect(C.heights.enabled && C.ratings.measures.enabled).toBe(true);
    expect([C.heights.minZ, C.ratings.minZ, C.bodies.byPlayers.enabled, C.bodies.byPlayers.minZ]).toEqual([2, 0, false, 2]);
  });
  it('the regression is handed each attribute in its own units: rating points, inches, pounds', () => {
    const p = everyone[0]!, x = featuresOf(p, ATTRIBUTE_KEYS);
    expect(x.length).toBe(ATTRIBUTE_KEYS.length);
    ATTRIBUTE_KEYS.forEach((k, i) => expect(x[i]).toBe(isBodyKey(k) ? p[k] : p.ratings[k]));
  });
});

const backs = (f: FranchiseState): PlayerId[] => Object.values(f.rosters).flatMap((r) => r.active).filter((id) => f.players[id]!.position === 'RB').sort();
/** Backs spread from 62 to 84 inches, everything else as generated. */
const tallAndShort = (f: FranchiseState): FranchiseState => ({ ...f, players: { ...f.players, ...Object.fromEntries(backs(f).map((id, i) => [id, { ...f.players[id]!, heightIn: 62 + (i * 7) % 23 }])) } });
/** A season in which every back's touches earned by one number of his alone: `per` EPA a touch per unit of it over the backs' average. */
function filmPaying(f: FranchiseState, of: (p: Player) => number, per: number): UsageTape {
  const ids = backs(f), mean = ids.reduce((a, id) => a + of(f.players[id]!), 0) / ids.length;
  const tape: UsageTape = { ...emptyUsage() };
  const teamOf = (id: PlayerId): string => Object.values(f.rosters).find((r) => r.active.includes(id))!.teamId;
  for (const id of ids) {
    const t = teamOf(id), k = `${t}|${id}|RB`;
    tape.p[k] = [300, 0];
    (tape.t ??= {})[k] = [150, Math.round(150 * per * (of(f.players[id]!) - mean) * 100)];
    const s = tape.side[`${t}|o`] ?? [0, 0];
    tape.side[`${t}|o`] = [s[0] + 600, s[1]];
  }
  return tape;
}

describe('the regression reads every attribute', () => {
  const f = tallAndShort(f0), team = f.league.teams[0]!.id;
  const film = filmPaying(f, (p) => p.heightIn, 0.02);
  let u = learnUsage(undefined, film, f, f, NO_BINS);
  u = learnUsage(u, film, f, f, NO_BINS);
  const m = usageModel(u, {}, NO_BINS);
  const ids = backs(f).sort((a, b) => f.players[a]!.heightIn - f.players[b]!.heightIn), short = ids[0]!, tall = ids[ids.length - 1]!;

  it('the sums are kept over the whole list', () => {
    expect(u.ratings!.RB!.length).toBe(ratingStatsLength(ATTRIBUTE_KEYS.length));
  });
  it('a season in which tall backs out-produce their overall makes height worth points at back, and only there', () => {
    const values = m.ratingValues('RB');
    expect(values[0]![0]).toBe('heightIn');
    expect(values[0]![1]).toBeGreaterThan(0);
    expect(m.ratingValues('WR')).toEqual([]);
    const pts = (id: PlayerId): number => m.ratingPoints(null, 'RB', f.players[id]!);
    expect(pts(tall)).toBeGreaterThan(0.5);
    expect(pts(short)).toBeLessThan(-0.5);
    for (const id of ids) expect(Math.abs(pts(id))).toBeLessThanOrEqual(C.ratings.maxPoints);
    // The same man a foot taller is worth more; with measures off his height is worth nothing.
    const p = f.players[tall]!;
    expect(m.ratingPoints(null, 'RB', { ...p, heightIn: 70 })).toBeLessThan(m.ratingPoints(null, 'RB', { ...p, heightIn: 82 }));
    const off = usageModel(u, {}, { ...NO_BINS, ratings: { ...C.ratings, enabled: false } });
    expect(usageScore(m, team, p, 'RB') - usageScore(off, team, p, 'RB')).toBeCloseTo(pts(tall), 6);
    expect(m.worth({ ...p, id: tall }) - off.worth({ ...p, id: tall })).toBeCloseTo(pts(tall), 6);
    expect(off.worth({ ...p, id: tall })).toBe(overall(p) + off.prodPoints(tall, 'RB', p));
  });
  it('draft boards lean to the height the film says wins: the preference is in inches', () => {
    const pref = m.ratingPrefs(team).RB!;
    expect(pref.w.heightIn!).toBeGreaterThan(0);
    // The board's lean for a man is the model's points for him over prefPoints (before the hold to ±max).
    const lean = (p: Player): number => pref.base + Object.entries(pref.w).reduce((a, [k, w]) => a + w! * (isBodyKey(k) ? p[k] : p.ratings[k as keyof Ratings]), 0);
    for (const id of ids.slice(0, 6)) {
      const p = f.players[id]!, pts = m.ratingPoints(team, 'RB', p);
      if (Math.abs(pts) < C.ratings.maxPoints) expect(lean(p)).toBeCloseTo(pts / C.ratings.prefPoints, 3);
    }
    const pool = backs(f), order = f.league.teams.map((t) => t.id);
    const base = startDraft(f, 'rookie', undefined, undefined, undefined, { pool, teamOrder: order });
    const leaned = withRatingPrefs(base, Object.fromEntries(order.map((t) => [t, m.ratingPrefs(t)])));
    const value = (s: FranchiseState): Record<PlayerId, number> => Object.fromEntries(boardsFor(s, draftOf(s)!).teams[team]!.byPos.RB.map((e) => [e.id, e.value]));
    const a = value(base), b = value(leaned);
    expect(b[tall]! / a[tall]!).toBeGreaterThan(1.005);
    expect(b[short]! / a[short]!).toBeLessThan(0.995);
    for (const id of pool) expect(Math.abs(b[id]! / a[id]! - 1)).toBeLessThanOrEqual(C.ratings.maxPref + 1e-9);
  });
  it('measures off: the regression is over the ratings alone, and a state kept under the other list starts over', () => {
    expect(evaluatedKeys(RATINGS_ONLY.ratings)).toBe(RATING_KEYS);
    const r = learnUsage(undefined, film, f, f, RATINGS_ONLY);
    expect(r.ratings!.RB!.length).toBe(ratingStatsLength(RATING_KEYS.length));
    expect(usageModel(r, {}, RATINGS_ONLY).ratingValues('RB').some(([k]) => isBodyKey(k))).toBe(false);
    // Sums with measures kept before they were in their own units (no `ownUnits`): not read, and started over at the next fold.
    const { ownUnits: _own, ...scaled } = u;
    expect(u.ownUnits).toBe(true);
    expect(r.ownUnits).toBeUndefined();
    expect(usageModel(scaled, {}, NO_BINS).ratingPoints(null, 'RB', f.players[tall]!)).toBe(0);
    const again = learnUsage(scaled, film, f, f, NO_BINS);
    expect(again.ownUnits).toBe(true);
    expect(again.ratings!.RB![1]).toBe(learnUsage(undefined, film, f, f, NO_BINS).ratings!.RB![1]);
    // Sums of the ratings-only length read under the whole list (a league saved before measures): not misread, started over.
    expect(usageModel(r).ratingPoints(null, 'RB', f.players[tall]!)).toBe(0);
    const next = learnUsage(r, film, f, f, NO_BINS);
    expect(next.ratings!.RB!.length).toBe(ratingStatsLength(ATTRIBUTE_KEYS.length));
    expect(next.ratings!.RB![1]).toBe(r.ratings!.RB![1]);
  });
});

describe('a body measure is read by the film\'s own spread, whatever bodies the league has', () => {
  /** The backs' heights stretched `k` times about 73 inches (a sandbox league: k = 5 is 18 to 128 inches). */
  const stretched = (k: number): FranchiseState => { const f = tallAndShort(f0); return { ...f, players: { ...f.players, ...Object.fromEntries(backs(f).map((id) => [id, { ...f.players[id]!, heightIn: 73 + k * (f.players[id]!.heightIn - 73) }])) } }; };
  /** Film that pays the same for the same place in the league's own spread: `per` EPA a touch per inch of an ordinary league. */
  const fitOf = (k: number) => {
    const f = stretched(k), film = filmPaying(f, (p) => p.heightIn / k, 0.02);
    let u = learnUsage(undefined, film, f, f, NO_BINS);
    u = learnUsage(u, film, f, f, NO_BINS);
    return { f, u, m: usageModel(u, {}, NO_BINS), fit: ratingFit(u.ratings!.RB, C.ratings)! };
  };
  const one = fitOf(1), five = fitOf(5), at = ATTRIBUTE_KEYS.indexOf('heightIn');
  it('a standard deviation of height on the film is sdPoints points to the ridge', () => {
    const sd = (f: FranchiseState): number => { const h = backs(f).map((id) => f.players[id]!.heightIn), m = h.reduce((a, b) => a + b, 0) / h.length; return Math.sqrt(h.reduce((a, b) => a + (b - m) ** 2, 0) / h.length); };
    expect(one.fit.unit[at]! * C.ratings.measures.sdPoints).toBeCloseTo(sd(one.f), 3);
    expect(five.fit.unit[at]! * C.ratings.measures.sdPoints).toBeCloseTo(sd(five.f), 3);
    // A rating is its own unit.
    expect(one.fit.unit[ATTRIBUTE_KEYS.indexOf('speed')]).toBe(1);
  });
  it('a league whose heights spread five times as wide learns the same worth for the same man in it', () => {
    const ids = backs(one.f);
    for (const id of ids) {
      const a = one.m.ratingPoints(null, 'RB', one.f.players[id]!), b = five.m.ratingPoints(null, 'RB', five.f.players[id]!);
      expect(b).toBeCloseTo(a, 2);
      expect(Math.abs(b)).toBeLessThan(C.ratings.maxPoints);
    }
    // Its slope is per inch, so five times smaller where an inch is a fifth of the difference; the report's number is the same.
    expect(five.fit.slope[at]! * 5).toBeCloseTo(one.fit.slope[at]!, 6);
    const v = (m: typeof one.m): number => m.ratingValues('RB').find(([k]) => k === 'heightIn')![1];
    expect(v(five.m)).toBeCloseTo(v(one.m), 2);
  });
  it('a measure every man shares has no spread: no slope, and the fit still stands', () => {
    const f: FranchiseState = { ...f0, players: { ...f0.players, ...Object.fromEntries(backs(f0).map((id) => [id, { ...f0.players[id]!, heightIn: 70 }])) } };
    const film = filmPaying(f, (p) => p.ratings.speed, 0.004);
    const u = learnUsage(learnUsage(undefined, film, f, f, NO_BINS), film, f, f, NO_BINS), fit = ratingFit(u.ratings!.RB, C.ratings)!;
    expect(fit.slope[at]).toBe(0);
    expect(fit.slope[ATTRIBUTE_KEYS.indexOf('speed')]!).toBeGreaterThan(0);
    expect(usageModel(u, {}, NO_BINS).ratingPrefs(f.league.teams[0]!.id).RB!.w.heightIn).toBeUndefined();
  });
});

describe('the bins and the regression count a size once', () => {
  const f = tallAndShort(f0);
  const film = filmPaying(f, (p) => p.heightIn, 0.02);
  it('with the height bins on, the regression reads what they leave: height is worth less to it than with them off', () => {
    // A small league has two or three backs a height bin, under the twelve a bin needs to speak (four seasons of them are
    // still those men); here the bins may speak from two, so the chain is what is tested.
    const FEW: UsageConfig = { ...C, heights: { ...C.heights, minPlayers: 2 } };
    let a = learnUsage(undefined, film, f, f, NO_BINS), b = learnUsage(undefined, film, f, f, FEW);
    for (let i = 0; i < 3; i++) { a = learnUsage(a, film, f, f, NO_BINS); b = learnUsage(b, film, f, f, FEW); }
    const alone = usageModel(a, {}, NO_BINS).ratingValues('RB').find(([k]) => k === 'heightIn')![1];
    const after = usageModel(b, {}, FEW).ratingValues('RB').find(([k]) => k === 'heightIn')?.[1] ?? 0;
    expect(usageModel(learnUsage(b, film, f, f), {}, C).ratingValues('RB').find(([k]) => k === 'heightIn')![1]).toBeCloseTo(alone, 2);
    expect(alone).toBeGreaterThan(0);
    expect(after).toBeLessThan(alone);
    expect(after).toBeGreaterThanOrEqual(0);
    // The weight bins are the same either way: the regression never changes what they hold.
    expect(b.bodies).toEqual(a.bodies);
    expect(b.bodies).toEqual(learnUsageTimes(film, f, RATINGS_ONLY, 4).bodies);
  });
});

function learnUsageTimes(film: UsageTape, f: FranchiseState, cfg: UsageConfig, n: number) {
  let u = learnUsage(undefined, film, f, f, cfg);
  for (let i = 1; i < n; i++) u = learnUsage(u, film, f, f, cfg);
  return u;
}
