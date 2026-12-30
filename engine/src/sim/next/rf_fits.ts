/**
 * Run fits that hold (`next.rf`, lane RF). At the snap of a run the defense shares out the gaps: linemen one each, left to
 * right; the end man forces the ball back in or spills it out; linebackers read, then take whichever gaps are still open,
 * nearest the ball first, and trade them as blocks move (the scrape); a safety joins late; the last one stays over the top.
 * With fewer men than open gaps the one farthest from the ball is left: that is the cutback. No roll is spent.
 */
import type { ResolvedConfig } from '../../config/game';
import type { RunPlayDef } from '../../config/run';
import { techniquesOf } from '../../config/defense';
import { clamp, distance, type Vec } from '../../math/vec';
import { diskParams } from '../diskParams';
import { depthScale, reactionDelayOf } from '../defenseRoles';
import { isSteering } from '../human';
import { observedAt } from '../observe';
import { ratingDelta } from '../ratings';
import { compareIds, diskOf, type Engagement, type LineState, type PlayState, type Stone } from '../state';
import type { SteerCommand } from '../steering';
import { alleyCommand, cornerReadAt, finishCommand } from './rf2_alley';

/** A gap: the blockers either side of it (`null` = the outside), and where it was at the snap. */
export interface RfGap { left: string | null; right: string | null; x: number }

/** What the run defense keeps from tick to tick (`LineState.rf`). Plain data. */
export interface RfLine {
  /** When the defense could first see the run: the snap, or a draw's handoff. */
  startMs: number;
  gaps: RfGap[];
  /** Down lineman → his gap (an index into `gaps`), for the play. */
  front: Record<string, number>;
  /** Run support → when he has read run (absolute, ms). */
  readAt: Record<string, number>;
  /** Run support → the gap he has now. */
  support: Record<string, number>;
  /** The safeties in the run support, and the one who stays over the top (picked once the coverage is set: `settled`). */
  safeties: string[];
  post: string | null;
  settled: boolean;
  /** Where the run is designed to go, across the field. */
  holeX: number;
  /** The corners, who force on their side. */
  corners: string[];
  /** The end men spill the ball outside (two deep safeties) or force it inside. */
  spill: boolean;
  /** The back the linebackers read before the handoff. */
  backId: string | null;
  sortAtMs: number;
}

const byX = (a: Stone, b: Stone): number => a.pos.x - b.pos.x || compareIds(a.id, b.id);

/** One gap per lineman, left to right, nobody crossing: the least total distance (small numbers, so every way is tried). */
export function gapsInOrder(xs: readonly number[], gaps: readonly number[]): number[] {
  if (xs.length > gaps.length) return xs.map((x) => gaps.reduce((m, g, i) => (Math.abs(g - x) < Math.abs(gaps[m]! - x) ? i : m), 0));
  let best: number[] = [], cost = Number.POSITIVE_INFINITY;
  const go = (i: number, from: number, sum: number, pick: number[]): void => {
    if (sum >= cost) return;
    if (i === xs.length) { best = pick; cost = sum; return; }
    for (let g = from; g <= gaps.length - (xs.length - i); g++) go(i + 1, g + 1, sum + Math.abs(gaps[g]! - xs[i]!), [...pick, g]);
  };
  go(0, 0, 0, []);
  return best;
}

/** The deep safeties of the coverage called, deepest first. */
const deepSafeties = (state: PlayState): Stone[] =>
  state.disks
    .filter((d) => { const a = state.defense.assignments?.[d.id]; return d.side === 'defense' && d.role === 'S' && a?.type === 'zone' && !!a.deep; })
    .sort((a, b) => b.home.y - a.home.y || compareIds(a.id, b.id));

/** The blockers who stand together, out from the one nearest the ball: a tight end split wide is no part of the line, so there is no gap beside him to fit. */
export function lineOf(across: readonly Stone[], spotX: number, splitYds: number): Stone[] {
  if (across.length === 0) return [];
  let lo = across.reduce((m, b, i) => (Math.abs(b.pos.x - spotX) < Math.abs(across[m]!.pos.x - spotX) ? i : m), 0), hi = lo;
  while (lo > 0 && across[lo]!.pos.x - across[lo - 1]!.pos.x <= splitYds) lo--;
  while (hi < across.length - 1 && across[hi + 1]!.pos.x - across[hi]!.pos.x <= splitYds) hi++;
  return across.slice(lo, hi + 1);
}

