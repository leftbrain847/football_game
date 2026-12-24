/**
 * Calls at the line by touch (lane PS, `next.ps`; the engine's side is engine/src/sim/next/ps_line.ts). Nothing new is
 * drawn as a button: you act on the men themselves, or on the d-pad.
 *
 * - **Your pass, lined up:** flick a receiver for a hot route (up the field, in, out, back); flick a back or a tight end
 *   back to keep him in; flick your line left or right to slide the protection; tap a linebacker to name him the Mike.
 * - **Their ball, lined up:** the d-pad (which calls plays only on your ball) shifts your line, presses or backs off your
 *   corners, and its middle shows blitz.
 *
 * Each call pressed again is taken back. Pure: no DOM, no clock.
 */
import { canLineCall, canRun, findPath, isReceiver, jobAsked, jobId, keptIn, lineCall, lineCallsOf, type JobKind, type LineCallInput, type PlayState, type ResolvedConfig, type Stone, type Vec } from '../../../engine/src';
import type { PadDirection } from '../pad_plays';
import { padWay } from '../pad_swipe';

export interface LineControlsConfig {
  /** A press on a man that travels this far is a flick; less than `tapPx` is a tap. */
  flickPx: number;
  tapPx: number;
  /** A lineman or linebacker is picked within this many px. */
  pickPx: number;
  /** Hot routes by the way of the flick, for a man on the right (mirrored for the left): the first he can run. */
  hot: Record<HotWay, readonly string[]>;
  /** Their snap waits at least this long after a call of yours, and never longer than `maxExtraMs` past its own time. */
  settleMs: number;
  /** A click this soon after a lift that opened the route card is the browser's echo of the tap, ms. */
  ghostClickMs: number;
  /** On a keyboard: slide left and right, keep the back in, show blitz; the arrows shift and press on defense. */
  keys: { slideLeft: string; slideRight: string; keepBack: string; count: string; show: string; pad: Record<string, PadDirection> };
  maxExtraMs: number;
  /** Marks: the slide's arrow, a kept-in man's block, the named Mike, a man showing blitz. */
  colors: { slide: string; keep: string; mike: string };
  words: {
    slide: (dir: -1 | 1) => string; straight: string; lineHint: string;
    keep: string; release: string; keepChip: string;
    mike: string; mikeOff: string; mikeTag: string;
    shift: (dir: -1 | 1) => string; shiftOff: string;
    press: string; off: string; cornersBack: string;
    show: string; showOff: string; showLabel: string;
    count: string; countAgain: string; jumped: string;
    job: Record<JobKind, string>; jobOff: string;
    pad: { line: [string, string]; press: string; off: string };
    hintPass: string; hintDefense: string;
    help: { title: string; rows: readonly { action: string; touch: string; keys: string }[] };
  };
}

/** A flick's way from the man's own side: up the field, back, toward the ball or the sideline, and between. */
export type HotWay = 'up' | 'upOut' | 'out' | 'downOut' | 'down' | 'downIn' | 'in' | 'upIn';

