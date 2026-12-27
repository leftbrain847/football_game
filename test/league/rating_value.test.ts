/**
 * Which ratings produce (src/league/usage, `UsageConfig.ratings`): the usage film's residual (what a man did past
 * what his overall expects) regressed on every rating at once. When the film says a rating wins at a position, men
 * with more of it are worth more there: on the depth chart, in their worth, on draft boards. Switched off
 * (on is the default since 2026-12-25) or with no film, nothing changes. The regression here is over the ratings alone,
 * with no bar (./attributes_off.ts sets that in full: the body measures, the bar and the bins are their own tests).
 */
import './attributes_off';
import { describe, expect, it } from 'vitest';
import type { RatingKey } from '../../engine/src';
import { overall, type FranchiseState, type PlayerId } from '../../src/franchise';
import { boardsFor, draftOf, startDraft, withRatingPrefs } from '../../src/franchise/draft';
import { DEFAULT_USAGE_CONFIG, type UsageConfig } from '../../src/league/usage/config';
import { usageScore } from '../../src/league/usage/depth';
import { evaluatedKeys, learnUsage, ratingFit, ratingStatsLength } from '../../src/league/usage/learn';
import { usageModel } from '../../src/league/usage/model';
import { emptyUsage, type UsageTape } from '../../src/league/usage/record';
import { smallFranchise } from './fixtures';

const ON: UsageConfig = { ...DEFAULT_USAGE_CONFIG, ratings: { ...DEFAULT_USAGE_CONFIG.ratings, enabled: true } };
const f0 = smallFranchise(31);
const backs = (f: FranchiseState): PlayerId[] => Object.values(f.rosters).flatMap((r) => r.active).filter((id) => f.players[id]!.position === 'RB').sort();

/** A season in which every back's touches earned by one rating alone: `per` EPA a touch per point of it over the backs' average. */
function filmPaying(f: FranchiseState, key: RatingKey, per: number): UsageTape {
  const ids = backs(f), mean = ids.reduce((a, id) => a + f.players[id]!.ratings[key], 0) / ids.length;
  const tape: UsageTape = { ...emptyUsage() };
  const teamOf = (id: PlayerId): string => Object.values(f.rosters).find((r) => r.active.includes(id))!.teamId;
  for (const id of ids) {
    const t = teamOf(id), k = `${t}|${id}|RB`;
    tape.p[k] = [300, 0];
    (tape.t ??= {})[k] = [150, Math.round(150 * per * (f.players[id]!.ratings[key] - mean) * 100)];
    const s = tape.side[`${t}|o`] ?? [0, 0];
    tape.side[`${t}|o`] = [s[0] + 600, s[1]];
  }
  return tape;
}

