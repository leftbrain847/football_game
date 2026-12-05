/**
 * Pace (J, 2026-12-05; src/game/pace.ts, engine `moves.pace`): the two-speed stick's zones and buzz, the engine's
 * `pace` input and auto patience, both only for a carrier a person drives, and never in any move's odds.
 */
import { describe, expect, it, vi } from 'vitest';
import { createPlay, type DeepPartial, type GameConfig, DEFAULT_GAME_CONFIG, deepMerge, resolveConfig, step, type PlayState, type ResolvedConfig, type Stone } from '../../engine/src';
import { autoPatient, paceFactor } from '../../engine/src/sim/moves';
import { DEFAULT_PACE_CHOICE, DEFAULT_STICK_PACE, autoPaceLayer, crossedRing, paceStep, paceZone, zoneShare, type PaceZone } from '../../src/game/pace';
import { DEFAULT_CONTROLS } from '../../src/game/controls';
import { DEFAULT_STICK_LOOK } from '../../src/game/flick_pad';
import { controlsHelp } from '../../src/game/help';
import { LogWriter, inputOf, packWarehouse, unpackWarehouse } from '../../src/league';
import { parsePace } from '../../src/client/pace';

const human = resolveConfig(deepMerge(DEFAULT_GAME_CONFIG, { yac: { carrier: { control: 'player' } } }));
const humanAuto = resolveConfig(deepMerge(DEFAULT_GAME_CONFIG, { yac: { carrier: { control: 'player' } }, moves: { pace: { auto: { enabled: true } } } }));
const auto = resolveConfig(DEFAULT_GAME_CONFIG);
const autoAuto = resolveConfig(deepMerge(DEFAULT_GAME_CONFIG, autoPaceLayer(true) as DeepPartial<GameConfig>));
const dial = DEFAULT_CONTROLS.touch.dial;

/**
 * A handed-off run: the carrier `pastLos` yards past the line at 7 yd/s; `tacklerGap` puts one free defender that far
 * straight ahead (closing at 5 yd/s); `blocker` puts one of his own, engaged with another defender, 2 yd ahead.
 */
function carry(cfg: ResolvedConfig, pastLos: number, tacklerGap: number, blocker = false): PlayState {
  let s = step(createPlay(cfg, { seed: 5, down: 1, distance: 10, yardsToGoal: 70 }), [{ type: 'setRun', runId: 'insideZone', dir: 1 }, { type: 'snap' }], cfg);
  for (let i = 0; i < 80 && !s.yac; i++) s = step(s, [], cfg);
  const c = s.disks.find((d) => d.id === s.yac?.carrierId)!;
  const at = { x: 26, y: s.losY + pastLos };
  const far = 1e6;
  const disks = s.disks.map((d): Stone => {
    if (d.id === c.id) return { ...d, pos: at, vel: { x: 0, y: 7 } };
    if (d.id === 'd8') return { ...d, pos: { x: at.x, y: at.y + tacklerGap }, vel: { x: 0, y: -5 }, block: null, stunUntilMs: null };
    if (blocker && d.id === 'o1') return { ...d, pos: { x: at.x + 0.5, y: at.y + 2 }, vel: { x: 0, y: 0 }, path: null, block: { withId: 'd1', untilMs: far } };
    if (blocker && d.id === 'd1') return { ...d, pos: { x: at.x + 0.5, y: at.y + 2.9 }, vel: { x: 0, y: 0 }, block: { withId: 'o1', untilMs: far } };
    return { ...d, pos: { x: d.side === 'defense' ? 2 : 50, y: at.y - 15 }, vel: { x: 0, y: 0 }, path: null, block: null };
  });
  return { ...s, disks, line: null };
}
const carrierOf = (s: PlayState) => s.disks.find((d) => d.id === s.yac?.carrierId)!;
const run = (cfg: ResolvedConfig, s0: PlayState, first: Parameters<typeof step>[1], ticks = 12) => {
  let s = step(s0, first, cfg);
  for (let k = 0; k < ticks && s.phase === 'live'; k++) s = step(s, [], cfg);
  return s;
};

