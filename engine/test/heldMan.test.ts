/**
 * The man who held a move has him (`moves.heldMan`, sim/moves.ts, sim/yac.ts; docs/decisions/move_contact_physics.md).
 * Mechanism only, no counts: off, nothing is recorded and nothing changes; on, the man a held move was made on goes
 * with a juke's hop and his tackle holds while the carrier is exposed (no miss, no glancing hit, no hold to tear out
 * of), and nobody else's tackle is touched.
 */
import { describe, expect, it } from 'vitest';
import {
  createPlay, DEFAULT_GAME_CONFIG, deepMerge, evMeasured, heldManHas, resolveConfig, step, threatOf, timingShare,
  type DeepPartial, type GameConfig, type MoveKind, type PlayState, type Ratings, type ResolvedConfig, type SimEvent, type Stone,
} from '../src';

const PERSON: DeepPartial<GameConfig> = { yac: { carrier: { control: 'player' } } };
const configOf = (on: boolean, layer: DeepPartial<GameConfig> = {}): ResolvedConfig =>
  resolveConfig(deepMerge(deepMerge(deepMerge(DEFAULT_GAME_CONFIG, PERSON), { moves: { heldMan: { enabled: on } } }), layer));

/** A handed-off run at speed, one sure tackler (he reads everything) `dy` yards ahead and closing, everyone else far away. */
function oneOnOne(cfg: ResolvedConfig, seed: number, dy = 5): PlayState {
  let s = step(createPlay(cfg, { seed, down: 1, distance: 10, yardsToGoal: 70 }), [{ type: 'setRun', runId: 'insideZone', dir: 1 }, { type: 'snap' }], cfg);
  for (let i = 0; i < 80 && !s.yac; i++) s = step(s, [], cfg);
  const c = s.disks.find((d) => d.id === s.yac?.carrierId)!;
  const at = { x: 26, y: c.pos.y };
  const disks = s.disks.map((d): Stone =>
    d.id === c.id
      ? { ...d, pos: at, vel: { x: 0, y: 7 } }
      : d.id === 'd8'
        ? { ...d, role: 'LB', pos: { x: at.x, y: at.y + dy }, vel: { x: 0, y: -5 }, block: null, stunUntilMs: null, ratings: { ...d.ratings, tackling: 99, awareness: 99 } as Ratings }
        : { ...d, pos: { x: d.side === 'defense' ? 2 : 50, y: at.y - 15 }, vel: { x: 0, y: 0 }, path: null, block: null },
  );
  return { ...s, disks, line: null, moves: undefined, aiMove: undefined };
}

/** Run on until the man is inside the move's window, send it, and play the carry out. */
function carry(cfg: ResolvedConfig, seed: number, move: MoveKind) {
  let s = oneOnOne(cfg, seed);
  const events: SimEvent[] = [];
  const frames: PlayState[] = [];
  let sent = false;
  for (let k = 0; k < 400 && s.phase !== 'resolved'; k++) {
    const t = threatOf(s, cfg);
    const go = !sent && !!t && timingShare(t.contactMs, cfg.moves.moves[move].window!) >= 1;
    s = step(s, go ? [{ type: 'move', move, ...(move === 'juke' ? { dir: 1 as const } : {}) }] : [], cfg);
    if (go) sent = true;
    events.push(...s.events);
    frames.push(s);
  }
  const first = events.find((e) => e.type === 'move' && e.move === move);
  return { s, events, frames, outcome: first?.type === 'move' ? first.outcome : null, him: first?.type === 'move' ? first.defenderId : null };
}

const SEEDS = Array.from({ length: 40 }, (_, i) => i + 1);
const MOVES: MoveKind[] = ['juke', 'spin', 'stiffArm', 'truck', 'hurdle'];

