/**
 * More scripted ball carriers for the money-play hunt (tests and tuning only, never shipped): what a person can do with
 * his feet, his moves and a pitch that `person.ts`'s plain habits don't, and passers who keep the ball. Pure: a script
 * reads only the state it is handed.
 */
import {
  AI_MOVE_KINDS,
  carrierOf,
  isReceiver,
  moveChance,
  hopShare,
  passerOf,
  threatOf,
  timingShare,
  type MoveKind,
  type PlayerInput,
  type PlayState,
  type ResolvedConfig,
  type Stone,
} from '../../../engine/src';
import { diskParams } from '../../../engine/src/sim/diskParams';
import { thumb } from '../../game/run_ladder_harness';
import { offenseScript, READER } from './person';

export type Script = (s: PlayState, config: ResolvedConfig) => PlayerInput[];
type Vec = { x: number; y: number };
const steer = (v: Vec): PlayerInput => ({ type: 'steer', x: v.x, y: v.y });
const unit = (x: number, y: number): Vec => { const n = Math.hypot(x, y) || 1; return { x: x / n, y: y / n }; };

/** Free to tackle: not in a block and not out of it. */
const free = (s: PlayState, d: Stone): boolean => d.side === 'defense' && !(d.block && d.block.untilMs > s.timeMs) && !(d.stunUntilMs !== null && d.stunUntilMs > s.timeMs) && !s.line?.engagements.some((e) => e.rusherId === d.id);

/** A good runner's eyes: of a fan of ways to go, the one that gets furthest upfield before a free man can be there. */
export function daylight(s: PlayState, config: ResolvedConfig, c: Stone, now: Vec | null): Vec {
  const v = diskParams(config, c).maxSpeed, w = config.sport.field.widthYds, HORIZON_S = 2.4, STEP_S = 0.1;
  let best: Vec = { x: 0, y: 1 }, most = -Infinity;
  for (let a = -100; a <= 100; a += 12.5) {
    const rad = (a * Math.PI) / 180, h = { x: Math.sin(rad), y: Math.cos(rad) };
    let t = STEP_S;
    for (; t <= HORIZON_S; t += STEP_S) {
      const x = c.pos.x + h.x * v * t, y = c.pos.y + h.y * v * t;
      if (x < 0.7 || x > w - 0.7) break;
      if (s.disks.some((d) => d.side === 'defense' && Math.hypot(d.pos.x - x, d.pos.y - y) < (free(s, d) ? 1.1 + diskParams(config, d).maxSpeed * Math.max(0, t - 0.15) * 0.92 : 0.9))) break;
      if (s.disks.some((d) => d.side === 'offense' && d.id !== c.id && t < 0.5 && Math.hypot(d.pos.x - x, d.pos.y - y) < 0.6)) break;
    }
    // Where he'd be met, and a little for holding his line.
    const worth = h.y * v * t + 0.4 * t + (now ? 0.8 * (now.x * h.x + now.y * h.y) : 0);
    if (worth > most) (most = worth), (best = h);
  }
  return best;
}

/** The move likeliest to work on the man coming now, by the engine's own odds, and that chance. */
export function bestMove(s: PlayState, config: ResolvedConfig, kinds: readonly MoveKind[] = AI_MOVE_KINDS): { kind: MoveKind; p: number; left: number } | null {
  const c = carrierOf(s), t = threatOf(s, config), man = t && s.disks.find((d) => d.id === t.defenderId);
  if (!c || !t || !man) return null;
  let best: { kind: MoveKind; p: number; left: number } | null = null;
  for (const kind of kinds) {
    const spec = config.moves.moves[kind];
    if (!spec.window) continue;
    const p = moveChance(spec, c, man, t, config, kind) * timingShare(t.contactMs, spec.window) * hopShare(spec, t.contactMs);
    if (!best || p > best.p) best = { kind, p, left: t.contactMs };
  }
  return best;
}

/** The nearest teammate he may pitch to within `maxYds` with no free man within `roomYds` of him; null = nobody. */
function pitchTo(s: PlayState, config: ResolvedConfig, maxYds: number, roomYds: number): string | null {
  const c = carrierOf(s);
  if (!c) return null;
  let best: { id: string; v: number } | null = null;
  for (const d of s.disks) {
    if (d.id === c.id || !isReceiver(d) || d.pos.y > c.pos.y + config.yac.lateral.forwardToleranceYds) continue;
    const far = Math.hypot(d.pos.x - c.pos.x, d.pos.y - c.pos.y);
    if (far > maxYds) continue;
    const room = Math.min(...s.disks.filter((e) => free(s, e)).map((e) => Math.hypot(e.pos.x - d.pos.x, e.pos.y - d.pos.y)), 20);
    if (room < roomYds) continue;
    const v = room - 0.7 * (c.pos.y - d.pos.y);
    if (!best || v > best.v) best = { id: d.id, v };
  }
  return best?.id ?? null;
}

