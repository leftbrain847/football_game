/**
 * The field rule a play is held to: nobody lines up, and no route takes a receiver, closer to a sideline than the
 * engine's formation margin (`formation.sidelineMarginYds`, where the widest receivers line up). The play designer
 * checks alignments with it (`legalityOf`); the league's invented plays (mutate.ts `ideaFrom`) have their route
 * waypoints clamped to it, from each receiver's real alignment with the ball on either hash or in the middle.
 *
 * Why routes too: the engine clamps a waypoint past the sideline onto the boundary, and a receiver run along the very
 * edge of the field is a spot no defense covers. Invention found it (a flat-and-up from the widest receiver aimed two
 * yards out of bounds) and it was among the most-run plays in a league whose scoring ran away. Pure.
 */
import {
  DEFAULT_GAME_CONFIG,
  RECEIVER_SLOTS,
  generateFormation,
  outsideSign,
  resolveConfig,
  slotsOf,
  type GameConfig,
  type PlayState,
} from '../../../engine/src';
import { compileProgram, slotRoutesOf, type PlayProgram, type RouteGene } from './program';

/** How far from the ball (in the middle) a man may line up or a route may go: in from the sideline by `marginYds` (default: the formation's margin). */
export const roomOf = (base: GameConfig = DEFAULT_GAME_CONFIG, marginYds: number = base.formation.sidelineMarginYds): number =>
  base.sport.field.widthYds / 2 - marginYds;

/** A receiver's route as the engine resolves it: his spot, whether dx is mirrored, his route. */
interface Leg { x: number; spotX: number; route: RouteGene }

// `|| 0`: never -0 (a save, JSON, reads it back as 0, and a resumed league must play the same).
const r1 = (v: number): number => Math.round(v * 10) / 10 || 0;

/**
 * Each route of a pass program, once per ball spot (left hash, middle, right hash), with the receiver who runs it:
 * slot routes go to the engine's slot owner (`slotsOf`), a designed play's routes to their man.
 */
function legsOf(p: PlayProgram, base: GameConfig): { key: string; legs: Leg[] }[] {
  const g = p.pass;
  if (p.kind !== 'pass' || !g) return [];
  const cfg = resolveConfig(base, compileProgram(p, 1, 0)), w = cfg.sport.field.widthYds, h = cfg.sport.field.hashFromCenterYds, losY = 30;
  const out = new Map<string, Leg[]>();
  for (const spotX of [w / 2 - h, w / 2, w / 2 + h]) {
    const spots = generateFormation(cfg, losY, spotX);
    const slots = slotsOf({ disks: spots as unknown as PlayState['disks'], spotX });
    const add = (key: string, id: string, route: RouteGene | null | undefined): void => {
      const at = spots.find((s) => s.id === id);
      if (!route || !at) return;
      out.set(key, [...(out.get(key) ?? []), { x: at.pos.x, spotX, route }]);
    };
    if (g.perPlayer) g.perPlayer.forEach((r, i) => add(`man:${i}`, `o${i + 1}`, r));
    else for (const [id, slot] of Object.entries(slots)) add(`slot:${slot}`, id, g.routes[slot]);
  }
  return [...out.entries()].map(([key, legs]) => ({ key, legs }));
}

/** The dx range a waypoint may use so the receiver stays within `room` of the middle from every spot he runs it from (null: none). */
function dxRange(legs: readonly Leg[], mirror: boolean, w: number, room: number): [number, number] | null {
  let lo = -Infinity, hi = Infinity;
  for (const l of legs) {
    const s = mirror ? outsideSign(l.spotX, l.x) : 1;
    // w/2 - room <= x + dx*s <= w/2 + room
    const a = (w / 2 - room - l.x) / s, b = (w / 2 + room - l.x) / s;
    lo = Math.max(lo, Math.min(a, b));
    hi = Math.min(hi, Math.max(a, b));
  }
  return lo <= hi ? [lo, hi] : null;
}

/** Route waypoints that leave the field rule, as `<slot or man>:<waypoint>` (empty: on the field). */
export function offFieldWaypoints(p: PlayProgram, base: GameConfig = DEFAULT_GAME_CONFIG, marginYds?: number): string[] {
  const w = base.sport.field.widthYds, room = roomOf(base, marginYds), out: string[] = [];
  for (const { key, legs } of legsOf(p, base)) {
    const r = legs[0]!.route, range = dxRange(legs, r.mirror !== false, w, room);
    r.waypoints.forEach((wp, i) => { if (!range || wp.dx < range[0] - 0.05 || wp.dx > range[1] + 0.05) out.push(`${key}:${i}`); });
  }
  return out;
}

/**
 * The program with every route waypoint pulled back onto the field (dx clamped, rounded in toward the middle to a
 * tenth of a yard; nothing else changes), or null when some receiver can't run a route anywhere on it. Runs and
 * programs already on the field come back as they are.
 */
export function clampToField(p: PlayProgram, base: GameConfig = DEFAULT_GAME_CONFIG, marginYds?: number): PlayProgram | null {
  if (p.kind !== 'pass' || !p.pass || offFieldWaypoints(p, base, marginYds).length === 0) return p;
  const w = base.sport.field.widthYds, room = roomOf(base, marginYds);
  const q = JSON.parse(JSON.stringify(p)) as PlayProgram, g = q.pass!;
  for (const { key, legs } of legsOf(p, base)) {
    const [kind, k] = key.split(':') as ['man' | 'slot', string];
    const r = kind === 'man' ? g.perPlayer![Number(k)]! : g.routes[k as (typeof RECEIVER_SLOTS)[number]]!;
    const range = dxRange(legs, r.mirror !== false, w, room);
    if (!range) return null;
    // Rounded to a tenth toward the inside of the range, so the clamped point is itself on the field.
    const lo = Math.ceil(range[0] * 10) / 10, hi = Math.floor(range[1] * 10) / 10;
    if (lo > hi) return null;
    r.waypoints = r.waypoints.map((wp) => (wp.dx < lo ? { ...wp, dx: r1(lo) } : wp.dx > hi ? { ...wp, dx: r1(hi) } : wp));
  }
  // Only dx moved, so the play's depth stands; a designed play's slot routes follow its men's.
  if (g.perPlayer) g.routes = slotRoutesOf(q.formation, g.perPlayer);
  return q;
}
