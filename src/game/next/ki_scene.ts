/**
 * A kick on the field (lane KI): where the 22 line up, how they move while it is struck and in the air, and where the
 * camera stands. Built as the render views the field already draws (`FieldPlay.frame`), so nothing here is simmed and
 * nothing here decides the kick (src/game/next/ki_flight.ts draws what the engine did). Yards, the kicking team's frame.
 */
import type { BallView, PlayerView, RenderView, ResolvedConfig, SeriesState } from '../../../engine/src';
import { kickLine, type KickFlight } from './ki_flight';

export type KickCall = 'punt' | 'fieldGoal' | 'extraPoint' | 'kickoff';

export interface SceneConfig {
  /** The snap to the holder or the punter, in seconds from the thumb going down. */
  snapS: { place: number; punt: number };
  /** From letting go to the foot meeting the ball, in seconds. */
  strideS: { place: number; punt: number };
  /** A kickoff's run-up, in seconds. */
  runUpS: number;
  /** How far behind the line it is struck, and how far across from the ball (the holder's spot), in yards. */
  strikeBackYds: { place: number; punt: number };
  /** The picture holds this long after a place kick passes the posts, or a punt comes down. */
  holdS: { place: number; punt: number };
  /** Cover men run this fast, and the returner drifts under it this fast, yards a second. */
  coverYdsPerS: number;
  driftYdsPerS: number;
  returnYdsPerS: number;
  camera: Record<'place' | 'punt', { backYds: number; upYds: number; fovDeg: { portrait: number; landscape: number }; aimUpYds: number }>;
  /** A punt climbs out of the picture: the camera never looks up past this, in yards, so the landing stays in it. */
  lookUpYds: number;
  /** In the air: the camera follows this share of the ball's way up the field. */
  follow: { place: number; punt: number };
}

export const DEFAULT_SCENE: SceneConfig = {
  snapS: { place: 0.45, punt: 0.6 },
  strideS: { place: 0.32, punt: 0.3 },
  runUpS: 1.05,
  strikeBackYds: { place: 7, punt: 13 },
  holdS: { place: 0.9, punt: 0.7 },
  coverYdsPerS: 7.2,
  driftYdsPerS: 5,
  returnYdsPerS: 7,
  camera: {
    place: { backYds: 12, upYds: 4.6, fovDeg: { portrait: 46, landscape: 30 }, aimUpYds: 0.5 },
    punt: { backYds: 12, upYds: 5.5, fovDeg: { portrait: 52, landscape: 34 }, aimUpYds: 0 },
  },
  lookUpYds: 7,
  follow: { place: 0.3, punt: 0.66 },
};

interface Vec { x: number; y: number }
type Man = { id: string; side: 'offense' | 'defense'; role: PlayerView['role']; home: Vec };

export interface KickLineUp {
  call: KickCall;
  kind: 'place' | 'punt';
  losY: number;
  spotX: number;
  widthYds: number;
  strike: Vec;
  men: Man[];
  kickerId: string;
  holderId: string | null;
  returnerId: string | null;
}

