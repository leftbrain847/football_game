/** Weather (lane WX, `next.wx.weather`): off is today's play bit for bit; on, a sky does what it says and replays. */
import { describe, expect, it } from 'vitest';
import { createPlay, tackled, DEFAULT_GAME_CONFIG, defenseLayer, callDefense, deepMerge, diskParams, resolveConfig, runPlay, type DeepPartial, type GameConfig, type LayeredConfig, type PlaySetup, type ResolvedConfig, type SimEvent } from '../src';
import { DEFAULT_NEXT_WEATHER, SKIES } from '../src/config/next/wx_weather';
import { CLEAR_SKY, gameSky, weatherLayer, wetBallFactor, type GameSky } from '../src/sim/next/wx_weather';

type Layer = DeepPartial<LayeredConfig>;
const D = DEFAULT_GAME_CONFIG;
const ON: Layer = { next: { wx: { enabled: true } } };
const PLAYS = ['slants', 'fourVerticals', 'mesh', 'paBoot', 'insideZone', 'smash'];
const SNAPS = Array.from({ length: 24 }, (_, i) => ({ playId: PLAYS[i % PLAYS.length]!, setup: { seed: 7100 + i * 31, down: 1 + (i % 3), distance: 10, yardsToGoal: 25 + i * 2 } as PlaySetup }));
const cfg = (setup: PlaySetup, layers: Layer[]): ResolvedConfig => resolveConfig(D, defenseLayer(callDefense(setup, D, setup.seed)), ...layers);
const snap = (c: ResolvedConfig, s: (typeof SNAPS)[number]) => {
  const events: SimEvent[] = [];
  const r = runPlay({ config: c, setup: s.setup, inputs: [{ tick: 0, input: { type: 'callPlay', playId: s.playId } }, { tick: 1, input: { type: 'snap' } }], inputsAt: (st) => { events.push(...st.events); return []; }, log: false });
  return { state: r.state, events };
};
const RAIN: GameSky = { sky: 'rain', strength: 1, towardDeg: 90 };
const wr = { id: 'o1', role: 'WR' as const, side: 'offense' as const };

describe('off means off', () => {
  // Stormy settings with the slot off, with weather's own switch off, and a clear sky with everything on.
  const stormy: Layer = { next: { wx: { weather: { sky: 'snow', strength: 1 } } } };
  const cases: [string, Layer[]][] = [
    ['the slot off', [stormy]],
    ['weather off inside the slot', [ON, stormy, { next: { wx: { weather: { on: false } } } }]],
    ['a clear sky', [ON, weatherLayer(CLEAR_SKY, 0, D)]],
  ];
  it.each(cases)('%s plays bit for bit as before', (_, layers) => {
    for (const s of SNAPS) expect(snap(cfg(s.setup, layers), s)).toEqual(snap(cfg(s.setup, []), s));
  });
  it('a config saved before the slot existed plays', () => {
    const old = { ...resolveConfig(D), next: undefined } as unknown as ResolvedConfig;
    expect(wetBallFactor(old)).toBe(1);
    expect(diskParams(old, wr)).toEqual(diskParams(resolveConfig(D), wr));
  });
});

describe('the sky of a game', () => {
  it('is the same for a seed, clear in most games, and never weaker than the least', () => {
    const seen: Record<string, number> = {}, n = 4000;
    for (let seed = 0; seed < n; seed++) {
      const g = gameSky(seed, DEFAULT_NEXT_WEATHER);
      expect(gameSky(seed, DEFAULT_NEXT_WEATHER)).toEqual(g);
      seen[g.sky] = (seen[g.sky] ?? 0) + 1;
      if (g.sky !== 'clear') {
        expect(g.strength).toBeGreaterThanOrEqual(DEFAULT_NEXT_WEATHER.minStrength);
        expect(g.strength).toBeLessThanOrEqual(1);
      }
    }
    const total = SKIES.reduce((t, s) => t + DEFAULT_NEXT_WEATHER.odds[s], 0);
    for (const s of SKIES) expect(seen[s]! / n).toBeCloseTo(DEFAULT_NEXT_WEATHER.odds[s] / total, 1);
    expect(seen['clear']! / n).toBeGreaterThan(0.5);
  });
});

