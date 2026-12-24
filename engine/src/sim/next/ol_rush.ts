/**
 * A rush with a plan (`config.next.ol.rush`; item 12 of docs/away/queue.md): moves with counters, end-tackle stunts and late
 * blitzes, and a line that passes them off or doesn't. `rushTick` calls the plan at the snap and keeps it; `sim/trenches.ts`
 * asks for a man's way (`rushCommand`) and what his move does to his block (`rushPhase`). No play rolls are spent
 * (side draws only). Off, none of it runs. Pure.
 */
import type { ResolvedConfig } from '../../config/game';
import type { OlRushPhase } from '../../config/next/ol_rush';
import { DECISIONS } from '../../config/learning';
import type { Vec } from '../../math/vec';
import { massUnits } from '../body';
import { diskParams } from '../diskParams';
import { decisionOf, pickOption, shrunkEpaEdges, sideDraw, softmax } from '../learning';
import { ratingDelta } from '../ratings';
import { compareIds, diskOf, holder, type Engagement, type LineState, type PlayState, type RushPlan, type Stone } from '../state';
import type { SteerCommand } from '../steering';

export const rushOn = (config: ResolvedConfig): boolean => config.next.ol.enabled && config.next.ol.rush.enabled;

type FirstMove = 'power' | 'speed' | 'bull';
const FIRST: readonly FirstMove[] = DECISIONS.rush;

/** A draw (0…1) for `key` on this snap that spends none of the play's rolls. */
const draw = (state: Pick<PlayState, 'rng'>, key: string): number => sideDraw(state.rng, key, 'rush');
/** −1 left of the ball, +1 right, by where he lined up. */
const sideOf = (d: Stone, spotX: number): 1 | -1 => (d.home.x < spotX ? -1 : 1);

/** The first move a rusher picks against the man on him, leaned by his own record. */
function firstMove(r: Stone, b: Stone | undefined, edge: boolean, state: PlayState, config: ResolvedConfig): number {
  const M = config.next.ol.rush.moves, L = config.line.rushMoves, R = config.ratings;
  const own = shrunkEpaEdges(state.tendencies?.[r.id], 'rush', L);
  const over = (k: 'speed' | 'strength'): number => (b ? ratingDelta(r, k, R) - ratingDelta(b, k, R) : 0);
  const weights = FIRST.map((m, i) => {
    const lean = Math.max(-L.maxShift, Math.min(L.maxShift, L.leanPerEpa * (own[i] ?? 0)));
    const fit = m === 'speed' ? M.perEdge * over('speed') + (edge ? M.edgeSpeed : 0)
      : m === 'bull' ? M.perEdge * over('strength') + (b ? M.perMass * (massUnits(r, config) - massUnits(b, config)) : 0) : 0;
    return M.base[m] + fit + lean;
  });
  return pickOption(softmax(weights), draw(state, `${r.id}|move`));
}

/** The pass blockers of this snap. */
const blockersOf = (state: PlayState, line: LineState): Stone[] =>
  Object.keys(line.assignments).map((id) => diskOf(state.disks, id)).filter((d): d is Stone => !!d);

/** How much later than an average line at once this one sees a late man, ms: the two blockers nearest him, and the snap's draw. */
function seenLater(r: Stone, protectors: readonly Stone[], state: PlayState, config: ResolvedConfig): number {
  const S = config.next.ol.rush.seen;
  const near = [...protectors].sort((a, b) => Math.abs(a.pos.x - r.pos.x) - Math.abs(b.pos.x - r.pos.x) || compareIds(a.id, b.id)).slice(0, 2);
  const aware = near.reduce((sum, b) => sum + ratingDelta(b, 'awareness', config.ratings), 0) / Math.max(1, near.length);
  return S.spreadMs * draw(state, `${r.id}|seen`) - S.perAwarenessMs * aware;
}

