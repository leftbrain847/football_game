/**
 * At the line (`next.ps`, lane PS): what a person calls before the snap once the play is lined up.
 *
 * - **Offense, on a pass:** slide the protection, keep a back or a tight end in to block, name the Mike.
 * - **Defense:** shift the line, press or back the corners off, show blitz.
 *
 * Calls arrive as `lineCall` inputs and live in `PlayState.atLine` (absent until the first). Every hook here gives the
 * engine's own answer back when `atLine` is absent, so a snap with no call plays as it always did; the one exception is
 * the blitz tell, which only an engine-run defense facing a person's passer has. A config saved before `next` existed
 * plays as off. Pure: seeded side draws, no roll spent.
 */
import type { ResolvedConfig } from '../../config/game';
import * as det from '../../math/det';
import { nextFloat } from '../../math/rng';
import { distance, type Vec } from '../../math/vec';
import { findPath, pathFor } from '../../routes/resolvePath';
import { depthScale } from '../defenseRoles';
import type { PlayerInput } from '../inputs';
import { jobAsked } from './ps_jobs';
import { ratingDelta } from '../ratings';
import { rushersOf } from '../trenches';
import { compareIds, isReceiver, passerOf, type LineState, type PlayState, type Stone } from '../state';

export const LINE_CALLS = ['slide', 'keepIn', 'mike', 'shift', 'corners', 'showBlitz', 'hardCount', 'job'] as const;
export type LineCallKind = (typeof LINE_CALLS)[number];

/** `dir`: slide and shift -1 left, 1 right (the offense's left and right), 0 none; corners -1 press, 1 off, 0 as called; keepIn and showBlitz 1 on, 0 off. hardCount: `id` is which count of this snap it is ('1', '2'), so the same one never works twice. job: `id` is the man and his job (`jobId`). */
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
  /** Hard counts called on this snap, and the men who jumped at the last, until when each is on his way (absent: none). */
  counts?: number;
  jumped?: readonly { id: string; untilMs: number }[];
  /** Corners who won their hands at the snap, the man each has and until when he is held (absent: none). */
  jams?: readonly { by: string; on: string; untilMs: number }[];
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
  if (!config.next?.ps?.enabled || state.phase !== 'presnap') return false;
  switch (input.call) {
    case 'slide': return state.call.type === 'pass';
    case 'keepIn': return input.id !== null && canKeepIn(state, input.id);
    case 'mike': return state.call.type === 'pass' && (input.id === null || state.disks.some((d) => d.id === input.id && d.side === 'defense' && d.role === 'LB'));
    case 'shift': return state.disks.some((d) => d.role === 'DL');
    case 'corners': return state.disks.some((d) => d.role === 'CB');
    case 'hardCount': return Number(input.id) === (state.atLine?.counts ?? 0) + 1 && Number(input.id) <= config.next.ps.count.max
      // Not while a man who jumped is still getting back: snap it, or wait.
      && !state.atLine?.jumped?.some((j) => stillOver(j, state, config));
    case 'job': return jobAsked(input.id, state, config) !== null;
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
    case 'job': {
      const j = jobAsked(input.id, state, config);
      if (!j) return state;
      return { ...state, disks: state.disks.map((d): Stone => {
        if (d.id !== j.man.id) return d;
        const { job: _, ...rest } = d;
        return j.duty ? { ...rest, job: j.duty } : rest;
      }) };
    }
    case 'hardCount': {
      const C = config.next.ps.count, n = (a.counts ?? 0) + 1;
      const jumped = state.disks.flatMap((d) => {
        if (d.side !== 'defense' || !(d.role === 'DL' || (d.role === 'LB' && Math.abs(d.pos.x - state.spotX) <= C.boxYds && d.pos.y - state.losY <= config.next.ps.show.depthYds + 0.5))) return [];
        const odds = (C.jump - C.perAwareness * ratingDelta(d, 'awareness', config.ratings)) * det.pow(C.again, n - 1);
        return lineDraw(state.rng, `${d.id}|count${n}`) < odds ? [{ id: d.id, untilMs: state.timeMs + C.jumpMs }] : [];
      });
      return { ...state, atLine: { ...a, counts: n, jumped } };
    }
    case 'showBlitz': return { ...state, atLine: { ...a, show: input.dir === 1 ? showersOf(state, config) : [] } };
  }
}

