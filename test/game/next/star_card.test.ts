import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG } from '../../../engine/src';
import { generateFranchise, type FranchiseState } from '../../../src/franchise';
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

  it('the words carry the engine’s own numbers', () => {
    const c = DEFAULT_GAME_CONFIG.next.st, t = starTexts();
    expect(Object.keys(t).sort()).toEqual([...STAR_STYLES].sort());
    expect(t.burner.rule).toContain('8% faster');
    expect(starTexts({ ...c, burner: { ...c.burner, gear: 1.2 } }).burner.rule).toContain('20% faster');
    expect(starTexts({ ...c, ballHawk: { ...c.ballHawk, airMs: 1500 } }).ballHawk.beat).toContain('1.5 seconds');
    expect(t.closer.who).toBe('DE, DT, LB');
    for (const s of STAR_STYLES) expect(`${t[s].rule} ${t[s].beat}`).not.toMatch(/undefined|NaN/);
  });
});