describe('which ratings produce', () => {
  it('on by default; switched off it keeps nothing and changes nothing', () => {
    expect(DEFAULT_USAGE_CONFIG.ratings.enabled).toBe(true);
    const OFF = { ...DEFAULT_USAGE_CONFIG, ratings: { ...DEFAULT_USAGE_CONFIG.ratings, enabled: false } };
    const u = learnUsage(undefined, filmPaying(f0, 'agility', 0.02), f0, f0, OFF);
    expect(u.ratings).toBeUndefined();
    const m = usageModel(u, {}, OFF), rb = backs(f0)[0]!;
    expect(m.ratingPoints(null, 'RB', f0.players[rb]!)).toBe(0);
    expect(m.ratingPrefs(f0.league.teams[0]!.id)).toEqual({});
    expect(m.ratingValues('RB')).toEqual([]);
  });

  it('with no film, on changes nothing either', () => {
    const m = usageModel(undefined, {}, ON), rb = backs(f0)[0]!;
    expect(m.ratingPoints(null, 'RB', f0.players[rb]!)).toBe(0);
    expect(m.worth({ ...f0.players[rb]!, id: rb })).toBe(overall(f0.players[rb]!));
  });

  it('a season in which agile backs out-produce their overall makes agility worth points at back, and only there', () => {
    let u = learnUsage(undefined, filmPaying(f0, 'agility', 0.02), f0, f0, ON);
    u = learnUsage(u, filmPaying(f0, 'agility', 0.02), f0, f0, ON);
    expect(u.ratings!.RB!.length).toBe(ratingStatsLength(evaluatedKeys().length));
    const m = usageModel(u, {}, ON), values = m.ratingValues('RB');
    expect(values[0]![0]).toBe('agility');
    expect(values[0]![1]).toBeGreaterThan(0);
    expect(m.ratingValues('WR')).toEqual([]);
    // The most agile back gains, the least agile loses, both bounded; the depth score and his worth move with it.
    const ids = backs(f0).sort((a, b) => f0.players[a]!.ratings.agility - f0.players[b]!.ratings.agility), slow = ids[0]!, quick = ids[ids.length - 1]!;
    const pts = (id: PlayerId): number => m.ratingPoints(null, 'RB', f0.players[id]!);
    expect(pts(quick)).toBeGreaterThan(0.5);
    expect(pts(slow)).toBeLessThan(-0.5);
    for (const id of ids) expect(Math.abs(pts(id))).toBeLessThanOrEqual(ON.ratings.maxPoints);
    const team = f0.league.teams[0]!.id, off = usageModel(u, {}, { ...ON, ratings: { ...ON.ratings, enabled: false } });
    expect(usageScore(m, team, f0.players[quick]!, 'RB') - usageScore(off, team, f0.players[quick]!, 'RB')).toBeCloseTo(pts(quick), 6);
    expect(m.worth({ ...f0.players[quick]!, id: quick }) - off.worth({ ...f0.players[quick]!, id: quick })).toBeCloseTo(pts(quick), 6);
  });

  it('film that shows nothing teaches nothing; a few players are not believed', () => {
    const flat = learnUsage(undefined, filmPaying(f0, 'agility', 0), f0, f0, ON);
    for (const [, v] of usageModel(flat, {}, ON).ratingValues('RB')) expect(Math.abs(v)).toBeLessThan(1e-6);
    const s = flat.ratings!.RB!;
    expect(ratingFit(s, { ...ON.ratings, minPlayers: s[1]! + 1 })).toBeNull();
    expect(ratingFit([1, 2, 3], ON.ratings)).toBeNull();
  });

  it('draft boards lean to prospects with the rating the film says wins', () => {
    let u = learnUsage(undefined, filmPaying(f0, 'agility', 0.02), f0, f0, ON);
    u = learnUsage(u, filmPaying(f0, 'agility', 0.02), f0, f0, ON);
    const m = usageModel(u, {}, ON), team = f0.league.teams[0]!.id;
    const pref = m.ratingPrefs(team).RB!;
    expect(pref.w.agility!).toBeGreaterThan(0);
    // A draft of the league's own backs: with the preference, the board's order follows agility more than without.
    const pool = backs(f0), order = f0.league.teams.map((t) => t.id);
    const base = startDraft(f0, 'rookie', undefined, undefined, undefined, { pool, teamOrder: order });
    const leaned = withRatingPrefs(base, Object.fromEntries(order.map((t) => [t, m.ratingPrefs(t)])));
    const value = (s: FranchiseState): Record<PlayerId, number> => Object.fromEntries(boardsFor(s, draftOf(s)!).teams[team]!.byPos.RB.map((e) => [e.id, e.value]));
    const a = value(base), b = value(leaned);
    const ids = [...pool].sort((x, y) => f0.players[x]!.ratings.agility - f0.players[y]!.ratings.agility), slow = ids[0]!, quick = ids[ids.length - 1]!;
    expect(b[quick]! / a[quick]!).toBeGreaterThan(1.005);
    expect(b[slow]! / a[slow]!).toBeLessThan(0.995);
    for (const id of pool) expect(Math.abs(b[id]! / a[id]! - 1)).toBeLessThanOrEqual(ON.ratings.maxPref + 1e-9);
    // Cleared again: the plain board.
    expect(value(withRatingPrefs(leaned, undefined))).toEqual(a);
  });

  it('a state kept under another rating list starts over rather than misread', () => {
    const u = learnUsage(undefined, filmPaying(f0, 'agility', 0.02), f0, f0, ON);
    const old = { ...u, ratings: { RB: u.ratings!.RB!.slice(0, -3) } };
    const next = learnUsage(old, filmPaying(f0, 'agility', 0.02), f0, f0, ON);
    // The list is whatever is evaluated: the ratings, and the body measures too when their switch is on (src/league/usage/attributes.ts).
    expect(next.ratings!.RB!.length).toBe(ratingStatsLength(evaluatedKeys().length));
    expect(next.ratings!.RB![1]).toBe(u.ratings!.RB![1]);
  });
});