/** The two units' spots: `ids` are the figures on the field now, in order (any eleven a side do). */
export function kickLineUp(call: KickCall, from: SeriesState, config: ResolvedConfig, ids: { offense: PlayerView[]; defense: PlayerView[] }, c: SceneConfig = DEFAULT_SCENE): KickLineUp {
  const kind = call === 'punt' || call === 'kickoff' ? 'punt' : 'place', F = config.sport.field;
  const losY = kickLine(call, from, config), spotX = call === 'extraPoint' || call === 'kickoff' ? F.widthYds / 2 : from.drive.spotX;
  const strike = { x: spotX, y: losY - (call === 'kickoff' ? 0 : c.strikeBackYds[kind]) };
  // Big men on the line first, the quarterback and backs behind it.
  const order = (a: PlayerView): number => (['OL', 'DL', 'TE', 'LB', 'WR', 'CB', 'S', 'RB', 'QB'].indexOf(a.role) + 10) % 10;
  const off = [...ids.offense].sort((a, b) => order(a) - order(b)), def = [...ids.defense].sort((a, b) => order(a) - order(b));
  const gap = kind === 'punt' ? 1.7 : 1.15, line = kind === 'punt' ? 7 : 9;
  const O: Vec[] = Array.from({ length: line }, (_, i) => ({ x: spotX + (i - (line - 1) / 2) * gap, y: losY - 0.9 - (Math.abs(i - (line - 1) / 2) > 3.2 ? 0.8 : 0) }));
  const D: Vec[] = Array.from({ length: 8 }, (_, i) => ({ x: spotX + (i - 3.5) * gap * 1.02, y: losY + 0.9 }));
  if (call === 'kickoff') {
    // Ten abreast behind the ball, a front of seven across from them, three and the returner deep.
    const abreast = (n: number, y: number, inset: number): Vec[] => Array.from({ length: n }, (_, i) => ({ x: inset + ((F.widthYds - 2 * inset) * i) / (n - 1), y }));
    O.splice(0, O.length, ...abreast(10, losY - 4, 4));
    D.splice(0, D.length, ...abreast(7, losY + 12, 9), ...abreast(3, losY + 38, 15), { x: spotX, y: F.endZoneYds + F.lengthYds - 2 });
  } else if (kind === 'punt') {
    O.push({ x: 5, y: losY - 0.6 }, { x: F.widthYds - 5, y: losY - 0.6 }, { x: spotX + 1.5, y: losY - 6 });
    D.splice(6);
    const deep = Math.min(losY + 44, F.endZoneYds + F.lengthYds - 2);
    D.push({ x: 5.6, y: losY + 1.2 }, { x: F.widthYds - 5.6, y: losY + 1.2 }, { x: spotX - 6, y: losY + 6 }, { x: spotX + 6, y: losY + 6 }, { x: spotX, y: deep });
  } else {
    O.push({ x: strike.x - 0.9, y: strike.y + 0.1 });
    D.push({ x: spotX - 5, y: losY + 4 }, { x: spotX, y: losY + 5 }, { x: spotX + 5, y: losY + 4 });
  }
  // The kicker last: two steps back and two over.
  O.push(call === 'kickoff' ? { x: strike.x - 1.5, y: strike.y - 6 } : kind === 'punt' ? { x: strike.x, y: strike.y - 1.5 } : { x: strike.x - 1.9, y: strike.y - 2.6 });
  const men: Man[] = [
    ...off.slice(0, O.length).map((p, i): Man => ({ id: p.id, side: 'offense', role: p.role, home: O[i]! })),
    ...def.slice(0, D.length).map((p, i): Man => ({ id: p.id, side: 'defense', role: p.role, home: D[i]! })),
  ];
  const mine = men.filter((m) => m.side === 'offense'), theirs = men.filter((m) => m.side === 'defense');
  return { call, kind, losY, spotX, widthYds: F.widthYds, strike, men, kickerId: mine[mine.length - 1]!.id, holderId: kind === 'place' ? mine[mine.length - 2]!.id : null, returnerId: kind === 'punt' ? theirs[theirs.length - 1]!.id : null };
}

/** The scene's clock: seconds since the thumb went down, and since it let go (null: not yet). */
export interface SceneTime { held: number | null; struck: number | null }

/** The return a punt gets on the screen when it isn't played: from the catch, straight up for its yards. */
export interface DrawnReturn { yds: number }

const lerp = (a: number, b: number, u: number): number => a + (b - a) * u;
const clamp01 = (u: number): number => Math.max(0, Math.min(1, u));
const toward = (a: Vec, b: Vec, yds: number): Vec => {
  const d = Math.hypot(b.x - a.x, b.y - a.y);
  return d <= yds || d === 0 ? b : { x: a.x + ((b.x - a.x) * yds) / d, y: a.y + ((b.y - a.y) * yds) / d };
};

/** How long the whole picture runs from letting go, in seconds. */
export function sceneSeconds(l: KickLineUp, f: KickFlight, ret: DrawnReturn = { yds: 0 }, c: SceneConfig = DEFAULT_SCENE): number {
  const air = f.kind === 'place' ? Math.min(f.seconds, (f.atPosts ?? f.seconds)) : f.seconds;
  return c.strideS[l.kind] + air + ret.yds / c.returnYdsPerS + c.holdS[l.kind];
}

