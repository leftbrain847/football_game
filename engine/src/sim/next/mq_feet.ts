/**
 * The engine's own passer moves his feet (`config.next.mq.feet`): once a rusher comes free near him he steps up, slides
 * or gives ground to whatever leaves the most room, then sets again when nobody free is near. It steers him the way a
 * person's stick does (`qb.move`, sim/pocket.ts), so his speed, the throw on the move and the line crossing are the same
 * rules. No rolls: a logged snap replays. Pure.
 */
import type { ResolvedConfig } from '../../config/game';
import * as det from '../../math/det';
import type { Vec } from '../../math/vec';
import { pocketSpeed } from '../pocket';
import { diskParams } from '../diskParams';
import { ratingDelta, ratingFactor } from '../ratings';
import { holder, type PlayState, type Stone } from '../state';
import { engagementOf } from '../trenches';

/** The ways he can go: standing still, then the eight points of the compass, upfield first. */
const D = 0.7071067811865476;
const WAYS: readonly Vec[] = [{ x: 0, y: 0 }, { x: 0, y: 1 }, { x: D, y: D }, { x: -D, y: D }, { x: 1, y: 0 }, { x: -1, y: 0 }, { x: D, y: -D }, { x: -D, y: -D }, { x: 0, y: -1 }];

const gap = (a: Vec, b: Vec): number => det.hypot(a.x - b.x, a.y - b.y);

/** The rushers who can get him: free (off their blocks and on their feet) and blocked. */
function rushersNow(state: PlayState): { free: Stone[]; blocked: Stone[] } {
  const free: Stone[] = [], blocked: Stone[] = [];
  for (const id of state.line?.rushers ?? []) {
    const r = state.disks.find((d) => d.id === id);
    if (!r || (r.stunUntilMs !== null && r.stunUntilMs > state.timeMs)) continue;
    (engagementOf(state.line, id) ? blocked : free).push(r);
  }
  return { free, blocked };
}

/** Does he feel this free rusher: near enough, and nearer still for a man behind him. */
export function feels(qb: Stone, r: Stone, config: ResolvedConfig): boolean {
  const F = config.next.mq.feet;
  const reach = F.feelYds * ratingFactor(qb, 'awareness', F.perAwareness, config.ratings) * (r.pos.y < qb.pos.y ? F.behindShare : 1);
  return gap(qb.pos, r.pos) <= reach;
}

/** The best way out from here (a point of `WAYS`), as his feet see it. */
export function wayOut(state: PlayState, qb: Stone, config: ResolvedConfig): Vec {
  const F = config.next.mq.feet;
  const { free, blocked } = rushersNow(state);
  const speed = pocketSpeed(state, qb, config) * F.share;
  const now = state.qb.move ?? WAYS[0]!;
  let best = WAYS[0]!, worth = Number.NEGATIVE_INFINITY;
  for (const w of WAYS) {
    const to = { x: qb.pos.x + w.x * speed * F.lookS, y: qb.pos.y + w.y * speed * F.lookS };
    const depth = state.losY - to.y;
    if ((w.x !== 0 || w.y !== 0) && (depth < F.lineYds || depth > F.deepestYds)) continue;
    let room = F.roomYds;
    for (const r of free) {
      // Carried on by his own speed, then at him with what is left of the look ahead.
      const at = { x: r.pos.x + r.vel.x * F.lookS * F.carry, y: r.pos.y + r.vel.y * F.lookS * F.carry };
      const reach = det.hypot(r.vel.x, r.vel.y) * F.lookS * (1 - F.carry);
      room = Math.min(room, gap(at, to) - reach);
    }
    for (const r of blocked) room = Math.min(room, gap(r.pos, to) + F.blockedYds);
    const moving = w.x !== 0 || w.y !== 0;
    const v = room
      - (moving ? F.cost.step : 0)
      - (now.x * w.x + now.y * w.y < 0 ? F.cost.turn : 0)
      - F.cost.perYdDeeper * Math.max(0, qb.pos.y - to.y)
      - F.cost.perYdWide * Math.max(0, Math.abs(to.x - state.spotX) - F.wideYds);
    if (v > worth) { worth = v; best = w; }
  }
  return best;
}

