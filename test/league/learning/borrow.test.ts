/** A thin matchup starts from what the call did against plays like it (src/league/learning/borrow.ts). */
import { describe, expect, it } from 'vitest';
import { deepMerge, DEFAULT_GAME_CONFIG, type DeepPartial, type LayeredConfig } from '../../../engine/src';
import { type Belief } from '../../../src/league/adapt/choose';
import { callCounter, counterMemo, type TeamStaff } from '../../../src/league/adapt/staff';
import { borrowMemo, borrowed, usualOf } from '../../../src/league/learning/borrow';
import { fullLearning, type LeagueLearning } from '../../../src/league/learning/config';
import { matchupStart } from '../../../src/league/learning/matchup';
import type { LearningNow, PlayFacts } from '../../../src/league/learning/state';

const now = (l: LeagueLearning = {}): LearningNow => ({
  config: fullLearning({ system: 'new', borrow: { enabled: true }, matrix: { enabled: false }, ...l }),
  plays: Object.fromEntries(([['d1', 'dropback', '1-1-3'], ['d2', 'dropback', '1-1-3'], ['d3', 'dropback', '2-1-2'], ['d4', 'dropback', '2-1-2'], ['run', 'runInside', '1-1-3'], ['odd', 'screen', '0-0-5']] as const).map(([id, kind, group]) => [id, { kind, group } satisfies PlayFacts])),
});
/** Poach holds dropback passes and is run over; zone is middling at both. */
const film: Record<string, Belief> = { 'poach+0|d1': [300, -90], 'poach+0|run': [300, 150], 'zone+0|d1': [300, 30], 'zone+0|run': [300, 30], 'poach+0@early-long': [600, 60] };
const staff = (defense: Record<string, Belief>, learning?: LearningNow): TeamStaff => ({ teamId: 't', style: { runLean: 0, trust: 1, curiosity: 0, copycat: 0 }, book: [], beliefs: {}, defense, ...(learning ? { learning } : {}) });
const start = (d: Record<string, Belief>, call: string, pid: string, l: LeagueLearning = {}): number => matchupStart(staff(d, now(l)), call, pid, 0.1, counterMemo());

/** How much better for the defense poach is taken to be than zone against a play. */
const edge = (d: Record<string, Belief>, pid: string): number => start(d, 'zone+0', pid) - start(d, 'poach+0', pid);

describe('a play with little film', () => {
  it('is valued like its kind, not like the average play', () => {
    expect(edge(film, 'd2')).toBeGreaterThan(0.1);
    expect(edge(film, 'run')).toBeLessThan(0.02);
    // Classic starts both calls against any play from their averages: here the same.
    expect(edge(film, 'nobody knows it')).toBeCloseTo(0, 9);
  });
  it('goes by the same men first, then by the kind from anybody', () => {
    const d: Record<string, Belief> = { ...film, 'poach+0|d3': [300, 150], 'zone+0|d3': [300, 30] };
    expect(edge(d, 'd4')).toBeLessThan(0);
    expect(edge(d, 'd2')).toBeGreaterThan(0);
    // Two backs never seen: the kind speaks.
    expect(edge(film, 'd3')).toBeGreaterThan(0.05);
  });
  it('never borrows from itself', () => {
    const only: Record<string, Belief> = { 'poach+0|d1': [300, -90], 'zone+0|d1': [300, 30] }, at = (pid: string): number => borrowed(now(), only, 'poach+0', pid, borrowMemo(now(), only)), every = at('nobody knows it') - borrowMemo(now(), only).all;
    expect(at('d1') - borrowMemo(now(), only).plays.get('d1')!).toBeCloseTo(every, 9);
    expect(at('d2')).toBeLessThan(at('nobody knows it'));
  });
  it('a call that only met good plays is not blamed for them', () => {
    const d: Record<string, Belief> = { 'poach+0|d1': [400, 200], 'zone+0|d1': [20, 10], 'zone+0|run': [400, 0], 'poach+0|run': [20, 0] };
    expect(edge(d, 'd2')).toBeCloseTo(0, 1);
    expect(Math.abs(edge(d, 'odd'))).toBeLessThan(0.02);
  });
  it('no film at all: nothing to go by', () => { expect(start({}, 'poach+0', 'd2')).toBe(0); });
});

describe('a play the matrix has tried', () => {
  const tried = (l: LeagueLearning = {}): LearningNow => ({ ...now({ matrix: { enabled: true }, everything: true, ...l }), matrix: { v: 1, table: { rules: '', year: 1, calls: ['poach+0', 'zone+0'], plays: { d2: [0.3, 0] }, findings: [], made: { snaps: 0, weighed: 0, lineups: '', mastery: 0, familiarity: 0 } } } });
  const at = (call: string, pid: string, l: LeagueLearning = {}): number => matchupStart(staff(film, tried(l)), call, pid, 0.1, counterMemo());
  it('goes by what was tried, over what the play makes and the call does', () => {
    const memo = borrowMemo(tried(), film);
    expect(at('poach+0', 'd2')).toBeCloseTo(usualOf(memo, 'poach+0', 'd2') + 0.3, 9);
    expect(at('zone+0', 'd2')).toBeCloseTo(usualOf(memo, 'zone+0', 'd2'), 9);
    // Not tried: borrowed.
    expect(at('poach+0', 'd1')).toBe(start(film, 'poach+0', 'd1'));
  });
  it('with borrowing off, over the call\'s own average as before', () => {
    expect(at('poach+0', 'd2', { borrow: { enabled: false } })).toBeCloseTo(0.4, 9);
    expect(at('poach+0', 'd1', { borrow: { enabled: false } })).toBe(0.1);
  });
});

describe('the switch', () => {
  it('off, or on classic, is classic', () => {
    expect(start(film, 'poach+0', 'd2', { borrow: { enabled: false } })).toBe(0.1);
    expect(matchupStart(staff(film), 'poach+0', 'd2', 0.1, counterMemo())).toBe(0.1);
  });
});

describe('the calls', () => {
  it('a defense that has never seen a play calls what stops its like', () => {
    const offense: DeepPartial<LayeredConfig> = {}, base = deepMerge(DEFAULT_GAME_CONFIG, {}), sit = { down: 1, distance: 10, yardsToGoal: 60 };
    const poach = (l?: LearningNow): number => { const st = staff(film, l), memo = counterMemo(); let n = 0; for (let s = 0; s < 600; s++) if (callCounter(st, sit, base, offense, { d2: 30 }, s * 7919, undefined, memo).coverage === 'poach') n++; return n; };
    expect(poach(now())).toBeGreaterThan(1.5 * poach());
    expect(poach(now({ borrow: { enabled: false } }))).toBe(poach());
  });
});
