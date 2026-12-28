/**
 * Wraps, drags and gang tackles (`config.next.tk`, off by default; lane TK).
 *
 * A tackle that lands (`yacTick`'s roll, unchanged) goes through `gripOrDown`: either he goes down at once, as before, or
 * the tackler has him wrapped (`CarryState.grip`). While he is held he runs on slowly (`gripSpeed`) with the holder on
 * him; every defender who reaches him joins, and that ends it. Alone, the holder brings him down when the hold's time
 * is up, unless he tears loose or beats him with a move. He goes down through `tackled`, so the spot, the touchdown and
 * the fumble rules are the ones already decided: his forward progress is the furthest he got while held.
 */
import type { ResolvedConfig } from '../../config/game';
import type { TkGripConfig } from '../../config/next/tk';
import type { MoveKind } from '../../config/moves';
import * as det from '../../math/det';
import { nextFloat } from '../../math/rng';
import type { Vec } from '../../math/vec';
import { speedShare, weightEdgeUnits } from '../body';
import { sizeOf } from '../collide';
import { goalLineY } from '../field';
import { ratingDelta } from '../ratings';
import { diskOf, type CarryGrip, type CarryState, type PlayState, type Stone } from '../state';
import type { TackleStyle } from '../yac';
import { stumbleOf } from './bc_stumble';
import { hitPower, jarFactor } from './tk_hit';
import { trips } from './tk_trip';
import { screened } from '../yac';

/** Brings him down now (`tackled` in sim/yac.ts), handed in so the two files don't import each other. */
type Down = (state: PlayState, carrier: Stone, tackler: Stone, config: ResolvedConfig, style: TackleStyle, fumbleFactor: number) => PlayState;

const clamp = (x: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, x));

/** How square the tackler is to the carrier's run: +1 dead ahead, −1 straight behind; a carrier at rest is met square. */
function squareness(carrier: Stone, tackler: Stone, config: ResolvedConfig): number {
  const ox = tackler.pos.x - carrier.pos.x, oy = tackler.pos.y - carrier.pos.y;
  const gap = det.hypot(ox, oy), speed = det.hypot(carrier.vel.x, carrier.vel.y);
  return gap === 0 || speed < config.sim.restSpeedEpsilon ? 1 : (carrier.vel.x * ox + carrier.vel.y * oy) / (gap * speed);
}

/** The carrier against the man who has him: strength, weight, speed and where he's held from (0 = even, + = the carrier's). */
export function gripEdge(carrier: Stone, tackler: Stone, config: ResolvedConfig): number {
  const G = config.next.tk.grip, r = config.ratings;
  return (
    G.perStrength * (ratingDelta(carrier, 'strength', r) - ratingDelta(tackler, 'strength', r)) -
    G.perTackling * ratingDelta(tackler, 'tackling', r) +
    G.perWeight * weightEdgeUnits(carrier, tackler, config) +
    G.perSpeed * (speedShare(carrier, config) - G.evenSpeed) +
    G.fromBehind * Math.max(0, -squareness(carrier, tackler, config))
  );
}

/** Chance he tears loose from a man alone on him, by the edge. */
export const escapeChance = (edge: number, G: TkGripConfig): number => clamp(G.escape + G.perEdgeEscape * edge, 0, G.maxEscape);

/**
 * A tackle has landed: down at once, or wrapped and dragging. Only a wrap by a free man on his feet can be dragged; a big
 * hit and an arm out of a block go as before; a dive may only trip him (`tk_trip.ts`; `stretch`: how far past his arms he had to go, 0–1). One roll for how long he stays up, one for whether he'd tear loose.
 */
export function gripOrDown(state: PlayState, carrier: Stone, tackler: Stone, config: ResolvedConfig, style: TackleStyle, free: boolean, down: Down, stretch = 0): PlayState {
  const G = config.next.tk.grip;
  const wrapJar = config.next.tk.hit.wrapJar;
  if (style === 'hit') return bigHit(state, carrier, tackler, config, hitPower(tackler, carrier, config), down);
  if (style === 'dive' && state.yac && free) {
    const t = trips(state, carrier, tackler, stretch, config);
    return t.tripped ? t.state : down(t.state, carrier, tackler, config, 'dive', 1);
  }
  // Off balance already, he has nothing to drag with.
  if (!state.yac || !free || style !== 'wrap' || stumbleOf(state, carrier.id)) return down(state, carrier, tackler, config, style, style === 'wrap' ? wrapJar : 1);
  const edge = gripEdge(carrier, tackler, config);
  const a = nextFloat(state.rng);
  const holdMs = Math.min(G.maxMs, G.holdMs + G.perEdgeMs * edge + G.spreadMs * (2 * a.value - 1));
  if (holdMs < G.minMs) return down({ ...state, rng: a.state }, carrier, tackler, config, style, wrapJar);
  const b = nextFloat(a.state);
  const now = state.timeMs;
  const grip: CarryGrip = {
    holders: [{ id: tackler.id, at: { x: tackler.pos.x - carrier.pos.x, y: tackler.pos.y - carrier.pos.y } }],
    sinceMs: now,
    downAtMs: now + holdMs,
    loose: b.value < escapeChance(edge, G),
    from: speedShare(carrier, config),
    slow: clamp(G.slow + G.perEdgeSlow * edge, G.minSlow, G.maxSlow),
    bestY: carrier.pos.y,
  };
  return {
    ...unblocked(state, [tackler.id], G),
    rng: b.state,
    yac: { ...state.yac, grip },
    events: [...state.events, { type: 'wrap', tacklerId: tackler.id, carrierId: carrier.id, holders: 1, timeMs: now }],
  };
}