export const DEFAULT_LINE_CONTROLS: LineControlsConfig = {
  flickPx: 24,
  tapPx: 12,
  pickPx: 30,
  hot: {
    up: ['go', 'seam', 'fade'], upIn: ['post', 'seam'], in: ['slant', 'in', 'drag'], downIn: ['drag', 'meshDrag', 'in'],
    down: ['hitch', 'curl', 'comeback'], downOut: ['flat', 'out'], out: ['out', 'flat', 'deepOut'], upOut: ['corner', 'deepOut', 'fade'],
  },
  settleMs: 1200,
  ghostClickMs: 350,
  keys: { slideLeft: '[', slideRight: ']', keepBack: 'b', count: 'j', show: 'b', pad: { arrowleft: 'left', arrowright: 'right', arrowup: 'up', arrowdown: 'down' } },
  maxExtraMs: 3000,
  colors: { slide: '#ffd166', keep: '#9ef0c0', mike: '#ff6b6b' },
  words: {
    slide: (dir) => `Protection slides ${dir < 0 ? 'left' : 'right'}`, straight: 'Protection straight', lineHint: 'Flick your line left or right to slide it',
    keep: 'He stays in to block', release: 'Back on his route', keepChip: 'Block',
    mike: 'He\u2019s the Mike', mikeOff: 'No Mike named', mikeTag: 'MIKE',
    shift: (dir) => `Line shifts ${dir < 0 ? 'left' : 'right'}`, shiftOff: 'Line back over the ball',
    press: 'Corners press', off: 'Corners back off', cornersBack: 'Corners as called',
    show: 'Showing blitz', showOff: 'Blitz look off', showLabel: 'SHOW',
    count: 'Hard count', countAgain: 'Hard count again', jumped: 'He jumped! Snap it!',
    job: { blitz: 'He blitzes', deep: 'He drops deep', hook: 'He drops into coverage', flatLeft: 'He takes the flat', flatRight: 'He takes the flat' }, jobOff: 'Back to the call',
    pad: { line: ['\u25c0 Line', 'Line \u25b6'], press: 'Press', off: 'Off' },
    hintPass: 'Tap HIKE \u00b7 flick a receiver for a hot route \u00b7 flick your line to slide it \u00b7 tap the linebacker you think is coming (the Mike)',
    hintDefense: 'Tap a defender to play him \u00b7 flick one toward the line to blitz him \u00b7 the d-pad moves your front',
    help: {
      title: 'At the line',
      rows: [
        { action: 'Hot route', touch: 'Flick a receiver the way you want him to go', keys: 'Pick him, then a route' },
        { action: 'Keep a back in', touch: 'Flick him straight back (or Block on his route card)', keys: 'B' },
        { action: 'Slide the protection', touch: 'Flick your line left or right; tap it for straight', keys: '[ and ]' },
        { action: 'Name the Mike', touch: 'Tap the linebacker you think is coming. Right, the line holds up better; wrong, it holds up worse', keys: 'Click him' },
        { action: 'Hard count', touch: 'Tap your QB: someone may jump. Snap it while he is over the line; if nobody bites, they are ready for the snap', keys: 'J' },
        { action: 'One defender', touch: 'Flick him toward the line: he blitzes. Away from it: he drops. Across: he covers that flat. The same flick again: back to the call', keys: 'Drag him with the mouse' },
        { action: 'Your defense', touch: 'D-pad: left and right shift the line, up and down press your corners or back them off (the words round it say which), the middle shows blitz', keys: 'Arrows, and B to show blitz' },
      ],
    },
  },
};

export interface LineMove { input: LineCallInput; word: string }

const allowed = (s: PlayState, input: LineCallInput, c: ResolvedConfig, word: string): LineMove | null => (canLineCall(s, input, c) ? { input, word } : null);

/** What a man at the line answers to: his routes (a receiver), the slide (a lineman), the Mike (a linebacker). */
export type LineMan = 'receiver' | 'line' | 'backer' | 'passer';
export const lineManOf = (d: Pick<Stone, 'side' | 'role'> & Partial<Stone>): LineMan | null =>
  isReceiver(d as Stone) ? 'receiver' : d.role === 'QB' ? 'passer' : d.side === 'offense' && d.role === 'OL' ? 'line' : d.side === 'defense' && d.role === 'LB' ? 'backer' : null;

/** Keep this man in, or let him go again. */
export const keepMove = (s: PlayState, id: string, c: ResolvedConfig, C: LineControlsConfig = DEFAULT_LINE_CONTROLS): LineMove | null =>
  allowed(s, lineCall('keepIn', keptIn(s, id) ? 0 : 1, id), c, keptIn(s, id) ? C.words.release : C.words.keep);

/** Name this linebacker the Mike, or take it back. */
export const mikeMove = (s: PlayState, id: string, c: ResolvedConfig, C: LineControlsConfig = DEFAULT_LINE_CONTROLS): LineMove | null => {
  const same = lineCallsOf(s).mike === id;
  return allowed(s, lineCall('mike', 0, same ? null : id), c, same ? C.words.mikeOff : C.words.mike);
};

/** Slide the protection that way; the way it already goes, or a tap (0): straight again. */
export const slideMove = (s: PlayState, dir: -1 | 0 | 1, c: ResolvedConfig, C: LineControlsConfig = DEFAULT_LINE_CONTROLS): LineMove | null => {
  const to = lineCallsOf(s).slide === dir ? 0 : dir;
  return allowed(s, lineCall('slide', to), c, to === 0 ? C.words.straight : C.words.slide(to));
};

