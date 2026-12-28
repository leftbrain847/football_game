/**
 * Kick units (J, 2026-12-28: "2nd string players at those positions + the team's best returner"): with real bodies on
 * (`run.bodies`), a played return is manned by position, second string first, the returner off the depth chart.
 */
import { describe, expect, it } from 'vitest';
import { createPlay, DEFAULT_GAME_CONFIG, deepMerge, isFieldBlocker, kickUnitsOn, NEXT_ALL_ON, resolveConfig, returnSetup, returnSpots, step, type DeepPartial, type GameConfig, type ResolvedConfig } from '../../engine/src';
import { generateFranchise, matchLineups, withPersonnel } from '../../src/franchise';
import { ratedAt } from '../../src/franchise/bridge';
import { newGame } from '../../src/game';
import { returnPlay } from '../../src/game/next/ki_return_game';
import { COL, DEFAULT_LEAGUE_SIM_CONFIG, isKickRow, playGame, replayPlay, snapOf, stateCheck } from '../../src/league';

const f = generateFranchise(2027), [home, away] = f.league.teams, [receiving, kicking] = matchLineups(f, home!.id, away!.id)!;
const setUp = (kind: 'punt' | 'kickoff', on: boolean, seed = 5) => {
  const base = deepMerge(DEFAULT_GAME_CONFIG, { next: { ki: { enabled: true } }, run: { bodies: { enabled: on } } } as DeepPartial<GameConfig>);
  const r = returnSetup({ kind, seed, catchX: 26, catchYardsToGoal: kind === 'punt' ? 70 : 98, grossYds: kind === 'punt' ? 46 : 63 }, resolveConfig(base))!;
  const config: ResolvedConfig = resolveConfig(base, r.layer);
  return { config, ...withPersonnel(config, r.setup, receiving, kicking) };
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

  it('second string means the chart\'s second string: the men behind the starters come before the rest of the roster', () => {
    const { config, setup, onField } = setUp('kickoff', true), spots = returnSpots(createPlay(config, setup), config)!;
    const lbs = Object.entries(spots.men).filter(([id, m]) => m === 'LB' && id.startsWith('d')).map(([id]) => onField[id]!.id);
    const first = scrimmage(kicking), next = (['WLB', 'MLB', 'SLB'] as const).map((s) => kicking.slots[s].slice(1).find((p) => p.position === 'LB' && !first.has(p.id))?.id);
    const depth = [...new Set(next.filter(Boolean))];
    expect(depth.length).toBeGreaterThan(0);
    for (const id of depth.slice(0, 3)) expect(lbs).toContain(id);
  });

  it('the kicker covers on his own legs: slower than the safeties beside him, though both are average for their positions', () => {
    for (const [i, team] of f.league.teams.entries()) {
      const l = matchLineups(f, team.id, f.league.teams[(i + 1) % f.league.teams.length]!.id)![0], k = l.slots.K[0]!;
      const s = l.pool.filter((p) => p.position === 'S'), mean = s.reduce((n, p) => n + p.ratings.speed, 0) / s.length;
      expect(ratedAt(k, 'S').ratings.speed).toBeLessThan(mean);
      expect(ratedAt(s[0]!, 'S')).toBe(s[0]);
    }
  });

  it('a short punt still has the punter back, whoever lines up deeper', () => {
    const base = deepMerge(DEFAULT_GAME_CONFIG, { next: { ki: { enabled: true } }, run: { bodies: { enabled: true } } } as DeepPartial<GameConfig>);
    for (let seed = 1; seed <= 40; seed++) {
      const r = returnSetup({ kind: 'punt', seed, catchX: 26, catchYardsToGoal: 70, grossYds: 12 }, resolveConfig(base))!, config = resolveConfig(base, r.layer);
      const { onField, setup } = withPersonnel(config, r.setup, receiving, kicking), spots = returnSpots(createPlay(config, setup), config)!;
      expect(onField[Object.entries(spots.men).find(([, m]) => m === 'P')![0]]!.id).toBe(kicking.slots.P[0]!.id);
      expect(Object.values(spots.men).filter((m) => m === 'S')).toHaveLength(4);
    }
  });

  it('a league game sends the units out, not a package, and every return in its log plays again', () => {
    const cfg = { ...DEFAULT_LEAGUE_SIM_CONFIG.game, kicking: { enabled: true }, engine: deepMerge(DEFAULT_LEAGUE_SIM_CONFIG.game.engine as GameConfig, { run: { bodies: { enabled: true } } } as DeepPartial<GameConfig>) };
    const wh = playGame(f, home!.id, away!.id, 7, { config: cfg, log: true }).log!;
    let returns = 0;
    for (let i = 0; i < wh.plays.length; i++) {
      if (isKickRow(wh.plays[i]!)) continue;
      const { config, setup } = snapOf(wh, i);
      if (!kickUnitsOn(config)) continue;
      returns++;
      const spots = returnSpots(createPlay(config, setup), config)!, U = config.next.ki.returns.units[spots.kind];
      expect(Object.values(spots.men).sort()).toEqual([...U.cover, ...U.blockers].sort());
      expect(stateCheck(replayPlay(wh, i).state)).toBe(wh.plays[i]![COL.check]);
      // The kicker's own legs are in the snap: only a kick unit has him.
      const kicker = Object.entries(spots.men).find(([, m]) => m === 'K' || m === 'P')![0];
      const his = [receiving, kicking].flatMap((l) => [l.slots.K[0]!, l.slots.P[0]!]).map((p) => p.body!.weightLb);
      expect(his).toContain(setup.bodies![kicker]!.weightLb);
    }
    expect(returns).toBeGreaterThan(2);
  }, 120_000);

  it('a return you play on the screen has them too', () => {
    const base = deepMerge(deepMerge(DEFAULT_GAME_CONFIG, NEXT_ALL_ON as never), { run: { bodies: { enabled: true } } } as DeepPartial<GameConfig>);
    const g = newGame(3, base), kick = { from: g, seed: 1, kick: {} as never, struck: {} as never, layers: [], spec: { kind: 'kickoff' as const, seed: 9, catchX: 26, catchYardsToGoal: 98, grossYds: 63 } };
    const np = returnPlay(kick, base, [receiving, kicking]), spots = returnSpots(createPlay(np.config, np.setup), np.config)!;
    const sides = np.offense === 0 ? receiving : kicking;
    expect(np.onField[spots.returner]!.id).toBe(sides.slots.KR[0]!.id);
  });

  it('off, a return is manned as it was: no units, the scrimmage lineup', () => {
    const { config, setup } = setUp('kickoff', false);
    expect(kickUnitsOn(config)).toBe(false);
    expect(returnSpots(createPlay(config, setup), config)).toBeNull();
    expect(createPlay(config, setup).disks.filter((d) => d.side === 'defense').map((d) => d.role).sort()).toEqual(['CB', 'CB', ...Array<string>(8).fill('LB'), 'S']);
  });
});