/** A new play starts with no protection called; the defense's calls stand. */
export const clearProtection = (state: PlayState): PlayState => (state.atLine ? { ...state, atLine: { ...state.atLine, slide: 0, mike: null, keepIn: [] } } : state);

/** Kept-in men have no route, whatever the play's fake gave them. */
export const holdKept = (state: PlayState): PlayState =>
  state.disks.some((d) => d.path && keptIn(state, d.id)) ? { ...state, disks: state.disks.map((d) => (keptIn(state, d.id) ? { ...d, path: null } : d)) } : state;

/** A new route for a man lets him out of the protection. */
export const releaseKept = (state: PlayState, id: string): PlayState =>
  state.atLine?.keepIn.includes(id) ? { ...state, atLine: { ...state.atLine, keepIn: state.atLine.keepIn.filter((x) => x !== id) } } : state;

/** The linebackers who walk up: the `show.count` nearest the ball as they first lined up, left to right. */
function showersOf(state: PlayState, config: ResolvedConfig): string[] {
  const x = (d: Stone): number => d.home.x;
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
    if (d.role === 'DL') home = { x: base.x + a.shift * C.shiftYds, y: base.y };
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

/** The nearest gap in the offense's line to `x` (or just outside its end): a man who jumps comes through it, not into a blocker. */
function gapBy(x: number, state: PlayState): number {
  const xs = state.disks.filter((d) => d.role === 'OL' && !d.split).map((d) => d.pos.x).sort((a, b) => a - b);
  if (xs.length < 2) return x;
  const half = (xs[1]! - xs[0]!) / 2;
  return [xs[0]! - half, ...xs.map((v) => v + half)].reduce((m, g) => (Math.abs(g - x) < Math.abs(m - x) ? g : m));
}

/**
 * The spot a defender takes before the snap when it isn't his coverage's: a man showing blitz, or (`tell`) an engine-run
 * linebacker walking up against a person's passer, or a corner pressing in a zone call (`zone`). Null: wherever the policy puts him.
 */
export function preSnapSpot(d: Stone, state: PlayState, rushers: () => readonly string[], config: ResolvedConfig, zone = false): Vec | null {
  const C = config.next?.ps;
  if (!C?.enabled) return null;
  // He jumped at the hard count: over the line, then back to his spot.
  if (state.atLine?.jumped?.some((j) => j.id === d.id && j.untilMs > state.timeMs)) return { x: gapBy(d.home.x, state), y: state.losY - C.count.overYds };
  // Pressing in zone: over the receiver he can get his hands on, not on his landmark (in man he is over him already).
  if (zone && d.role === 'CB' && state.atLine && state.atLine.corners < 0) {
    let man: Stone | null = null;
    for (const r of state.disks) if (isReceiver(r) && r.role !== 'RB' && Math.abs(r.pos.x - d.home.x) <= C.press.reachYds && (!man || Math.abs(r.pos.x - d.home.x) < Math.abs(man.pos.x - d.home.x))) man = r;
    if (man) return { x: man.pos.x, y: d.home.y };
  }
  if (d.role !== 'LB') return null;
  // His `home` stays his own, so who blitzes and who has which zone don't change with the look.
  const shown = state.atLine?.show ?? [], i = shown.indexOf(d.id);
  if (i >= 0) return showSpot(i, shown.length, state, config);
  if (config.qb.policy !== 'player' || d.id === state.human?.id) return null;
  const T = C.tell;
  const odds = rushers().includes(d.id) ? T.blitz - T.perAwareness * ratingDelta(d, 'awareness', config.ratings) : T.bluff;
  if (lineDraw(state.rng, `${d.id}|tell`) >= odds) return null;
  // In the gap on his own side, so two of them don't take one spot.
  const side = d.home.x < state.spotX ? -1 : 1;
  return { x: state.spotX + side * Math.max(C.show.gapYds, Math.abs(d.home.x - state.spotX) / 2), y: state.losY + C.show.depthYds };
}

/** A man who jumped and isn't set again: on his way over, over the line, or only just back. */
const stillOver = (j: { id: string; untilMs: number }, state: PlayState, config: ResolvedConfig): boolean =>
  j.untilMs + config.next.ps.count.backMs > state.timeMs || state.disks.some((d) => d.id === j.id && d.pos.y < state.losY);

/** Whether this man is over the line, or on his way back, after a hard count: the line doesn't hold him then. */
export const jumping = (state: Pick<PlayState, 'atLine' | 'phase' | 'timeMs'>, id: string): boolean =>
  state.phase === 'presnap' && !!state.atLine?.jumped?.some((j) => j.id === id);

/** At the snap: an engine-run offense that was shown blitz may keep its back in (`show.keepBack`). */
export function answerShow(state: PlayState, config: ResolvedConfig): PlayState {
  const C = config.next?.ps;
  if (!C?.enabled || !state.atLine?.show.length || config.qb.policy === 'player' || state.call.type !== 'pass' || state.call.fake) return state;
  const back = state.disks.filter((d) => d.side === 'offense' && d.role === 'RB').sort((a, b) => compareIds(a.id, b.id))[0];
  if (!back || state.atLine.keepIn.includes(back.id)) return state;
  const qb = passerOf(state);
  const odds = C.show.keepBack - C.show.perAwareness * (qb ? ratingDelta(qb, 'awareness', config.ratings) : 0);
  if (lineDraw(state.rng, `${back.id}|keep`) >= odds) return state;
  return { ...state, atLine: { ...state.atLine, keepIn: [...state.atLine.keepIn, back.id].sort(compareIds) } };
}

/** The snap itself: a pressing corner's hands on his man (`press`), and a bluffer still selling it (`show.sellMs`). */
export function firstSteps(state: PlayState, config: ResolvedConfig): PlayState {
  const C = config.next?.ps, a = state.atLine;
  if (!C?.enabled || !a) return state;
  const slow = new Map<string, number>();
  const jams: { by: string; on: string; untilMs: number }[] = [];
  if (a.show.length) {
    const coming = rushersOf(state, config);
    for (const id of a.show) if (!coming.includes(id)) slow.set(id, C.show.sellMs);
  }
  const loose: Record<string, number> = {};
  // Caught jumping: off balance (over the line, he is offside where flags are on).
  for (const j of a.jumped ?? []) if (stillOver(j, state, config)) { slow.set(j.id, C.count.offBalanceMs); loose[j.id] = state.timeMs + C.count.looseMs; }
  if (a.corners < 0 && !config.next.mn.enabled) {
    const wide = state.disks.filter((d) => isReceiver(d) && d.path?.kind === 'route');
    for (const c of state.disks) {
      if (c.side !== 'defense' || c.role !== 'CB') continue;
      let man: Stone | null = null;
      for (const r of wide) if (distance(r.pos, c.pos) <= C.press.reachYds && !jams.some((j) => j.on === r.id) && (!man || distance(r.pos, c.pos) < distance(man.pos, c.pos))) man = r;
      if (!man) continue;
      const edge = ratingDelta(c, 'coverage', config.ratings) - ratingDelta(man, 'routeRunning', config.ratings);
      if (lineDraw(state.rng, `${c.id}>${man.id}|press`) < C.press.win + C.press.perEdge * edge) jams.push({ by: c.id, on: man.id, untilMs: state.timeMs + C.press.jamMs });
      else slow.set(c.id, C.press.lostMs);
    }
  }
  if (slow.size === 0 && jams.length === 0) return state;
  // A held man has no path until he is let go (`lineTick`).
  const disks = state.disks.map((d): Stone => (slow.has(d.id) ? { ...d, stunUntilMs: state.timeMs + slow.get(d.id)! } : jams.some((j) => j.on === d.id) ? { ...d, path: null } : d));
  const line = state.line && Object.keys(loose).length ? { ...state.line, freeUntil: { ...state.line.freeUntil, ...loose } } : state.line;
  return { ...state, disks, line, ...(jams.length ? { atLine: { ...a, jams } } : {}) };
}

/** How late a defender sees his man: a corner with his hands on him reads his cuts sooner (`press.readShare`). */
export function readDelay(d: Stone, delay: number, state: Pick<PlayState, 'atLine' | 'timeMs' | 'snapTimeMs'>, config: ResolvedConfig): number {
  if (!state.atLine?.jams || state.timeMs - (state.snapTimeMs ?? state.timeMs) >= config.next.ps.press.stickMs) return delay;
  return state.atLine.jams.some((j) => j.by === d.id) ? Math.round(delay * config.next.ps.press.readShare) : delay;
}

/** Each live tick: men held at the line let go, and kept-in men with nobody to block let out. */
export const lineTick = (state: PlayState, config: ResolvedConfig): PlayState => checkRelease(letGo(state, config), config);

/** A held receiver's time is up: his route starts now, from where he stands. Thrown to him while he is held, he waits for it. */
function letGo(state: PlayState, config: ResolvedConfig): PlayState {
  const out = state.atLine?.jams?.filter((j) => j.untilMs <= state.timeMs && j.untilMs > state.timeMs - config.sim.tickMs) ?? [];
  if (out.length === 0 || state.yac) return state;
  const wait = state.ball.status === 'inFlight' ? state.ball.targetId : null;
  return { ...state, disks: state.disks.map((d): Stone => {
    if (d.id === wait || !out.some((j) => j.on === d.id)) return d;
    const def = findPath(config.routes.entries, d.routeId ?? config.routes.defaultRouteId);
    return def ? { ...d, path: pathFor(d, def, 'route', 'live', state, config) } : d;
  }) };
}

/** Slide protection: the linemen, from the slide's side, each on one rusher in the same order (nobody crosses), as near his gap as can be; -1 = spare. */
function gaps(line: readonly Stone[], men: readonly Stone[], reach: number): number[] {
  let best: number[] = [], least = Number.POSITIVE_INFINITY;
  const walk = (l: number, m: number, cost: number, picks: number[]): void => {
    if (cost >= least || men.length - m > line.length - l) return;
    if (l === line.length) { least = cost; best = picks; return; }
    if (m < men.length) walk(l + 1, m + 1, cost + Math.abs(line[l]!.pos.x + reach - men[m]!.pos.x), [...picks, m]);
    walk(l + 1, m, cost, [...picks, -1]);
  };
  walk(0, 0, 0, []);
  return best;
}

/**
 * Pass protection with calls made: who takes whom at the snap. A slide counts from its own side: each lineman takes the
 * man in his gap that way, so the spare lineman ends up on that side and an extra rusher is left on the far one. With
 * no slide, inside out as ever (the named Mike first). Kept-in men take the nearest rusher the line left. Null with no
 * protection call: the engine's own.
 */
export function protection(state: PlayState, rushers: readonly string[], line: readonly Stone[], config: ResolvedConfig): LineState | null {
  const a = state.atLine;
  if (!config.next?.ps?.enabled || !a || state.call.type !== 'pass' || (a.slide === 0 && a.mike === null && a.keepIn.length === 0)) return null;
  const P = config.next.ps.protect;
  const men = rushers.map((id) => state.disks.find((d) => d.id === id)).filter((d): d is Stone => !!d);
  const helpers = state.disks.filter((d) => keptIn(state, d.id));
  const assignments: Record<string, string | null> = Object.fromEntries([...line, ...helpers].map((p) => [p.id, null]));
  let left: Stone[] = [];
  const give = (r: Stone, from: readonly Stone[]): void => {
    let pick: Stone | null = null;
    const off = (p: Stone): number => Math.abs(p.pos.x - r.pos.x);
    for (const p of from) if (assignments[p.id] === null && (!pick || off(p) < off(pick))) pick = p;
    if (pick) assignments[pick.id] = r.id;
    else left.push(r);
  };
  if (a.slide !== 0) {
    const from = (p: Stone, q: Stone): number => a.slide * (q.pos.x - p.pos.x) || compareIds(p.id, q.id);
    const order = [...men].sort(from), blockers = [...line].sort(from);
    left = order.slice(blockers.length);
    gaps(blockers, order.slice(0, blockers.length), a.slide * P.slideYds).forEach((m, i) => { if (m >= 0) assignments[blockers[i]!.id] = order[m]!.id; });
  } else {
    const rank = (d: Stone): number => (d.id === a.mike ? -1 : Math.abs(d.pos.x - state.spotX));
    for (const r of [...men].sort((p, q) => rank(p) - rank(q) || compareIds(p.id, q.id))) give(r, line);
  }
  for (const r of left.splice(0)) give(r, helpers);
  // A Mike named: a linebacker coming from anywhere else is seen late, unless the slide went to him.
  const freeUntil: Record<string, number> = {};
  if (a.mike !== null) for (const r of men) if (r.role === 'LB' && r.id !== a.mike && (r.pos.x - state.spotX) * a.slide <= 0) freeUntil[r.id] = state.timeMs + P.lateMs;
  return { mode: 'pass', rushers: [...rushers], assignments, engagements: [], freeUntil };
}

/**
 * What a rusher's chance to get off his block is scaled by. Named right, the Mike is met square and the rest are counted
 * right; when the named man doesn't come, eyes were on him and everyone else has it easier. 1 with no Mike named.
 */
export function shedScale(state: Pick<PlayState, 'atLine' | 'line'>, rusherId: string, config: ResolvedConfig): number {
  const mike = config.next?.ps?.enabled ? state.atLine?.mike : null;
  if (!state.line || !config.next?.ps?.enabled) return 1;
  // They heard the hard count and nobody bit: they are sitting on the snap, run or pass.
  const sat = state.atLine?.counts && !state.atLine.jumped?.length ? config.next.ps.count.satShedFactor : 1;
  if (!mike || state.line.mode !== 'pass') return sat;
  const P = config.next.ps.protect;
  return sat * (!state.line.rushers.includes(mike) ? P.missShedFactor : mike === rusherId ? P.mikeShedFactor : P.countShedFactor);
}

/** Each live tick: once `releaseMs` is up with every rusher blocked, a kept-in man with nobody of his own (idle, or the second man on a double team) lets himself out as the checkdown. */
function checkRelease(state: PlayState, config: ResolvedConfig): PlayState {
  const C = config.next?.ps;
  const line = state.line;
  if (!C?.enabled || !state.atLine?.keepIn.length || state.phase !== 'live' || state.call.type !== 'pass' || state.yac || state.ball.status !== 'held') return state;
  // Nobody rushes, or no line to stand in: he goes at once.
  if (!line) return letOut(state, state.atLine.keepIn, config);
  if (state.timeMs - (state.snapTimeMs ?? state.timeMs) < C.protect.releaseMs) return state;
  const held = new Set(line.engagements.flatMap((e) => [e.rusherId, ...e.blockerIds]));
  // Someone is still coming free: he stays.
  if (line.rushers.some((id) => !held.has(id))) return state;
  const out = state.atLine.keepIn.filter((id) => !line.engagements.some((e) => e.blockerIds[0] === id));
  return out.length === 0 ? state : letOut(state, out, config);
}

/** These kept-in men leave the protection on the checkdown. */
function letOut(state: PlayState, out: readonly string[], config: ResolvedConfig): PlayState {
  const def = findPath(config.routes.entries, config.next.ps.protect.releaseRouteId);
  const keepIn = lineCallsOf(state).keepIn.filter((id) => !out.includes(id));
  const line = state.line;
  const disks = state.disks.map((d): Stone => (out.includes(d.id) ? { ...d, routeId: def?.id ?? null, path: def ? pathFor(d, def, 'route', 'live', state, config) : null } : d));
  const left = { ...state, disks, atLine: { ...lineCallsOf(state), keepIn } };
  if (!line) return left;
  const assignments = Object.fromEntries(Object.entries(line.assignments).filter(([id]) => !out.includes(id)));
  const engagements = line.engagements.map((e) => {
    if (!e.blockerIds.some((id) => out.includes(id))) return e;
    const { side: _s, lean: _l, ...one } = e;
    const blockerIds = e.blockerIds.filter((id) => !out.includes(id));
    return blockerIds.length > 1 ? { ...e, blockerIds } : { ...one, blockerIds };
  });
  return { ...left, line: { ...line, assignments, engagements } };
}

/** The input for a call. */
export const lineCall = (call: LineCallKind, dir: -1 | 0 | 1, id: string | null = null): Extract<PlayerInput, { type: 'lineCall' }> => ({ type: 'lineCall', call, id, dir });
