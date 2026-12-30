import { describe, expect, it } from 'vitest';
import { addScoutingClass } from '../../src/league/offseason';
import { sampleClass } from '../../src/league/sandbox/samples';
import { smallFranchise } from './fixtures';

describe('sample players on the Players tab', () => {
  const f = smallFranchise();
  const men = (c: ReturnType<typeof addScoutingClass>): string[] => c.ids.map((id) => { const p = c.state.players[id]!; return `${p.firstName} ${p.lastName} ${p.position} ${JSON.stringify(p.ratings)}`; });

  it('are nobody the league will draft', () => {
    const shown = new Set(men(sampleClass(f, {})));
    expect(shown.size).toBeGreaterThan(20);
    for (let y = 0; y < 12; y++) for (const m of men(addScoutingClass(f, f.clock.year + y))) expect(shown.has(m)).toBe(false);
  });

  it('are the same men every time, and take the shapes on screen', () => {
    expect(men(sampleClass(f, {}))).toEqual(men(sampleClass(f, {})));
    const c = sampleClass(f, { players: { RB: { weightLb: { median: 600, p25: 520, p75: 700, min: 500, max: 1072 } } } });
    const rbs = c.ids.map((id) => c.state.players[id]!).filter((p) => p.position === 'RB');
    expect(rbs.length).toBeGreaterThan(0);
    for (const p of rbs) expect(p.weightLb).toBeGreaterThanOrEqual(500);
  });
});