/** Where everyone and the ball are at `t`. */
function placesAt(l: KickLineUp, t: SceneTime, f: KickFlight | null, ret: DrawnReturn, c: SceneConfig): { men: Map<string, Vec>; ball: BallView; snapped: boolean } {
  const held = t.held ?? 0, snap = c.snapS[l.kind], stride = c.strideS[l.kind];
  const air = t.struck === null ? -1 : t.struck - stride;
  // A quick release still waits for the snap to get there: the stride starts from it.
  const snapped = t.held !== null, push = snapped ? clamp01(held / 1.2) : 0;
  const men = new Map<string, Vec>();
  for (const m of l.men) {
    let p = m.home;
    const front = Math.abs(m.home.y - l.losY) < 2;
    if (l.call === 'kickoff' && snapped && m.side === 'offense' && !(f && air > 0)) {
      // The run-up: he goes from the snap's beat to the ball as the line comes up beside it.
      const u = clamp01(held / c.runUpS);
      p = m.id === l.kickerId ? { x: lerp(m.home.x, l.strike.x - 0.4, u), y: lerp(m.home.y, l.strike.y - 0.4, u) } : { x: m.home.x, y: m.home.y + 3.4 * u };
    } else if (m.id === l.kickerId && t.struck !== null) p = toward(m.home, { x: l.strike.x - (l.kind === 'place' ? 0.5 : 0), y: l.strike.y - 0.4 }, clamp01(t.struck / stride) * 4 + Math.max(0, t.struck - stride) * 0.8);
    else if (l.kind === 'place' && front && snapped) p = { x: m.home.x, y: m.home.y + (m.side === 'offense' ? 0.15 : -0.55) * push };
    else if (l.kind === 'punt' && f && air > 0 && m.id !== l.returnerId && m.id !== l.kickerId) {
      // Both units go to where it is coming down in lanes that narrow but stay lanes: the men split out get there first,
      // the line behind them in a bow, each blocker a step inside his man and goalside of him.
      const split = Math.abs(m.home.x - l.spotX), wide = split > 12, lane = f.to.x + (m.home.x - l.spotX) * (wide ? 0.22 : 2.1);
      const deep = wide ? 3 : 9 + split * 0.7, spread = f.to.x + (m.home.x - l.spotX) * 0.85;
      const goal = l.call === 'kickoff' && f.to.y - l.losY < 25 ? { x: lerp(m.home.x, f.to.x, 0.82), y: f.to.y + (m.side === 'offense' ? -1.2 : 1.4) + (Math.abs(m.home.x - l.spotX) % 3) * (m.side === 'offense' ? -0.5 : 0.5) } : l.call === 'kickoff' ? { x: spread, y: f.to.y - (m.side === 'offense' ? 46 : 22) } : m.side === 'offense' ? { x: lane, y: f.to.y - deep } : { x: lane + (m.home.x < l.spotX ? 1.3 : -1.3), y: f.to.y - deep + 1.6 };
      goal.x = Math.max(1.5, Math.min(l.widthYds - 1.5, goal.x));
      p = toward(m.home, goal, air * c.coverYdsPerS * (m.side === 'offense' ? 1 : 0.92));
    } else if (l.kind === 'punt' && front && snapped) p = { x: m.home.x, y: m.home.y + (m.side === 'offense' ? -0.4 : -0.7) * push };
    if (f && m.id === l.returnerId && air > 0) {
      const spot = { x: Math.max(1, Math.min(l.widthYds - 1, f.to.x)), y: f.to.y };
      p = toward(m.home, spot, Math.max(air * c.driftYdsPerS, (Math.hypot(spot.x - m.home.x, spot.y - m.home.y) * air) / f.seconds));
      if (air > f.seconds) p = { x: p.x, y: p.y - Math.min(ret.yds, (air - f.seconds) * c.returnYdsPerS) };
    }
    men.set(m.id, p);
  }
  let ball: BallView;
  const at = { x: l.spotX, y: l.losY };
  if (l.call === 'kickoff' && air < 0) ball = { status: 'inFlight', pos: l.strike, height: 0.16, carrierId: null };
  else if (!snapped) ball = { status: 'held', pos: at, height: 0.1, carrierId: null };
  else if (air < 0) {
    const u = clamp01(held / snap);
    if (u < 1) ball = { status: 'inFlight', pos: { x: lerp(at.x, l.strike.x, u), y: lerp(at.y, l.strike.y - (l.kind === 'punt' ? 1.2 : 0), u) }, height: 0.4 + 1.6 * u * (1 - u), carrierId: null };
    else if (l.kind === 'punt') ball = { status: 'held', pos: men.get(l.kickerId)!, height: 1, carrierId: l.kickerId };
    // On the tee of the holder's finger.
    else ball = { status: 'inFlight', pos: l.strike, height: 0.16, carrierId: null };
  } else if (f && l.returnerId && air > f.seconds && ret.yds > 0) ball = { status: 'held', pos: men.get(l.returnerId)!, height: 1, carrierId: l.returnerId };
  else if (f) {
    const b = f.at(air);
    ball = { status: 'inFlight', pos: { x: b.x, y: b.y }, height: Math.max(0.1, b.height), carrierId: null };
  } else ball = { status: 'inFlight', pos: l.strike, height: 0.16, carrierId: null };
  return { men, ball, snapped };
}

