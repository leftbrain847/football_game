import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, resolveConfig, type DeepPartial } from '../../../engine/src';
import { generateFranchise, startDraft, type FranchiseState } from '../../../src/franchise';
import { draftOf } from '../../../src/franchise/draft';
import { leagueFor, withLeague } from '../../../src/league/saved';
import { newSeason } from '../../../src/league';
import { withCheckpoint, type YearCheckpoint } from '../../../src/league/store/rewind';
import { STAR_STYLES, starOnCard, starsOf, starTexts, styleFor } from '../../../src/game/next/star_card';

const f = generateFranchise(11);
const with_ = (id: string, r: Partial<FranchiseState['players'][string]['ratings']>): FranchiseState => ({ ...f, players: { ...f.players, [id]: { ...f.players[id]!, ratings: { ...f.players[id]!.ratings, ...r } } } });

describe('star styles off the field', () => {
  it('a team lines up with a handful, most men have none, and whoever lines up as one is good enough to', () => {
    let stars = 0;
    for (const t of f.league.teams) {
      const s = starsOf(f, t.id);
      stars += Object.keys(s).length;
      expect(Object.keys(s).length).toBeLessThanOrEqual(8);
      for (const id of Object.keys(s)) expect(starOnCard(f, id)!.plays).toBe(true);
    }
    expect(stars / f.league.teams.length).toBeGreaterThan(1);
    const active = Object.values(f.rosters).flatMap((r) => r.active);
    expect(active.filter((id) => styleFor(f, id)).length / active.length).toBeLessThan(0.15);
  });

  it('a back made strong enough plays as a power back; made ordinary, he has no style', () => {
    const team = f.league.teams[0]!.id, id = f.depthCharts[team]!.slots.RB![0]!;
    const base = { elusiveness: 60, speed: 80, acceleration: 80, agility: 70 };
    expect(starOnCard(with_(id, { ...base, strength: 99 }), id)).toEqual({ style: 'power', plays: true });
    expect(starOnCard(with_(id, { ...base, strength: 45 }), id)).toBeNull();
  });

  it('a man with the ratings who doesn’t line up is only good enough', () => {
    const team = f.league.teams[0]!.id, id = f.depthCharts[team]!.slots.RB!.at(-1)!, s = with_(id, { strength: 99, elusiveness: 40 });
    const free: FranchiseState = { ...s, rosters: { ...s.rosters, [team]: { ...s.rosters[team]!, active: s.rosters[team]!.active.filter((x) => x !== id) } } };
    expect(starOnCard(free, id)).toEqual({ style: 'power', plays: false });
  });

  it('a hurt star is only good enough while he is out, a prospect is never given away, and a league that turns the styles off has none', () => {
    const team = f.league.teams[0]!.id, id = f.depthCharts[team]!.slots.RB![0]!, s = with_(id, { strength: 99, elusiveness: 40, speed: 80, acceleration: 80 });
    expect(starOnCard(s, id)).toEqual({ style: 'power', plays: true });
    const out: FranchiseState = { ...s, players: { ...s.players, [id]: { ...s.players[id]!, injury: { kind: 'torn_ACL', weeksOut: 4, year: 2027, week: 1 } } } };
    expect(starOnCard(out, id)).toEqual({ style: 'power', plays: false });
    const d = startDraft(f, 'rookie'), pool = draftOf(d)!.pool;
    expect(pool.some((x) => styleFor(d, x))).toBe(true);
    for (const x of pool) expect(starOnCard(d, x)).toBeNull();
    const off = withLeague(s, { ...leagueFor(s), rules: { next: { st: { enabled: false } } } });
    expect(starOnCard(off, id)).toBeNull();
    expect(starsOf(off, team)).toEqual({});
  });

  it('reads the chart the staff changed to in season, not the one the season began with', () => {
    const team = f.league.teams[0]!.id, own = f.depthCharts[team]!, id = own.slots.RB![0]!;
    const s = with_(id, { strength: 99, elusiveness: 40, speed: 80, acceleration: 80 });
    expect(starsOf(s, team)[id]).toBe('power');
    const season = { ...newSeason(s), week: 5, charts: { [team]: { ...own, slots: { ...own.slots, RB: [...own.slots.RB!.slice(1), id] } } } };
    const later = withCheckpoint(s, { kind: 'year-checkpoint', v: 1, year: s.clock.year, week: 5, season, check: 1 } as YearCheckpoint);
    expect(starsOf(later, team)[id]).toBeUndefined();
    expect(starOnCard(later, id)).toEqual({ style: 'power', plays: false });
  });

  it('the words carry the engine’s own numbers', () => {
    const c = resolveConfig(DEFAULT_GAME_CONFIG), t = starTexts(), at = (st: DeepPartial<typeof c.next.st>) => starTexts(resolveConfig(DEFAULT_GAME_CONFIG, { next: { st } }));
    expect(Object.keys(t).sort()).toEqual([...STAR_STYLES].sort());
    expect(t.burner.rule).toContain('8% faster');
    expect(at({ burner: { gear: 1.2 } }).burner.rule).toContain('20% faster');
    expect(at({ ballHawk: { airMs: 1500 } }).ballHawk.beat).toContain('1.5 seconds');
    // A move has to finish first, so 40% of the wait comes out nearer half.
    expect(t.shifty.rule).toContain('about 50% of the usual time');
    expect(at({ shifty: { cooldownFactor: 0.8 } }).shifty.rule).toContain('about 80%');
    expect(t.closer.who).toBe('DE, DT, LB');
    for (const s of STAR_STYLES) expect(`${t[s].rule} ${t[s].beat}`).not.toMatch(/undefined|NaN/);
  });
});
