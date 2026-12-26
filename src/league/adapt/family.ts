/**
 * Concept families: a play program (program.ts) classified by its shape, so the copies and invented variants of one
 * idea count as one idea. A pass is its primary target's route (the first read that has a route), how deep that
 * route goes and roughly how long the QB holds the ball before it's there; a run is its scheme; one of the engine's new
 * plays (`PlayProgram.concept`) is that play (`run:jet_sweep`, `pass:screen_back`, `pass:rpo`). Names and ids never
 * count: two programs with the same shape are the same family, whoever drew them. Pure; every cut point is in
 * `FamilyConfig`.
 *
 * The route type comes from the geometry of the route's waypoints (a bent or mutated route still classifies), read
 * off the last leg (the direction the receiver finishes in) and the stem before it:
 * - `screen`: never gets past the line; `curl`: settles (`end: 'stop'`) or comes back (hitch, curl, comeback);
 * - last leg vertical: `wheel` (released to the flat first), `seam` (finishes inside his start), else `go` (go, fade);
 * - last leg diagonal: inside = `slant` off a short stem, `post` off a longer one; outside = `corner` (or `flat` off a
 *   short stem);
 * - last leg flat across: inside = `cross` (drags, mesh) when shallow, `dig` (in, dig) deeper; outside = `flat` off a
 *   short stem, `out` (out, deep out) off a longer one.
 *
 * Time to throw is an estimate from the program alone (a guess at the engine's timing, not measured): the QB's
 * action (`qbSetSec` by drop, plus a play-action fake and an under-centre drop) plus the time the receiver takes to
 * reach his break at `receiverYps`. A route with one leg "breaks" `openYds` into it.
 */
import { RECEIVER_SLOTS, type Waypoint } from '../../../engine/src';
import { conceptEntry, type PlayProgram, type RouteGene } from './program';

export const ROUTE_TYPES = ['screen', 'flat', 'cross', 'slant', 'out', 'curl', 'dig', 'corner', 'post', 'seam', 'go', 'wheel'] as const;
export type RouteType = (typeof ROUTE_TYPES)[number];
export type DepthBand = 'short' | 'medium' | 'deep';
export type ThrowTime = 'quick' | 'normal' | 'long';

export interface FamilyConfig {
  /** Depth of the primary route (its deepest waypoint, yards): short below `mediumYds`, deep from `deepYds`. */
  mediumYds: number;
  deepYds: number;
  /** Time to throw (seconds): quick below `quickSec`, long from `longSec`. */
  quickSec: number;
  longSec: number;
  /** Seconds the QB's action takes before he can throw, by QB slide id (`default` for any other). */
  qbSetSec: Record<string, number>;
  /** Extra seconds for a play-action fake, and for a QB under centre (depth ≤ `underCentreYds`). */
  fakeSec: number;
  underCentreSec: number;
  underCentreYds: number;
  /** A receiver's speed, yards per second, and how far into a one-leg route he counts as open. */
  receiverYps: number;
  openYds: number;
  /** A route whose deepest point is below this (yards) is a screen. */
  screenMaxYds: number;
  /** A leg is vertical when |dx| ≤ this × dy, flat across when |dy| ≤ this × |dx|. */
  verticalRatio: number;
  flatRatio: number;
  /** Stems shorter than this (yards) make a slant (not a post). */
  shortStemYds: number;
  /** An outside-breaking route off a stem shorter than this (yards) is a flat (not an out or a corner). */
  flatStemYds: number;
  /** Crossers: an inside-breaking flat route shallower than this (yards) is a cross, deeper a dig. */
  crossMaxYds: number;
  /** A vertical finish that ends this far inside where it started (yards) is a seam. */
  seamInsideYds: number;
  /** A wheel: first waypoint at least this far outside and no deeper than `wheelReleaseDy`. */
  wheelReleaseDx: number;
  wheelReleaseDy: number;
  /** Run families by the engine's run id (anything else: `run:<runId>`). */
  runSchemes: Record<string, string>;
  /**
   * New plays' families by the engine's entry id (`PlayProgram.concept.play`; anything else: the entry id), after
   * `run:` or `pass:`: what the play is, whoever runs it and however its other routes were bent.
   */
  concepts: Record<string, string>;
}

export const DEFAULT_FAMILY_CONFIG: FamilyConfig = {
  mediumYds: 5, deepYds: 15,
  quickSec: 1.5, longSec: 2.5,
  qbSetSec: { drop: 0.6, hold: 0.3, slideLeft: 0.7, slideRight: 0.7, bootWeak: 1.2, bootStrong: 1.2, bootLeft: 1.2, bootRight: 1.2, default: 0.6 },
  fakeSec: 0.4, underCentreSec: 0.3, underCentreYds: 2,
  receiverYps: 8, openYds: 12,
  screenMaxYds: 0.5,
  verticalRatio: 0.35, flatRatio: 0.5,
  shortStemYds: 5, flatStemYds: 3, crossMaxYds: 6, seamInsideYds: 1,
  wheelReleaseDx: 2, wheelReleaseDy: 3,
  runSchemes: {
    insideZone: 'inside_zone', outsideZone: 'outside_zone', sweep: 'perimeter', toss: 'perimeter',
    power: 'power', counter: 'counter', iso: 'iso', draw: 'draw', directPower: 'qb_run',
  },
  concepts: {
    readOption: 'read_option', rpoGlance: 'rpo', rpoStick: 'rpo', jetSweep: 'jet_sweep', endAround: 'end_around', reverse: 'reverse',
    rbScreen: 'screen_back', bubbleScreen: 'screen_bubble', tunnelScreen: 'screen_tunnel', teScreen: 'screen_tight_end', paPostCross: 'shot',
  },
};