/** The plan for this snap: every engine rusher's first move, a stunt, a late blitzer. */
function callPlan(state: PlayState, line: LineState, config: ResolvedConfig): { plan: RushPlan; line: LineState; events: PlayState['events'] } {
  const C = config.next.ol.rush;
  const mine = state.human?.id;
  const men = line.rushers.map((id) => diskOf(state.disks, id)).filter((d): d is Stone => !!d && d.id !== mine).sort((a, b) => compareIds(a.id, b.id));
  const wide = (d: Stone): number => Math.abs(d.home.x - state.spotX);
  const blockerOf = (id: string): Stone | undefined => {
    const b = Object.keys(line.assignments).find((k) => line.assignments[k] === id);
    return b === undefined ? undefined : diskOf(state.disks, b);
  };
  const plan: RushPlan = { first: {}, late: {} };
  const events: PlayState['events'] = [];
  for (const r of men) plan.first[r.id] = firstMove(r, blockerOf(r.id), wide(r) >= C.stunts.endFromYds, state, config);

  // Stunts: on each side, the end and the lineman next to him.
  const S = C.stunts;
  const sides = ([-1, 1] as const).map((side) => ({ side, roll: draw(state, `${side}|stunt`) })).sort((a, b) => a.roll - b.roll || a.side - b.side);
  let stunts = 0;
  let freeUntil = line.freeUntil;
  let assignments = line.assignments;
  const protectors = blockersOf(state, line);
  for (const { side, roll } of sides) {
    if (stunts >= S.most || roll >= S.chance) continue;
    const linemen = men.filter((d) => d.role === 'DL' && sideOf(d, state.spotX) === side).sort((a, b) => wide(b) - wide(a) || compareIds(a.id, b.id));
    const [end, tackle] = linemen;
    if (!end || !tackle || wide(end) < S.endFromYds || wide(end) - wide(tackle) > S.apartYds) continue;
    // Somebody else outside the end: he has to keep his gap for him.
    if (men.some((d) => sideOf(d, state.spotX) === side && wide(d) > wide(end))) continue;
    const tackleFirst = draw(state, `${side}|first`) < S.tackleFirst;
    const [lead, looper] = tackleFirst ? [tackle, end] : [end, tackle];
    const turnMs = state.timeMs + S.loopMs;
    const seenMs = state.timeMs + (tackleFirst ? C.seen.insideMs : C.seen.outsideMs) + seenLater(looper, protectors, state, config);
    plan.late[looper.id] = { kind: 'loop', leadId: lead.id, laneX: lead.home.x + side * (tackleFirst ? -1 : 1) * S.laneYds, goMs: null, untilMs: turnMs, seenMs };
    plan.first[lead.id] = 0;
    freeUntil = { ...freeUntil, [looper.id]: seenMs };
    stunts++;
    events.push({ type: 'stunt', leadId: lead.id, looperId: looper.id, timeMs: state.timeMs });
  }

  // A late blitzer: one called linebacker (never one the coach gave the job by name) shows coverage first.
  const D = C.delay;
  const backers = men.filter((d) => d.role === 'LB' && !Object.hasOwn(config.defense.duties, d.id));
  const lb = backers.sort((a, b) => draw(state, `${a.id}|delay`) - draw(state, `${b.id}|delay`) || compareIds(a.id, b.id))[0];
  if (lb && draw(state, `${lb.id}|delay`) < D.chance) {
    const goMs = state.timeMs + D.fromMs + D.spreadMs * draw(state, `${lb.id}|wait`);
    const seenMs = goMs + Math.max(0, C.seen.blitzMs + seenLater(lb, protectors, state, config));
    plan.late[lb.id] = { kind: 'delay', laneX: null, goMs: null, untilMs: goMs, seenMs };
    freeUntil = { ...freeUntil, [lb.id]: seenMs };
    // Nobody waits for him: the man counting him helps next door.
    assignments = Object.fromEntries(Object.entries(assignments).map(([b, r]) => [b, r === lb.id ? null : r]));
    events.push({ type: 'delayedBlitz', rusherId: lb.id, timeMs: state.timeMs });
  }
  return { plan, line: { ...line, freeUntil, assignments, plan }, events };
}

/** The widest way through for a late blitzer: between two linemen or outside an end one, near him. */
function widestGap(r: Stone, state: PlayState, line: LineState, reach: number): number {
  const xs = blockersOf(state, line).map((d) => d.pos.x).sort((a, b) => a - b);
  let best = r.pos.x, room = -1;
  for (let i = 1; i < xs.length; i++) {
    const x = (xs[i - 1]! + xs[i]!) / 2, w = xs[i]! - xs[i - 1]!;
    if (Math.abs(x - r.pos.x) <= reach && (w > room || (w === room && Math.abs(x - r.pos.x) < Math.abs(best - r.pos.x)))) { best = x; room = w; }
  }
  return best;
}

