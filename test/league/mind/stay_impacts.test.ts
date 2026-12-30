/** Loyalty and ambition on the one list of impacts (src/league/mind/impacts.ts): there only while the switch is on, with the rule's own sizes. */
import { describe, expect, it } from 'vitest';
import type { Character } from '../../../src/franchise/mind/character';
import { IMPACTS, idleScores, impactsOf, type Impact } from '../../../src/league/mind/impacts';
import { testPlayer } from '../../franchise/helpers';

const player = { id: 'p1', ...testPlayer('WR', { traits: [] }) }, all: readonly Impact[] = IMPACTS.map((i) => ({ ...i, on: () => true }));
const char = (loyalty: number, ambition: number, sd = 0): Character => ({ workEthic: { mean: 53, sd }, composure: { mean: 53, sd }, leadership: { mean: 53, sd }, loyalty: { mean: loyalty, sd }, ambition: { mean: ambition, sd } });
const said = (c: Character, list = all): string[] => impactsOf({ player, year: 2030, character: c, known: null }, list).filter((l) => l.impact === 'stay').map((l) => l.text);

describe('what loyalty and ambition change', () => {
  it('nothing while men have no say, and the scores are called idle', () => {
    const off = IMPACTS.map((i) => (i.id === 'stay' || i.id === 'word' ? { ...i, on: () => false } : i));
    expect(said(char(90, 90), off)).toEqual([]);
    expect(idleScores(off)).toEqual(expect.arrayContaining(['loyalty', 'ambition']));
    expect(idleScores(all)).not.toContain('loyalty');
  });
  it('the sizes are the rule\'s: known exactly, then as a range', () => {
    // 20% x 0.9; 12% x 35/45; 16% x 7/17 x 0.9; 14% x 0.9.
    expect(said(char(90, 90))).toEqual(['When his deal ends, 8 seasons with you would have him ask 18% less than the market.', 'When his deal ends, he asks 9% more for the money itself, 6% more after a 5-12 season, and 13% more if he sits here and would start on most teams.']);
    expect(said(char(50, 55, 10))).toEqual(['When his deal ends, 8 seasons with you would have him ask 8% to 12% less than the market.', 'When his deal ends, he asks 3% less to 3% more for the money itself, 3% to 4% more after a 5-12 season, and 6% to 9% more if he sits here and would start on most teams.']);
    expect(said(char(0, 55))[1]).toBe('When his deal ends, he cares about money as much as most, 4% more after a 5-12 season, and 8% more if he sits here and would start on most teams.');
  });
});
