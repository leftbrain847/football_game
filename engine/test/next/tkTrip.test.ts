import { describe, expect, it } from 'vitest';
import { createPlay, fromJsonl, runPlay, step, tackled, toJsonl, type DeepPartial, type GameConfig, type PlayerInput, type PlayState, type ResolvedConfig, type Stone } from '../../src';
import { stumbleOf } from '../../src/sim/next/bc_stumble';
import { gripOrDown } from '../../src/sim/next/tk_grip';
import { divesAtHeels, tripChance } from '../../src/sim/next/tk_trip';
import { SETUP, fullConfig, play } from '../helpers';

// Ankle tackles (`next.tk.trip`, sim/next/tk_trip.ts); the stumble itself is lane BC's.
const TK = (tk: object = {}): DeepPartial<GameConfig> => ({ next: { tk: { enabled: true, ...tk } } });
const on = fullConfig(TK());
const REACH = on.yac.tackleStyle.dive.reachYds;

/** A back running upfield and a corner at `at` from him with `vel`; everyone else far behind. */
function chase(at: { x: number; y: number }, vel: { x: number; y: number }, carrierVy = 8): { s: PlayState; c: Stone; t: Stone } {
  const s0 = play(on, { ...SETUP, yardsToGoal: 60 });
  const c: Stone = { ...s0.disks.find((d) => d.role === 'RB')!, pos: { x: 26, y: 60 }, vel: { x: 0, y: carrierVy } };
  const t: Stone = { ...s0.disks.find((d) => d.role === 'CB')!, pos: { x: 26 + at.x, y: 60 + at.y }, vel };
  const disks = s0.disks.map((d, i): Stone => (d.id === c.id ? c : d.id === t.id ? t : { ...d, pos: { x: 3 + (i % 11) * 0.8, y: 5 + Math.floor(i / 11) }, vel: { x: 0, y: 0 } }));
  const s: PlayState = { ...s0, disks, phase: 'live', snapTimeMs: s0.timeMs, line: null, call: { type: 'run', runId: 'insideZone', dir: 1 }, events: [], ball: { status: 'held', carrierId: c.id }, yac: { kind: 'run', lane: null, carrierId: c.id, catchMs: 0, catchYards: 0, targetId: c.id, odds: null, bestY: 60, bestMs: 0 } };
  return { s, c, t };
}

describe('when he leaves his feet', () => {
  const dives = (at: { x: number; y: number }, vel: { x: number; y: number }, beyond = 0.3, cy = 8): boolean => { const x = chase(at, vel, cy); return divesAtHeels(x.t, x.c, beyond, REACH, on); };
  it('only a man losing the race, from beside or behind, just out of his arms\u2019 reach', () => {
    expect(dives({ x: 0, y: -2 }, { x: 0, y: 6.5 })).toBe(true);
    expect(dives({ x: 0, y: -2 }, { x: 0, y: 8.5 })).toBe(false); // catching him
    expect(dives({ x: 0, y: 2 }, { x: 0, y: -5 })).toBe(false); // in front
    expect(dives({ x: 0, y: -2 }, { x: 0, y: 6.5 }, 0)).toBe(false); // in reach: he wraps
    expect(dives({ x: 0, y: -2 }, { x: 0, y: 6.5 }, REACH + 0.01)).toBe(false); // too far
    expect(dives({ x: 0, y: -2 }, { x: 0, y: 1 }, 0.3, on.next.tk.trip.carrierYps - 1)).toBe(false); // the carrier isn't running
  });
  it('in a play: he dives, and short of the heels he costs the carrier nothing and is out of it', () => {
    const short = fullConfig({ ...TK({ trip: { landFactor: 0 } }), yac: { armTackle: { strength: 1 } } });
    const x = chase({ x: 0, y: -2.05 }, { x: 0, y: 6.6 });
    let s = x.s, dive = false;
    for (let i = 0; i < 6 && !dive; i++) {
      const before = s.disks.find((d) => d.id === x.c.id)!;
      s = step(s, [], short);
      dive = s.events.some((e) => e.type === 'dive' && e.defenderId === x.t.id && !e.made);
      expect(s.events.some((e) => e.type === 'brokenTackle')).toBe(false);
      expect(s.disks.find((d) => d.id === x.c.id)!.vel.y).toBeGreaterThanOrEqual(before.vel.y - 0.5);
    }
    expect(dive).toBe(true);
    expect(s.yac!.armSlow).toBeUndefined();
    expect(s.disks.find((d) => d.id === x.t.id)!.stunUntilMs).toBeGreaterThan(s.timeMs + 500);
  });
});