/** How far `p` is from the way from `a` to `b`, yd. */
function offWay(p: Vec, a: Vec, b: Vec): number {
  const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy;
  const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2));
  const ex = p.x - a.x - t * dx, ey = p.y - a.y - t * dy;
  return Math.sqrt(ex * ex + ey * ey);
}

/**
 * One tick of the plan, before the trenches': called on the snap's tick, then stunts and late men turn in, the line sees them (or
 * doesn't yet) and a block slides the way its move goes.
 */
export function rushTick(state: PlayState, config: ResolvedConfig): PlayState {
  let line = state.line;
  const passer = holder(state);
  if (!line || line.mode !== 'pass' || state.call.type !== 'pass' || !passer || state.yac || !rushOn(config)) return state;
  const C = config.next.ol.rush;
  const now = state.timeMs;
  let events = state.events;
  if (!line.plan) {
    // Only on the snap itself: turned on part way through, a play goes on as it was called.
    if (now !== state.snapTimeMs) return state;
    const called = callPlan(state, line, config);
    line = called.line;
    if (called.events.length) events = [...events, ...called.events];
  }
  let plan = line.plan!;
  let { assignments, engagements, freeUntil } = line;
  const setLate = (id: string, v: RushPlan['late'][string] | null): void => {
    const late = { ...plan.late };
    if (v) late[id] = v;
    else delete late[id];
    plan = { ...plan, late };
  };
  for (const [id, l] of Object.entries(plan.late)) {
    const r = diskOf(state.disks, id);
    // Taken over by the person, or blocked: the plan for him is done.
    if (!r || id === state.human?.id || engagements.some((e) => e.rusherId === id)) {
      if (r && id === state.human?.id && (freeUntil[id] ?? 0) > now) freeUntil = { ...freeUntil, [id]: now };
      setLate(id, null);
      continue;
    }
    if (l.goMs === null) {
      const there = l.kind === 'loop' && (l.laneX! - r.home.x) * (l.laneX! - r.pos.x) <= 0;
      if (now >= l.untilMs || there) setLate(id, { ...l, laneX: l.laneX ?? widestGap(r, state, line, C.delay.gapReachYds), goMs: now });
    }
    if (now < l.seenMs) continue;
    // Who could leave a double team for him: the nearest to his way in.
    const twos = engagements.filter((e) => e.blockerIds.length > 1).flatMap((e) => e.blockerIds.map((b) => ({ e, b: diskOf(state.disks, b) }))).filter((x): x is { e: Engagement; b: Stone } => !!x.b)
      .map((x) => ({ ...x, off: offWay(x.b.pos, r.pos, passer.pos) })).sort((a, b) => a.off - b.off || compareIds(a.b.id, b.b.id));
    const pick = twos[0];
    if (!pick || pick.off > C.seen.reachYds) continue;
    engagements = engagements.map((e) => {
      if (e !== pick.e) return e;
      const { side: _s, lean: _l, ...alone } = e;
      return { ...alone, blockerIds: e.blockerIds.filter((b) => b !== pick.b.id) };
    });
    const stays = pick.e.blockerIds.find((b) => b !== pick.b.id)!;
    assignments = { ...assignments, [pick.b.id]: id, [stays]: pick.e.rusherId };
    events = [...events, { type: 'passOff', blockerId: pick.b.id, rusherId: id, timeMs: now }];
    setLate(id, null);
  }

  // The blocks slide the way each man's move goes.
  const dt = config.sim.tickMs / 1000;
  const leads = new Map(Object.entries(line.plan!.late).filter(([, l]) => l.kind === 'loop').map(([id, l]) => [l.leadId!, diskOf(state.disks, id)!]));
  engagements = engagements.map((e) => {
    if (e.drive) return e;
    const r = diskOf(state.disks, e.rusherId), b = diskOf(state.disks, e.blockerIds[0] ?? '');
    if (!r || !b || r.id === state.human?.id) return e;
    const looper = leads.get(r.id);
    let v = 0;
    if (looper) v = now - (state.snapTimeMs ?? now) < C.stunts.dragMs + C.stunts.loopMs / 2 && now - e.sinceMs < C.stunts.dragMs ? Math.sign(looper.home.x - r.home.x) * C.stunts.dragYdsPerS : 0;
    else v = sideOf(r, state.spotX) * phaseOf(r, e, now, plan, config, state).phase.acrossYdsPerS;
    return v === 0 ? e : { ...e, contact: { x: e.contact.x + v * dt, y: e.contact.y } };
  });
  return { ...state, events, line: { ...line, plan, assignments, engagements, freeUntil } };
}

