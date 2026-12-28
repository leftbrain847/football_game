/**
 * Kick units (J, 2026-12-28: "2nd string players at those positions + the team's best returner"): with real bodies on
 * (`run.bodies`), a played return is manned by position, second string first, the returner off the depth chart.
 */
import { describe, expect, it } from 'vitest';
import { createPlay, DEFAULT_GAME_CONFIG, deepMerge, isFieldBlocker, kickUnitsOn, resolveConfig, returnSetup, returnSpots, step, type DeepPartial, type GameConfig, type ResolvedConfig } from '../../engine/src';
import { generateFranchise, matchLineups, withPersonnel } from '../../src/franchise';

const f = generateFranchise(2027), [home, away] = f.league.teams, [receiving, kicking] = matchLineups(f, home!.id, away!.id)!;
const setUp = (kind: 'punt' | 'kickoff', on: boolean, seed = 5) => {
  const base = deepMerge(DEFAULT_GAME_CONFIG, { next: { ki: { enabled: true } }, run: { bodies: { enabled: on } } } as DeepPartial<GameConfig>);
  const r = returnSetup({ kind, seed, catchX: 26, catchYardsToGoal: kind === 'punt' ? 70 : 98, grossYds: kind === 'punt' ? 46 : 63 }, resolveConfig(base))!;
  const config: ResolvedConfig = resolveConfig(base, r.layer);
  return { config, setup: r.setup, ...withPersonnel(config, r.setup, receiving, kicking) };
};
const scrimmage = (l: typeof kicking) => new Set(Object.entries(l.slots).filter(([s]) => !['K', 'P', 'KR', 'KR2', 'PR', 'HLD', 'LS'].includes(s)).map(([, men]) => men[0]?.id));

describe('kick units', () => {
  for (const kind of ['kickoff', 'punt'] as const) {
    it(`${kind}: every man at his own position, the kicker himself last, and the returner is the depth chart's`, () => {
      const { config, setup, onField } = setUp(kind, true), play = createPlay(config, setup), spots = returnSpots(play, config)!;
      const U = config.next.ki.returns.units[kind], at = (side: string) => play.disks.filter((d) => d.side === side && d.id !== spots.returner).map((d) => spots.men[d.id]!).sort();
      expect(at('defense')).toEqual([...U.cover].sort());
      expect(at('offense')).toEqual([...U.blockers].sort());
      expect(new Set(Object.values(onField).map((p) => p.id)).size).toBe(22);
      expect(onField[spots.returner]!.id).toBe(receiving.slots[kind === 'punt' ? 'PR' : 'KR'][0]!.id);
      const kicker = Object.entries(spots.men).find(([, m]) => m === 'K' || m === 'P')![0];
      expect(onField[kicker]!.id).toBe(kicking.slots[kind === 'punt' ? 'P' : 'K'][0]!.id);
      // Each spot has a man of its position while the roster has one left.
      for (const side of ['offense', 'defense'] as const) {
        const l = side === 'offense' ? receiving : kicking, here = play.disks.filter((d) => d.side === side && d.id !== spots.returner && d.id !== kicker);
        const used = new Set(play.disks.filter((d) => d.side === side).map((d) => onField[d.id]!.id));
        for (const d of here) if (onField[d.id]!.position !== spots.men[d.id]) expect(l.pool.filter((p) => p.position === spots.men[d.id] && !used.has(p.id)), `${side} ${spots.men[d.id]}`).toEqual([]);
        // Second string: a starter is out there only when his position has run out of others.
        const first = scrimmage(l);
        for (const d of here) if (first.has(onField[d.id]!.id)) expect(l.pool.filter((p) => p.position === onField[d.id]!.position && !first.has(p.id) && !used.has(p.id))).toEqual([]);
      }
    });

    it(`${kind}: plays out, the same twice, and every blocker may block downfield`, () => {
      const { config, setup } = setUp(kind, true);
      const go = () => { let s = createPlay(config, setup); for (let i = 0; i < 700 && s.phase === 'live'; i++) s = step(s, [], config); return s; };
      const start = createPlay(config, setup);
      for (const d of start.disks) if (d.side === 'offense' && d.id !== start.yac!.carrierId) expect(isFieldBlocker(d)).toBe(true);
      expect(go().phase).toBe('resolved');
      expect(go()).toEqual(go());
    });
  }

  it('off, a return is manned as it was: no units, the scrimmage lineup', () => {
    const { config, setup } = setUp('kickoff', false);
    expect(kickUnitsOn(config)).toBe(false);
    expect(returnSpots(createPlay(config, setup), config)).toBeNull();
    expect(createPlay(config, setup).disks.filter((d) => d.side === 'defense').map((d) => d.role).sort()).toEqual(['CB', 'CB', ...Array<string>(8).fill('LB'), 'S']);
  });
});
