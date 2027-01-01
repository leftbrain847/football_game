import { describe, expect, it } from 'vitest';
import { newWorld, ruledOf, type LeagueWorld } from '../../../src/league';
import { epRulesKey } from '../../../src/league/adapt/ep_table';
import { sameFootball } from '../../../src/league/adapt/learn';
import type { LeagueLearning } from '../../../src/league/learning/config';
import { filmKey } from '../../../src/league/learning/film';
import { rulesOf } from '../../../src/league/lab/setup';
import { franchiseOf } from '../../../src/league/saved';
import { applySandbox, sandboxOf, standardDist, type PlayerShape, type SandboxSettings } from '../../../src/league/sandbox';
import { smallFranchise } from '../fixtures';

/** A small change to the players' bodies is no new game (the new learning system; src/league/sandbox `leagueEngine`). */

const NEW: LeagueLearning = { system: 'new' };
const fresh = (): LeagueWorld => newWorld(smallFranchise(11), { adaptive: true });
const set = (w: LeagueWorld, s: SandboxSettings): LeagueWorld => applySandbox(w, { ...sandboxOf(w.franchise), ...s });
/** Receivers this many pounds heavier, inside the limits every league has. */
const heavier = (lb: number): PlayerShape => { const d = standardDist('WR', 'weightLb'); return { WR: { weightLb: { ...d, median: d.median + lb, p25: d.p25 + lb, p75: d.p75 + lb } } }; };
const giants: PlayerShape = { RB: { weightLb: { ...standardDist('RB', 'weightLb'), max: 900 } } };
const game = (w: LeagueWorld): string => JSON.stringify(w.rules);
/** Would anything that learns from film start over between these two? */
const startsOver = (a: LeagueWorld, b: LeagueWorld): boolean => {
  const [x, y] = [a, b].map((w) => ruledOf(w).game.engine);
  return !sameFootball(game(a), game(b)) || filmKey(x) !== filmKey(y) || epRulesKey(x!) !== epRulesKey(y!);
};

describe('a change to the players\' bodies', () => {
  it('five pounds more, or a faster league, leaves the game what it was', () => {
    const w = set(fresh(), { learning: NEW });
    expect(startsOver(w, set(w, { players: heavier(5) }))).toBe(false);
    const d = standardDist('WR', 'athletic');
    expect(startsOver(w, set(w, { players: { WR: { athletic: { ...d, median: d.median + 5, p75: d.p75 + 5 } } } }))).toBe(false);
  });

  it('bodies past the standard limits are a new game, as ever', () => {
    const w = set(fresh(), { learning: NEW }), big = set(w, { players: giants });
    expect(startsOver(w, big)).toBe(true);
    expect(big.rules).toEqual(set(fresh(), { players: giants }).rules);
  });

  it('classic writes what it always did', () => {
    expect(set(fresh(), { players: heavier(5) }).rules).toEqual({ body: { maxUnits: 5 } });
    expect(set(fresh(), { players: heavier(5), learning: { ...NEW, change: { enabled: false } } }).rules).toEqual({ body: { maxUnits: 5 } });
  });

  it('switching how a league learns never changes its game, either way', () => {
    const classic = set(fresh(), { players: heavier(5) }), on = set(classic, { learning: NEW });
    expect(on.rules).toEqual(classic.rules);
    expect(set(on, { learning: {} }).rules).toEqual(classic.rules);
    // A later small edit in that league changes nothing either.
    expect(set(on, { players: heavier(10) }).rules).toEqual(classic.rules);
    const began = set(fresh(), { players: heavier(5), learning: NEW });
    expect(began.rules).toEqual({});
    expect(set(began, { learning: {} }).rules).toEqual({});
  });

  it('weight set to matter more stays, and setup says the rules it will apply', () => {
    const s: SandboxSettings = { players: heavier(5), physics: { massEffect: 1.5 }, learning: NEW }, w = fresh(), after = set(w, s);
    expect(after.rules.body?.lbPerUnit).toBeGreaterThan(0);
    expect(after.rules.body).not.toHaveProperty('maxUnits');
    expect(rulesOf(franchiseOf(w, null), s)).toEqual(after.rules);
  });
});