/** The next hard count of this snap: someone may jump. */
export function countMove(s: PlayState, c: ResolvedConfig, C: LineControlsConfig = DEFAULT_LINE_CONTROLS): LineMove | null {
  const n = (s.atLine?.counts ?? 0) + 1;
  return allowed(s, lineCall('hardCount', 0, String(n)), c, n > 1 ? C.words.countAgain : C.words.count);
}

/** Someone jumped at the last count and is still over the line: snap it. */
export const caughtJumping = (s: PlayState): boolean => s.phase === 'presnap' && !!s.atLine?.jumped?.some((j) => j.untilMs > s.timeMs);

/** The hot route a flick (field frame: x across to the right, y up the field) asks of this man; null: none he can run. */
export function hotRoute(d: Stone, flick: Vec, spotX: number, c: ResolvedConfig, C: LineControlsConfig = DEFAULT_LINE_CONTROLS): string | null {
  // His outside, as the engine's mirrored routes have it: over the ball, the right, or the left with the play flipped.
  const out = d.pos.x < spotX || (d.pos.x === spotX && c.formation.mirror) ? -1 : 1;
  const way = padWay(flick.x * out, -flick.y);
  const HOT: Record<PadDirection, HotWay> = { up: 'up', upRight: 'upOut', right: 'out', downRight: 'downOut', down: 'down', downLeft: 'downIn', left: 'in', upLeft: 'upIn' };
  return C.hot[HOT[way]].find((id) => canRun(d, id) && !!findPath(c.routes.entries, id)) ?? null;
}

/** Whether this flick keeps a back or tight end in: straight back, away from the line. */
export const flickKeeps = (d: Stone, flick: Vec): boolean => (d.role === 'RB' || d.role === 'TE') && padWay(flick.x, -flick.y) === 'down';

/**
 * The d-pad on defense before the snap: across shifts the line, up the screen and down it move the corners the way they
 * go. `turned`: the camera is behind the defense, so the screen's ways are the field's reversed.
 */
export function defensePad(s: PlayState, way: PadDirection, turned: boolean, c: ResolvedConfig, C: LineControlsConfig = DEFAULT_LINE_CONTROLS): LineMove | null {
  const W = C.words, a = lineCallsOf(s), f = turned ? -1 : 1;
  if (way === 'left' || way === 'right') {
    const dir = ((way === 'right' ? 1 : -1) * f) as -1 | 1;
    // One step from where they stand: shifted the other way, back over the ball first.
    const to = Math.max(-1, Math.min(1, a.shift + dir)) as -1 | 0 | 1;
    return allowed(s, lineCall('shift', to), c, to === 0 ? W.shiftOff : W.shift((to * f) as -1 | 1));
  }
  if (way !== 'up' && way !== 'down') return null;
  const dir = ((way === 'up' ? 1 : -1) * f) as -1 | 1;
  const to = Math.max(-1, Math.min(1, a.corners + dir)) as -1 | 0 | 1;
  return allowed(s, lineCall('corners', to), c, to === 0 ? W.cornersBack : to < 0 ? W.press : W.off);
}

/** What a flick on one of your defenders (field frame: y up the field) tells him: at the line he comes, away from it he drops, across it he takes that flat. */
export function jobOf(d: Pick<Stone, 'role'>, flick: Vec): JobKind {
  if (Math.abs(flick.x) > Math.abs(flick.y)) return flick.x < 0 ? 'flatLeft' : 'flatRight';
  return flick.y < 0 ? 'blitz' : d.role === 'DL' ? 'hook' : 'deep';
}

/** Give this defender a job; the one he has already, or none (`null`): the call's own back. */
export function jobMove(s: PlayState, id: string, kind: JobKind | null, c: ResolvedConfig, C: LineControlsConfig = DEFAULT_LINE_CONTROLS): LineMove | null {
  const has = s.disks.find((d) => d.id === id)?.job, want = kind && jobAsked(jobId(id, kind), s, c)?.duty;
  const same = !!has && JSON.stringify(has) === JSON.stringify(want), to = same ? null : kind;
  return allowed(s, lineCall('job', 0, jobId(id, to)), c, to === null ? C.words.jobOff : C.words.job[to]);
}