/** The parts of a program a family is read from (what a records file keeps to re-derive families later). */
export interface PrimaryRoute { slot: string; route: RouteGene }

/** The primary target: the first read whose slot has a route (else the first slot with one). */
export function primaryRoute(p: PlayProgram): PrimaryRoute | null {
  const g = p.pass;
  if (!g) return null;
  for (const s of [...g.reads, ...RECEIVER_SLOTS]) { const r = g.routes[s]; if (r && r.waypoints.length) return { slot: s, route: r }; }
  return null;
}

const dist = (a: { dx: number; dy: number }, b: { dx: number; dy: number }): number => Math.hypot(b.dx - a.dx, b.dy - a.dy);

/** The route's type, from its waypoints (see the file comment). */
export function routeType(r: RouteGene, cfg: FamilyConfig = DEFAULT_FAMILY_CONFIG): RouteType {
  const pts: Waypoint[] = [{ dx: 0, dy: 0 }, ...r.waypoints];
  const last = pts[pts.length - 1]!, prev = pts[pts.length - 2]!, first = pts[1]!;
  const deepest = Math.max(...pts.map((w) => w.dy));
  if (deepest < cfg.screenMaxYds) return 'screen';
  const dx = last.dx - prev.dx, dy = last.dy - prev.dy;
  if (r.end === 'stop' || (dy < 0 && -dy > cfg.flatRatio * Math.abs(dx))) return 'curl';
  const stem = prev.dy;
  if (dy > 0 && Math.abs(dx) <= cfg.verticalRatio * dy) {
    if (first.dx >= cfg.wheelReleaseDx && first.dy <= cfg.wheelReleaseDy && pts.length > 2) return 'wheel';
    return last.dx <= -cfg.seamInsideYds ? 'seam' : 'go';
  }
  if (Math.abs(dy) <= cfg.flatRatio * Math.abs(dx)) {
    if (dx < 0) return last.dy < cfg.crossMaxYds ? 'cross' : 'dig';
    return stem < cfg.flatStemYds ? 'flat' : 'out';
  }
  // Diagonal.
  if (dx < 0) return stem < cfg.shortStemYds ? 'slant' : 'post';
  return stem < cfg.flatStemYds ? 'flat' : 'corner';
}

/** How deep the route goes: its deepest waypoint. */
export function depthBand(r: RouteGene, cfg: FamilyConfig = DEFAULT_FAMILY_CONFIG): DepthBand {
  const d = Math.max(0, ...r.waypoints.map((w) => w.dy));
  return d >= cfg.deepYds ? 'deep' : d >= cfg.mediumYds ? 'medium' : 'short';
}

/** Seconds from the snap to the throw, estimated (see the file comment). */
export function throwSeconds(p: PlayProgram, r: RouteGene, cfg: FamilyConfig = DEFAULT_FAMILY_CONFIG): number {
  const g = p.pass!;
  let t = cfg.qbSetSec[g.qbSlideId] ?? cfg.qbSetSec['default'] ?? 0;
  if (g.fakeRunId) t += cfg.fakeSec;
  if (p.formation.qbDepthYds <= cfg.underCentreYds) t += cfg.underCentreSec;
  const pts: Waypoint[] = [{ dx: 0, dy: 0 }, ...r.waypoints];
  // The break: the start of the last leg; a stop route's turn is its deepest point; a one-leg route opens `openYds` in.
  let breakAt = pts.length - 2;
  if (r.end === 'stop') { let k = 1; for (let i = 1; i < pts.length; i++) if (pts[i]!.dy > pts[k]!.dy) k = i; breakAt = k; }
  let secs = 0;
  for (let i = 1; i <= breakAt; i++) secs += dist(pts[i - 1]!, pts[i]!) / (cfg.receiverYps * Math.max(0.1, pts[i]!.speed ?? 1));
  if (breakAt === 0) secs = Math.min(cfg.openYds, dist(pts[0]!, pts[1]!)) / (cfg.receiverYps * Math.max(0.1, pts[1]!.speed ?? 1));
  return t + secs;
}

export function throwBand(sec: number, cfg: FamilyConfig = DEFAULT_FAMILY_CONFIG): ThrowTime {
  return sec < cfg.quickSec ? 'quick' : sec >= cfg.longSec ? 'long' : 'normal';
}

/** A program's family: `pass:<route>/<depth>/<time to throw>` or `run:<scheme>`. */
export function familyOf(p: PlayProgram, cfg: FamilyConfig = DEFAULT_FAMILY_CONFIG): string {
  // A new play is its own family (the engine's design, not its other routes): `run:jet_sweep`, `pass:screen_back`.
  if (p.concept && conceptEntry(p)) return `${p.kind}:${cfg.concepts?.[p.concept.play] ?? p.concept.play}`;
  if (p.kind === 'run') { const id = p.run?.runId ?? 'unknown'; return `run:${cfg.runSchemes[id] ?? id}`; }
  const pr = primaryRoute(p);
  if (!pr) return 'pass:none';
  return `pass:${routeType(pr.route, cfg)}/${depthBand(pr.route, cfg)}/${throwBand(throwSeconds(p, pr.route, cfg), cfg)}`;
}
