/**
 * The move harness: one carrier move on a forced one-on-one snap, played through everything the game screen does with
 * it short of three.js. The engine steps with the person's move input (`{ type: 'move' }`, sent when the nearest
 * tackler's contact time is in the move's window); each tick is drawn at 60 fps as `World.frame` draws it: the sim's
 * roots (`toWorld`, `yawOf`), the paired contacts (`Contacts` with the real kit's `kitContact`), and each figure's
 * action (`pickMotion` with the kit's clip lengths, a contact's `force` over it). Per frame it records both men's sim
 * and drawn roots, what each plays (action, rate, how far into it), and the pairs playing.
 */
import { createPlay, DEFAULT_GAME_CONFIG, deepMerge, renderView, resolveConfig, step, threatOf, type MoveKind, type PlayState, type RenderView, type ResolvedConfig, type Stone } from '../../engine/src';
import { FOOTBALL_BALL_HAND, footballMotionTable } from '3d_engine/kits/football/motions.js';
import { createMotionState, requestAction, stepMotion } from '3d_engine/motion_state.js';
import motionsMeta from '../../vendor/3d_engine/kits/football/assets/players/motions.json';
import { ballSideOf, ballSideStep, DEFAULT_MOTION_PICK, newPickState, pickMotion, toWorld, yawOf, type MotionPickConfig, type PickState } from '../../src/game';
import { Contacts } from '../../src/client/game/contact';
import { kitContact } from '../../src/client/game/kit_contact';
import type { PlayerKit, Root2 } from '../../src/client/game/players';

export const HARNESS_CFG = resolveConfig(deepMerge(DEFAULT_GAME_CONFIG, { yac: { carrier: { control: 'player' } } }));
const SIZE = { widthYds: 53.3, totalYds: 120 };
const YARD_M = 0.9144;
const FPS = 60;
const MAX_SHOWN_MPS = 11, WHISTLE_STOP_S = 0.3;

export const TABLE = footballMotionTable(motionsMeta);
export const CLIP_SEC: Record<string, number> = Object.fromEntries(Object.entries(TABLE.clips).map(([k, c]) => [k, c.duration]));
const moveMs: Partial<Record<MoveKind, number>> = {};
for (const [k, m] of Object.entries(HARNESS_CFG.moves.moves)) moveMs[k as MoveKind] = m.durationMs;
export const PICK_CFG: MotionPickConfig = { ...DEFAULT_MOTION_PICK, clipSec: CLIP_SEC, moveMs };

/** A kit with only what contacts need (no bodies). */
const KIT = { name: 'harness', contact: kitContact(motionsMeta, CLIP_SEC) } as unknown as PlayerKit;

export interface Shown {
  sim: Root2;
  drawn: Root2;
  action: string;
  rate: number;
  /** Seconds into this action, at its rate (a clip's own time). */
  clipT: number;
  forced: boolean;
  /** What 3d_engine's motion state machine really draws: the heaviest full-body clip and its time, and the upper layer's. */
  clip: string;
  clipTime: number;
  upper: string | null;
  /** The arm with the ball as engine_kit eases it (+1 his left, −1 his right). */
  ballSide: number;
}

export interface Frame {
  /** Seconds since the move went in. */
  t: number;
  tick: number;
  phase: RenderView['phase'];
  carrier: Shown;
  tackler: Shown;
  pairs: ReturnType<Contacts['playing']>;
}

export interface MoveRun {
  move: MoveKind;
  outcome: string | null;
  carrierId: string;
  tacklerId: string;
  /** Sim ms the move went in, and the engine's events from then on (with their sim ms). */
  moveMs: number;
  events: RenderView['events'];
  frames: Frame[];
  final: PlayState;
}

/** A handed-off run at speed; d8 (a safety) closing from `ahead` yards in front and `offsetX` to the side. */
export function oneOnOne(seed: number, offsetX = 0, ahead = 8, cfg: ResolvedConfig = HARNESS_CFG): PlayState {
  let s = step(createPlay(cfg, { seed, down: 1, distance: 10, yardsToGoal: 70 }), [{ type: 'setRun', runId: 'insideZone', dir: 1 }, { type: 'snap' }], cfg);
  for (let i = 0; i < 80 && !s.yac; i++) s = step(s, [], cfg);
  const c = s.disks.find((d) => d.id === s.yac?.carrierId)!;
  const at = { x: 26, y: c.pos.y };
  const disks = s.disks.map((d): Stone =>
    d.id === c.id
      ? { ...d, pos: at, vel: { x: 0, y: 7 } }
      : d.id === 'd8'
        ? { ...d, role: 'S', pos: { x: at.x + offsetX, y: at.y + ahead }, vel: { x: 0, y: -5 }, block: null, stunUntilMs: null }
        : { ...d, pos: { x: d.side === 'defense' ? 2 : 50, y: at.y - 15 }, vel: { x: 0, y: 0 }, path: null, block: null },
  );
  return step({ ...s, disks, line: null }, [{ type: 'steer', x: 0, y: 1 }], cfg);
}

