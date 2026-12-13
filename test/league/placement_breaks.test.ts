/**
 * What a drop newly breaks (`newBreaks`, src/league/adapt/eleven.ts, Q9 3b): the league's own rules and the engine's
 * limits, by rule and the men named, only what the edit added.
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, deepMerge, type DeepPartial, type GameConfig } from '../../engine/src';
import { newDesign, violationsOf, type PlayDesign } from '../../src/league/adapt/design';
import { newBreaks, placeSeat } from '../../src/league/adapt/eleven';

const ruled = (formationRules: DeepPartial<GameConfig>['formationRules']): GameConfig => deepMerge(DEFAULT_GAME_CONFIG, { formationRules } as DeepPartial<GameConfig>);

describe('newBreaks: what a drop adds', () => {
  const d = newDesign('user.1', 'pass');

  it('a legal drop breaks nothing', () => {
    expect(violationsOf(d)).toEqual([]);
    expect(newBreaks(d, placeSeat(d, 'm0', { x: -20, y: 0 }))).toEqual([]);
  });

  it('standing on a lineman is the engine\'s spacing limit, naming both men, in its own words', () => {
    const b = newBreaks(d, placeSeat(d, 'm1', { x: 0, y: 0 }));
    expect(b).toHaveLength(1);
    expect(b[0]).toMatchObject({ rule: 'engine.spacing', engine: true, text: 'WR 2 is standing on a lineman.' });
    expect(b[0]!.players).toContain('m1');
  });

  it('a league rule shows as one, in the league\'s own text: stepping the TE off the line leaves six', () => {
    const b = newBreaks(d, placeSeat(d, 'm2', { x: 5, y: -3 }));
    expect(b.map((v) => v.rule)).toContain('sevenOnLine');
    expect(b.every((v) => !v.engine)).toBe(true);
    expect(b[0]!.text).toBe(violationsOf(placeSeat(d, 'm2', { x: 5, y: -3 })).find((v) => v.rule === 'sevenOnLine')!.text);
  });

  it('it reads the league\'s rules: the same drop is fine where the rule is loosened', () => {
    const loose = ruled({ rules: { sevenOnLine: 0 } } as never);
    expect(newBreaks(d, placeSeat(d, 'm2', { x: 5, y: -3 }), loose).map((v) => v.rule)).not.toContain('sevenOnLine');
  });

  it('a break the drawing already had is not reported again; fixing one reports nothing', () => {
    const bad = placeSeat(d, 'm1', { x: 0, y: 0 });
    expect(newBreaks(bad, placeSeat(bad, 'm0', { x: -20, y: 0 }))).toEqual([]);
    expect(newBreaks(bad, d)).toEqual([]);
  });

  it('a second break is reported when a new man is added to it', () => {
    const bad = placeSeat(d, 'm1', { x: 0, y: 0 });
    const worse = placeSeat(bad, 'm3', { x: 0, y: 0 });
    expect(newBreaks(bad, worse).some((v) => v.players.includes('m3'))).toBe(true);
  });
});
