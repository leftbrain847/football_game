import { engagementOf, lineActive, type PlayState, type ResolvedConfig, type Stone, type Vec } from '../../../engine/src';
import type { CatchDot } from '../controls';
import type { NextFeature } from './types';

/** Reading the play (lane RD). It only draws: nothing in the engine reads its layer, so a snap plays the same on or off. */
export const NEXT_RD: NextFeature = {
  id: 'rd',
  title: 'Reading the play',
  note: 'Quiet marks on the turf: a window about to close, the lane to run to, the man about to hit you. They fade as your level goes up.',
  ready: true,
  layer: { next: { rd: { enabled: true } } },
};

/** When each read shows. At most one of each at a time; told apart by shape, never by color alone. */
export interface ReadRules {
  late: {
    /** A window is only worth warning about once it has been at least this open (0-1). */
    minOpen: number;
    /** It counts as closed at this openness. */
    closedAt: number;
    /** Warn when it closes within this long at the pace it is closing now, s. */
    withinS: number;
    /** How much of each tick's change goes into the pace (0-1; lower = steadier). */
    smooth: number;
    /** The pace starts once the QB has held the ball this many ticks. */
    warmTicks: number;
    /** A warning outlasts a pause in the closing this long, ms, so it doesn't blink. It goes at once when the window shuts. */
    holdMs: number;
  };
  lane: {
    /** Headings tried: this many degrees either side of straight upfield, this far apart. */
    spreadDeg: number;
    stepDeg: number;
    /** How far ahead a lane is judged, and how finely, yds. */
    reachYds: number;
    sampleYds: number;
    /** No mark for a lane shorter than this, yds. */
    minYds: number;
    /** What a runner and a chasing defender are taken to run, yd/s, and the defender's time to react, s. */
    runYdsPerS: number;
    chaseYdsPerS: number;
    reactS: number;
    /** A blocked man still fills this much of the lane, yds (a free one, the engine's own tackle reach). */
    blockedYds: number;
    /** Yards a lane loses for a full turn away from the way he runs now (180 degrees). */
    turnCostYds: number;
    /** A new lane has to be this much better to move the mark, yds. */
    switchYds: number;
    /** Share of the way the mark swings to its lane each tick. */
    swing: number;
    /** Share it fades in or out each tick. */
    fade: number;
    /** Already running within this many degrees of it: it settles to this share, so it speaks up only when you should turn. */
    onItDeg: number;
    onItShow: number;
  };
  /** A tackle's reach when the engine's config names none (`yac.tackle.reachYds`), yds. */
  reachYds: number;
  threat: {
    /** The mark comes up when he is this close to contact, s, and goes when he is this far again. */
    showS: number;
    dropS: number;
    /** Another man takes the mark only when he is sooner by this, s. */
    switchS: number;
    /** Slower than this he isn't closing, yd/s. */
    minClosingYdsPerS: number;
  };
}

export const DEFAULT_READ_RULES: ReadRules = {
  late: { minOpen: 0.55, closedAt: 0.15, withinS: 0.7, smooth: 0.5, warmTicks: 6, holdMs: 250 },
  lane: { spreadDeg: 75, stepDeg: 15, reachYds: 9, sampleYds: 0.75, minYds: 3, runYdsPerS: 7.5, chaseYdsPerS: 7.5, reactS: 0.15, blockedYds: 1.1, turnCostYds: 2, switchYds: 3, swing: 0.3, fade: 0.25, onItDeg: 20, onItShow: 0.5 },
  reachYds: 1.7,
  threat: { showS: 0.7, dropS: 1, switchS: 0.15, minClosingYdsPerS: 1 },
};

/** How the marks look, in metres on the turf. White, with a dark edge, on every field look. */
export interface ReadLook {
  color: string;
  edge: string;
  opacity: number;
  edgeOpacity: number;
  /** The lane and the arrowhead grow with the camera's distance, up to this many times. */
  maxGrow: number;
  /** The ring round a closing window's dot: its radius with time left and as it shuts, in dot radii, and its width. */
  late: { from: number; to: number; widthM: number };
  /** The lane: chevrons this far ahead of him, yds. */
  lane: { atYds: number[]; sizeM: number };
  /** The arrowhead at the hitter's feet, pointing at you: how far in front of him, and its size far and near. */
  threat: { aheadM: number; sizeM: [number, number]; /** The tip stops this far short of you. */ clearM: number; /** Share of full strength when he is first seen (1 when he is on you). */ faint: number };
}

export const DEFAULT_READ_LOOK: ReadLook = {
  color: '#ffffff',
  edge: '#10151d',
  opacity: 0.85,
  edgeOpacity: 0.45,
  maxGrow: 2.4,
  late: { from: 3.2, to: 1.3, widthM: 0.16 },
  lane: { atYds: [1.9, 3, 4.1], sizeM: 0.75 },
  threat: { aheadM: 1.1, sizeM: [0.7, 1.05], clearM: 0.5, faint: 0.7 },
};