describe('the two-speed stick', () => {
  const inner = dial.radiusPx * DEFAULT_STICK_PACE.innerShare;
  it('zones: off the dial and the dead zone free, the inner ring (its edge included) jog, past it sprint', () => {
    expect(paceZone(null, dial)).toBe('free');
    expect(paceZone(dial.deadZonePx, dial)).toBe('free');
    expect(paceZone(dial.deadZonePx + 0.01, dial)).toBe('jog');
    expect(paceZone(inner, dial)).toBe('jog');
    expect(paceZone(inner + 0.01, dial)).toBe('sprint');
    expect(paceZone(dial.radiusPx * 3, dial)).toBe('sprint');
    expect(zoneShare('jog')).toBe(DEFAULT_STICK_PACE.jogShare);
    expect(zoneShare('sprint')).toBe(1);
    expect(zoneShare('free')).toBe(1);
  });

  it('the inner ring is roomy: about 0.7 of the dial (~31 px at 44), well wider than the knob, the sprint zone past it', () => {
    expect(DEFAULT_STICK_PACE.innerShare).toBe(0.7);
    const r = dial.radiusPx;
    const ring = r * DEFAULT_STICK_PACE.innerShare;
    expect(ring).toBeCloseTo(30.8, 1);
    // Room to move the knob inside it, and room past it (to the knob's full reach) to sprint.
    expect(ring - DEFAULT_STICK_LOOK.knobR).toBeGreaterThanOrEqual(12);
    expect(r - ring).toBeGreaterThanOrEqual(12);
    // The old boundary (0.55, ~24 px) is a jog now; just past the new one, a sprint.
    expect(paceZone(r * 0.55 + 1, dial)).toBe('jog');
    expect(paceZone(ring + 1, dial)).toBe('sprint');
  });

  it('buzzes once per crossing of the ring, and sends a pace only when the share changes', () => {
    const vibrate = vi.fn();
    const path: PaceZone[] = ['free', 'jog', 'jog', 'sprint', 'sprint', 'jog', 'free', 'sprint', 'free'];
    let zone: PaceZone = 'free', sent = 1;
    const sends: number[] = [];
    for (const z of path.slice(1)) {
      const r = paceStep(zone, z, sent, vibrate);
      zone = r.zone;
      if (r.send !== null) { sent = r.send; sends.push(r.send); }
    }
    // jog→sprint and sprint→jog; landing in or lifting off the dead zone is no crossing.
    expect(vibrate).toHaveBeenCalledTimes(2);
    expect(vibrate).toHaveBeenCalledWith(DEFAULT_STICK_PACE.vibrateMs);
    expect(sends).toEqual([DEFAULT_STICK_PACE.jogShare, 1, DEFAULT_STICK_PACE.jogShare, 1]);
    expect(crossedRing('free', 'sprint')).toBe(false);
    // No vibration on the device: no harm.
    expect(() => paceStep('jog', 'sprint', 0.6, null)).not.toThrow();
  });

  it('off by default; the Controls sheet names it only when it is on', () => {
    expect(DEFAULT_PACE_CHOICE).toEqual({ stick: false, auto: false });
    expect(parsePace(null)).toEqual(DEFAULT_PACE_CHOICE);
    expect(parsePace('{"stick":true}')).toEqual({ stick: true, auto: false });
    expect(parsePace('nonsense')).toEqual(DEFAULT_PACE_CHOICE);
    const rows = (on: boolean) => controlsHelp('touch', undefined, undefined, undefined, { twoSpeed: on }).flatMap((s) => s.rows.map((r) => r.action));
    expect(rows(false)).not.toContain('Two-speed stick');
    expect(rows(true)).toContain('Two-speed stick');
  });
});