/**
 * A big hit that lands: he is down where he was met, and the ball may come out (`jarFactor`). Also for a person's hit
 * stick (lane DU): the control decides whether it lands and how hard, this what it does.
 */
export function bigHit(state: PlayState, carrier: Stone, tackler: Stone, config: ResolvedConfig, power: number, down: Down): PlayState {
  // `tackled` multiplies a hit's fumble chance by the standard style's factor: ours stands in for it.
  const std = config.yac.tackleStyle.hit.fumbleFactor;
  return tag(down(state, carrier, tackler, config, 'hit', std > 0 ? jarFactor(power, config) / std : 1), { hit: power });
}

/** Say more on the play's tackle. */
const tag = (s: PlayState, more: { hit?: number; helperIds?: string[] }): PlayState => ({ ...s, events: s.events.map((e) => (e.type === 'tackle' ? { ...e, ...more } : e.type === 'fumble' && more.hit !== undefined ? { ...e, hit: more.hit } : e)) });

/** Speed share for a held carrier: from the speed he was hit at down to the hold's, over `biteMs`. */
export function gripSpeed(grip: CarryGrip, now: number, config: ResolvedConfig): number {
  const bite = config.next.tk.grip.biteMs;
  const u = bite > 0 ? Math.min(1, (now - grip.sinceMs) / bite) : 1;
  return Math.max(grip.slow, grip.from + (grip.slow - grip.from) * u);
}

/** Nobody blocks a man off a carrier he has hold of: these men are out of any block, and can't be picked up while it lasts. */
function unblocked(state: PlayState, ids: readonly string[], G: TkGripConfig): PlayState {
  const until = state.timeMs + G.maxMs + G.helpMs, line = state.line;
  return {
    ...state,
    disks: state.disks.map((d) => (ids.includes(d.id) ? { ...d, block: null, shedUntilMs: until } : d)),
    line: line && {
      ...line,
      engagements: line.engagements.filter((e) => !ids.includes(e.rusherId)),
      freeUntil: { ...line.freeUntil, ...Object.fromEntries(ids.map((id) => [id, until])) },
    },
  };
}

/** Where a carry ends if it ends now: his spot, or further back up the field if a man has him and he got further while held. */
export const furthest = (state: PlayState, carrier: Stone): number => (state.yac?.grip ? Math.max(carrier.pos.y, state.yac.grip.bestY) : carrier.pos.y);

/** The play is over: nobody is holding anybody. */
export const released = (state: PlayState): PlayState => (state.yac?.grip ? { ...state, yac: letGo(state.yac) } : state);

/** Is this man hanging on the carrier? */
export const isHolding = (yac: CarryState | null, id: string): boolean => !!yac?.grip?.holders.some((h) => h.id === id);

/** A carrier in a man's arms can only fight: which moves he still has. */
export const gripAllows = (yac: CarryState | null, kind: MoveKind | undefined, config: ResolvedConfig): boolean =>
  !yac?.grip || kind === undefined || config.next.tk.grip.moves.includes(kind);

/** A move's chance on the man holding him, against the same move in the open. */
export const gripMoveFactor = (yac: CarryState | null, config: ResolvedConfig): number => (yac?.grip ? config.next.tk.grip.moveFactor : 1);

/** A holder's place: his spot on the carrier, closed toward touching (`need`, center to center) by at most `step` yards. */
function closeIn(at: Vec, need: number, step: number): Vec {
  const len = det.hypot(at.x, at.y);
  if (len <= need || len === 0) return at;
  const to = Math.max(need, len - step);
  return { x: (at.x / len) * to, y: (at.y / len) * to };
}

/**
 * One tick held: the holders ride along; anyone who has reached him joins; then he goes down, tears loose, or drags on.
 * Over the goal line or on the sideline it is left to `yacTick`, which ends those plays first.
 */
