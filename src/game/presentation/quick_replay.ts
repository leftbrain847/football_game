/**
 * The quick replay after a big play (docs/decisions/next_gameplay.md, lane PT): which snaps earn one, which stretch of
 * the snap it shows and how fast, whom it follows and where its camera stands. It plays the frames the screen drew
 * (src/game/pause_menu.ts `FrameBuffer`) on the live field, so it is the snap that happened: no engine step, no input,
 * nothing logged. A replay's camera is its own; the player's gameplay camera is not touched. Pure: no DOM, no clock.
 */
import type { PlayState, SeriesOutcome, SimEvent, Team } from '../../../engine/src';
import { attackSign, type FieldSize } from '../frame';

export type ReplayAngle = 'sideline' | 'front';

export interface ReplayShot {
  /** From the man followed to the camera along the ground (m), its height (m) and the height it looks at (m). */
  distM: number;
  heightM: number;
  lookM: number;
  /** The lens, degrees top to bottom. */
  fovDeg: number;
}

export interface QuickReplayConfig {
  /** A run or a pass of this many yards earns one. */
  runYds: number;
  passYds: number;
  /** Tacklers beaten (a move that beat him, a broken tackle) on one carry that earn one, with at least `beatenMinYds` gained. */
  beaten: number;
  beatenMinYds: number;
  /** A sack or a stop on the last down earns one. */
  lastDown: number;
  /** Snaps since the last replay before another, so the rhythm holds. A touchdown, a safety or a turnover doesn't wait. */
  gapSnaps: number;
  /** None in the last this many seconds of a half or the game: the clock is the story then. */
  lateClockS: number;
  /** After the whistle, before it starts (real ms; the ending is always seen first). */
  afterWhistleMs: number;
  /** The stretch shown: from this long before the key moment to this long after the whistle (sim ms). */
  leadMs: number;
  tailMs: number;
  /** Slow motion this long either side of the key moment (sim ms), at this share of real time. */
  slowMs: number;
  slowSpeed: number;
  /** The rest plays at this speed, faster only when the whole would run past `maxMs` (real ms), up to `maxSpeed`. */
  speed: number;
  maxSpeed: number;
  maxMs: number;
  shots: Record<ReplayAngle, { landscape: ReplayShot; portrait: ReplayShot }>;
  /** Sideline: turned this far upfield, so he runs toward and past the camera. Front: this far off straight ahead of him. */
  turnDeg: Record<ReplayAngle, number>;
  /** The camera keeps within this many metres past each sideline (in front of the stands) and end line (short of it: the posts stand on it). */
  roomM: { side: number; end: number };
  /** Front needs this share of its distance clear between where he ends up and that limit; less, and it is the sideline. */
  frontRoom: number;
  /** The camera's glide after him, and its aim's (time constants, s). */
  glideS: number;
  aimS: number;
  /** Where he is drawn, % up the screen. */
  losPct: number;
  /** The wipe in and out: how long, and when in it the screen is covered (real ms). */
  wipeMs: number;
  coverMs: number;
}

export const DEFAULT_QUICK_REPLAY: QuickReplayConfig = {
  runYds: 15, passYds: 25, beaten: 2, beatenMinYds: 8, lastDown: 4,
  gapSnaps: 3, lateClockS: 120,
  afterWhistleMs: 1300,
  leadMs: 1500, tailMs: 900,
  slowMs: 380, slowSpeed: 0.4,
  speed: 1, maxSpeed: 2.2, maxMs: 5200,
  shots: {
    sideline: {
      landscape: { distM: 19, heightM: 6.2, lookM: 1.1, fovDeg: 26 },
      portrait: { distM: 25, heightM: 9, lookM: 1.1, fovDeg: 34 },
    },
    front: {
      landscape: { distM: 20, heightM: 6.4, lookM: 1.1, fovDeg: 26 },
      portrait: { distM: 25, heightM: 9, lookM: 1.1, fovDeg: 34 },
    },
  },
  turnDeg: { sideline: 32, front: 24 },
  roomM: { side: 12, end: -1 },
  frontRoom: 0.8,
  glideS: 0.35, aimS: 0.12,
  losPct: 44,
  wipeMs: 520, coverMs: 240,
};