/** The clearest lane to run through (a unit vector), or `null` when every way is shut. */
export function escapeLane(state: PlayState, qb: Stone, config: ResolvedConfig): Vec | null {
  const X = config.next.mq.escape;
  const me = diskParams(config, qb);
  const speed = me.maxSpeed * X.speedShare;
  // Already running, he squeezes through what he wouldn't have started for.
  const lane = X.laneYds * (state.qb.escaping ? X.keepShare : 1), margin = X.marginS - (state.qb.escaping ? X.keepS : 0);
  let best: Vec | null = null, most = 0;
  for (const deg of X.angles) {
    const a = (deg * Math.PI) / 180, u = { x: det.sin(a), y: det.cos(a) };
    const far = (state.losY + X.pastYds - qb.pos.y) / u.y;
    const end = { x: qb.pos.x + u.x * far, y: qb.pos.y + u.y * far };
    if (end.x < 1 || end.x > config.sport.field.widthYds - 1) continue;
    // What he has along the lane now, then up to speed.
    const v0 = Math.max(0, Math.min(speed, qb.vel.x * u.x + qb.vel.y * u.y));
    const run = (speed * speed - v0 * v0) / (2 * me.accel);
    const mine = far <= run ? (Math.sqrt(v0 * v0 + 2 * me.accel * far) - v0) / me.accel : (speed - v0) / me.accel + (far - run) / speed;
    let clear = Number.POSITIVE_INFINITY, open = true;
    for (const d of state.disks) {
      if (d.side !== 'defense') continue;
      if (engagementOf(state.line, d.id)) {
        // How far the lane passes from him.
        const t = Math.max(0, Math.min(far, (d.pos.x - qb.pos.x) * u.x + (d.pos.y - qb.pos.y) * u.y));
        clear = Math.min(clear, det.hypot(qb.pos.x + u.x * t - d.pos.x, qb.pos.y + u.y * t - d.pos.y));
        open = open && clear >= lane;
      } else open = open && gap(d.pos, end) / diskParams(config, d).maxSpeed + (state.line?.rushers.includes(d.id) ? 0 : X.coverS) > mine + margin;
      if (!open) break;
    }
    if (open && Math.min(clear, X.laneYds * 3) > most) { most = Math.min(clear, X.laneYds * 3); best = u; }
  }
  return best;
}

/** One tick of his feet: the state with `qb.move` set, or as it was. While they are his own doing, `qb.escaping` is there (true on the run through a lane). */
export function passerFeet(state: PlayState, config: ResolvedConfig): PlayState {
  if (!config.next.mq.enabled || !config.qb.pocket.enabled || config.qb.policy === 'player' || state.call.type !== 'pass' || state.yac || state.qb.windup || state.line?.mode !== 'pass') return state;
  const qb = holder(state);
  if (!qb || qb.role !== 'QB') return state;
  const F = config.next.mq.feet, X = config.next.mq.escape, move = state.qb.move ?? null;
  const elapsed = state.timeMs - (state.snapTimeMs ?? state.timeMs);
  // Still on his drop, or booting: that is the play's.
  if (!move && (elapsed < F.fromMs || det.hypot(qb.vel.x, qb.vel.y) >= F.droppedYdsPerS)) return state;
  const near = rushersNow(state).free.some((r) => feels(qb, r, config));
  // Off and running: he keeps to a lane while there is one, and is back in the pocket when it shuts.
  if (config.qb.scramble.enabled && (state.qb.escaping || near || elapsed >= X.fromMs - X.perSpeedMs * ratingDelta(qb, 'speed', config.ratings))) {
    const lane = escapeLane(state, qb, config);
    if (lane) return { ...state, qb: { ...state.qb, move: lane, escaping: true } };
  }
  // Nobody free near him: his feet set again. A step that isn't his own doing (`next.ol` climbs the pocket) is left alone.
  if (!near) {
    if (state.qb.escaping === undefined) return state;
    const { escaping: _, ...rest } = state.qb;
    return { ...state, qb: { ...rest, move: { x: 0, y: 0 } } };
  }
  // He picks again every `pickMs`; between picks he keeps going.
  const every = Math.max(1, Math.round(F.pickMs / config.sim.tickMs));
  if (state.qb.escaping === false && move && (move.x !== 0 || move.y !== 0) && state.tick % every !== 0) return state;
  const w = wayOut(state, qb, config);
  return { ...state, qb: { ...state.qb, move: { x: w.x * F.share, y: w.y * F.share }, escaping: false } };
}