describe('the man who held a move has him', () => {
  it('ships off; off, nothing is written down about who held him', () => {
    expect(DEFAULT_GAME_CONFIG.moves.heldMan.enabled).toBe(false);
    const off = configOf(false);
    let held = 0;
    for (const seed of SEEDS.slice(0, 12)) {
      const r = carry(off, seed, 'juke');
      if (r.outcome !== 'held') continue;
      held++;
      for (const f of r.frames) expect(f.moves?.exposed?.byId).toBeUndefined();
    }
    expect(held).toBeGreaterThan(0);
  });

  it('on: the move\'s roll is the same roll, and the held move names its man', () => {
    const off = configOf(false), on = configOf(true);
    for (const move of MOVES) for (const seed of SEEDS.slice(0, 12)) {
      const a = carry(off, seed, move), b = carry(on, seed, move);
      expect(b.outcome).toBe(a.outcome);
      expect(b.him).toBe(a.him);
      if (b.outcome !== 'held') continue;
      const f = b.frames.find((x) => x.moves?.exposed)!;
      expect(f.moves!.exposed!.byId).toBe(b.him);
      expect(heldManHas(f, f.moves!.carrierId, b.him!, on)).toBe(true);
      // Nobody else has him, and with the switch off nobody does.
      for (const d of f.disks) if (d.side === 'defense' && d.id !== b.him) expect(heldManHas(f, f.moves!.carrierId, d.id, on)).toBe(false);
      expect(heldManHas(f, f.moves!.carrierId, b.him!, off)).toBe(false);
    }
  });

  it('on: while the carrier is exposed, the man who held him never misses, never only clips him and never has a hold torn out of; he makes the tackle', () => {
    // Glancing hits, drags and big hits all on, and a glancing hit made certain for anybody else: he still holds.
    const next: DeepPartial<GameConfig> = { next: { bc: { enabled: true, stumble: { glance: 1, glanceFromReach: 0 } }, tk: { enabled: true } } };
    const on = configOf(true, next), off = configOf(false, next);
    let held = 0, byHimOn = 0, byHimOff = 0, slippedOff = 0;
    for (const move of MOVES) for (const seed of SEEDS) {
      const r = carry(on, seed, move);
      if (r.outcome !== 'held') continue;
      held++;
      const until = r.frames.find((x) => x.moves?.exposed)!.moves!.exposed!.untilMs;
      for (const e of r.events) {
        if (e.timeMs >= until) continue;
        if (e.type === 'brokenTackle') expect(e.defenderId).not.toBe(r.him);
        if (e.type === 'wrap') expect(e.tacklerId).not.toBe(r.him);
        if (e.type === 'stumble') expect(e.defenderId).not.toBe(r.him);
      }
      if (r.events.some((e) => e.type === 'tackle' && e.tacklerId === r.him && e.timeMs < until)) byHimOn++;
      const o = carry(off, seed, move);
      if (o.events.some((e) => e.type === 'tackle' && e.tacklerId === o.him && e.timeMs < until)) byHimOff++;
      if (o.events.some((e) => (e.type === 'brokenTackle' && e.defenderId === o.him) || (e.type === 'wrap' && e.tacklerId === o.him))) slippedOff++;
    }
    expect(held).toBeGreaterThan(0);
    expect(byHimOn).toBeGreaterThan(0);
    // Off, the same men on the same seeds get a second contest, and lose some of them.
    expect(slippedOff).toBeGreaterThan(0);
    expect(byHimOn).toBeGreaterThanOrEqual(byHimOff);
  });

  it('on: the man who held a juke goes with the hop, by exactly the carrier\'s step; off he stays', () => {
    const off = configOf(false), on = configOf(true);
    let seen = 0;
    for (const seed of SEEDS) {
      const a = carry(off, seed, 'juke'), b = carry(on, seed, 'juke');
      if (b.outcome !== 'held') continue;
      // The first tick of the hop: until then the two plays are the same play.
      const i = b.frames.findIndex((x) => (x.moves?.active?.hop?.done ?? 0) > 0);
      if (i < 0) continue;
      const fb = b.frames[i]!, fa = a.frames[i]!;
      const by = fb.moves!.active!.hop!.done, axis = fb.moves!.active!.axis, dir = fb.moves!.active!.dir;
      const side = { x: axis.y * dir, y: -axis.x * dir };
      const cb = fb.disks.find((d) => d.id === fb.moves!.carrierId)!, ca = fa.disks.find((d) => d.id === cb.id)!;
      expect(cb.pos).toEqual(ca.pos);
      const db = fb.disks.find((d) => d.id === b.him)!, da = fa.disks.find((d) => d.id === b.him)!;
      expect(db.pos.x - da.pos.x).toBeCloseTo(side.x * by, 9);
      expect(db.pos.y - da.pos.y).toBeCloseTo(side.y * by, 9);
      seen++;
    }
    expect(seen).toBeGreaterThan(0);
  });

  it('a move that beats its man is untouched: the same carry with the switch on', () => {
    const off = configOf(false), on = configOf(true);
    let beat = 0;
    for (const move of MOVES) for (const seed of SEEDS.slice(0, 20)) {
      const a = carry(off, seed, move);
      if (a.outcome !== 'beat') continue;
      const b = carry(on, seed, move);
      // Until a later move of his is held, nothing differs; a carry with one move is the same carry.
      if (b.events.filter((e) => e.type === 'move').length !== 1) continue;
      beat++;
      expect(b.events).toEqual(a.events);
      expect(b.s.result).toEqual(a.s.result);
    }
    expect(beat).toBeGreaterThan(0);
  });

  it('the chooser reads the table measured under these physics while they are on', () => {
    const E = DEFAULT_GAME_CONFIG.moves.ai.ev;
    expect(evMeasured(configOf(false))).toBe(configOf(false).moves.ai.ev);
    expect(evMeasured(configOf(true)).value).toEqual(E.heldMan.value);
    expect(evMeasured(configOf(true)).brokeHeld).toBe(E.heldMan.brokeHeld);
  });
});