/** At the snap of a run (or a draw's handoff): who has which gap, who reads what, who stays deep. */
export function rfStart(state: PlayState, line: LineState, play: RunPlayDef, dir: 1 | -1, front: readonly Stone[], blockers: readonly Stone[], blitzers: readonly string[], backId: string | null, config: ResolvedConfig): LineState {
  const C = config.next.rf, R = config.run;
  const wall = lineOf(blockers.filter((b) => b.pos.y - state.losY > -R.secondLevelYds && !line.pullers?.includes(b.id)).sort(byX), state.spotX, C.wallSplitYds);
  if (wall.length === 0) return line;
  const out = R.fit.outsideGapYds;
  const gaps: RfGap[] = [{ left: null, right: wall[0]!.id, x: wall[0]!.pos.x - out }];
  for (let i = 1; i < wall.length; i++) gaps.push({ left: wall[i - 1]!.id, right: wall[i]!.id, x: (wall[i - 1]!.pos.x + wall[i]!.pos.x) / 2 });
  gaps.push({ left: wall[wall.length - 1]!.id, right: null, x: wall[wall.length - 1]!.pos.x + out });
  const down = front.filter((d) => d.role === 'DL').sort(byX);
  const picks = gapsInOrder(down.map((d) => d.pos.x), gaps.map((g) => g.x));
  const backers = front.filter((d) => d.role !== 'DL');
  const safeties = state.disks.filter((d) => d.side === 'defense' && d.role === 'S' && !backers.some((b) => b.id === d.id));
  const corners = state.disks.filter((d) => d.side === 'defense' && d.role === 'CB');
  const read = (d: Stone, ms: number): number => state.timeMs + (blitzers.includes(d.id) ? 0 : ms * Math.max(0, 1 - C.read.perAwareness * ratingDelta(d, 'awareness', config.ratings)));
  const readAt = Object.fromEntries([...backers.map((d) => [d.id, read(d, R.lbReadMs * C.read.backerFactor)] as const), ...[...safeties, ...corners].map((d) => [d.id, read(d, R.secondaryReadMs * C.read.secondaryFactor)] as const)]);
  const rf: RfLine = {
    startMs: state.timeMs,
    gaps,
    front: Object.fromEntries(down.map((d, i) => [d.id, picks[i]!])),
    readAt,
    support: {},
    safeties: safeties.map((d) => d.id),
    post: null,
    holeX: state.spotX + play.hole.x * dir,
    settled: false,
    corners: corners.map((d) => d.id),
    spill: false,
    backId,
    sortAtMs: state.timeMs,
  };
  return { ...line, rf };
}

/**
 * Who stays over the top, once the coverage is set (its jobs are frozen on the first tick after the snap). Two deep: the
 * safety on the side the run goes comes up. One deep: he stays, and the safety already down is support.
 */
function settle(state: PlayState, rf: RfLine, config: ResolvedConfig): RfLine {
  if (rf.settled || !state.defense.assignments) return rf;
  const deep = deepSafeties(state).filter((d) => rf.safeties.includes(d.id));
  const post = deep.length < 2 ? deep[0] : [...deep].sort((a, b) => Math.abs(b.pos.x - rf.holeX) - Math.abs(a.pos.x - rf.holeX) || compareIds(a.id, b.id))[0];
  return { ...rf, settled: true, post: post?.id ?? null, safeties: rf.safeties.filter((id) => id !== post?.id), spill: deep.length > 1 && !techniquesOf(config, config.defense.coverage).runBlitz };
}

/** Where a gap is now: between its two blockers while they are on the line, else where it was. */
export function gapX(state: PlayState, g: RfGap, config: ResolvedConfig): number {
  const at = (id: string | null): number | null => {
    const b = id === null ? undefined : diskOf(state.disks, id);
    return b && Math.abs(b.pos.y - state.losY) <= config.run.secondLevelYds ? b.pos.x : null;
  };
  const l = at(g.left), r = at(g.right), out = config.run.fit.outsideGapYds;
  if (g.left === null) return r === null ? g.x : r - out;
  if (g.right === null) return l === null ? g.x : l + out;
  return l === null || r === null ? g.x : (l + r) / 2;
}