/** What the choice reads: the snap's record and events, and the game round it. */
export interface ReplayFacts {
  outcome: SeriesOutcome;
  yards: number;
  events: readonly SimEvent[];
  /** The down it was (1 to 4). */
  down: number;
  /** Snaps since the last replay (Infinity: none yet). */
  since: number;
  /** The hurry-up is on, or the snap was a spike. */
  hurry: boolean;
  /** A clocked game's quarter seconds left when a half or the game is ending in it; null otherwise. */
  halfLeftS: number | null;
}

export type ReplayWhy = 'touchdown' | 'turnover' | 'big' | 'moves' | 'stop';

/** Men beaten on the carry: each defender once. */
export function beatenMen(events: readonly SimEvent[]): number {
  const men = new Set<string>();
  for (const e of events) {
    if (e.type === 'brokenTackle') men.add(e.defenderId);
    else if (e.type === 'move' && e.outcome === 'beat' && e.defenderId) men.add(e.defenderId);
  }
  return men.size;
}

/** Why this snap earns a replay, or null: the game just goes on. */
export function replayWorthy(f: ReplayFacts, c: QuickReplayConfig = DEFAULT_QUICK_REPLAY): ReplayWhy | null {
  if (f.hurry || (f.halfLeftS !== null && f.halfLeftS <= c.lateClockS)) return null;
  if (f.outcome === 'touchdown') return 'touchdown';
  if (f.outcome === 'interception' || f.outcome === 'fumbleLost') return 'turnover';
  if (f.outcome === 'safety') return 'stop';
  if (f.since < c.gapSnaps) return null;
  const thrown = f.events.some((e) => e.type === 'catch');
  if (f.yards >= (thrown ? c.passYds : c.runYds)) return 'big';
  if (f.yards >= c.beatenMinYds && beatenMen(f.events) >= c.beaten) return 'moves';
  if (f.outcome === 'turnoverOnDowns' || (f.down >= c.lastDown && f.events.some((e) => e.type === 'sack'))) return 'stop';
  return null;
}

/** The moment the replay is about: when (sim ms), whom it follows, and the angle that shows it best. */
export interface ReplayKey { atMs: number; id: string; angle: ReplayAngle }

/**
 * The key moment of a snap: a pick, a lost ball, a sack; else the catch, unless the run after it was most of the gain;
 * else the last man beaten; else where the carry crossed the line (`losCross`), else the tackle.
 */
export function replayKey(events: readonly SimEvent[], yards: number, losCross: number | null = null): ReplayKey | null {
  const last = <T extends SimEvent['type']>(t: T): Extract<SimEvent, { type: T }> | undefined => [...events].reverse().find((e): e is Extract<SimEvent, { type: T }> => e.type === t);
  const pick = last('interception');
  if (pick) return { atMs: pick.timeMs, id: pick.defenderId, angle: 'sideline' };
  const lost = last('fumble');
  if (lost) return { atMs: lost.timeMs, id: lost.carrierId, angle: 'sideline' };
  const sack = last('sack');
  if (sack) return { atMs: sack.timeMs, id: sack.qbId, angle: 'sideline' };
  const caught = last('catch');
  // Pitched after the catch: the man who got it last is the story, not the one who gave it up.
  const pitched = last('lateral');
  const beat = [...events].reverse().find((e) => e.type === 'brokenTackle' || (e.type === 'move' && e.outcome === 'beat' && !!e.defenderId));
  const carrier = [...events].reverse().map((e) => (e.type === 'tackle' || e.type === 'move' ? e.carrierId : e.type === 'touchdown' ? e.scorerId : e.type === 'handoff' || e.type === 'directSnap' || e.type === 'lateral' ? e.toId : e.type === 'catch' ? e.receiverId : e.type === 'scramble' ? e.qbId : null)).find((id) => id !== null) ?? null;
  // Most of it after the catch, and a man beaten on the way: the run is the story.
  if (caught && !(pitched && pitched.timeMs > caught.timeMs) && !(beat && beat.timeMs > caught.timeMs && yards - caught.yards > caught.yards)) return { atMs: caught.timeMs, id: caught.receiverId, angle: 'sideline' };
  if (!carrier) {
    const miss = last('incomplete');
    const id = miss?.defenderId ?? miss?.targetId ?? null;
    return miss && id ? { atMs: miss.timeMs, id, angle: 'sideline' } : null;
  }
  const end = last('touchdown') ?? last('tackle');
  const own = beat && !(pitched && pitched.timeMs > beat.timeMs) ? beat : null;
  const atMs = own?.timeMs ?? pitched?.arriveMs ?? losCross ?? end?.timeMs ?? null;
  return atMs === null ? null : { atMs, id: carrier, angle: 'front' };
}

