import { describe, expect, it } from 'vitest';
import { adSpotCall, adSpotLayer, adSpotOf, assignCoverage, COVERAGE_TYPES, createPlay, DEFAULT_GAME_CONFIG, defenseLayer, resolveConfig, runPlay, snapshot, type PlaySetup } from '../../src';
import { AD_SPOTS } from '../../src/config/next/ad_spot';

const base = DEFAULT_GAME_CONFIG, C = base.next.ad.spot, late = base.clock.ai.lateSeconds, none = { secondsLeft: null, lead: 0 };
const s = (down: number, distance: number, yardsToGoal: number, seed = 1): PlaySetup => ({ seed, down, distance, yardsToGoal });
const own = { packageId: 'nickel', coverage: 'zone' as const, blitzers: 0 };

describe('smarter defense: the spot', () => {
  it('names the spot from the scoreboard alone', () => {
    expect(adSpotOf(s(1, 10, 60), none, C, late)).toBeNull();
    expect(adSpotOf(s(1, 2, 2), none, C, late)).toBe('goal');
    expect(adSpotOf(s(3, 9, 60), none, C, late)).toBe('sticks');
    expect(adSpotOf(s(2, 9, 60), none, C, late)).toBeNull();
    expect(adSpotOf(s(1, 10, 60), { secondsLeft: 50, lead: -7 }, C, late)).toBe('prevent');
    expect(adSpotOf(s(1, 10, 15), { secondsLeft: 50, lead: -7 }, C, late)).toBeNull();
    expect(adSpotOf(s(1, 10, 60), { secondsLeft: 200, lead: 3 }, C, late)).toBe('killClock');
    // Third and long with a lead is still third and long; a field goal ties it and he's in range; fourth and one.
    expect(adSpotOf(s(3, 20, 60), { secondsLeft: 200, lead: 3 }, C, late)).toBe('sticks');
    expect(adSpotOf(s(1, 10, 30), { secondsLeft: 50, lead: -3 }, C, late)).toBeNull();
    expect(adSpotOf(s(1, 10, 30), { secondsLeft: 50, lead: -4 }, C, late)).toBe('prevent');
    expect(adSpotOf(s(4, 1, 60), { secondsLeft: 50, lead: -7 }, C, late)).toBeNull();
    // Short quarters: late comes later.
    expect(adSpotOf(s(1, 10, 60), { secondsLeft: 200, lead: 3 }, C, 80)).toBeNull();
    // A try: only its goal line.
    expect(adSpotOf(s(4, 10, 10), { secondsLeft: 50, lead: 6, try: true }, C, late)).toBeNull();
    expect(adSpotOf(s(4, 2, 2), { secondsLeft: 50, lead: 6, try: true }, C, late)).toBe('goal');
    expect(adSpotOf(s(3, 9, 60), none, { ...C, enabled: false }, late)).toBeNull();
  });

  it('plays it some of the time, seeded, in the coordinator\'s package, from its own list', () => {
    for (const [setup, board, spot] of [[s(1, 2, 2), none, 'goal'], [s(3, 9, 60), none, 'sticks'], [s(1, 10, 60), { secondsLeft: 50, lead: -7 }, 'prevent'], [s(1, 10, 60), { secondsLeft: 50, lead: 7 }, 'killClock']] as const) {
      let n = 0;
      for (let seed = 1; seed <= 400; seed++) {
        const got = adSpotCall(setup, board, base, C, own, seed);
        expect(adSpotCall(setup, board, base, C, own, seed)).toEqual(got);
        if (!got) continue;
        n++;
        expect(got.spot).toBe(spot);
        expect(got.call.packageId).toBe('nickel');
        expect(C.rules[spot].calls[got.call.coverage] ?? 0).toBeGreaterThan(0);
      }
      expect(n / 400).toBeGreaterThan(C.rules[spot].chance - 0.1);
      expect(n / 400).toBeLessThan(C.rules[spot].chance + 0.1);
    }
  });

  it('keeps as many deep as the call has, in plain JSON, and the snap replays', () => {
    for (const spot of AD_SPOTS) for (const coverage of COVERAGE_TYPES.filter((c) => (C.rules[spot].calls[c] ?? 0) > 0)) for (const packageId of ['base43', 'nickel', 'dime']) for (const distance of [8, 15]) {
      const setup = s(3, distance, spot === 'goal' ? 2 : 50), cfg = resolveConfig(base, defenseLayer({ packageId, coverage, blitzers: 0 }), { next: { ad: { enabled: true } } });
      const layer = adSpotLayer(spot, cfg, setup), after = resolveConfig(base, defenseLayer({ packageId, coverage, blitzers: 0 }), { next: { ad: { enabled: true } } }, layer ? (JSON.parse(JSON.stringify(layer)) as typeof layer) : {});
      const deep = (c: typeof cfg) => { const p = createPlay(c, setup); return Object.values(assignCoverage(p, snapshot(p), c)).filter((a) => a.type === 'zone' && a.deep).length; };
      if (spot === 'sticks') expect(after.defense.zone.underneathDepthYds, coverage).toBe(Math.min(C.sticks.maxDepthYds, distance - C.sticks.shortYds));
      expect(deep(after), `${spot} ${coverage} ${packageId} ${distance}`).toBe(deep(cfg));
      if (distance !== 8) continue;
      const run = () => runPlay({ config: after, setup, inputs: [{ tick: 0, input: { type: 'callPlay', playId: 'mesh' } }, { tick: 1, input: { type: 'snap' } }], log: false }).state;
      expect(run()).toEqual(run());
    }
  });
});