describe('what a dive that gets there does', () => {
  const land = (cfg: ResolvedConfig, rng: number, s0?: PlayState): PlayState => { const x = chase({ x: 0.2, y: -1.8 }, { x: 0, y: 6.5 }); return gripOrDown({ ...(s0 ?? x.s), rng }, x.c, x.t, cfg, 'dive', true, tackled, 0.5); };
  it('some trip him, the rest bring him down: about as often as the numbers say', () => {
    let up = 0;
    for (let i = 1; i <= 600; i++) {
      const s = land(on, Math.imul(i, 2654435761) >>> 0);
      if (s.phase === 'resolved') { expect(s.result!.reason === 'tackle' || s.result!.kind === 'fumbleLost').toBe(true); continue; }
      up++;
      expect(stumbleOf(s, s.yac!.carrierId)).not.toBeNull();
      expect(s.events.some((e) => e.type === 'dive' && !e.made)).toBe(true);
    }
    expect(up / 600).toBeCloseTo(tripChance(0.5, on), 1);
    expect(tripChance(1, on)).toBeGreaterThan(tripChance(0, on));
  });
  it('a man already stumbling goes down, to a dive or in a man\u2019s arms: nobody drags on one leg', () => {
    const sure = fullConfig(TK({ trip: { chance: 1 }, grip: { holdMs: 900, perEdgeMs: 0, spreadMs: 0 } }));
    const tripped = land(sure, 7);
    expect(tripped.phase).toBe('live');
    const again = { ...tripped, events: [] };
    expect(land(sure, 9, again).phase).toBe('resolved');
    const c = again.disks.find((d) => d.id === again.yac!.carrierId)!, lb = again.disks.find((d) => d.role === 'LB')!;
    expect(gripOrDown(again, c, lb, sure, 'wrap', true, tackled).phase).toBe('resolved');
  });
  it('tripped, he runs on off balance and gets his feet or goes down', () => {
    const sure = fullConfig(TK({ trip: { chance: 1 } }));
    let s = land(sure, 7);
    const seen: string[] = [];
    for (let i = 0; i < 60 && s.phase === 'live'; i++) {
      s = step(s, [], sure);
      for (const e of s.events) if (e.type === 'stumble') seen.push(e.phase);
    }
    expect(seen.some((p) => p === 'recover' || p === 'fall')).toBe(true);
  });
});

describe('whole snaps', () => {
  const snap = (cfg: ResolvedConfig, seed: number) =>
    runPlay({ config: cfg, setup: { ...SETUP, seed, yardsToGoal: 80 }, inputs: [...(seed % 2 ? [{ tick: 0, input: { type: 'setRun', runId: 'outsideZone', dir: 1 } as PlayerInput }] : []), { tick: 1, input: { type: 'snap' } }] });
  it('off, none of its numbers matter; on, dives happen and every snap replays bit for bit', () => {
    const off = fullConfig(), odd = fullConfig({ next: { tk: { enabled: false, trip: { closingYps: 99, chance: 1 } } } });
    for (let seed = 1; seed <= 16; seed++) expect(snap(odd, seed).log.ticks).toEqual(snap(off, seed).log.ticks);
    let dives = 0;
    for (let seed = 1; seed <= 80; seed++) {
      const r = snap(on, seed), log = fromJsonl(toJsonl(r.log));
      dives += r.log.ticks.flatMap((t) => t.events).filter((e) => e.type === 'dive').length;
      let s = createPlay(log.header.config, log.header.setup);
      for (const t of log.ticks) s = step(s, t.inputs, log.header.config);
      expect(s).toEqual(r.state);
    }
    expect(dives).toBeGreaterThan(2);
  });
});