describe('on', () => {
  const at = (g: GameSky) => resolveConfig(D, ON, weatherLayer(g, 0, D));
  it('rain and snow slow every man on both sides, and loosen hands; wind and heat leave footing alone', () => {
    const dry = resolveConfig(D);
    for (const who of [wr, { id: 'd3', role: 'CB' as const, side: 'defense' as const }]) {
      const p = diskParams(dry, who);
      for (const sky of ['rain', 'snow'] as const) {
        const w = diskParams(at({ ...RAIN, sky }), who);
        expect(w.accel).toBeLessThan(p.accel);
        expect(w.turnRate).toBeLessThan(p.turnRate);
        expect(w.maxSpeed).toBeLessThan(p.maxSpeed);
        expect(w.contestAttribute).toBeLessThan(p.contestAttribute);
      }
      const windy = diskParams(at({ ...RAIN, sky: 'wind' }), who), hot = diskParams(at({ ...RAIN, sky: 'heat' }), who);
      expect(windy).toEqual(p);
      expect({ ...hot, contestAttribute: 0 }).toEqual({ ...p, contestAttribute: 0 });
    }
    expect(wetBallFactor(at(RAIN))).toBeCloseTo(1 + DEFAULT_NEXT_WEATHER.effects.rain.fumble);
    expect(wetBallFactor(at({ ...RAIN, sky: 'wind' }))).toBe(1);
  });
  it('a wet ball comes loose more often on the same tackles', () => {
    const loose = (g: GameSky): number => {
      const c = resolveConfig(D, ON, weatherLayer(g, 0, D), { yac: { fumbles: { chancePerTackle: 0.3 } } });
      const s = createPlay(c, SNAPS[0]!.setup), carrier = s.disks.find((d) => d.id === 'o1')!, by = s.disks.find((d) => d.side === 'defense')!;
      let n = 0;
      for (let rng = 0; rng < 400; rng++) if (tackled({ ...s, rng }, carrier, by, c).events.some((e) => e.type === 'fumble')) n++;
      return n;
    };
    expect(loose(RAIN)).toBeGreaterThan(loose(CLEAR_SKY) * 1.3);
  });
  it('the wind turns round with the ball, and a league that sets its own wind or flight keeps it', () => {
    const g: GameSky = { sky: 'wind', strength: 1, towardDeg: 300 };
    expect(weatherLayer(g, 0, D).qb?.wind?.towardDeg).toBe(300);
    expect(weatherLayer(g, 1, D).qb?.wind?.towardDeg).toBe(120);
    const own = deepMerge<GameConfig>(D, { qb: { wind: { speedYdsPerS: 2, towardDeg: 0, gustShare: 0, pushShare: 0.5 }, flight: { gravityYdsPerS2: 5, air: 1, spiral: 1 } } } as DeepPartial<GameConfig>);
    expect(weatherLayer(RAIN, 0, own).qb).toBeUndefined();
    expect(weatherLayer(RAIN, 0, own).next).toBeDefined();
  });
  it('changes plays, and a snap replays bit for bit from its logged layers', () => {
    let changed = 0;
    for (const s of SNAPS) {
      const layers = [ON, weatherLayer({ ...RAIN, sky: 'snow' }, 0, D)];
      const a = snap(cfg(s.setup, layers), s), b = snap(cfg(s.setup, JSON.parse(JSON.stringify(layers)) as Layer[]), s);
      expect(b).toEqual(a);
      if (a.state.result!.yards !== snap(cfg(s.setup, []), s).state.result!.yards) changed++;
    }
    expect(changed).toBeGreaterThan(SNAPS.length / 2);
  });
});
