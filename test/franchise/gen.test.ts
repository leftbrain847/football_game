import { describe, expect, it } from 'vitest';
import {
  autoDepthChart, DEFAULT_GEN, DEFAULT_ROSTER_CONFIG, DEPTH_SLOTS, FIRST_NAMES, fullName, gauss, generateFranchise, LAST_NAMES, ORIGINS,
  overall, pickJersey, planTeam, POSITION_SPECS, POSITIONS, rosterIssues, slotScore, validateFranchise, ageOf, TIERS,
  canPlaySlot, type FranchiseState, type Position,
} from '../../src/franchise';
import { CITIES, seeded } from '../../src/teams';
import { FAMOUS_ATHLETES } from './famous_athletes';

const A = generateFranchise(11);
const players = (s: FranchiseState) => Object.values(s.players);
const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;
const sd = (xs: number[]): number => { const m = mean(xs); return Math.sqrt(mean(xs.map((x) => (x - m) * (x - m)))); };
const at = (s: FranchiseState, pos: Position) => players(s).filter((p) => p.position === pos);
const MAIN = DEPTH_SLOTS.filter((s) => !['RB2', 'Y2', 'K', 'P', 'KR', 'PR'].includes(s));
const starterMean = (s: FranchiseState, teamId: string, slots = MAIN): number => mean(slots.map((sl) => overall(s.players[s.depthCharts[teamId]!.slots[sl][0]!]!)));

describe('generator plumbing', () => {
  it('gauss is centred with unit spread and seeded', () => {
    const r = seeded(3), xs = Array.from({ length: 4000 }, () => gauss(r));
    expect(Math.abs(mean(xs))).toBeLessThan(0.05);
    expect(Math.abs(sd(xs) - 1)).toBeLessThan(0.05);
  });

  it('the roster plan fills 53 and the practice squad, with the configured stars', () => {
    expect(POSITIONS.reduce((a, p) => a + DEFAULT_GEN.plan[p].count, 0)).toBe(DEFAULT_ROSTER_CONFIG.activeMax);
    expect(POSITIONS.reduce((a, p) => a + DEFAULT_GEN.plan[p].practice, 0)).toBe(DEFAULT_ROSTER_CONFIG.practiceMax);
    for (let i = 0; i < 20; i++) {
      const plan = planTeam(seeded(i));
      const stars = plan.active.filter((e) => e.tier === 'star').length;
      expect(stars).toBeGreaterThanOrEqual(DEFAULT_GEN.starsPerTeam.min);
      expect(stars).toBeLessThanOrEqual(DEFAULT_GEN.starsPerTeam.max);
      expect(plan.favoured).not.toBe(plan.thin);
    }
    expect(DEFAULT_GEN.fillOrder.slice().sort()).toEqual(DEPTH_SLOTS.slice().sort());
    expect(Object.keys(DEFAULT_GEN.tiers)).toEqual([...TIERS]);
  });

  it('jerseys come from the position ranges and never repeat on a team', () => {
    const r = seeded(1), taken = new Set<number>();
    const ns = Array.from({ length: 10 }, () => pickJersey(r, 'OG', taken));
    expect(new Set(ns).size).toBe(10);
    for (const n of ns) expect(n >= 50 && n <= 79).toBe(true);
    for (let i = 0; i < 100; i++) pickJersey(r, 'QB', taken);
    expect(taken.size).toBe(100);
  });
});