/** One frame as the field draws it. `base`: the line-up on the field now (its tick, spot and line to gain). */
export function kickView(l: KickLineUp, base: RenderView, t: SceneTime, f: KickFlight | null, ret: DrawnReturn = { yds: 0 }, c: SceneConfig = DEFAULT_SCENE): RenderView {
  const dt = 1 / 30, now = placesAt(l, t, f, ret, c);
  const was = placesAt(l, { held: t.held === null ? null : Math.max(0, t.held - dt), struck: t.struck === null ? null : Math.max(0, t.struck - dt) }, f, ret, c);
  const clock = t.held ?? 0;
  return {
    ...base,
    tick: Math.round(clock * 60), timeMs: clock * 1000, phase: now.snapped ? 'live' : 'presnap', playType: 'run', playId: null,
    losY: l.losY, firstDownY: l.kind === 'place' || l.call === 'kickoff' ? 1e3 : base.firstDownY, spotX: l.spotX, carry: false, events: [], ball: now.ball,
    players: l.men.map((m): PlayerView => {
      const p = now.men.get(m.id)!, q = was.men.get(m.id)!;
      const vel = { x: (p.x - q.x) / dt, y: (p.y - q.y) / dt }, speed = Math.hypot(vel.x, vel.y);
      const front = Math.abs(m.home.y - l.losY) < 2, ahead = m.side === 'offense' ? Math.PI / 2 : -Math.PI / 2;
      const carries = now.ball.carrierId === m.id;
      return { id: m.id, side: m.side, role: m.role, pos: p, vel, facing: speed > 1.5 ? Math.atan2(vel.y, vel.x) : ahead,
        action: !now.snapped ? (front ? 'stance' : 'idle') : carries && m.id === l.returnerId ? 'carry' : speed > 1.5 ? 'run' : front ? 'block' : 'idle' };
    }),
  };
}

/** The camera: where it stands and what it looks at (yards and height, the kicking team's frame), and its lens. */
export interface KickShot { pos: Vec & { up: number }; look: Vec & { up: number }; fovDeg: number }

/**
 * Behind the kicker, looking through the posts (a punt: up the field). `aim`: how far across the posts (or the landing)
 * the kick is pointed. In the air it goes after the ball and never loses it.
 */
export function kickShot(l: KickLineUp, t: SceneTime, f: KickFlight | null, config: ResolvedConfig, aspect: number, c: SceneConfig = DEFAULT_SCENE): KickShot {
  const F = config.sport.field, end = F.lengthYds + 2 * F.endZoneYds, mid = F.widthYds / 2;
  const C = c.camera[l.kind], fovDeg = aspect < 1 ? C.fovDeg.portrait : C.fovDeg.landscape;
  const goal = l.kind === 'place' ? { x: mid, y: end } : { x: l.spotX, y: Math.min(end, l.losY + 40) };
  // Back along the line from the target through the ball, so the posts sit over the kicker from either hash.
  const d = Math.hypot(goal.x - l.strike.x, goal.y - l.strike.y) || 1, ux = (goal.x - l.strike.x) / d, uy = (goal.y - l.strike.y) / d;
  const home = { x: l.strike.x - ux * C.backYds, y: l.strike.y - uy * C.backYds, up: C.upYds };
  const look0 = { x: goal.x, y: goal.y, up: C.aimUpYds };
  const air = f && t.struck !== null ? t.struck - c.strideS[l.kind] : -1;
  if (!f || air <= 0) return { pos: home, look: look0, fovDeg };
  const b = f.at(air), share = c.follow[l.kind], ease = clamp01(air / 0.5);
  const along = Math.max(0, (b.x - l.strike.x) * ux + (b.y - l.strike.y) * uy) * share;
  const pos = { x: home.x + ux * along, y: home.y + uy * along, up: home.up + (l.kind === 'punt' ? Math.min(9, along * 0.3) : Math.min(2, along * 0.1)) };
  // Place kicks keep the posts in the picture and lean to the ball; a punt is watched all the way.
  const lean = ease * (l.kind === 'punt' ? 0.85 : 0.3);
  return { pos, look: { x: lerp(look0.x, b.x, lean), y: l.kind === 'punt' ? lerp(look0.y, Math.max(b.y, pos.y + 12), lean) : look0.y, up: l.kind === 'punt' ? lerp(look0.up, Math.min(c.lookUpYds, b.height * 0.5), lean) : lerp(look0.up, b.height, lean) }, fovDeg };
}

/** Where a punt struck this hard comes down on average, up the field from the line, in yards (the landing mark). */
export const puntReach = (power: number, config: ResolvedConfig, gross = config.specialTeams.punt.grossYds): number => {
  const M = config.next.ki.meter;
  return gross * Math.max(M.punt.minShare, 1 + M.evenPower - Math.abs(power - 1));
};