describe('the engine pace input', () => {
  it('slows a person’s carrier to its share; full again at 1; an engine-run carrier ignores it', () => {
    const free = run(human, carry(human, -1, 30), []);
    const jog = run(human, carry(human, -1, 30), [{ type: 'pace', share: 0.6 }]);
    expect(jog.pace).toBe(0.6);
    const gained = (s: PlayState) => carrierOf(s).pos.y - (s.losY - 1);
    expect(gained(jog)).toBeLessThan(gained(free) * 0.85);
    expect(step(jog, [{ type: 'pace', share: 1 }], human).pace).toBeUndefined();
    const a = run(auto, carry(auto, -1, 30), []);
    const b = run(auto, carry(auto, -1, 30), [{ type: 'pace', share: 0.6 }]);
    expect(carrierOf(b).pos).toEqual(carrierOf(a).pos);
  });

  it('a move made at either pace has the same odds: same event, roll and outcome', () => {
    const s = carry(human, -1, 3.2);
    for (const move of ['truck', 'juke', 'stiffArm', 'spin', 'hurdle'] as const) {
      const a = step({ ...s, pace: 0.6 }, [{ type: 'move', move, dir: -1 }], human);
      const b = step(s, [{ type: 'move', move, dir: -1 }], human);
      expect(a.events.find((e) => e.type === 'move'), move).toEqual(b.events.find((e) => e.type === 'move'));
      expect(a.rng, move).toEqual(b.rng);
      expect(a.moves?.active?.outcome, move).toBe(b.moves?.active?.outcome);
      // While the move runs he isn't held to his pace.
      expect(carrierOf(a).vel, move).toEqual(carrierOf(b).vel);
    }
  });

  it('is a fact_input row that reads back as the same input', () => {
    const w = new LogWriter();
    w.input(0, 7, { type: 'pace', share: 0.6 });
    w.input(0, 9, { type: 'pace', share: 1 });
    const wh = unpackWarehouse(packWarehouse(w.wh));
    expect(wh.inputs.map((r) => inputOf(wh, r))).toEqual([{ tick: 7, input: { type: 'pace', share: 0.6 } }, { tick: 9, input: { type: 'pace', share: 1 } }]);
  });
});

describe('auto patience', () => {
  it('off by default: nothing changes', () => {
    expect(DEFAULT_GAME_CONFIG.moves.pace.auto.enabled).toBe(false);
    expect(autoPaceLayer(false)).toEqual({});
    const s = carry(human, -1, 4, true);
    expect(autoPatient(s, human)).toBe(false);
    expect(paceFactor(s, carrierOf(s), human)).toBe(1);
  });

  it('slows behind an engaged blocker with the lane shut, not in the open', () => {
    const shut = carry(humanAuto, -1, 4, true);
    expect(autoPatient(shut, humanAuto)).toBe(true);
    expect(paceFactor(shut, carrierOf(shut), humanAuto)).toBe(humanAuto.moves.pace.auto.share);
    // No blocker in front: full speed. A blocker but nobody shutting the lane: full speed.
    const open = carry(humanAuto, -1, 4, false);
    expect(autoPatient(open, humanAuto)).toBe(false);
    const clear = carry(humanAuto, -1, 30, true);
    expect(autoPatient(clear, humanAuto)).toBe(false);
    expect(paceFactor(clear, carrierOf(clear), humanAuto)).toBe(1);
    // He really runs slower on the first tick behind the block.
    const a = step(shut, [], humanAuto), b = step(carry(human, -1, 4, true), [], human);
    expect(carrierOf(a).pos.y - shut.losY).toBeLessThan(carrierOf(b).pos.y - shut.losY);
  });

  it('with the stick too, the slower applies; an engine-run carrier always runs full', () => {
    const shut = carry(humanAuto, -1, 4, true);
    expect(paceFactor({ ...shut, pace: 0.4 }, carrierOf(shut), humanAuto)).toBe(0.4);
    expect(paceFactor({ ...shut, pace: 0.9 }, carrierOf(shut), humanAuto)).toBe(humanAuto.moves.pace.auto.share);
    const ai = carry(autoAuto, -1, 4, true);
    expect(paceFactor(ai, carrierOf(ai), autoAuto)).toBe(1);
  });
});
