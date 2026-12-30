/** "Reshape every player now" says what it would do to the players there are, and that it can't be undone. */
import { describe, expect, it } from 'vitest';
import { limitsOf, reshapeEffect, reshapePlayers, standardDist } from '../../src/league/sandbox';
import { reshapeWords } from '../../src/client/sandbox';
import { smallFranchise } from '../league/fixtures';

const f = smallFranchise(31), [min, max] = limitsOf('RB', 'weightLb');
const heavy = { RB: { weightLb: { median: 320, p25: 280, p75: 380, min, max } } };
const weight = (s: typeof f): number => { const ids = Object.values(s.rosters).flatMap((r) => [...r.active, ...r.practice, ...r.reserve]).filter((id) => s.players[id]!.position === 'RB'); return ids.reduce((a, id) => a + s.players[id]!.weightLb, 0) / ids.length; };

describe('what reshaping everyone does', () => {
  it('is what applying it does, to the position shaped and no other, and twice moves them twice', () => {
    const rows = reshapeEffect(f, heavy), once = reshapePlayers(f, heavy), twice = reshapePlayers(once, heavy);
    expect(rows.map((r) => r.position)).toEqual(['RB']);
    const w = rows[0]!.moves.find((m) => m.measure === 'weightLb')!;
    expect(w.before).toBeCloseTo(weight(f), 6);
    expect(w.after).toBeCloseTo(weight(once), 6);
    expect(weight(twice)).toBeGreaterThan(weight(once) + 50);
    expect(reshapeWords(rows)[1]).toBe(`${rows[0]!.players} RBs, on average: ${Math.round(w.before)} lb → ${Math.round(w.after)} lb.`);
    expect(reshapeWords(rows)[0]).toContain('twice');
  });

  it('at standard, says nobody changes', () => {
    expect(reshapeEffect(f, { RB: { weightLb: standardDist('RB', 'weightLb') } })).toEqual([]);
    expect(reshapeWords([])[0]).toContain('no player would change');
  });
});
