/**
 * At the line (`next.ps`, lane PS): what a person calls before the snap once the play is lined up.
 *
 * - **Offense, on a pass:** slide the protection, keep a back or a tight end in to block, name the Mike.
 * - **Defense:** shift the line, press or back the corners off, show blitz.
 *
 * Calls arrive as `lineCall` inputs and live in `PlayState.atLine` (absent until the first). Every hook here gives the
 * engine's own answer back when `atLine` is absent, so a snap with no call plays as it always did; the one exception is
 * the blitz tell, which only an engine-run defense facing a person's passer has. Pure: seeded side draws, no roll spent.
 */
import type { ResolvedConfig } from '../../config/game';
import { nextFloat } from '../../math/rng';
import type { Vec } from '../../math/vec';
import { findPath, pathFor } from '../../routes/resolvePath';
import { depthScale } from '../defenseRoles';
import type { PlayerInput } from '../inputs';
import { ratingDelta } from '../ratings';
import { compareIds, isReceiver, passerOf, type LineState, type PlayState, type Stone } from '../state';

export const LINE_CALLS = ['slide', 'keepIn', 'mike', 'shift', 'corners', 'showBlitz'] as const;
export type LineCallKind = (typeof LINE_CALLS)[number];

/** `dir`: slide and shift -1 left, 1 right (the offense's left and right), 0 none; corners -1 press, 1 off, 0 as called; keepIn and showBlitz 1 on, 0 off. */
export type LineCallInput = { type: 'lineCall'; call: LineCallKind; id: string | null; dir: -1 | 0 | 1 };

/** The calls in force on this snap. */
export interface AtLine {
  slide: -1 | 0 | 1;
  /** Backs and tight ends kept in to block, in id order. */
  keepIn: readonly string[];
  mike: string | null;
  shift: -1 | 0 | 1;
  corners: -1 | 0 | 1;
  /** Linebackers walked up to show blitz (none: not showing). */
  show: readonly string[];
  /** Where each defender stood before anyone was moved. */
  homes: Readonly<Record<string, Vec>> | null;
}

const NONE: AtLine = { slide: 0, keepIn: [], mike: null, shift: 0, corners: 0, show: [], homes: null };

/** The line calls in force (all neutral when none was made). */
export const lineCallsOf = (state: Pick<PlayState, 'atLine'>): AtLine => state.atLine ?? NONE;

/** A back or tight end who may stay in: an eligible man who isn't a wide receiver, on a pass. */
export const canKeepIn = (state: PlayState, id: string): boolean => {
  const d = state.disks.find((x) => x.id === id);
  return !!d && isReceiver(d) && (d.role === 'RB' || d.role === 'TE') && state.call.type === 'pass';
};

/** Whether this man is blocking on this pass instead of running his route. */
export const keptIn = (state: Pick<PlayState, 'atLine' | 'call'>, id: string): boolean => state.call.type === 'pass' && !!state.atLine?.keepIn.includes(id);

/** Whether a line call would take effect now (`next.ps`): the one source of truth for the screen and the engine. */
export function canLineCall(state: PlayState, input: LineCallInput, config: ResolvedConfig): boolean {
  if (!config.next.ps.enabled || state.phase !== 'presnap') return false;
  switch (input.call) {
    case 'slide': return state.call.type === 'pass';
    case 'keepIn': return input.id !== null && canKeepIn(state, input.id);
    case 'mike': return state.call.type === 'pass' && (input.id === null || state.disks.some((d) => d.id === input.id && d.side === 'defense' && d.role === 'LB'));
    case 'shift': return state.disks.some((d) => d.role === 'DL');
    case 'corners': return state.disks.some((d) => d.role === 'CB');
    case 'showBlitz': return state.disks.some((d) => d.side === 'defense' && d.role === 'LB');
  }
}

/** The state after one line call; a call that can't be made changes nothing. */
export function applyLineCall(state: PlayState, input: LineCallInput, config: ResolvedConfig): PlayState {
  if (!canLineCall(state, input, config)) return state;
  const a = lineCallsOf(state);
  switch (input.call) {
    case 'slide': return { ...state, atLine: { ...a, slide: input.dir } };
    case 'mike': return { ...state, atLine: { ...a, mike: input.id } };
    case 'keepIn': {
      const rest = a.keepIn.filter((id) => id !== input.id);
      return { ...state, atLine: { ...a, keepIn: input.dir === 1 ? [...rest, input.id!].sort(compareIds) : rest } };
    }
    case 'shift': return lineUp(state, { ...a, shift: input.dir }, config);
    case 'corners': return lineUp(state, { ...a, corners: input.dir }, config);
    case 'showBlitz': return lineUp(state, { ...a, show: input.dir === 1 ? showersOf(state, a, config) : [] }, config);
  }
}