/** Carriers by name. Each call makes a fresh one for a snap. */
export const CARRIERS: Record<string, () => Script> = {
  thumb: () => (s) => [steer(thumb(s))],
  straight: () => () => [steer({ x: 0, y: 1 })],
  /** Nothing touched: he follows the hole he was given. */
  none: () => () => [],
  daylight: () => { let was: Vec | null = null; return (s, c) => [steer((was = daylight(s, c, carrierOf(s)!, was)))]; },
  ...Object.fromEntries(AI_MOVE_KINDS.map((k) => [`day+${k}`, () => withMove([k], 0.12)])),
  'day+best': () => withMove(AI_MOVE_KINDS, 0.2),
  'day+mash': () => withMove(AI_MOVE_KINDS, 0),
  /** The two jukes, one side then the other, as fast as they come. */
  weave: () => { let k = 1; return (s) => [steer(thumb(s)), { type: 'move', move: 'juke', dir: (s.moves?.active ? k : (k = -k)) as 1 | -1 }]; },
  ...Object.fromEntries([1, -1].flatMap((side) => [2, 5, 9].map((room) => [`wide ${side} ${room}`, () => wide(side as 1 | -1, room)]))),
  zigzag: () => (s) => [steer(unit(Math.floor(s.timeMs / 350) % 2 ? 0.8 : -0.8, 1))],
  /** Away from the line first, then the best way he sees. */
  ...Object.fromEntries([400, 900, 1500].flatMap((ms) => [`back ${ms}`, `stand ${ms}`, `sideways ${ms}`].map((name) => [name, () => first(name.split(' ')[0]!, ms)]))),
  /** The same head start, then moves too: the find of 2026-12-30 (flat for the sideline, then up) is where a good runner starts from. */
  ...Object.fromEntries([600, 900, 1200].flatMap((ms) => ['best', 'juke', 'stiffArm'].map((m) => [`flat ${ms}+${m}`, () => first('sideways', ms, `day+${m}`)]))),
  /** One way first, then back across the field. */
  ...Object.fromEntries([500, 900].map((ms) => [`away ${ms}`, () => first('away', ms)])),
  /** Half speed until somebody is close, then flat out. */
  patient: () => gears(0.5, 5),
  creep: () => gears(0.3, 3),
  /** Slow, then full, over and over (the change of pace that freezes a man). */
  stutter: () => { let was: Vec | null = null; return (s, c) => [steer((was = daylight(s, c, carrierOf(s)!, was))), { type: 'pace', share: s.timeMs % 1500 < 450 ? 0.4 : 1 }]; },
  /** Pitches it as a man gets to him, to anyone near and free. */
  ...Object.fromEntries([200, 500].flatMap((ms) => [8, 20].map((far) => [`pitch ${ms} ${far}`, () => pitcher(ms, far, 2.5)]))),
  'pitch now 30': () => pitcher(Infinity, 30, 4),
  'pitch once 12': () => pitcher(400, 12, 2, 1),
  protect: () => { const go = CARRIERS['daylight']!(); return (s, c) => [...go(s, c), { type: 'move', move: 'protect' }]; },
};

function withMove(kinds: readonly MoveKind[], from: number): Script {
  let was: Vec | null = null, top = 0, on: string | null = null;
  return (s, config) => {
    const c = carrierOf(s)!, out: PlayerInput[] = [steer((was = daylight(s, config, c, was)))];
    const b = bestMove(s, config, kinds), t = threatOf(s, config);
    if (!b || !t) return out;
    if (on !== t.defenderId) (on = t.defenderId), (top = 0);
    const man = s.disks.find((d) => d.id === t.defenderId)!;
    // Sent when the chance has stopped rising, or he is on him.
    const send = from === 0 || (b.p >= from && (b.p < top - 1e-6 || b.left <= 150));
    top = Math.max(top, b.p);
    if (send) out.push({ type: 'move', move: b.kind, dir: man.pos.x > c.pos.x ? -1 : 1 });
    return out;
  };
}