/** Where the second level thinks the ball is and is going: the carrier once he has it; before that the back, and the pullers for a man who sees them. */
export function keyOf(state: PlayState, line: LineState, d: Stone, config: ResolvedConfig): { pos: Vec; vel: Vec } | null {
  const ball = state.ball;
  const carrier = state.yac && ball.status === 'held' ? diskOf(state.disks, ball.carrierId) : undefined;
  // He sees the ball a beat late (`defense.reactionDelayMs`, which difficulty moves; sooner for an aware man) and reckons on from there: a cut beats him.
  // A lineman is right there: he plays the ball he sees.
  const lag = line.rf?.front[d.id] !== undefined ? 0 : reactionDelayOf(d, config) * config.next.rf.read.lagFactor;
  if (carrier) {
    const seen = lag > 0 ? observedAt(state, lag) : null;
    const o = seen?.offense.find((x) => x.id === carrier.id);
    if (!seen || !o) return carrier;
    const s = (state.timeMs - seen.timeMs) / 1000;
    return { pos: { x: o.pos.x + o.vel.x * s, y: o.pos.y + o.vel.y * s }, vel: o.vel };
  }
  const back = line.rf?.backId ? diskOf(state.disks, line.rf.backId) : undefined;
  if (!back) return null;
  const pullers = (line.pullers ?? []).flatMap((id) => diskOf(state.disks, id) ?? []);
  if (pullers.length === 0) return back;
  const K = config.next.rf.key;
  const share = clamp(K.pullShare + K.pullPerAwareness * ratingDelta(d, 'awareness', config.ratings), 0, 1);
  const px = pullers.reduce((s, p) => s + p.pos.x, 0) / pullers.length, pv = pullers.reduce((s, p) => s + p.vel.x, 0) / pullers.length;
  return { pos: { x: back.pos.x + (px - back.pos.x) * share, y: back.pos.y }, vel: { x: back.vel.x + (pv - back.vel.x) * share, y: back.vel.y } };
}

/** How soon the ball can be in a gap, in seconds: his run to it, later when he has to turn back for it. */
export function threatS(ball: { pos: Vec; vel: Vec }, x: number, losY: number, speed: number, config: ResolvedConfig): number {
  const dx = x - ball.pos.x;
  const t = distance(ball.pos, { x, y: losY }) / Math.max(1, speed);
  return t + (dx * ball.vel.x < 0 ? config.next.rf.sort.awayS * Math.min(1, Math.abs(ball.vel.x) / Math.max(1, speed)) : 0);
}

const engagedIn = (line: LineState, id: string): Engagement | undefined => line.engagements.find((e) => e.rusherId === id);
/** Has the ball declared: carried past the line? Then everyone pursues. */
const declared = (state: PlayState, ball: Vec, config: ResolvedConfig): boolean => state.yac?.kind === 'run' && ball.y > state.losY + config.run.fit.declareYds;

/** The open gaps shared out among the run support (`without`: a man who is on his own), most urgent first, left to right. */
function shareOut(state: PlayState, line: LineState, rf: RfLine, without: string | null, config: ResolvedConfig): Record<string, number> {
  const C = config.next.rf;
  const men = Object.keys(rf.readAt).flatMap((id) => {
    const d = diskOf(state.disks, id);
    return d && id !== rf.post && !rf.corners.includes(id) && id !== without && rf.readAt[id]! <= state.timeMs && !engagedIn(line, id) ? [d] : [];
  });
  const xs = rf.gaps.map((g) => gapX(state, g, config));
  const onLine = state.disks.filter((d) => d.side === 'defense' && (rf.front[d.id] !== undefined || d.id === without) && Math.abs(d.pos.y - state.losY) <= config.run.secondLevelYds);
  const plugged = xs.map((x) => onLine.some((d) => Math.abs(d.pos.x - x) <= C.plugYds));
  const support: Record<string, number> = {};
  const keys = men.flatMap((d) => keyOf(state, line, d, config) ?? []);
  if (keys.length) {
    // What they see between them (a slow reader still chases the fake, so he pulls the whole group a little).
    const mean = (f: (k: { pos: Vec; vel: Vec }) => number): number => keys.reduce((sum, k) => sum + f(k), 0) / keys.length;
    const key = { pos: { x: mean((k) => k.pos.x), y: mean((k) => k.pos.y) }, vel: { x: mean((k) => k.vel.x), y: mean((k) => k.vel.y) } };
    const back = rf.backId ? diskOf(state.disks, rf.backId) : undefined;
    const speed = back ? diskParams(config, back).maxSpeed : diskParams(config, men[0]!).maxSpeed;
    const held = new Set(Object.values(rf.support));
    // Open gaps by urgency, then the plugged ones (a spare man backs up the nearest the ball).
    const order = xs.map((x, i) => ({ i, x, t: threatS(key, x, state.losY, speed, config) - (held.has(i) ? C.sort.keepS : 0) })).sort((a, b) => Number(plugged[a.i]) - Number(plugged[b.i]) || a.t - b.t || a.i - b.i);
    // As many as there are men, shared out left to right: when the ball goes wide everyone bumps over one, nobody crosses.
    const take = order.slice(0, men.length).sort((a, b) => a.x - b.x || a.i - b.i), across = [...men].sort(byX);
    const at = gapsInOrder(take.length < across.length ? take.map((g) => g.x) : across.map((d) => d.pos.x), take.length < across.length ? across.map((d) => d.pos.x) : take.map((g) => g.x));
    at.forEach((to, from) => { if (take.length < across.length) support[across[to]!.id] = take[from]!.i; else support[across[from]!.id] = take[to]!.i; });
  }
  return support;
}

