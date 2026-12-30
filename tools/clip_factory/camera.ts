/**
 * The vertical clip's camera. The TV rig frames all 22, which on a phone held upright leaves each man a few pixels
 * tall; a clip follows the ball instead: behind the offense, in from wide as the play opens, close on the carrier.
 * The play is a replay, so where the ball goes is known: the path is smoothed both ways and never lags or jerks. Pure.
 */
import type { RenderView } from '../../engine/src';
import type { CamShot } from '../../src/game/free_cam';
import { attackSign, toWorld, type FieldSize } from '../../src/game/frame';
import type { Shot } from './plan';

export interface CameraConfig {
  /** Metres from the ball by what is going on: before the throw or handoff, the ball in the air, a man running with it, over. */
  dist: { set: number; air: number; carry: number; over: number };
  /** A throw: this much farther off for each yard it flies, and how early the look point gets to where it comes down (1: with the ball; higher: ahead of it, so the men waiting are in the picture). */
  throw: { perYd: number; lead: number };
  /** Degrees above the look point, far and near. */
  elevDeg: { far: number; near: number };
  fovDeg: number;
  /** The look point runs this far past the ball, as a share of the distance (the ball sits below the middle, under the words). */
  ahead: number;
  /** Before the throw the look point is this far past the line, yards. */
  pastLineYds: number;
  /** Smoothing, seconds (a Gaussian's sigma): where it looks, how far off it stands. */
  smoothS: { look: number; dist: number };
  /** The camera stays this far inside the end walls: metres past the end line. */
  behindEndM: number;
  close: { dist: number; height: number; look: number; fovDeg: number; /** Round from straight in front of him, degrees. */ sideDeg: number; smoothS: number; /** A man this near the line from the camera to the star is in the way, metres. */ inWayM: number };
}

export const DEFAULT_CAMERA: CameraConfig = {
  dist: { set: 34, air: 25, carry: 15, over: 12 },
  throw: { perYd: 0.12, lead: 2 },
  elevDeg: { far: 19, near: 13 },
  fovDeg: 44,
  ahead: 0.14,
  pastLineYds: 1,
  smoothS: { look: 0.22, dist: 0.45 },
  behindEndM: 7,
  close: { dist: 7, height: 1.7, look: 1.05, fovDeg: 40, sideDeg: 38, smoothS: 0.12, inWayM: 0.9 },
};

export interface Track { tv(ms: number): CamShot; close(ms: number, shot: Shot): CamShot }

export interface TrackInput {
  views: readonly RenderView[];
  start: number;
  tickMs: number;
  offense: 0 | 1;
  size: FieldSize;
  yardM: number;
  /** The spot of the man the close look follows. */
  star: string | null;
}

const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;

/** `xs` (one a tick) at `ms`, smoothed both ways. */
export function smoothAt(xs: readonly number[], ms: number, tickMs: number, sigmaS: number): number {
  const at = ms / tickMs, s = Math.max(0.01, (sigmaS * 1000) / tickMs), r = Math.ceil(s * 3) + 1;
  let sum = 0, w = 0;
  for (let k = Math.floor(at) - r; k <= Math.ceil(at) + r; k++) {
    const g = Math.exp(-0.5 * ((k - at) / s) ** 2);
    sum += g * xs[Math.max(0, Math.min(xs.length - 1, k))]!;
    w += g;
  }
  return sum / w;
}