/** The d-pad's middle on defense: show blitz, or stop. */
export const showMove = (s: PlayState, c: ResolvedConfig, C: LineControlsConfig = DEFAULT_LINE_CONTROLS): LineMove | null => {
  const on = lineCallsOf(s).show.length > 0;
  return allowed(s, lineCall('showBlitz', on ? 0 : 1), c, on ? C.words.showOff : C.words.show);
};

/** The d-pad's words on defense, in `PAD_WAYS` order (from the right, clockwise). */
export const defensePadWords = (turned: boolean, C: LineControlsConfig = DEFAULT_LINE_CONTROLS): string[] => {
  const p = C.words.pad;
  return [p.line[1], '', turned ? p.off : p.press, '', p.line[0], '', turned ? p.press : p.off, ''];
};

/** When their snap comes after a call of yours at `now`: time to see it, up to a limit past when it was due (`due`). */
export const snapAfterCall = (at: number, due: number, now: number, C: LineControlsConfig = DEFAULT_LINE_CONTROLS): number => Math.min(due + C.maxExtraMs, Math.max(at, now + C.settleMs));

/** One mark on the turf: an id, its points (the offense's frame, yards), its color (as `CoverageLine`). */
export interface LineMark { id: string; points: Vec[]; color: string }

/** The protection drawn before the snap: an arrow each lineman takes on a slide, a block's bar in front of a kept-in man, a ring round the Mike. */
export function protectionMarks(s: PlayState, C: LineControlsConfig = DEFAULT_LINE_CONTROLS): LineMark[] {
  const a = s.atLine;
  if (!a || s.phase !== 'presnap' || s.call.type !== 'pass') return [];
  const out: LineMark[] = [];
  for (const d of s.disks) {
    if (a.slide !== 0 && d.role === 'OL' && !d.split) out.push({ id: `slide:${d.id}`, points: arrow(d.pos, { x: d.pos.x + a.slide * 1.5, y: d.pos.y + 1 }), color: C.colors.slide });
    if (a.keepIn.includes(d.id)) {
      const y = d.pos.y + 1.6;
      out.push({ id: `keep:${d.id}`, points: [d.pos, { x: d.pos.x, y }, { x: d.pos.x - 1, y }, { x: d.pos.x + 1, y }], color: C.colors.keep });
    }
    if (a.mike === d.id) out.push({ id: `mike:${d.id}`, points: Array.from({ length: 21 }, (_, i) => ({ x: d.pos.x + 1.3 * Math.cos((i * Math.PI) / 10), y: d.pos.y + 1.3 * Math.sin((i * Math.PI) / 10) })), color: C.colors.mike });
  }
  return out;
}

/** A line with a small head. */
function arrow(from: Vec, to: Vec): Vec[] {
  const dx = to.x - from.x, dy = to.y - from.y, len = Math.hypot(dx, dy) || 1, ux = dx / len, uy = dy / len, h = 0.6;
  return [from, to, { x: to.x - h * (ux + uy * 0.7), y: to.y - h * (uy - ux * 0.7) }, to, { x: to.x - h * (ux - uy * 0.7), y: to.y - h * (uy + ux * 0.7) }];
}

/** What a key asks for at the line; null: not one of these. */
export function lineKey(s: PlayState, key: string, defense: boolean, offense: boolean, turned: boolean, c: ResolvedConfig, C: LineControlsConfig = DEFAULT_LINE_CONTROLS): LineMove | null {
  const K = C.keys;
  if (defense) return key === K.show ? showMove(s, c, C) : K.pad[key] ? defensePad(s, K.pad[key]!, turned, c, C) : null;
  if (!offense) return null;
  if (key === K.slideLeft || key === K.slideRight) return slideMove(s, key === K.slideLeft ? -1 : 1, c, C);
  if (key === K.count) return countMove(s, c, C);
  const back = key === K.keepBack ? s.disks.filter((d) => d.side === 'offense' && d.role === 'RB').map((d) => d.id).sort()[0] : undefined;
  return back ? keepMove(s, back, c, C) : null;
}

/** The Controls sheet's section. */
export const lineHelp = (touch: boolean, C: LineControlsConfig = DEFAULT_LINE_CONTROLS): { title: string; rows: { action: string; how: string }[] } =>
  ({ title: C.words.help.title, rows: C.words.help.rows.map((r) => ({ action: r.action, how: touch ? r.touch : r.keys })) });