export interface LateRead { receiverId: string; /** Time left, 1 = just warned, 0 = shut. */ left: number }
export interface LaneRead { /** Unit vector, engine terms (y upfield). */ heading: Vec; /** Yards of it that are clear. */ yds: number; /** 0-1, eased in and out. */ show: number }
export interface ThreatRead { defenderId: string; /** Which way he comes at you. */ toward: Vec; /** 0 = just seen, 1 = on you. */ near: number; /** Between you, centre to centre. */ yds: number }

/** What is read now, and the memory that keeps it steady from tick to tick. */
export interface Reads {
  /** `okMs`: the last tick it was closing in time. */
  late: (LateRead & { okMs: number }) | null;
  lane: LaneRead | null;
  /** The lane chosen. The mark swings to it, so the head start goes to this and not to where the mark is on its way. */
  pick: Vec | null;
  threat: ThreatRead | null;
  pace: Record<string, { open: number; perS: number; ticks: number; atMs: number }>;
}

export const NO_READS: Reads = { late: null, lane: null, pick: null, threat: null, pace: {} };

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const unit = (v: Vec): Vec | null => {
  const n = Math.hypot(v.x, v.y);
  return n > 1e-6 ? { x: v.x / n, y: v.y / n } : null;
};

/** Held up by a block or on the ground: he can't chase now. */
const blocked = (d: Stone, s: PlayState): boolean =>
  (lineActive(s) && !!engagementOf(s.line, d.id)) || (!!d.block && d.block.untilMs > s.timeMs) || (d.stunUntilMs !== null && d.stunUntilMs > s.timeMs);

/** How far upfield of him a straight run along `heading` stays clear, yds. */
export function clearYds(from: Vec, heading: Vec, s: PlayState, widthYds: number, armYds: number, r: ReadRules['lane']): number {
  const men = s.disks.filter((d) => d.side === 'defense' && !d.dormant).map((d) => ({ d, held: blocked(d, s) }));
  for (let at = r.sampleYds; at <= r.reachYds; at += r.sampleYds) {
    const x = from.x + heading.x * at, y = from.y + heading.y * at;
    if (x < 0 || x > widthYds) return at - r.sampleYds;
    const t = at / r.runYdsPerS;
    for (const { d, held } of men) {
      const gap = Math.hypot(d.pos.x - x, d.pos.y - y);
      if (held ? gap < r.blockedYds : gap - armYds < Math.max(0, t - r.reactS) * r.chaseYdsPerS) return at - r.sampleYds;
    }
  }
  return r.reachYds;
}

/** The best lane from here: clear yards upfield, less the cost of turning to it; the lane chosen last (`picked`) keeps a head start. */
export function bestLane(runner: Stone, s: PlayState, widthYds: number, armYds: number, picked: Vec | null, r: ReadRules['lane']): { heading: Vec; yds: number } | null {
  const going = unit(runner.vel) ?? { x: 0, y: 1 };
  let best: { heading: Vec; yds: number; score: number } | null = null;
  const near = Math.cos((r.stepDeg * 0.51 * Math.PI) / 180);
  for (let deg = -r.spreadDeg; deg <= r.spreadDeg; deg += r.stepDeg) {
    const a = (deg * Math.PI) / 180, heading = { x: Math.sin(a), y: Math.cos(a) };
    const yds = clearYds(runner.pos, heading, s, widthYds, armYds, r);
    if (yds < r.minYds) continue;
    const turn = Math.acos(Math.min(1, Math.max(-1, heading.x * going.x + heading.y * going.y))) / Math.PI;
    const same = picked && heading.x * picked.x + heading.y * picked.y >= near;
    const score = yds * heading.y - turn * r.turnCostYds + (same ? r.switchYds : 0);
    if (!best || score > best.score) best = { heading, yds, score };
  }
  return best && { heading: best.heading, yds: best.yds };
}

/** Seconds until `d` reaches the man with the ball at the pace the gap is closing, or null when he isn't. */
export function contactS(d: Stone, target: Stone, reachYds: number, r: ReadRules['threat']): number | null {
  const dx = target.pos.x - d.pos.x, dy = target.pos.y - d.pos.y, dist = Math.hypot(dx, dy);
  if (dist <= reachYds) return 0;
  const closing = ((d.vel.x - target.vel.x) * dx + (d.vel.y - target.vel.y) * dy) / dist;
  return closing >= r.minClosingYdsPerS ? (dist - reachYds) / closing : null;
}