/** A new route for a man lets him out of the protection. */
export const releaseKept = (state: PlayState, id: string): PlayState =>
  state.atLine?.keepIn.includes(id) ? { ...state, atLine: { ...state.atLine, keepIn: state.atLine.keepIn.filter((x) => x !== id) } } : state;

/** The linebackers who walk up: the `show.count` nearest the ball as they first lined up, left to right. */
function showersOf(state: PlayState, a: AtLine, config: ResolvedConfig): string[] {
  const x = (d: Stone): number => (a.homes?.[d.id] ?? d.home).x;
  return state.disks
    .filter((d) => d.side === 'defense' && d.role === 'LB')
    .sort((p, q) => Math.abs(x(p) - state.spotX) - Math.abs(x(q) - state.spotX) || compareIds(p.id, q.id))
    .slice(0, Math.max(0, config.next.ps.show.count))
    .sort((p, q) => x(p) - x(q) || compareIds(p.id, q.id))
    .map((d) => d.id);
}

/** Where the `i`th of `n` men showing blitz stands. */
function showSpot(i: number, n: number, state: PlayState, config: ResolvedConfig): Vec {
  const S = config.next.ps.show;
  return { x: state.spotX + (i - (n - 1) / 2) * 2 * S.gapYds, y: state.losY + S.depthYds };
}

/** Every defender's spot from where he first lined up and the calls in force: undoing a call puts him back. */
function lineUp(state: PlayState, a: AtLine, config: ResolvedConfig): PlayState {
  const C = config.next.ps;
  const homes = a.homes ?? Object.fromEntries(state.disks.filter((d) => d.side === 'defense').map((d) => [d.id, d.home]));
  const k = depthScale(state.losY, config);
  const disks = state.disks.map((d): Stone => {
    const base = homes[d.id];
    if (!base) return d;
    let home = base;
    const up = a.show.indexOf(d.id);
    if (up >= 0) home = showSpot(up, a.show.length, state, config);
    else if (d.role === 'DL') home = { x: base.x + a.shift * C.shiftYds, y: base.y };
    // Pressing never moves him back, nor backing off up.
    else if (d.role === 'CB' && a.corners !== 0) home = { x: base.x, y: a.corners < 0 ? Math.min(base.y, state.losY + C.corners.pressYds) : Math.max(base.y, state.losY + k * C.corners.offYds) };
    return home.x === d.home.x && home.y === d.home.y ? d : { ...d, home };
  });
  return { ...state, disks, atLine: { ...a, homes } };
}

/** A seeded draw (0 to 1) for one man and one question that leaves the play's own rolls alone (`sideDraw`'s way). */
function lineDraw(rng: number, key: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 0x01000193) >>> 0;
  return nextFloat(nextFloat((rng ^ h) >>> 0).state ^ 0x9e3779b9).value;
}

/**
 * The spot a defender takes before the snap when it isn't his coverage's: a man showing blitz, or (`tell`) an engine-run
 * linebacker walking up against a person's passer. Null: wherever the policy puts him.
 */
export function preSnapSpot(d: Stone, state: PlayState, rushers: () => readonly string[], config: ResolvedConfig): Vec | null {
  const C = config.next.ps;
  if (!C.enabled || d.role !== 'LB') return null;
  if (state.atLine?.show.includes(d.id)) return d.home;
  if (config.qb.policy !== 'player' || d.id === state.human?.id) return null;
  const T = C.tell;
  const odds = rushers().includes(d.id) ? T.blitz - T.perAwareness * ratingDelta(d, 'awareness', config.ratings) : T.bluff;
  if (lineDraw(state.rng, `${d.id}|tell`) >= odds) return null;
  // In the gap on his own side, so two of them don't take one spot.
  const side = d.home.x < state.spotX ? -1 : 1;
  return { x: state.spotX + side * Math.max(C.show.gapYds, Math.abs(d.home.x - state.spotX) / 2), y: state.losY + C.show.depthYds };
}

/** At the snap: an engine-run offense that was shown blitz may keep its back in (`show.keepBack`). */
export function answerShow(state: PlayState, config: ResolvedConfig): PlayState {
  const C = config.next.ps;
  if (!C.enabled || !state.atLine?.show.length || config.qb.policy === 'player' || state.call.type !== 'pass' || state.call.fake) return state;
  const back = state.disks.filter((d) => d.side === 'offense' && d.role === 'RB').sort((a, b) => compareIds(a.id, b.id))[0];
  if (!back || state.atLine.keepIn.includes(back.id)) return state;
  const qb = passerOf(state);
  const odds = C.show.keepBack - C.show.perAwareness * (qb ? ratingDelta(qb, 'awareness', config.ratings) : 0);
  if (lineDraw(state.rng, `${back.id}|keep`) >= odds) return state;
  return { ...state, atLine: { ...state.atLine, keepIn: [...state.atLine.keepIn, back.id].sort(compareIds) } };
}