/** Which phase of his plan a blocked man is in. */
function phaseOf(r: Stone, e: Engagement, now: number, plan: RushPlan, config: ResolvedConfig, state: PlayState): { phase: OlRushPhase; counter: boolean } {
  const M = config.next.ol.rush.moves;
  const option = decisionOf(state, r.id, 'rush');
  const first = FIRST[option < 0 ? plan.first[r.id] ?? 0 : option]!;
  // The spread is drawn from what never changes during the play: the block's own start.
  const from = M.firstMs + M.counterSpreadMs * draw({ rng: e.sinceMs }, `${r.id}|counter`);
  const age = now - e.sinceMs;
  if (age < from) return { phase: M.phases[first], counter: false };
  if (age < from + M.counterMs) return { phase: M.phases[M.counterOf[first]], counter: true };
  return { phase: M.phases.stall, counter: false };
}

/** What his plan does to his block now, in the shape of the engine's own rush move; `null` = no plan (off, or a person's man). */
export function rushPhase(e: Engagement, r: Stone, b: Stone, state: PlayState, config: ResolvedConfig): OlRushPhase | null {
  const plan = state.line?.plan;
  if (!plan || r.id === state.human?.id || !rushOn(config)) return null;
  const { phase, counter } = phaseOf(r, e, state.timeMs, plan, config, state);
  if (!counter) return phase;
  const read = 1 - config.next.ol.rush.moves.counterRead * ratingDelta(b, 'awareness', config.ratings);
  return { ...phase, shedFactor: phase.shedFactor * Math.max(0.1, read) };
}

/** Where a man with a late job runs this tick; `null` = at the ball, as every rusher does. */
export function rushCommand(r: Stone, passer: Stone, state: PlayState, config: ResolvedConfig): SteerCommand | null {
  const plan = state.line?.plan;
  if (!plan || r.id === state.human?.id) return null;
  const C = config.next.ol.rush;
  const speed = diskParams(config, r).maxSpeed * config.defense.speedMultiplier;
  // The passer has left the pocket: chase him.
  if (Math.abs(passer.pos.x - state.spotX) > config.defense.contain.pocketYds) return null;
  const l = plan.late[r.id];
  if (!l) {
    // An end who goes first in a stunt crashes the gap between the two of them (a tackle is there already: his block drifts out).
    const looper = Object.keys(plan.late).find((id) => plan.late[id]!.leadId === r.id);
    const mate = looper === undefined ? undefined : diskOf(state.disks, looper);
    if (!mate || Math.abs(mate.home.x - state.spotX) > Math.abs(r.home.x - state.spotX) || r.pos.y <= state.losY - C.stunts.crashDepthYds) return null;
    return { type: 'seek', point: { x: (r.home.x + mate.home.x) / 2, y: state.losY - C.stunts.crashDepthYds - 0.5 }, speed, arrive: false };
  }
  if (l.goMs === null) {
    if (l.kind === 'delay') {
      const at = { x: r.pos.x, y: state.losY + C.delay.creepToYds };
      return r.pos.y <= at.y ? { type: 'stop' } : { type: 'seek', point: at, speed: Math.min(speed, C.delay.creepYdsPerS), arrive: true };
    }
    return { type: 'seek', point: { x: l.laneX! + Math.sign(l.laneX! - r.home.x) * 1.5, y: state.losY + C.stunts.loopDepthYds }, speed, arrive: false };
  }
  // Through his lane first, then at the passer.
  if (l.laneX === null || r.pos.y <= state.losY - 0.5) return null;
  return { type: 'seek', point: { x: l.laneX, y: state.losY - 1.5 }, speed, arrive: false };
}