/** When the ball, carried, first crossed the line of scrimmage (sim ms), or null. */
export function losCrossedAt(states: readonly PlayState[]): number | null {
  for (const s of states) {
    const id = s.yac?.carrierId;
    const d = id ? s.disks.find((x) => x.id === id) : undefined;
    if (d && d.pos.y > s.losY) return s.timeMs;
  }
  return null;
}

/** One stretch at one speed (sim ms). */
export interface ReplayPart { fromMs: number; toMs: number; speed: number }
export interface ReplayPlan { key: ReplayKey; parts: ReplayPart[]; startMs: number; endMs: number; /** Real ms, start to end. */ lengthMs: number }

/** The stretch and its speeds: slow round the key moment; the rest sped up only as far as `maxMs` needs. */
export function planReplay(key: ReplayKey, snapMs: number, whistleMs: number, c: QuickReplayConfig = DEFAULT_QUICK_REPLAY): ReplayPlan {
  const startMs = Math.max(snapMs, Math.min(key.atMs, whistleMs) - c.leadMs), endMs = whistleMs + c.tailMs;
  const a = Math.min(endMs, Math.max(startMs, key.atMs - c.slowMs)), b = Math.max(a, Math.min(endMs, key.atMs + c.slowMs));
  const slow = (b - a) / c.slowSpeed, rest = a - startMs + (endMs - b);
  const room = c.maxMs - slow;
  const speed = Math.min(c.maxSpeed, Math.max(c.speed, room > 0 ? rest / room : c.maxSpeed));
  const parts = [{ fromMs: startMs, toMs: a, speed }, { fromMs: a, toMs: b, speed: c.slowSpeed }, { fromMs: b, toMs: endMs, speed }].filter((p) => p.toMs > p.fromMs);
  return { key, parts, startMs, endMs, lengthMs: parts.reduce((n, p) => n + (p.toMs - p.fromMs) / p.speed, 0) };
}

/** `realMs` into the replay: the sim time shown, and whether it is over. */
export function replayAt(p: ReplayPlan, realMs: number): { simMs: number; done: boolean } {
  let left = Math.max(0, realMs);
  for (const q of p.parts) {
    const long = (q.toMs - q.fromMs) / q.speed;
    if (left < long) return { simMs: q.fromMs + left * q.speed, done: false };
    left -= long;
  }
  return { simMs: p.endMs, done: true };
}

/** The two frames round `simMs` and how far between them. Past the last frame it holds there. */
export function framesAt(states: readonly Pick<PlayState, 'timeMs'>[], simMs: number): { prev: number; curr: number; alpha: number } {
  const last = states.length - 1;
  let lo = 0, hi = last;
  while (lo < hi) {
    const m = (lo + hi + 1) >> 1;
    if (states[m]!.timeMs <= simMs) lo = m; else hi = m - 1;
  }
  const next = Math.min(last, lo + 1), a = states[lo]!.timeMs, b = states[next]!.timeMs;
  return { prev: lo, curr: next, alpha: b > a ? Math.min(1, Math.max(0, (simMs - a) / (b - a))) : 1 };
}

