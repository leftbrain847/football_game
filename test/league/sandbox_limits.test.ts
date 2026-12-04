/**
 * The sandbox's raised limits: a sandboxed league's players past the standard ranges still save and load (the
 * `extra.sandbox` marker widens the checks), ratings below 0 reach the engine through its underdrive, a copycat past 1
 * copies more, and very high curiosity is capped in work per offseason, not in the setting.
 */
import { describe, expect, it } from 'vitest';
import { SANDBOX_PLAYER_BOUNDS, validateFranchise } from '../../src/franchise';
import { ratingMapOf } from '../../src/franchise/bridge';
import { DEFAULT_LEAGUE_SIM_CONFIG, worldOf } from '../../src/league';
import { DEFAULT_ADAPT_CONFIG, adaptOffseason, type AdaptConfig } from '../../src/league/adapt/learn';
import { emptyTape, type TapeLine } from '../../src/league/match';
import { newWorld } from '../../src/league/world';
import { franchiseOf } from '../../src/league/saved';
import { sandboxEngine, tidySandbox, withSandbox } from '../../src/league/sandbox';
import type { FranchiseState } from '../../src/franchise/types';
import { smallFranchise } from './fixtures';

const giant = (s: FranchiseState): FranchiseState => {
  const [id, p] = Object.entries(s.players)[0]!;
  return { ...s, players: { ...s.players, [id]: { ...p, heightIn: 130, weightLb: 900, potential: 180, ratings: { ...p.ratings, speed: 210, strength: -30 } } } };
};
const errorsOf = (s: FranchiseState) => validateFranchise(JSON.parse(JSON.stringify(s))).errors;

describe('save checks in a sandboxed league', () => {
  it('a standard save still rejects a 210 speed; a sandboxed one keeps it', () => {
    const s = giant(smallFranchise());
    expect(errorsOf(s).length).toBeGreaterThan(0);
    const sb = withSandbox(s, { players: { WR: { athletic: { median: 170, p25: 160, p75: 185, min: 120, max: 210 } } } });
    expect(errorsOf(sb)).toEqual([]);
    // Past even the widest, it's still an error.
    const [id, p] = Object.entries(sb.players)[0]!;
    expect(errorsOf({ ...sb, players: { ...sb.players, [id]: { ...p, ratings: { ...p.ratings, speed: SANDBOX_PLAYER_BOUNDS.rating[1] + 1 } } } }).length).toBeGreaterThan(0);
  });
  it('setting everything back keeps an empty marker (its players are still out there); a league that never used it saves none', () => {
    const plain = smallFranchise();
    expect(withSandbox(plain, {}).extra?.sandbox).toBeUndefined();
    const used = withSandbox(plain, { physics: { gravity: 0.17 } });
    const back = withSandbox(used, {});
    expect(back.extra?.sandbox).toEqual({});
    expect(errorsOf(giant(back))).toEqual([]);
  });
});

describe('ratings below 0', () => {
  it('a shape below 0 sets the map floor and the engine underdrive; none leaves both alone', () => {
    const s = tidySandbox({ players: { QB: { passing: { median: 10, p25: 0, p75: 20, min: -40, max: 40 } } } });
    expect(s.ratingMin).toBe(-40);
    expect(sandboxEngine(s)).toMatchObject({ ratings: { underdrive: 2 } });
    expect(ratingMapOf({ ...smallFranchise(), extra: { sandbox: s } }).min).toBe(-40);
    expect(ratingMapOf(smallFranchise()).min).toBeUndefined();
    expect(tidySandbox({}).ratingMin).toBeUndefined();
  });
});

describe('copycat past 1 and curiosity past the work cap', () => {
  const world = () => { const w = newWorld(smallFranchise(5), { adaptive: true }); return worldOf(franchiseOf(w, w.franchise.league.teams[0]!.id)); };
  it('curiosity of 50 tries no more than the cap per staff, and a cap above today’s changes nothing', () => {
    const w = world(), a0 = w.adapt!;
    const staffs = Object.fromEntries(Object.entries(a0.staffs).map(([t, s]) => [t, { ...s, style: { ...s.style, curiosity: 50 } }]));
    const cfg: AdaptConfig = { ...DEFAULT_ADAPT_CONFIG, invent: { ...DEFAULT_ADAPT_CONFIG.invent, snaps: 2, maxTried: 3 } };
    const { report } = adaptOffseason(w.franchise, { ...a0, staffs }, emptyTape(), w.franchise.clock.year + 1, {}, DEFAULT_LEAGUE_SIM_CONFIG.game, cfg);
    expect(report.tried).toBe(3 * Object.keys(staffs).length);
    // Today's staffs never reach the cap: same offseason with it or without it.
    const quick: AdaptConfig = { ...DEFAULT_ADAPT_CONFIG, invent: { ...DEFAULT_ADAPT_CONFIG.invent, snaps: 2 } };
    const a = adaptOffseason(w.franchise, a0, emptyTape(), w.franchise.clock.year + 1, {}, DEFAULT_LEAGUE_SIM_CONFIG.game, quick);
    const b = adaptOffseason(w.franchise, a0, emptyTape(), w.franchise.clock.year + 1, {}, DEFAULT_LEAGUE_SIM_CONFIG.game, { ...quick, invent: { ...quick.invent, maxTried: Infinity } });
    expect(b).toEqual(a);
  });
  it('a copycat of 3 copies more than 1 does, from the same film', () => {
    const w = world(), a0 = w.adapt!;
    // Film: a dozen strong plays (variants of the book's), each run by one team only.
    const tape = emptyTape(), teams = w.franchise.league.teams.map((t) => t.id);
    const staffs0 = { ...a0.staffs }, lore = { ...a0.lore };
    for (let i = 0; i < 12; i++) {
      const owner = teams[i % teams.length]!, base = staffs0[owner]!.book[i % staffs0[owner]!.book.length]!;
      const id = `x.${i}`, program = { ...base.program, id }, line: TapeLine = [200, 0, 0, 0, 0, 200 * 120];
      staffs0[owner] = { ...staffs0[owner]!, book: [...staffs0[owner]!.book, { ...base, program }] };
      lore[id] = { ...a0.lore[base.program.id]!, program, by: owner, teams: 1, peakTeams: 1 };
      tape.plays[id] = [...line] as TapeLine;
      tape.teams[owner] = { ...(tape.teams[owner] ?? {}), [id]: [...line] as TapeLine };
    }
    const run = (copycat: number) => {
      const staffs = Object.fromEntries(Object.entries(staffs0).map(([t, s]) => [t, { ...s, style: { ...s.style, copycat, curiosity: 0 } }]));
      return adaptOffseason(w.franchise, { ...a0, staffs, lore }, tape, w.franchise.clock.year + 1, {}, DEFAULT_LEAGUE_SIM_CONFIG.game).report.copied;
    };
    const one = run(1), three = run(3);
    expect(one).toBeGreaterThan(0);
    expect(three).toBeGreaterThan(one);
    expect(three).toBeLessThanOrEqual(Math.round(DEFAULT_ADAPT_CONFIG.copy.max * 3) * teams.length);
  });
});
