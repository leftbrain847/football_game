/** The draft room's knowledge of a rookie class (never the truth) and the My team sheet's needs. */
import { describe, expect, it } from 'vitest';
import { RATING_KEYS } from '../../engine/src';
import {
  DEFAULT_DRAFT_CONFIG, DEFAULT_ROSTER_CONFIG, draftKnowledge, draftOf, generateFranchise, needLevel, needsLine, picksOf, POSITIONS, rankText, simPicks, startFranchise,
  teamNeeds, type FranchiseState, type Player,
} from '../../src/franchise';
import { buildTable, display, sourceFromFranchise } from '../../src/franchise/explore';
import { facetsFor } from '../../src/franchise/scouting';

const BASE = generateFranchise(41, { year: 2026 });
const ME = BASE.league.teams[3]!.id;
const PRE = startFranchise(41, 'pre_draft', { year: 2026, userTeamId: ME });
const pool = draftOf(PRE)!.pool;

describe('draft knowledge', () => {
  const know = draftKnowledge(PRE)!;

  it('only a rookie draft has it; veterans are known exactly', () => {
    expect(draftKnowledge(BASE)).toBeUndefined();
    expect(draftKnowledge(startFranchise(41, 'full_draft', { year: 2026, userTeamId: ME }))).toBeUndefined();
    const vet = PRE.rosters[ME]!.active[0]!;
    expect(know(PRE.players[vet]!)).toBeNull();
  });

  it('every scouted rating is a range on the scale; the rest is unknown', () => {
    for (const id of pool.slice(0, 40)) {
      const p = PRE.players[id]!, k = know(p)!, scouted = new Set<string>(facetsFor(p.position));
      for (const key of RATING_KEYS) {
        const e = k.ratings![key]!;
        if (scouted.has(key)) { expect(e.lo).toBeGreaterThanOrEqual(0); expect(e.hi).toBeLessThanOrEqual(99); expect(e.lo).toBeLessThanOrEqual(e.hi); }
        else { expect(Number.isNaN(e.lo)).toBe(true); expect(Number.isNaN(e.hi)).toBe(true); }
      }
      expect(k.potential!.lo).toBeLessThanOrEqual(k.potential!.hi);
      expect(k.overall!.lo).toBeLessThan(k.overall!.hi);
      expect(k.potential!.hi).toBeGreaterThanOrEqual(k.overall!.hi);
      expect(k.personality).toBeUndefined();
    }
  });

  it('testing pins the body down tighter than the stats pin down skills', () => {
    let speed = 0, skill = 0, n = 0;
    for (const id of pool) {
      const p = PRE.players[id]!;
      if (p.position !== 'WR') continue;
      const k = know(p)!;
      speed += k.ratings!.speed!.hi - k.ratings!.speed!.lo;
      skill += k.ratings!.routeRunning!.hi - k.ratings!.routeRunning!.lo;
      n++;
    }
    expect(n).toBeGreaterThan(5);
    expect(speed / n).toBeLessThan(skill / n);
  });

  it('is the same every time, and an unscouted true rating changes nothing', () => {
    const id = pool.find((x) => PRE.players[x]!.position === 'OG')!;
    const p = PRE.players[id]!;
    const again = draftKnowledge(PRE)!(p);
    expect(again).toEqual(know(p));
    const changed: Player = { ...p, ratings: { ...p.ratings, throwPower: p.ratings.throwPower + 30, kickPower: 1 } };
    const s2: FranchiseState = { ...PRE, players: { ...PRE.players, [id]: changed } };
    expect(draftKnowledge(s2)!(changed)).toEqual(know(p));
  });

  it("the draft room's table shows ranges and blanks, never a prospect's exact truth", () => {
    const players = pool.slice(0, 60).map((id) => PRE.players[id]!);
    const t = buildTable({ ...sourceFromFranchise(PRE, { knowledge: know }), players });
    let ranges = 0, blanks = 0;
    players.forEach((p, row) => {
      for (const key of RATING_KEYS) {
        const shown = display(t, key, row);
        if (shown === '') blanks++;
        else if (shown.includes('–')) ranges++;
      }
      expect(display(t, 'pot', row)).toMatch(/^\d+(–\d+)?$/);
      expect(display(t, 'ovr', row)).toMatch(/^\d+–\d+$/);
    });
    expect(ranges).toBeGreaterThan(players.length * 5);
    expect(blanks).toBeGreaterThan(0);
  });
});

describe('my team: needs', () => {
  it('levels: under the minimum, under the target, set, deep', () => {
    expect(needLevel(1, 2, 3)).toBe('need');
    expect(needLevel(2, 2, 3)).toBe('thin');
    expect(needLevel(3, 2, 3)).toBe('set');
    expect(needLevel(5, 2, 3)).toBe('deep');
    expect(needLevel(5, 2, 3, 30, 32)).toBe('weak');
    expect(needLevel(5, 2, 3, 24, 32)).toBe('deep');
    expect(needLevel(1, 2, 3, 32, 32)).toBe('need');
    expect(rankText(1, 32)).toBe('1st of 32');
    expect(rankText(12, 32)).toBe('12th of 32');
    expect(rankText(23, 32)).toBe('23rd of 32');
  });

  it('ranks each position\'s starters against the league', () => {
    const needs = teamNeeds(PRE, ME);
    for (const n of needs) { expect(n.teams).toBe(PRE.league.teams.length); expect(n.rank).toBeGreaterThanOrEqual(1); expect(n.rank).toBeLessThanOrEqual(n.teams); }
    // Across the league, every position has a best and a worst team.
    const qbRanks = PRE.league.teams.map((t) => teamNeeds(PRE, t.id).find((n) => n.position === 'QB')!.rank);
    expect(Math.min(...qbRanks)).toBe(1);
    expect(needsLine(needs.map((n) => ({ ...n, level: n.position === 'OT' ? 'weak' as const : 'set' as const })))).toBe('Weak: OT');
  });

  it('counts the roster and this draft\'s picks by position', () => {
    const s = simPicks(PRE, 40);
    const picks = picksOf(draftOf(s)!, ME).map((p) => p.playerId);
    expect(picks.length).toBeGreaterThan(0);
    const needs = teamNeeds(s, ME, picks);
    expect(needs.map((n) => n.position)).toEqual([...POSITIONS]);
    const total = needs.reduce((a, n) => a + n.count, 0);
    expect(total).toBe(s.rosters[ME]!.active.length + picks.length);
    for (const n of needs) {
      expect(n.min).toBe(DEFAULT_ROSTER_CONFIG.positionMins[n.position] ?? 0);
      expect(n.target).toBe(DEFAULT_DRAFT_CONFIG.need.targets[n.position]);
      for (const id of [...n.roster, ...n.picks]) expect(s.players[id]!.position).toBe(n.position);
    }
  });

  it('an empty team needs everything, and the line says so', () => {
    const empty: FranchiseState = { ...PRE, rosters: { ...PRE.rosters, [ME]: { ...PRE.rosters[ME]!, active: [] } } };
    const needs = teamNeeds(empty, ME);
    expect(needs.every((n) => n.level === 'need' || n.min === 0)).toBe(true);
    expect(needsLine(needs)).toMatch(/^Need: QB/);
    expect(needsLine(teamNeeds(PRE, ME).map((n) => ({ ...n, level: 'set' as const })))).toBe('');
  });
});