export interface RunOptions {
  seed?: number;
  offsetX?: number;
  ahead?: number;
  dir?: -1 | 1;
  /** Send the move when the tackler is this many ms from contact (default: the middle of the move's window; slide: 300). */
  atContactMs?: number;
  /** Frames to draw after the whistle, s. */
  afterS?: number;
  /** Frames to draw at most, s after the move. */
  maxS?: number;
}

/** Play `move` once and draw it. */
export function runMove(move: MoveKind, o: RunOptions = {}, cfg: ResolvedConfig = HARNESS_CFG): MoveRun {
  let s = oneOnOne(o.seed ?? 1, o.offsetX ?? 0, o.ahead ?? 8, cfg);
  const spec = cfg.moves.moves[move];
  const want = o.atContactMs ?? (spec.window ? spec.window.toMs - 10 : 300);
  const carrierId = s.yac!.carrierId;
  // Run up to the move.
  let sent = false;
  for (let k = 0; k < 200 && s.phase === 'live' && !sent; k++) {
    const t = threatOf(s, cfg);
    if (t && t.contactMs <= want) {
      s = step(s, [{ type: 'move', move, dir: o.dir ?? 1 }], cfg);
      sent = true;
    } else s = step(s, [{ type: 'steer', x: 0, y: 1 }], cfg);
  }
  const ev = s.events.find((e) => e.type === 'move');
  const moveMs = s.timeMs;
  const tacklerId = ev?.type === 'move' && ev.defenderId ? ev.defenderId : 'd8';
  // Draw from the tick before the move on, as the screen does.
  const contacts = new Contacts(KIT);
  const picks = new Map<string, PickState>();
  const clip = new Map<string, { action: string; t: number }>();
  const motion = new Map<string, unknown>();
  const last = new Map<string, Root2>();
  const speedOf = new Map<string, number>();
  const ball = new Map<string, { to: number; side: number }>();
  const frames: Frame[] = [];
  const events: RenderView['events'] = [...s.events];
  let prevV = renderView(s, cfg);
  let currV = prevV;
  let state = s;
  let first = true;
  const maxS = o.maxS ?? 4, afterS = o.afterS ?? 1.5;
  let deadAt: number | null = null;
  for (let k = 0; ; k++) {
    if (!first) {
      prevV = currV;
      state = step(state, state.phase === 'live' ? [{ type: 'steer', x: 0, y: 1 }] : [], cfg);
      currV = renderView(state, cfg);
      events.push(...state.events);
    }
    first = false;
    const n = Math.round((cfg.sim.tickMs / 1000) * FPS);
    for (let f = 1; f <= n; f++) {
      const alpha = f / n, dtS = 1 / FPS;
      const byId = new Map(prevV.players.map((p) => [p.id, p]));
      const sim = new Map<string, Root2>();
      const shown = new Map<string, Root2>();
      for (const p of currV.players) {
        const a = byId.get(p.id) ?? p;
        const q = toWorld({ x: a.pos.x + (p.pos.x - a.pos.x) * alpha, y: a.pos.y + (p.pos.y - a.pos.y) * alpha }, 0, 0, SIZE, YARD_M);
        let df = (p.facing - a.facing) % (2 * Math.PI);
        if (df > Math.PI) df -= 2 * Math.PI;
        if (df < -Math.PI) df += 2 * Math.PI;
        sim.set(p.id, { x: q.x, z: q.z, heading: yawOf(a.facing + df * alpha, 0) });
        shown.set(p.id, last.get(p.id) ?? sim.get(p.id)!);
      }
      const held = currV.phase !== 'presnap' ? contacts.update(currV, dtS, shown, sim) : new Map();
      const out: Record<string, Shown> = {};
      for (const p of currV.players) {
        if (p.id !== carrierId && p.id !== tacklerId) {
          const h = held.get(p.id);
          last.set(p.id, h ? h.root : sim.get(p.id)!);
          continue;
        }
        const h = held.get(p.id);
        const r = h ? h.root : sim.get(p.id)!;
        const prevR = last.get(p.id);
        const moved = prevR ? Math.hypot(r.x - prevR.x, r.z - prevR.z) : 0;
        last.set(p.id, r);
        const dead = currV.phase === 'resolved';
        let speed = h ? Math.min(MAX_SHOWN_MPS, moved / dtS) : Math.hypot(p.vel.x, p.vel.y) * YARD_M;
        if (dead && !h) speed = (speedOf.get(p.id) ?? speed) * Math.exp(-dtS / WHISTLE_STOP_S);
        speedOf.set(p.id, speed);
        const along = Math.cos(p.facing) * p.vel.x + Math.sin(p.facing) * p.vel.y;
        const r2 = pickMotion(picks.get(p.id) ?? newPickState(), {
          id: p.id, role: p.role, side: p.side, action: p.action, playType: currV.playType, timeMs: currV.timeMs, tick: currV.tick, speedMps: speed,
          backward: !h && along < -0.5 * Math.hypot(p.vel.x, p.vel.y), carrying: currV.ball.carrierId === p.id, events: currV.events, dead,
        }, PICK_CFG);
        picks.set(p.id, r2.state);
        const action = h?.force?.action ?? r2.pick.action;
        const rate = h?.force ? (h.force.rate ?? 1) : r2.pick.rate;
        const c = clip.get(p.id);
        const ct = c && c.action === action ? c.t + dtS * rate : 0;
        clip.set(p.id, { action, t: ct });
        // As engine_kit asks: the action every frame, at the speed shown, then the state machine steps.
        const ms = motion.get(p.id) ?? createMotionState(TABLE);
        motion.set(p.id, ms);
        const fresh = !h?.force && r2.pick.restart ? { restart: true, ...(r2.pick.from ? { from: r2.pick.from } : {}) } : {};
        requestAction(ms, action, { speed, rate, ...fresh });
        const plan = stepMotion(ms, dtS);
        const full = plan.samples.filter((x) => x.mask !== 'upper').sort((x, y) => y.weight - x.weight)[0];
        const up = plan.samples.filter((x) => x.mask === 'upper').sort((x, y) => y.weight - x.weight)[0];
        const b0 = ball.get(p.id) ?? { to: 1, side: 1 }, to = ballSideOf(FOOTBALL_BALL_HAND[action], b0.to), side = ballSideStep(b0.side, to, dtS, PICK_CFG.ballSwapS);
        ball.set(p.id, { to, side });
        out[p.id] = { sim: sim.get(p.id)!, drawn: r, action, rate, clipT: ct, forced: !!h?.force, clip: full?.clip ?? '', clipTime: full?.time ?? 0, upper: up?.clip ?? null, ballSide: side };
      }
      frames.push({ t: (k * cfg.sim.tickMs) / 1000 + (alpha - 1) * (cfg.sim.tickMs / 1000), tick: currV.tick, phase: currV.phase, carrier: out[carrierId]!, tackler: out[tacklerId]!, pairs: contacts.playing() });
    }
    // A resolved play stops the sim clock; the screen keeps drawing it.
    const wall = k * cfg.sim.tickMs;
    if (state.phase === 'resolved' && deadAt === null) deadAt = wall;
    if (wall / 1000 > maxS || (deadAt !== null && (wall - deadAt) / 1000 > afterS)) break;
  }
  return { move, outcome: ev?.type === 'move' ? ev.outcome : null, carrierId, tacklerId, moveMs, events, frames, final: state };
}