/** The run support sorts out the open gaps (every `sort.everyMs`): the most urgent gap first, to whoever gets there soonest. */
export function rfSort(state: PlayState, config: ResolvedConfig): PlayState {
  const line = state.line;
  if (!line?.rf || state.phase !== 'live') return state;
  const rf = settle(state, line.rf, config);
  if (state.timeMs < rf.sortAtMs) return rf === line.rf ? state : { ...state, line: { ...line, rf } };
  const C = config.next.rf;
  const me = state.human ? diskOf(state.disks, state.human.id) : undefined;
  const all = shareOut(state, line, rf, null, config);
  const yours = me && (rf.front[me.id] ?? all[me.id]);
  // A person steering a linebacker or the filling safety is trusted with his gap while he is near it; once he leaves it, across or too deep, the rest cover without him.
  const away = me !== undefined && isSteering(state, config) && (yours === undefined || Math.abs(me.pos.x - gapX(state, rf.gaps[yours]!, config)) > C.trust.acrossYds || me.pos.y - state.losY > C.trust.deepYds);
  const support = away ? shareOut(state, line, rf, me!.id, config) : all;
  return { ...state, line: { ...line, rf: { ...rf, support, sortAtMs: state.timeMs + C.sort.everyMs } } };
}

/** The order for one free man in the run defense, or `null` = pursue the ball (or, for a safety who hasn't read run, play his coverage). */
export function rfCommand(state: PlayState, d: Stone, config: ResolvedConfig): SteerCommand | null {
  const cmd = orderOf(state, d, config);
  return cmd?.type === 'seek' ? { ...cmd, point: { x: clamp(cmd.point.x, 0, config.sport.field.widthYds), y: cmd.point.y } } : cmd;
}