export function trackOf(i: TrackInput, c: CameraConfig = DEFAULT_CAMERA): Track {
  const views = i.views.slice(i.start), dir = attackSign(i.offense), D = c.dist, end = views.length - 1;
  const at = (p: { x: number; y: number }): { x: number; z: number } => toWorld(p, 0, i.offense, i.size, i.yardM);
  // Each throw's first and last tick, by tick.
  const flight = views.map((v, k) => {
    if (v.ball.status !== 'inFlight') return null;
    let a = k, b = k;
    while (a > 0 && views[a - 1]!.ball.status === 'inFlight') a--;
    while (b < end && views[b]!.ball.status === 'inFlight') b++;
    const p = views[a]!.ball.pos, q = views[b]!.ball.pos;
    return { p, q, u: b > a ? (k - a) / (b - a) : 1, yds: Math.hypot(q.x - p.x, q.y - p.y) };
  });
  const look = views.map((v, k) => {
    const f = flight[k];
    if (f) { const u = 1 - (1 - f.u) ** c.throw.lead; return at({ x: lerp(f.p.x, f.q.x, u), y: lerp(f.p.y, f.q.y, u) }); }
    if (v.ball.status === 'held' && !v.carry) return at({ x: lerp(v.spotX, v.ball.pos.x, 0.6), y: v.losY + c.pastLineYds });
    return at(v.ball.pos);
  });
  const lx = look.map((p) => p.x), lz = look.map((p) => p.z);
  const dist = views.map((v, k) => (k === end ? D.over : flight[k] ? D.air + c.throw.perYd * flight[k]!.yds : v.carry ? D.carry : v.phase === 'presnap' || v.ball.status === 'held' ? D.set : D.over));
  const star = views.map((v) => at(v.players.find((p) => p.id === i.star)?.pos ?? v.ball.pos)), sx = star.map((p) => p.x), sz = star.map((p) => p.z);
  const wallZ = (i.size.totalYds / 2) * i.yardM + c.behindEndM, rad = Math.PI / 180;
  /**
   * Where the close look stands, one side for the whole shot: in front of the way he faces (a catch or a pick: back
   * toward the throw; a run: the way he goes), round to the side with fewer men in the way.
   */
  const sideOf = (shot: Shot, C: CameraConfig['close']): number => {
    const a = Math.max(0, Math.floor(shot.from / i.tickMs)), b = Math.min(end, Math.ceil(shot.to / i.tickMs));
    let landed = -1;
    for (let k = Math.max(1, a); k <= b; k++) if (flight[k - 1] && !flight[k]) landed = k;
    const from = star[a]!, to = star[b]!, thrown = landed > 0 ? at(flight[landed - 1]!.p) : null, him = star[Math.max(0, landed)]!;
    const front = thrown ? Math.atan2(thrown.x - him.x, thrown.z - him.z) : Math.hypot(to.x - from.x, to.z - from.z) > 1 ? Math.atan2(to.x - from.x, to.z - from.z) : dir > 0 ? 0 : Math.PI;
    const inWay = (turn: number): number => {
      let n = 0;
      for (let k = a; k <= b; k++) for (const q of views[k]!.players) {
        if (q.id === i.star) continue;
        const o = at(q.pos), dx = o.x - star[k]!.x, dz = o.z - star[k]!.z, along = dx * Math.sin(turn) + dz * Math.cos(turn);
        if (along > 0.3 && along < C.dist + 1 && Math.abs(dx * Math.cos(turn) - dz * Math.sin(turn)) < C.inWayM) n++;
      }
      return n;
    };
    return [1, -1].map((s) => { const turn = front + s * C.sideDeg * rad; return { turn, n: inWay(turn), across: Math.abs(him.x + Math.sin(turn) * C.dist) }; }).sort((m, n) => m.n - n.n || m.across - n.across)[0]!.turn;
  };
  return {
    tv(ms) {
      const f = (xs: readonly number[], s: number): number => smoothAt(xs, ms, i.tickMs, s);
      const x = f(lx, c.smoothS.look), z = f(lz, c.smoothS.look), d = f(dist, c.smoothS.dist);
      const elev = lerp(c.elevDeg.near, c.elevDeg.far, Math.max(0, Math.min(1, (d - D.over) / (D.set - D.over)))) * rad;
      const lookZ = z + dir * d * c.ahead;
      let back = Math.cos(elev) * d, up = Math.sin(elev) * d;
      // Backed up against an end wall: no farther back, higher instead (the same distance off).
      const room = Math.max(4, wallZ + dir * lookZ);
      if (back > room) { up = Math.sqrt(d * d - room * room); back = room; }
      return { pos: { x: x * 0.92, y: 1 + up, z: lookZ - dir * back }, look: { x, y: 1, z: lookZ }, fov: c.fovDeg };
    },
    close(ms, shot) {
      const C = c.close, p = (t: number): { x: number; z: number } => ({ x: smoothAt(sx, t, i.tickMs, C.smoothS), z: smoothAt(sz, t, i.tickMs, C.smoothS) });
      const here = p(ms), turn = sideOf(shot, C);
      return { pos: { x: here.x + Math.sin(turn) * C.dist, y: C.height, z: here.z + Math.cos(turn) * C.dist }, look: { x: here.x, y: C.look + 0.35, z: here.z }, fov: C.fovDeg };
    },
  };
}
