/**
 * Every attribute of a player is evaluated (src/league/usage/attributes.ts; J, 2026-12-26: "EVERY attribute about a
 * player/play/formation should always be getting evaluated"). The guard: a number added to the engine's `Body` or
 * `Ratings`, or any field added to the franchise's `Player`, fails here (and the typecheck) until it is in the
 * evaluated list or has a written reason it is not a football attribute. And the regression really reads them: a
 * season in which height alone pays makes height worth points, on the chart, in a man's worth and on the board.
 */
import './attributes_on';
import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, RATING_KEYS, type Body, type RatingKey, type Ratings } from '../../engine/src';
import { overall, type FranchiseState, type Player, type PlayerId } from '../../src/franchise';
import { boardsFor, draftOf, startDraft, withRatingPrefs } from '../../src/franchise/draft';
import { POSITIONS, POSITION_SPECS } from '../../src/franchise/positions';
import { ATTRIBUTE_KEYS, BODY_KEYS, PLAYER_FIELDS, featuresOf, isBodyKey, measureAt } from '../../src/league/usage/attributes';
import { DEFAULT_USAGE_CONFIG, type UsageConfig } from '../../src/league/usage/config';
import { usageScore } from '../../src/league/usage/depth';
import { evaluatedKeys, learnUsage, ratingStatsLength } from '../../src/league/usage/learn';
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
  it('a body measure is read in the position\'s own standard deviations, so the ridge treats it as it treats a rating', () => {
    for (const pos of POSITIONS) for (const k of BODY_KEYS) {
      const s = POSITION_SPECS[pos][k];
      expect(s.sd).toBeGreaterThan(0);
      expect(measureAt(pos, k, s.mean, 10)).toBe(0);
      expect(measureAt(pos, k, s.mean + s.sd, 10)).toBeCloseTo(10, 9);
    }
    const p = everyone[0]!, x = featuresOf('RB', p, ATTRIBUTE_KEYS, 10);
    expect(x.length).toBe(ATTRIBUTE_KEYS.length);
    ATTRIBUTE_KEYS.forEach((k, i) => expect(x[i]).toBe(isBodyKey(k) ? measureAt('RB', k, p[k], 10) : p.ratings[k]));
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
    // Sums of the ratings-only length read under the whole list (a league saved before measures): not misread, started over.
    expect(usageModel(r).ratingPoints(null, 'RB', f.players[tall]!)).toBe(0);
    const next = learnUsage(r, film, f, f, NO_BINS);
    expect(next.ratings!.RB!.length).toBe(ratingStatsLength(ATTRIBUTE_KEYS.length));
    expect(next.ratings!.RB![1]).toBe(r.ratings!.RB![1]);
  });
});

describe('the bins and the regression count a size once', () => {
  const f = tallAndShort(f0);
  const film = filmPaying(f, (p) => p.heightIn, 0.02);
  it('with the height bins on, the regression reads what they leave: height is worth less to it than with them off', () => {
    let a = learnUsage(undefined, film, f, f, NO_BINS), b = learnUsage(undefined, film, f, f);
    for (let i = 0; i < 3; i++) { a = learnUsage(a, film, f, f, NO_BINS); b = learnUsage(b, film, f, f); }
    const alone = usageModel(a, {}, NO_BINS).ratingValues('RB').find(([k]) => k === 'heightIn')![1];
    const after = usageModel(b).ratingValues('RB').find(([k]) => k === 'heightIn')?.[1] ?? 0;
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