describe('a generated franchise', () => {
  it('is deterministic and valid, with full rosters for every team', () => {
    expect(generateFranchise(11)).toEqual(A);
    expect(generateFranchise(12)).not.toEqual(A);
    expect(validateFranchise(JSON.parse(JSON.stringify(A)))).toEqual({ ok: true, errors: [] });
    for (const t of A.league.teams) {
      const r = A.rosters[t.id]!;
      expect(r.active).toHaveLength(53);
      expect(r.practice).toHaveLength(16);
      expect(rosterIssues(A, t.id)).toEqual([]);
      const nums = r.active.concat(r.practice).map((id) => A.players[id]!.jersey);
      expect(new Set(nums).size).toBe(nums.length);
    }
  });

  it('bodies are position-specific: linemen big, corners small and fast', () => {
    const w = (p: Position) => mean(at(A, p).map((x) => x.weightLb)), h = (p: Position) => mean(at(A, p).map((x) => x.heightIn));
    const r = (p: Position, k: 'speed' | 'strength' | 'throwPower' | 'passBlock' | 'kickPower') => mean(at(A, p).map((x) => x.ratings[k]));
    expect(w('OG')).toBeGreaterThan(300);
    expect(w('CB')).toBeLessThan(205);
    expect(h('OT')).toBeGreaterThan(h('CB') + 5);
    expect(r('CB', 'speed')).toBeGreaterThan(r('OT', 'speed') + 25);
    expect(r('OG', 'strength')).toBeGreaterThan(r('WR', 'strength') + 20);
    expect(r('QB', 'throwPower')).toBeGreaterThan(r('LB', 'throwPower') + 30);
    expect(r('OT', 'passBlock')).toBeGreaterThan(r('DE', 'passBlock') + 30);
    expect(r('K', 'kickPower')).toBeGreaterThan(r('QB', 'kickPower') + 30);
    for (const p of POSITIONS) for (const x of at(A, p)) expect(Math.abs(x.weightLb - POSITION_SPECS[p].weightLb.mean)).toBeLessThan(5 * POSITION_SPECS[p].weightLb.sd);
  });

  it('heavier players at a position are stronger and slower', () => {
    const ogs = at(A, 'OG'), heavy = ogs.filter((p) => p.weightLb > 320), light = ogs.filter((p) => p.weightLb < 312);
    expect(mean(heavy.map((p) => p.ratings.strength))).toBeGreaterThan(mean(light.map((p) => p.ratings.strength)));
    expect(mean(heavy.map((p) => p.ratings.speed))).toBeLessThan(mean(light.map((p) => p.ratings.speed)));
  });

  it('ages and experience are realistic; young players have room to grow', () => {
    const ages = players(A).map((p) => ageOf(p, A.clock.year));
    expect(Math.min(...ages)).toBeGreaterThanOrEqual(21);
    expect(Math.max(...ages)).toBeLessThanOrEqual(42);
    expect(mean(ages)).toBeGreaterThan(24);
    expect(mean(ages)).toBeLessThan(28);
    for (const p of players(A)) {
      expect(p.experience).toBeLessThanOrEqual(ageOf(p, A.clock.year) - 20);
      expect(p.potential).toBeGreaterThanOrEqual(overall(p));
    }
    const young = players(A).filter((p) => ageOf(p, A.clock.year) <= 23), vets = players(A).filter((p) => ageOf(p, A.clock.year) >= 31);
    expect(mean(young.map((p) => p.potential - overall(p)))).toBeGreaterThan(mean(vets.map((p) => p.potential - overall(p))) + 5);
  });

  it('stars, starters and depth: the depth chart starter beats his backup', () => {
    for (const t of A.league.teams) for (const slot of ['QB', 'LT', 'CB1', 'MLB'] as const) {
      const c = A.depthCharts[t.id]!, [a, ...rest] = c.slots[slot];
      const startsElsewhere = (id: string): boolean => DEPTH_SLOTS.some((s) => s !== slot && c.slots[s][0] === id);
      for (const b of rest.filter((id) => !startsElsewhere(id))) expect(slotScore(slot, A.players[a!]!)).toBeGreaterThanOrEqual(slotScore(slot, A.players[b]!));
      expect(A.players[a!]!.position).toBe(slot === 'LT' ? 'OT' : slot === 'CB1' ? 'CB' : slot === 'MLB' ? 'LB' : 'QB');
    }
    const qbs = at(A, 'QB').map(overall).sort((x, y) => y - x);
    expect(qbs[0]! - qbs[qbs.length - 1]!).toBeGreaterThan(25);
  });

  it('32 rosters are balanced but different', () => {
    const teams = A.league.teams.map((t) => t.id);
    const strength = teams.map((t) => starterMean(A, t));
    expect(sd(strength)).toBeLessThan(1.8);
    expect(Math.max(...strength) - Math.min(...strength)).toBeLessThan(7);
    const off = MAIN.filter((s) => DEPTH_SLOTS.includes(s) && ['QB', 'RB', 'X', 'Z', 'H', 'Y', 'LT', 'LG', 'C', 'RG', 'RT'].includes(s));
    const def = MAIN.filter((s) => !off.includes(s));
    const lean = teams.map((t) => starterMean(A, t, off) - starterMean(A, t, def));
    expect(sd(lean)).toBeGreaterThan(0.8);
    expect(Math.max(...lean) - Math.min(...lean)).toBeGreaterThan(3);
  });

  it('auto depth charts fill every slot with eligible active players, one start per side', () => {
    for (const t of A.league.teams) {
      const c = A.depthCharts[t.id]!, active = new Set(A.rosters[t.id]!.active);
      for (const s of DEPTH_SLOTS) {
        expect(c.slots[s].length).toBeGreaterThan(0);
        for (const id of c.slots[s]) { expect(active.has(id)).toBe(true); expect(canPlaySlot(s, A.players[id]!.position)).toBe(true); }
      }
      for (const side of ['offense', 'defense'] as const) {
        const starters = DEPTH_SLOTS.filter((s) => (side === 'offense' ? ['QB', 'RB', 'RB2', 'X', 'Z', 'H', 'Y', 'Y2', 'LT', 'LG', 'C', 'RG', 'RT'] : ['LE', 'LDT', 'RDT', 'RE', 'WLB', 'MLB', 'SLB', 'CB1', 'CB2', 'NB', 'FS', 'SS']).includes(s)).map((s) => c.slots[s][0]);
        expect(new Set(starters).size).toBe(starters.length);
      }
      expect(autoDepthChart(A, t.id)).toEqual(c);
    }
  });
});

