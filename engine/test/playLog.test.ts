import { describe, expect, it } from 'vitest';
import { fromJsonl, inputsFromLog, runPlay, toJsonl, type ScheduledInput } from '../src';
import { SETUP, config } from './helpers';

const SCRIPT: ScheduledInput[] = [
  { tick: 0, input: { type: 'setRoute', diskId: 'o1', routeId: 'post' } },
  { tick: 0, input: { type: 'setRoute', diskId: 'o2', routeId: 'out' } },
  { tick: 1, input: { type: 'setRoute', diskId: 'o3', routeId: 'hitch' } },
  { tick: 1, input: { type: 'setRoute', diskId: 'o4', routeId: 'wheel' } },
  { tick: 2, input: { type: 'setMotion', diskId: 'o2', motionId: 'jet' } },
  { tick: 3, input: { type: 'setQbSlide', slideId: 'slideLeft' } },
  { tick: 14, input: { type: 'snap' } },
];

describe('headless play + PlayLog', () => {
  const cfg = config();

  it('runs one play end to end: presnap → live → resolved', () => {
    const { state, log } = runPlay({ config: cfg, setup: SETUP, inputs: SCRIPT });
    expect(state.phase).toBe('resolved');
    expect(state.result?.outcome).toBe('incomplete');
    const phases = log.ticks.map((t) => t.phase);
    expect(phases.indexOf('live')).toBe(14);
    expect(phases.at(-1)).toBe('resolved');
    // 15 pre-snap ticks (the last one snaps), then live ticks at elapsed 0 … pocketTimerMs inclusive.
    expect(log.ticks).toHaveLength(15 + cfg.sim.pocketTimerMs / cfg.sim.tickMs + 1);
    expect(log.ticks[0]?.disks).toHaveLength(cfg.formation.offenseCount + cfg.formation.defenseCount);
  });

  it('is deterministic: same seed and inputs give identical logs', () => {
    const a = runPlay({ config: cfg, setup: SETUP, inputs: SCRIPT });
    const b = runPlay({ config: cfg, setup: SETUP, inputs: SCRIPT });
    expect(a.log).toEqual(b.log);
    expect(toJsonl(a.log)).toBe(toJsonl(b.log));
  });

  it('hike timing changes the play (motion momentum is the skill)', () => {
    const late = SCRIPT.map((s) => (s.input.type === 'snap' ? { ...s, tick: 20 } : s));
    const a = runPlay({ config: cfg, setup: SETUP, inputs: SCRIPT });
    const b = runPlay({ config: cfg, setup: SETUP, inputs: late });
    const pos = (r: typeof a) => r.log.ticks.at(-1)?.disks.find((d) => d.id === 'o2');
    expect(pos(a)).not.toEqual(pos(b));
  });

  it('round-trips through JSONL', () => {
    const { log } = runPlay({ config: cfg, setup: SETUP, inputs: SCRIPT });
    const text = toJsonl(log);
    expect(text.trim().split('\n')).toHaveLength(log.ticks.length + 1);
    expect(fromJsonl(text)).toEqual(log);
  });

  it('replays from the recorded inputs', () => {
    const { log } = runPlay({ config: cfg, setup: SETUP, inputs: SCRIPT });
    const loaded = fromJsonl(toJsonl(log));
    const replay = runPlay({ config: loaded.header.config, setup: loaded.header.setup, inputs: inputsFromLog(loaded) });
    expect(replay.log).toEqual(log);
  });

  it('rejects JSONL without a header', () => {
    expect(() => fromJsonl('{"type":"tick"}\n')).toThrow(/header/);
  });
});