/** The first seed (from 1) whose move ends in `outcome`, run. */
export function runUntil(move: MoveKind, outcome: 'beat' | 'held' | 'clear' | 'whiff', o: RunOptions = {}, tries = 60): MoveRun {
  for (let seed = o.seed ?? 1; seed < (o.seed ?? 1) + tries; seed++) {
    const r = runMove(move, { ...o, seed });
    if (r.outcome === outcome) return r;
  }
  throw new Error(`no ${move} ${outcome} in ${tries} seeds`);
}

/** Compact rows for printing: every `every`-th frame. */
export function table(r: MoveRun, every = 3): string {
  const f2 = (x: number) => x.toFixed(2);
  return r.frames
    .filter((_, i) => i % every === 0)
    .map((f) => {
      const c = f.carrier, d = f.tackler, gap = Math.hypot(c.drawn.x - d.drawn.x, c.drawn.z - d.drawn.z);
      return `${f2(f.t)} ${f.phase.padEnd(8)} C ${c.action.padEnd(10)} ${c.clip.padEnd(10)}${c.upper ? '+' + c.upper : ''} r${f2(c.rate)} t${f2(c.clipTime)} (${f2(c.drawn.x)},${f2(c.drawn.z)}) | T ${d.action.padEnd(12)} ${d.clip.padEnd(10)} t${f2(d.clipTime)} (${f2(d.drawn.x)},${f2(d.drawn.z)}) sim(${f2(d.sim.x)},${f2(d.sim.z)}) gap ${f2(gap)} | ${f.pairs.map((p) => `${p.kind}@${f2(p.t)}`).join(',')}`;
    })
    .join('\n');
}
