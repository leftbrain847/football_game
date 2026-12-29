/** The bar over a tired man (src/game/next/energy_bar.ts): who has one, how full it is, and where it goes. */
import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, resolveConfig, step, type PlayState, type ResolvedConfig } from '../../../engine/src';
import { barOpacity, ENERGY_BAR, energyAlong, EnergyMeter, NO_ENERGY, placeBars, sinceSnapS, tiredSlots } from '../../../src/game/next/energy_bar';
import { addWork, settle, staminaPool, type StaminaGame, type StaminaSnap, type WorkTally } from '../../../src/game/next/wx_stamina';
import { newGame, nextPlay } from '../../../src/game/session';
import { createPlay } from '../../../engine/src';

const S = DEFAULT_GAME_CONFIG.next.wx.stamina;
const layer = (tired: Record<string, number>, enabled = true) => ({ next: { wx: { enabled, stamina: { tired } } } });
const withTired = (tired: Record<string, number>, enabled = true): ResolvedConfig => resolveConfig(DEFAULT_GAME_CONFIG, layer(tired, enabled));

/** One of their snaps, run by the engine to its whistle with these men tired: every state. */
function played(tired: Record<string, number>): { states: PlayState[]; config: ResolvedConfig } {
  const np = nextPlay(newGame(5, DEFAULT_GAME_CONFIG), DEFAULT_GAME_CONFIG, null, null, [layer(tired)], true);
  const states = [createPlay(np.config, np.setup)];
  states.push(step(states[0]!, [{ type: 'snap' }], np.config));
  while (states[states.length - 1]!.phase !== 'resolved' && states.length < 1000) states.push(step(states[states.length - 1]!, [], np.config));
  return { states, config: np.config };
}

describe('who has a bar', () => {
  it('only a man under the level; nobody with stamina off, or in a config saved before it', () => {
    const level = 1 - ENERGY_BAR.showBelow;
    expect(tiredSlots(withTired({ o1: level + 0.01, d3: level, d4: 0.1 }))).toEqual(['o1']);
    expect(tiredSlots(withTired({ o1: 0.9 }, false))).toEqual([]);
    expect(tiredSlots({ next: {} } as unknown as ResolvedConfig)).toEqual([]);
    expect(tiredSlots(withTired({ o1: 0.4, d3: 0.7 }), { ...ENERGY_BAR, showBelow: 0.5 })).toEqual(['d3']);
  });
  it('the level is no higher than a snap can answer: its config lists only men past where tiredness costs', () => {
    expect(ENERGY_BAR.showBelow).toBeLessThanOrEqual(1 - S.effects.from);
  });
});

describe('how full it is', () => {
  const { states, config } = played({ o1: 0.4, d2: 0.6 });
  const end = states[states.length - 1]!;

  it('starts at what he lined up with, only falls, and ends where the whistle leaves him', () => {
    expect(end.phase).toBe('resolved');
    const along = energyAlong(states, config);
    expect(along[0]).toEqual({ o1: 0.6, d2: 0.4 });
    for (const id of ['o1', 'd2']) for (let i = 1; i < along.length; i++) expect(along[i]![id]!).toBeLessThanOrEqual(along[i - 1]![id]!);
    const last = along[along.length - 1]!;
    expect(last['o1']!).toBeLessThan(0.6);

    // The game's own count of the same snap, from the same energy.
    const tally: WorkTally = {}, pool = staminaPool();
    for (let i = 1; i < states.length; i++) addWork(tally, states[i - 1]!, states[i]!, config);
    pool.energy.set('0:o1', 0.6).set('1:d2', 0.4);
    settle(pool, tally, { offense: 0, onField: {}, config } as StaminaSnap, { seed: 5, series: { plays: 0 }, drives: [1, 0] } as unknown as StaminaGame);
    expect(last['o1']!).toBeCloseTo(pool.energy.get('0:o1')!, 10);
    expect(last['d2']!).toBeCloseTo(pool.energy.get('1:d2')!, 10);
  });
  it('a frame recorded twice at one tick costs nothing', () => {
    const twice = states.flatMap((s) => [s, { ...s }]);
    expect(energyAlong(twice, config).at(-1)).toEqual(energyAlong(states, config).at(-1));
  });
  it('is gone once he lines up rested', () => {
    const meter = new EnergyMeter();
    meter.begin(config);
    for (let i = 1; i < states.length; i++) meter.tick(states[i - 1]!, states[i]!, config);
    expect(Object.keys(meter.shown)).toEqual(['o1', 'd2']);
    meter.begin(withTired({ d2: 0.5 }));
    expect(meter.shown).toEqual({ d2: 0.5 });
    meter.begin(withTired({}));
    expect(meter.shown).toBe(NO_ENERGY);
  });
});

describe('where it goes', () => {
  const C = ENERGY_BAR;
  it('stays over his head with nothing in the way', () => {
    expect(placeBars([{ id: 'o1', x: 100, y: 200, energy: 0.6 }], [{ x: 300, y: 200, r: C.ballPx }])).toEqual([{ id: 'o1', x: 100, y: 200, energy: 0.6 }]);
  });
  it('never covers the ball, wherever the ball is', () => {
    for (let dx = -40; dx <= 40; dx += 2) for (let dy = -40; dy <= 40; dy += 2) {
      for (const b of placeBars([{ id: 'o1', x: 100, y: 200, energy: 0.6 }], [{ x: 100 + dx, y: 200 + dy, r: C.ballPx }])) {
        const clear = Math.abs(b.x - (100 + dx)) >= C.widthPx / 2 + C.ballPx || Math.abs(b.y - (200 + dy)) >= C.heightPx / 2 + C.ballPx;
        expect(clear, `${dx},${dy}`).toBe(true);
      }
    }
  });
  it('is left out under a control too big to step round', () => {
    expect(placeBars([{ id: 'o1', x: 100, y: 200, energy: 0.6 }], [{ x: 110, y: 190, r: 60 }])).toEqual([]);
  });
  it('never covers another bar; the most tired man keeps his place', () => {
    const line = Array.from({ length: 9 }, (_, i) => ({ id: `o${i}`, x: 100 + i * 9, y: 200, energy: 0.7 - i * 0.05 }));
    const out = placeBars(line, []);
    expect(out[0]).toEqual(line[8]);
    expect(out.length).toBeGreaterThan(3);
    for (const [i, a] of out.entries()) for (const b of out.slice(i + 1)) expect(Math.abs(a.x - b.x) >= C.widthPx || Math.abs(a.y - b.y) >= C.heightPx).toBe(true);
  });
});

describe('how solid the bars are', () => {
  it('solid while the men line up, then faded see-through after the snap and never back', () => {
    const { states } = played({ o1: 0.6 });
    const at = states.map((s) => barOpacity(sinceSnapS(s)));
    expect(at[0]).toBe(ENERGY_BAR.opacity);
    for (let i = 1; i < at.length; i++) expect(at[i]!).toBeLessThanOrEqual(at[i - 1]!);
    expect(at[at.length - 1]).toBeCloseTo(ENERGY_BAR.liveOpacity, 9);
    expect(barOpacity(ENERGY_BAR.fadeS / 2)).toBeCloseTo((ENERGY_BAR.opacity + ENERGY_BAR.liveOpacity) / 2, 9);
    expect(ENERGY_BAR.liveOpacity).toBeGreaterThan(0);
  });
});