function threatOn(target: Stone, s: PlayState, was: ThreatRead | null, reachYds: number, r: ReadRules['threat']): ThreatRead | null {
  let best: { d: Stone; t: number; score: number } | null = null;
  for (const d of s.disks) {
    if (d.side !== 'defense' || d.dormant || blocked(d, s)) continue;
    const t = contactS(d, target, reachYds, r), mine = was?.defenderId === d.id;
    if (t === null || t > (mine ? r.dropS : r.showS)) continue;
    const score = t - (mine ? r.switchS : 0);
    if (!best || score < best.score) best = { d, t, score };
  }
  if (!best) return null;
  const toward = unit({ x: target.pos.x - best.d.pos.x, y: target.pos.y - best.d.pos.y }) ?? { x: 0, y: -1 };
  return { defenderId: best.d.id, toward, near: clamp01(1 - best.t / r.showS), yds: Math.hypot(target.pos.x - best.d.pos.x, target.pos.y - best.d.pos.y) };
}

function lateNow(s: PlayState, dots: readonly CatchDot[], was: Reads, r: ReadRules['late']): Pick<Reads, 'late' | 'pace'> {
  const pace: Reads['pace'] = {};
  let late: Reads['late'] = null, soonest = Infinity;
  for (const d of dots) {
    const p = was.pace[d.receiverId], dt = p ? (s.timeMs - p.atMs) / 1000 : 0;
    const perS = p && dt > 0 ? p.perS + ((d.open - p.open) / dt - p.perS) * r.smooth : (p?.perS ?? 0);
    const ticks = (p?.ticks ?? 0) + 1;
    pace[d.receiverId] = { open: d.open, perS, ticks, atMs: s.timeMs };
    const held = was.late?.receiverId === d.receiverId ? was.late : null;
    if (d.open <= r.closedAt) continue;
    const leftS = perS < 0 ? (d.open - r.closedAt) / -perS : Infinity;
    const fresh = ticks > r.warmTicks && leftS <= r.withinS && (held !== null || d.open >= r.minOpen);
    if (!fresh && !(held && s.timeMs - held.okMs < r.holdMs)) continue;
    const rank = held ? 0 : leftS;
    if (rank >= soonest) continue;
    soonest = rank;
    late = { receiverId: d.receiverId, left: fresh ? clamp01(leftS / r.withinS) : held!.left, okMs: fresh ? s.timeMs : held!.okMs };
  }
  return { late, pace };
}

/** The reads after this tick, for the man you control (the passer until he throws, then the runner). */
export function readPlay(was: Reads, s: PlayState, config: ResolvedConfig, dots: readonly CatchDot[], rules: ReadRules = DEFAULT_READ_RULES): Reads {
  if (s.phase !== 'live' || s.ball.status !== 'held') return NO_READS;
  const holder = s.ball.carrierId, man = s.disks.find((d) => d.id === holder);
  if (!man || man.side !== 'offense') return NO_READS;
  const reach = config.yac.tackle.reachYds ?? rules.reachYds;
  const threat = threatOn(man, s, was.threat, reach, rules.threat);
  if (!s.yac) return { ...lateNow(s, dots, was, rules.late), lane: null, pick: null, threat };
  const L = rules.lane, w = was.lane, found = bestLane(man, s, config.sport.field.widthYds, reach, was.pick, L);
  if (!found) return { late: null, pace: {}, threat, pick: null, lane: w && w.show > L.fade ? { ...w, show: w.show - L.fade } : null };
  const to = w ? unit({ x: w.heading.x + (found.heading.x - w.heading.x) * L.swing, y: w.heading.y + (found.heading.y - w.heading.y) * L.swing }) : null;
  const heading = to ?? found.heading, going = unit(man.vel);
  const want = going && going.x * heading.x + going.y * heading.y >= Math.cos((L.onItDeg * Math.PI) / 180) ? L.onItShow : 1;
  const had = w?.show ?? 0;
  return { late: null, pace: {}, threat, pick: found.heading, lane: { heading, yds: found.yds, show: had < want ? Math.min(want, had + L.fade) : Math.max(want, had - L.fade) } };
}

/** Whether to read this snap: the feature is on and you are playing your own ball, not watching and not in a lesson. */
export const readsOn = (m: { on: boolean; yours: boolean; watching: boolean; lesson: boolean }): boolean => m.on && m.yours && !m.watching && !m.lesson;

/** What the field draws: the reads, at your level's guide opacity (0 at Hall of Fame: nothing). */
export interface ReadsShown { late: LateRead | null; lane: LaneRead | null; threat: ThreatRead | null; carrierId: string | null; opacity: number }

/** `cuedId`: a man who already has the move-timing ring keeps only that (one mark a man). */
export function readsShown(r: Reads, carrierId: string | null, guide: number, cuedId: string | null = null): ReadsShown | null {
  const threat = r.threat && r.threat.defenderId !== cuedId ? r.threat : null;
  if (!(guide > 0) || (!r.late && !r.lane && !threat)) return null;
  return { late: r.late, lane: r.lane, threat, carrierId, opacity: Math.min(1, guide) };
}
