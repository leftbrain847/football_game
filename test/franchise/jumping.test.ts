/** Jumping (J, 2026-12-25: "add jumping as an attribute with a rating"): worked out from the player. The hurdle reads it once its re-pin lands (docs/decisions/jumping.md). */
import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, RATING_KEYS } from '../../engine/src';
import { generateFranchise } from '../../src/franchise';
import { generatePlayerCore } from '../../src/franchise/generate';
import { developPlayer } from '../../src/league/develop';
import { DEFAULT_GEN } from '../../src/franchise/genconfig';
import { seeded } from '../../src/franchise/scouting/rand';
import { POSITION_SPECS, POSITIONS } from '../../src/franchise/positions';
import { baselineOf, baselineRatings, DRAWN_RATING_KEYS, JUMPING, jumpingOf, toEngineRatings } from '../../src/franchise/ratings';
import { FRANCHISE_VERSION, migrateFranchise, validateFranchise } from '../../src/franchise/state';
import { RATING_LABELS } from '../../src/franchise/explore/table';

const body = (pos: keyof typeof POSITION_SPECS) => ({ heightIn: POSITION_SPECS[pos].heightIn.mean, weightLb: POSITION_SPECS[pos].weightLb.mean });

describe('jumping', () => {
  it('is a rating like the others: in the list, labelled, and never drawn', () => {
    expect(RATING_KEYS).toContain('jumping');
    expect(DRAWN_RATING_KEYS).not.toContain('jumping');
    expect(DRAWN_RATING_KEYS.length).toBe(RATING_KEYS.length - 1);
    expect(RATING_LABELS.jumping).toEqual(['Jumping', 'JMP']);
  });

  it('a position\'s average starter jumps as its agility and acceleration say, and plays at the engine\'s neutral', () => {
    for (const pos of POSITIONS) {
      const b = POSITION_SPECS[pos].baseline;
      if (b.agility !== undefined && b.acceleration !== undefined) expect(baselineOf(pos, 'jumping')).toBe(Math.round((b.agility + b.acceleration) / 2));
      expect(toEngineRatings(pos, baselineRatings(pos)).jumping).toBe(DEFAULT_GAME_CONFIG.ratings.neutral);
    }
  });

  it('comes from the rest of him: quicker and lighter jumps higher, the same player always the same', () => {
    const base = baselineRatings('RB');
    const at = (over: Partial<typeof base>, b = body('RB')) => jumpingOf('RB', { ...base, ...over }, b);
    expect(at({})).toBe(at({}));
    expect(Math.abs(at({}) - baselineOf('RB', 'jumping'))).toBeLessThanOrEqual(JUMPING.spread);
    // +20 agility and acceleration is +20 before his own spread (two different players: allow both spreads)
    expect(at({ agility: base.agility + 20, acceleration: base.acceleration + 20 }) - at({})).toBeGreaterThanOrEqual(20 - 2 * JUMPING.spread);
    // 40 lb heavier costs 4 points (same ratings, so the same spread)
    const heavy = { ...body('RB'), weightLb: body('RB').weightLb + 40 };
    expect(at({}) - at({}, heavy)).toBe(4);
  });

  it('every generated player has one, spread around his position\'s', () => {
    const f = generateFranchise(31);
    const all = Object.values(f.players);
    expect(all.length).toBeGreaterThan(100);
    // a new player's is worked out as he is made
    const core = generatePlayerCore(seeded(5), { position: 'WR', tier: 'starter', year: 2030, teamIds: [] });
    expect(core.ratings.jumping).toBe(jumpingOf('WR', core.ratings, core, DEFAULT_GEN.ratingCap));
    const seen = new Set<number>();
    for (const p of all) {
      expect(Number.isInteger(p.ratings.jumping)).toBe(true);
      expect(p.ratings.jumping).toBeGreaterThanOrEqual(0);
      expect(p.ratings.jumping).toBeLessThanOrEqual(99);
      seen.add(p.ratings.jumping);
    }
    expect(seen.size).toBeGreaterThan(20);
    expect(validateFranchise(f).ok).toBe(true);
  });

  it('a save from before gets jumping for everyone when it is opened', () => {
    const f = generateFranchise(32);
    const old = JSON.parse(JSON.stringify(f)) as { version: number; players: Record<string, { ratings: Record<string, number> }> };
    old.version = FRANCHISE_VERSION - 1;
    for (const p of Object.values(old.players)) delete p.ratings['jumping'];
    expect(validateFranchise({ ...old, version: FRANCHISE_VERSION }).ok).toBe(false);
    const up = migrateFranchise(old) as typeof f;
    expect(up.version).toBe(FRANCHISE_VERSION);
    expect(validateFranchise(up).ok).toBe(true);
    // worked out from each player as he is now (his ratings and weight have moved since he was made)
    for (const p of Object.values(up.players)) expect(p.ratings.jumping).toBe(jumpingOf(p.position, p.ratings, p));
  });

  it('grows with the ratings it comes from: half of agility\'s change plus half of acceleration\'s, no draw of its own', () => {
    const f = generateFranchise(33);
    let moved = 0;
    for (const p of Object.values(f.players).slice(0, 200)) {
      const q = developPlayer(p, f.clock.year + 1, 77);
      const want = p.ratings.jumping + JUMPING.grow.agility! * (q.ratings.agility - p.ratings.agility) + JUMPING.grow.acceleration! * (q.ratings.acceleration - p.ratings.acceleration);
      expect(q.ratings.jumping).toBe(Math.round(Math.min(DEFAULT_GEN.ratingCap, Math.max(0, want))));
      if (q.ratings.jumping !== p.ratings.jumping) moved++;
    }
    expect(moved).toBeGreaterThan(20);
  });
});