function orderOf(state: PlayState, d: Stone, config: ResolvedConfig): SteerCommand | null {
  const line = state.line, rf = line?.rf;
  if (!line || !rf) return null;
  const C = config.next.rf, F = config.run.fit, los = state.losY;
  const key = keyOf(state, line, d, config);
  if (!key) return null;
  // Near the goal there is less room to give: every depth past the line shrinks with the coverage's (`defense.compress`).
  // With little to gain they creep up too, all but the last safety.
  const goal = depthScale(los, config), near = Math.min(goal, state.situation.distance <= C.short.withinYds ? C.short.depthShare : 1), fillYds = C.fill.fillYds * near;
  const ball = key.pos, carried = state.yac?.kind === 'run';
  const speed = diskParams(config, d).maxSpeed * config.defense.speedMultiplier;
  if (d.id === rf.post) {
    if (state.timeMs < rf.readAt[d.id]! || (carried && ball.y > los + C.post.untilYds)) return null;
    return { type: 'seek', point: { x: ball.x, y: Math.max(los, ball.y) + C.post.overYds * goal }, speed, arrive: true };
  }
  // A run outside: the safety coming up has the alley (`rf.alley`, rf2_alley.ts).
  const alley = finishCommand(state, d, speed, config) ?? alleyCommand(state, d, key, speed, config);
  if (alley) return alley;
  if (declared(state, ball, config)) return null;
  // The ball is outside the last blocker, or about to be: whoever has that edge stays outside it, everyone else runs to it.
  const last = rf.gaps.length - 1, soon = ball.x + (carried ? key.vel.x * C.edge.seeS : 0);
  const wide = soon > gapX(state, rf.gaps[last]!, config) - F.outsideGapYds ? 1 : soon < gapX(state, rf.gaps[0]!, config) + F.outsideGapYds ? -1 : 0;
  if (rf.corners.includes(d.id)) return cornerForce(state, d, key, speed, config);
  const mine = rf.front[d.id];
  if (mine !== undefined) {
    const x = gapX(state, rf.gaps[mine]!, config);
    const side = mine === 0 ? -1 : mine === rf.gaps.length - 1 ? 1 : 0;
    if (carried && Math.abs(ball.x - x) <= F.releaseYds) return null;
    if (side !== 0 && (ball.x - state.spotX) * side >= 0) {
      // The end man on the ball's side: outside it (force) or tight off the last blocker's hip (spill).
      const want = rf.spill ? x - side * (F.outsideGapYds - C.edge.hipYds) : side * Math.max(side * x, side * ball.x + C.edge.outsideYds);
      return { type: 'seek', point: { x: want, y: los - C.edge.upfieldYds }, speed, arrive: false };
    }
    // The end man away from the ball stays home; the rest slide with it.
    const slide = side !== 0 ? 0 : clamp((ball.x - state.spotX) * F.flow.DL, -F.maxFlowYds, F.maxFlowYds);
    return { type: 'seek', point: { x: x + slide, y: los - F.penetrateYds }, speed, arrive: false };
  }
  const gap = rf.support[d.id];
  if (gap === undefined) return null;
  const edge = gap === 0 ? -1 : gap === last ? 1 : 0;
  if (wide !== 0) return carried && edge === wide ? { type: 'seek', point: { x: ball.x + key.vel.x * C.edge.leadS + wide * C.edge.outsideYds, y: Math.max(los - C.edge.upfieldYds, Math.min(d.pos.y, los + fillYds)) }, speed, arrive: false } : carried ? null : { type: 'seek', point: { x: ball.x, y: los + fillYds }, speed, arrive: true };
  const x = gapX(state, rf.gaps[gap]!, config);
  const back = rf.backId ? diskOf(state.disks, rf.backId) : undefined;
  const t = threatS(key, x, los, back ? diskParams(config, back).maxSpeed : speed, config);
  const L = C.fill, wait = clamp((t - L.nowS) / Math.max(0.01, L.lateS - L.nowS), 0, 1);
  const deep = rf.safeties.includes(d.id) ? L.safetyYds : L.patientYds;
  return { type: 'seek', point: { x, y: los + (F.fillYds < 0 ? F.fillYds : fillYds) + (deep * near - fillYds) * wait }, speed, arrive: true };
}

/** The corner on the side the ball runs to comes up outside it, once he has read run: he turns it back in, he doesn't chase it from inside. */
function cornerForce(state: PlayState, d: Stone, key: { pos: Vec; vel: Vec }, speed: number, config: ResolvedConfig): SteerCommand | null {
  const E = config.next.rf.edge, side = d.home.x < state.spotX ? -1 : 1;
  const x = key.pos.x + key.vel.x * E.leadS + side * E.outsideYds;
  if (state.timeMs < cornerReadAt(state, d, key, side, config) || state.yac?.kind !== 'run' || (key.pos.x - state.spotX) * side <= 0) return null;
  // Close to him he tackles; already inside him he runs the angle.
  if (distance(d.pos, key.pos) <= E.closeYds || (d.pos.x - key.pos.x) * side < 0) return null;
  return { type: 'seek', point: { x, y: Math.max(key.pos.y, state.losY) + E.cornerYds * (E.cornerNearGoal ? depthScale(state.losY, config) : 1) }, speed, arrive: true };
}

/** The safeties' and corners' orders on a run, once they have read it. */
export function rfSafeties(state: PlayState, config: ResolvedConfig): Record<string, SteerCommand> {
  const rf = state.line?.rf, out: Record<string, SteerCommand> = {};
  if (!rf) return out;
  for (const id of [...rf.safeties, ...rf.corners, ...(rf.post ? [rf.post] : [])]) {
    const d = diskOf(state.disks, id);
    const c = d && !d.block ? rfCommand(state, d, config) : null;
    if (c) out[id] = c;
  }
  return out;
}

/** A blocked man's chance to shed, multiplied: he comes off when the ball runs at him. */
export function rfShedFactor(state: PlayState, d: Stone, ball: Vec, config: ResolvedConfig): number {
  const S = config.next.rf.shed;
  if (!state.line?.rf || state.yac?.kind !== 'run' || Math.abs(ball.x - d.pos.x) > S.acrossYds || Math.abs(ball.y - d.pos.y) > S.depthYds) return 1;
  return S.factor * (1 + S.perShedding * ratingDelta(d, 'blockShedding', config.ratings));
}