/** The key's angle where the field allows it: close to the end line there is no room ahead of him, so from the sideline. */
export function roomyAngle(key: ReplayKey, states: readonly PlayState[], field: { size: FieldSize; yardM: number }, c: QuickReplayConfig = DEFAULT_QUICK_REPLAY): ReplayAngle {
  if (key.angle !== 'front') return key.angle;
  const y = Math.max(...states.map((s) => s.disks.find((d) => d.id === key.id)?.pos.y ?? 0));
  const ahead = (field.size.totalYds - y) * field.yardM + c.roomM.end;
  const needs = Math.max(c.shots.front.landscape.distM, c.shots.front.portrait.distM) * Math.cos((c.turnDeg.front * Math.PI) / 180);
  return ahead >= needs * c.frontRoom ? 'front' : 'sideline';
}

type P3 = { x: number; y: number; z: number };
export interface ReplayCamera { pos: P3; look: P3; fovDeg: number }

/**
 * Where the camera stands for a man at `at` (world m): to one side of him with the field behind,
 * or ahead of him looking back. Kept in front of the stands; brought nearer by that, the lens opens to hold his size.
 */
export function replayShot(at: { x: number; z: number }, angle: ReplayAngle, offense: Team, side: 1 | -1, landscape: boolean, field: { size: FieldSize; yardM: number }, c: QuickReplayConfig = DEFAULT_QUICK_REPLAY): ReplayCamera {
  const s = c.shots[angle][landscape ? 'landscape' : 'portrait'], t = (c.turnDeg[angle] * Math.PI) / 180, up = attackSign(offense);
  const dir = angle === 'sideline' ? { x: side * Math.cos(t), z: up * Math.sin(t) } : { x: side * Math.sin(t), z: up * Math.cos(t) };
  const maxX = (field.size.widthYds / 2) * field.yardM + c.roomM.side, maxZ = (field.size.totalYds / 2) * field.yardM + c.roomM.end;
  const x = Math.max(-maxX, Math.min(maxX, at.x + dir.x * s.distM)), z = Math.max(-maxZ, Math.min(maxZ, at.z + dir.z * s.distM));
  const near = Math.max(4, Math.hypot(x - at.x, z - at.z));
  const fovDeg = Math.min(60, (Math.atan((Math.tan((s.fovDeg * Math.PI) / 360) * s.distM) / near) * 360) / Math.PI);
  return { pos: { x, y: s.heightM, z }, look: { x: at.x, y: s.lookM, z: at.z }, fovDeg };
}

/** The side the camera stands on, held for the whole replay: across the field from the sideline he is nearer, so the clamp never crowds him. */
export const replaySide = (atX: number): 1 | -1 => (atX > 0 ? -1 : 1);

const ease = (from: number, to: number, dtS: number, tau: number): number => (tau > 0 ? from + (to - from) * (1 - Math.exp(-dtS / tau)) : to);

/** The camera a frame on: gliding after its shot, the aim quicker than the feet. No last camera: there at once. */
export function glideTo(was: ReplayCamera | null, to: ReplayCamera, dtS: number, c: QuickReplayConfig = DEFAULT_QUICK_REPLAY): ReplayCamera {
  if (!was) return to;
  const mix = (a: P3, b: P3, tau: number): P3 => ({ x: ease(a.x, b.x, dtS, tau), y: ease(a.y, b.y, dtS, tau), z: ease(a.z, b.z, dtS, tau) });
  return { pos: mix(was.pos, to.pos, c.glideS), look: mix(was.look, to.look, c.aimS), fovDeg: ease(was.fovDeg, to.fovDeg, dtS, c.glideS) };
}