/**
 * Pass protection with calls made: who takes whom at the snap. The slide's line works from its side across, each man on
 * the gap `slideYds` further that way, so an extra rusher is left on the far side; with no slide, inside out as ever.
 * Kept-in men take the nearest rusher the line left. Null with no protection call: the engine's own.
 */
export function protection(state: PlayState, rushers: readonly string[], line: readonly Stone[], config: ResolvedConfig): LineState | null {
  const a = state.atLine;
  if (!config.next.ps.enabled || !a || state.call.type !== 'pass' || (a.slide === 0 && a.mike === null && a.keepIn.length === 0)) return null;
  const P = config.next.ps.protect;
  const men = rushers.map((id) => state.disks.find((d) => d.id === id)).filter((d): d is Stone => !!d);
  const across = (d: Stone): number => (a.slide !== 0 ? -a.slide * d.pos.x : Math.abs(d.pos.x - state.spotX));
  // The named Mike first (with no slide), then as the line counts them.
  const first = (d: Stone): number => (a.slide === 0 && d.id === a.mike ? 0 : 1);
  const order = [...men].sort((p, q) => first(p) - first(q) || across(p) - across(q) || compareIds(p.id, q.id));
  const helpers = state.disks.filter((d) => keptIn(state, d.id));
  const assignments: Record<string, string | null> = Object.fromEntries([...line, ...helpers].map((p) => [p.id, null]));
  const left: Stone[] = [];
  const give = (r: Stone, from: readonly Stone[], reach: number): boolean => {
    let pick: Stone | null = null;
    const off = (p: Stone): number => Math.abs(p.pos.x + reach - r.pos.x);
    for (const p of from) if (assignments[p.id] === null && (!pick || off(p) < off(pick))) pick = p;
    if (pick) assignments[pick.id] = r.id;
    return !!pick;
  };
  for (const r of order) if (!give(r, line, a.slide * P.slideYds)) left.push(r);
  for (const r of left) give(r, helpers, 0);
  // A Mike named: a linebacker coming from anywhere else is seen late, unless the slide went to him.
  const freeUntil: Record<string, number> = {};
  if (a.mike !== null) for (const r of men) if (r.role === 'LB' && r.id !== a.mike && (r.pos.x - state.spotX) * a.slide <= 0) freeUntil[r.id] = state.timeMs + P.lateMs;
  return { mode: 'pass', rushers: [...rushers], assignments, engagements: [], freeUntil };
}

/** What a rusher's chance to get off his block is scaled by: the named Mike is met square. 1 for everyone else. */
export const shedScale = (state: Pick<PlayState, 'atLine'>, rusherId: string, config: ResolvedConfig): number =>
  config.next.ps.enabled && state.atLine && state.atLine.mike === rusherId ? config.next.ps.protect.mikeShedFactor : 1;

/** Each live tick: a kept-in man with nobody to block once `releaseMs` is up lets himself out as the checkdown. */
export function checkRelease(state: PlayState, config: ResolvedConfig): PlayState {
  const C = config.next.ps;
  const line = state.line;
  if (!C.enabled || !state.atLine?.keepIn.length || state.phase !== 'live' || !line || line.mode !== 'pass' || state.yac || state.ball.status !== 'held') return state;
  if (state.timeMs - (state.snapTimeMs ?? state.timeMs) < C.protect.releaseMs) return state;
  const held = new Set(line.engagements.flatMap((e) => [e.rusherId, ...e.blockerIds]));
  // Someone is still coming free: he stays.
  if (line.rushers.some((id) => !held.has(id))) return state;
  const out = state.atLine.keepIn.filter((id) => !held.has(id));
  if (out.length === 0) return state;
  const def = findPath(config.routes.entries, C.protect.releaseRouteId);
  const disks = state.disks.map((d): Stone => (out.includes(d.id) ? { ...d, routeId: def?.id ?? null, path: def ? pathFor(d, def, 'route', 'live', state, config) : null } : d));
  const assignments = Object.fromEntries(Object.entries(line.assignments).filter(([id]) => !out.includes(id)));
  return { ...state, disks, line: { ...line, assignments }, atLine: { ...state.atLine, keepIn: state.atLine.keepIn.filter((id) => !out.includes(id)) } };
}

/** The input for a call. */
export const lineCall = (call: LineCallKind, dir: -1 | 0 | 1, id: string | null = null): Extract<PlayerInput, { type: 'lineCall' }> => ({ type: 'lineCall', call, id, dir });