export function gripTick(state: PlayState, config: ResolvedConfig, down: Down): PlayState {
  const yac = state.yac, grip = yac?.grip;
  const carrier = yac ? diskOf(state.disks, yac.carrierId) : undefined;
  if (!yac || !grip || !carrier) return state;
  const G = config.next.tk.grip, now = state.timeMs;
  const W = config.sport.field.widthYds, r = sizeOf(config, carrier);
  if (carrier.pos.y >= goalLineY(config.sport)) return state;
  if (config.yac.sidelineEndsPlay && (carrier.pos.x <= r + 1e-6 || carrier.pos.x >= W - r - 1e-6)) return state;

  const stunned = (d: Stone): boolean => d.stunUntilMs !== null && d.stunUntilMs > now;
  // A man a move has beaten is off him.
  const kept = grip.holders.filter((h) => { const d = diskOf(state.disks, h.id); return !!d && !d.dormant && !stunned(d); });
  if (kept.length === 0) return { ...state, yac: letGo(yac) };

  const holders = kept.map((h) => ({ id: h.id, at: closeIn(h.at, r + sizeOf(config, diskOf(state.disks, h.id)!), (G.closeYps * config.sim.tickMs) / 1000) }));
  const events = [...state.events];
  // The hardest anyone joining hits him: enough, and that ends it.
  let finish = 0, finisher: string | null = null;
  for (const d of state.disks) {
    if (holders.length >= G.maxHolders) break;
    if (d.side !== 'defense' || d.dormant || stunned(d) || holders.some((h) => h.id === d.id)) continue;
    if ((d.block && d.block.untilMs > now) || state.line?.engagements.some((e) => e.rusherId === d.id)) continue;
    const at = { x: d.pos.x - carrier.pos.x, y: d.pos.y - carrier.pos.y };
    if (det.hypot(at.x, at.y) > r + sizeOf(config, d) + G.helpReachYds) continue;
    if (screened(state.disks, d, carrier, config)) continue;
    holders.push({ id: d.id, at });
    const p = hitPower(d, carrier, config);
    if (p > finish) (finish = p), (finisher = d.id);
    events.push({ type: 'wrap', tacklerId: d.id, carrierId: carrier.id, holders: holders.length, timeMs: now });
  }
  const joined = holders.length > kept.length;
  const failed = state.moves?.carrierId === carrier.id && state.moves.active?.outcome === 'held' && state.moves.active.startMs >= grip.sinceMs;
  const next: CarryGrip = {
    ...grip,
    holders,
    downAtMs: Math.min(grip.downAtMs, joined ? now + G.helpMs : grip.downAtMs, failed ? state.moves!.active!.startMs + G.failMs : grip.downAtMs),
    loose: grip.loose && holders.length === 1 && !failed,
    slow: joined ? Math.max(G.minSlow, grip.slow * G.helperSlow) : grip.slow,
    bestY: Math.max(grip.bestY, carrier.pos.y),
  };
  const spots = new Map(holders.map((h) => [h.id, h.at]));
  const disks = state.disks.map((d): Stone => {
    const at = spots.get(d.id);
    return at ? { ...d, pos: { x: carrier.pos.x + at.x, y: carrier.pos.y + at.y }, vel: { x: carrier.vel.x, y: carrier.vel.y } } : d;
  });
  const on: PlayState = { ...state, disks, events, yac: { ...yac, grip: next } };
  const s = joined ? unblocked(on, holders.slice(kept.length).map((h) => h.id), G) : on;
  const finished = finish >= config.next.tk.hit.finishPower;
  if (now < next.downAtMs && !finished) return s;

  const first = diskOf(disks, holders[0]!.id)!;
  if (next.loose) {
    return {
      ...s,
      disks: s.disks.map((d) => (d.id === first.id ? { ...d, stunUntilMs: now + config.yac.tackle.missStunMs, shedUntilMs: now + config.yac.tackle.missStunMs } : d)),
      yac: letGo(yac),
      events: [...events, { type: 'brokenTackle', defenderId: first.id, timeMs: now }],
    };
  }
  // The man whose hit ended it has the tackle; the men who held him up for it helped.
  return finished ? finishHeld(s, diskOf(disks, finisher!)!, config, down, finish) : finishHeld(s, first, config, down);
}

/**
 * A held carrier goes down now, to `tackler` (one of the men on him, or a man who has just dived in), at his forward
 * progress; the others on him are named as helpers. `hit`: how hard the man who ended it hit him, if that is what did.
 */
export function finishHeld(state: PlayState, tackler: Stone, config: ResolvedConfig, down: Down, hit: number | null = null): PlayState {
  const carrier = state.yac?.grip && diskOf(state.disks, state.yac.carrierId);
  if (!carrier) return state;
  const help = state.yac!.grip!.holders.map((h) => h.id).filter((id) => id !== tackler.id);
  const end = down(released(state), { ...carrier, pos: { x: carrier.pos.x, y: furthest(state, carrier) } }, tackler, config, 'wrap', (hit === null ? config.next.tk.hit.wrapJar : jarFactor(hit, config)) * (1 + config.next.tk.grip.stripPerHelper * help.length));
  return help.length ? tag(end, { helperIds: help, ...(hit === null ? {} : { hit }) }) : end;
}

function letGo(yac: CarryState): CarryState {
  const { grip: _off, ...rest } = yac;
  void _off;
  return rest;
}