function wide(side: 1 | -1, room: number): Script {
  const after = CARRIERS['daylight']!();
  return (s, config) => {
    const c = carrierOf(s)!, w = config.sport.field.widthYds, left = side > 0 ? w - c.pos.x : c.pos.x;
    return left > room && c.pos.y < s.losY + 3 ? [steer(unit(side, c.pos.y < s.losY - 1 ? 0.15 : 0.5))] : after(s, config);
  };
}

/** The way the run is called, whichever sideline is nearer; on anything else, toward the nearer one. */
const playSide = (s: PlayState, c: Stone, config: ResolvedConfig): 1 | -1 => (s.call.type === 'run' ? s.call.dir : c.pos.x > config.sport.field.widthYds / 2 ? 1 : -1);

function first(how: string, ms: number, then = 'daylight'): Script {
  const after = CARRIERS[then]!();
  let from: number | null = null;
  return (s, config) => {
    from ??= s.timeMs;
    if (s.timeMs - from >= ms) return [...after(s, config), { type: 'pace', share: 1 }];
    if (how === 'stand') return [steer({ x: 0, y: 1 }), { type: 'pace', share: 0 }];
    const c = carrierOf(s)!;
    return [steer(how === 'back' ? { x: 0, y: -1 } : { x: (how === 'away' ? -1 : 1) * playSide(s, c, config), y: 0 })];
  };
}

function gears(slow: number, closeYds: number): Script {
  let was: Vec | null = null;
  return (s, config) => {
    const c = carrierOf(s)!, near = Math.min(...s.disks.filter((d) => free(s, d)).map((d) => Math.hypot(d.pos.x - c.pos.x, d.pos.y - c.pos.y)), 99);
    return [steer((was = daylight(s, config, c, was))), { type: 'pace', share: near < closeYds ? 1 : slow }];
  };
}

function pitcher(contactMs: number, maxYds: number, roomYds: number, times = Infinity): Script {
  let was: Vec | null = null, done = 0;
  return (s, config) => {
    const c = carrierOf(s)!, t = threatOf(s, config), out: PlayerInput[] = [steer((was = daylight(s, config, c, was)))];
    if (done >= times || !(contactMs === Infinity || (t && t.contactMs <= contactMs))) return out;
    const to = pitchTo(s, config, maxYds, roomYds);
    if (to) done++, out.push({ type: 'lateral', receiverId: to });
    return out;
  };
}

/** What the passer does before anyone carries it: `read` throws to the open man; the rest keep it. */
export const KEEPERS: Record<string, () => Script> = {
  none: () => () => [],
  read: () => offenseScript({ id: 'reader', pass: READER, carry: { kind: 'thumb' } }),
  ...Object.fromEntries([0, 500, 1000, 1600, 2300].map((ms) => [`keep ${ms}`, () => (s: PlayState) => (s.timeMs >= ms ? [{ type: 'scramble' as const }] : [])])),
  /** The stick, not the button: he walks out of the pocket and is a runner once he crosses the line. */
  ...Object.fromEntries(([['up', 0, 1, 0], ['late up', 0, 1, 1300], ['right', 1, 0.25, 0], ['left', -1, 0.25, 0], ['late right', 1, 0.3, 1300], ['late left', -1, 0.3, 1300]] as const).map(([name, x, y, ms]) => [`walk ${name}`, () => (s: PlayState) => (s.timeMs >= ms ? [{ type: 'qbMove' as const, ...unit(x, y) }] : [])])),
  /** Runs when his best way shows this many yards of open grass, and throws to the open man if it never does. */
  'keep when open': () => {
    const read = KEEPERS['read']!();
    return (s, config) => {
      const qb = passerOf(s);
      if (s.timeMs > 600 && qb && s.ball.status === 'held') {
        const lane = s.disks.every((d) => !(d.side === 'defense' && Math.abs(d.pos.x - qb.pos.x) < 4 && d.pos.y > qb.pos.y && d.pos.y < s.losY + 7));
        if (lane) return [{ type: 'scramble' }];
      }
      return read(s, config);
    };
  },
};

/** One snap's script: a passer's habit until somebody carries the ball, then a carrier's. */
export function carryScript(keeper: string, carrier: string): Script {
  const pass = KEEPERS[keeper]!(), run = CARRIERS[carrier]!();
  return (s, config) => (s.yac ? (carrierOf(s)?.side === 'offense' ? run(s, config) : []) : s.phase === 'live' && s.call.type === 'pass' && s.ball.status === 'held' ? pass(s, config) : []);
}