describe('names', () => {
  const B = generateFranchise(99), C = generateFranchise(2024);

  it('the lists are large, unique and fictional schools only', () => {
    expect(new Set(FIRST_NAMES).size).toBe(FIRST_NAMES.length);
    expect(new Set(LAST_NAMES).size).toBe(LAST_NAMES.length);
    expect(FIRST_NAMES.length).toBeGreaterThanOrEqual(250);
    expect(LAST_NAMES.length).toBeGreaterThanOrEqual(350);
    expect(new Set(ORIGINS).size).toBe(ORIGINS.length);
    const cities = CITIES.map((c) => c.name.toLowerCase());
    for (const o of ORIGINS) expect(cities.some((c) => o.toLowerCase().includes(c))).toBe(false);
  });

  it('names in a league are varied and almost all unique', () => {
    for (const s of [A, B, C]) {
      const ps = players(s), full = ps.map(fullName), last = new Map<string, number>();
      expect(new Set(full).size).toBe(full.length);
      expect(new Set(ps.map((p) => p.firstName)).size).toBeGreaterThan(250);
      expect(new Set(ps.map((p) => p.lastName)).size).toBeGreaterThan(350);
      for (const p of ps) last.set(p.lastName, (last.get(p.lastName) ?? 0) + 1);
      expect(Math.max(...last.values())).toBeLessThan(ps.length * 0.012);
    }
  });

  it('no generated player shares a famous real athlete\'s name', () => {
    const famous = new Set(FAMOUS_ATHLETES.map((n) => n.toLowerCase()));
    for (const s of [A, B, C]) for (const p of players(s)) expect(famous.has(fullName(p).toLowerCase())).toBe(false);
    for (const n of FAMOUS_ATHLETES) {
      const [first, ...rest] = n.split(' ');
      expect(FIRST_NAMES.includes(first!) && LAST_NAMES.includes(rest.join(' '))).toBe(false);
    }
  });
});
