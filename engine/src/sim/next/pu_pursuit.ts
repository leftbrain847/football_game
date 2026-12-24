/**
 * Team pursuit (`config.next.pu`): one job per free defender once the ball is carried, so nobody runs the same line, the
 * last man buys time for help, and a man who reads badly takes a bad angle. Pure: no roll; the only thing kept from tick
 * to tick is who had which job (`DefenseMemory.pursuit`), so jobs don't flicker between two men equally near.
 *
 * What a defender aims at is the carrier as he saw him his own reaction ago, carried forward on the run he saw as
 * far as he reads it. A man who reads well meets a straight run; one who reads badly aims behind it and is outrun by
 * speed. A cut is chased on the old line until he sees it, which is what a cutback is for.
 */
import type { ResolvedConfig } from '../../config/game';
import * as det from '../../math/det';
import { angleDelta, angleOf, clamp, distance, type Vec } from '../../math/vec';
import { diskParams } from '../diskParams';
import { ballBreakFor } from '../defenseRoles';
import { goalLineY } from '../field';
import { observedAt } from '../observe';
import { ratingDelta } from '../ratings';
import { breakdownCommand } from '../realism';
import { compareIds, diskOf, type PlayState, type Stone } from '../state';
import type { SteerCommand } from '../steering';
import { engagementOf, fitPoint, lineActive } from '../trenches';
import { tackleReach } from '../yac';
import { rfCommand } from './rf_fits';
import { stillReadingRun } from '../../policies/coverageDefense';

export type PursuitJob = 'force' | 'squeeze' | 'cutback' | 'last' | 'lane';

/** Who has which job (absent while the feature is off or nobody carries the ball). */
export type PursuitJobs = Readonly<Record<string, PursuitJob>>;

/** One free defender's read of the carrier. */
interface Read {
  d: Stone;
  /** Where he reckons the carrier is now, and his run. */
  pos: Vec;
  vel: Vec;
  /** When he can get there, s (`horizonS` when he can't catch him). */
  t: number;
  /** He can catch him inside the horizon. */
  catches: boolean;
  speed: number;
}

const stunned = (d: Stone, now: number): boolean => d.stunUntilMs !== null && d.stunUntilMs > now;

/**
 * The soonest time a man at `from` running at `speed` is within `reach` of one at `pos` running at `vel`, s; `null` =
 * never (he is outrun).
 */
export function meetS(from: Vec, pos: Vec, vel: Vec, speed: number, reach: number): number | null {
  const x = pos.x - from.x, y = pos.y - from.y;
  const c = x * x + y * y - reach * reach;
  if (c <= 0) return 0;
  const a = vel.x * vel.x + vel.y * vel.y - speed * speed;
  const b = x * vel.x + y * vel.y - reach * speed;
  // a t² + 2 b t + c = 0, the smallest positive root.
  if (Math.abs(a) < 1e-9) return b < 0 ? -c / (2 * b) : null;
  const q = b * b - a * c;
  if (q < 0) return null;
  const s = Math.sqrt(q);
  const t1 = (-b - s) / a, t2 = (-b + s) / a;
  const lo = Math.min(t1, t2), hi = Math.max(t1, t2);
  return lo > 0 ? lo : hi > 0 ? hi : null;
}

/** How late he sees the carrier change his run, ms. */
export function pursuitReactMs(d: Stone, state: PlayState, config: ResolvedConfig): number {
  const k = 1 + config.next.pu.read.awareness * ratingDelta(d, 'awareness', config.ratings);
  return Math.round(ballBreakFor(d, state, config).reactMs / Math.max(0.1, k));
}

/** How much of the carrier's run since he saw him he allows for: 1 = he knows where he is now, 0 = he goes for where he saw him. */
const reckonShare = (d: Stone, config: ResolvedConfig): number => {
  const R = config.next.pu.read;
  return clamp(R.reckon + R.reckonPerAwareness * ratingDelta(d, 'awareness', config.ratings), 0, 1);
};

function readOf(d: Stone, carrier: Stone, state: PlayState, config: ResolvedConfig): Read {
  const R = config.next.pu.read;
  const seen = observedAt(state, pursuitReactMs(d, state, config));
  const c = seen.offense.find((o) => o.id === carrier.id) ?? carrier;
  // The nearer he is the surer he is of it: right on him he goes for where the carrier is now.
  const far = R.liveYds > 0 ? Math.min(1, distance(d.pos, carrier.pos) / R.liveYds) : 1;
  const late = ((state.timeMs - seen.timeMs) / 1000) * (1 - (1 - reckonShare(d, config)) * far);
  const pos = { x: c.pos.x + c.vel.x * late, y: c.pos.y + c.vel.y * late };
  const speed = diskParams(config, d).maxSpeed * config.defense.speedMultiplier;
  const meet = meetS(d.pos, pos, c.vel, speed, tackleReach(config, carrier, d));
  let turn = 0;
  if (det.hypot(d.vel.x, d.vel.y) > 1) {
    const at = meet ?? 0;
    turn = Math.abs(angleDelta(angleOf(d.vel), det.atan2(pos.y + c.vel.y * at - d.pos.y, pos.x + c.vel.x * at - d.pos.x)));
  }
  const t = meet === null ? R.horizonS : meet + R.turnSPerRad * turn;
  return { d, pos, vel: c.vel, t: Math.min(R.horizonS, t), catches: meet !== null && t < R.horizonS, speed };
}

/** The carrier's spot `s` seconds on, as he reads it, kept between the sidelines. */
const ahead = (r: Read, s: number, config: ResolvedConfig): Vec => ({
  x: clamp(r.pos.x + r.vel.x * s, 1, config.sport.field.widthYds - 1),
  y: r.pos.y + r.vel.y * s,
});

/** The best of `from` by `cost`, ties by id. */
function best(from: readonly Read[], cost: (r: Read) => number): Read | undefined {
  let pick: Read | undefined, low = Number.POSITIVE_INFINITY;
  for (const r of from) {
    const c = cost(r);
    if (c < low || (c === low && pick && compareIds(r.d.id, pick.d.id) < 0)) (low = c), (pick = r);
  }
  return pick;
}

/** The defenders free to chase: not blocked, not the front of a run or a scramble until the ball is past the line, not still reading the run or playing a fit, not waiting in a drill. */
export function chasersOf(state: PlayState, config: ResolvedConfig): Stone[] {
  const carrier = state.yac && diskOf(state.disks, state.yac.carrierId);
  // Drills that hold men in their lanes (`defense.pursuitRangeYds`) keep them there.
  if (!carrier || state.phase !== 'live' || config.defense.policy !== 'coverage' || config.defense.pursuitRangeYds !== null) return [];
  const line = lineActive(state) ? state.line : null;
  const since = state.timeMs - (state.snapTimeMs ?? state.timeMs);
  return state.disks.filter((d) => {
    if (d.side !== 'defense' || d.dormant || (d.block && d.block.untilMs > state.timeMs)) return false;
    // Run fits that hold (`next.rf`): a man with a job in them does it first.
    if (line?.rf && rfCommand(state, d, config)) return false;
    // On a run or a scramble (`lineActive`) the front plays it its own way until he is past the line; behind it there is no open field to share out.
    if (line?.rushers.includes(d.id)) return carrier.pos.y > state.losY && !engagementOf(line, d.id) && (line.mode !== 'run' || ((d.role === 'DL' || since >= config.run.lbReadMs) && fitPoint(d, carrier, state, config) === null));
    return !stillReadingRun(d, state.defense.assignments?.[d.id], state, config);
  });
}

/**
 * The jobs and the commands this tick. `chasing`: the defenders free to go (not blocked, reading the run, playing a fit
 * or waiting in a drill). `personId`: the defender a person drives: he takes a job in the count, so the others play off
 * him, and gets no command.
 */
export function pursuitPlan(state: PlayState, chasing: readonly Stone[], personId: string | undefined, config: ResolvedConfig): { commands: Record<string, SteerCommand>; jobs: PursuitJobs } | null {
  const P = config.next.pu;
  const carrier = state.yac && diskOf(state.disks, state.yac.carrierId);
  if (!P.enabled || !carrier || chasing.length === 0) return null;
  const now = state.timeMs;
  const was = state.defense.pursuit ?? {};
  const reads = chasing.map((d) => readOf(d, carrier, state, config));
  const up = reads.filter((r) => !stunned(r.d, now));
  const jobs: Record<string, PursuitJob> = {};
  const keep = (r: Read, job: PursuitJob): number => (was[r.d.id] === job ? P.team.keepS : 0);
  const open = (): Read[] => up.filter((r) => !jobs[r.d.id]);

  // The last man: the deepest free one in front of the carrier (a man a little deeper, `last.keepYds`, doesn't take the job from him).
  const front = up.filter((r) => r.d.pos.y > carrier.pos.y);
  const deepest = best(front, (r) => -(r.d.pos.y + (was[r.d.id] === 'last' ? P.last.keepYds : 0)));
  // Nobody is last while a teammate with no job yet (still reading the run, in his fit or in a block at the line) stands behind him.
  const behind = deepest && state.disks.some((d) => d.side === 'defense' && !d.dormant && !d.block && d.pos.y > deepest.d.pos.y && !chasing.some((c) => c.id === d.id));
  const last = behind ? undefined : deepest;
  const others = up.filter((r) => r !== last);
  if (last) jobs[last.d.id] = 'last';

  // A teammate who meets the carrier from in front, not one running him down: with none, the last man is alone.
  const between = others.some((r) => r.catches && r.d.pos.y >= ahead(r, r.t, config).y - P.last.levelYds);

  const force = best(others, (r) => r.t - keep(r, 'force'));
  if (force) jobs[force.d.id] = 'force';
  // Which side of the carrier he is on, −1 to 1 (fading to 0 in front of him, so a man crossing his line doesn't swap jobs).
  const sideOf = (r: Read): number => clamp((r.d.pos.x - r.pos.x) / P.team.sideYds, -1, 1);
  const forceSide = force ? sideOf(force) : 1;

  // The backside: whoever is on the side the flow leaves and not behind the ball, by his own read (a cut he hasn't seen
  // yet doesn't move him). Once a man has the job he keeps it until the carrier has nearly straightened up.
  const had = Object.values(was).includes('cutback');
  const minAcross = P.cutback.minAcrossYps * (had ? P.cutback.keepShare : 1);
  const back = best(
    open().filter((r) => Math.abs(r.vel.x) >= minAcross && r.d.pos.y >= r.pos.y && (r.pos.x - r.d.pos.x) * Math.sign(r.vel.x) > 0 && Math.abs(r.d.pos.x - r.pos.x) <= P.cutback.maxAcrossYds),
    (r) => r.t - keep(r, 'cutback'),
  );
  if (back) jobs[back.d.id] = 'cutback';
  const squeeze = best(open(), (r) => r.t + (P.team.sameSideS * (1 + sideOf(r) * forceSide)) / 2 - keep(r, 'squeeze'));
  if (squeeze) jobs[squeeze.d.id] = 'squeeze';
  const lanes = [...open(), ...reads.filter((r) => stunned(r.d, now))].sort((a, b) => a.t - b.t || compareIds(a.d.id, b.d.id));
  for (const r of lanes) jobs[r.d.id] = 'lane';
  // The men who can't catch him fan out across the field, in the order they stand: each cuts off a different way back.
  const trail = lanes.filter((r) => !r.catches).sort((a, b) => a.d.pos.x - b.d.pos.x || compareIds(a.d.id, b.d.id));

  const commands: Record<string, SteerCommand> = {};
  const seek = (r: Read, point: Vec, speed = r.speed): SteerCommand => ({ type: 'seek', point, speed, arrive: false });
  for (const r of reads) {
    if (r.d.id === personId) continue;
    const job = jobs[r.d.id];
    if (job === 'last') commands[r.d.id] = lastMan(r, others, between, force, carrier, state, config);
    else if (job === 'cutback') {
      const aware = clamp(P.cutback.averageShare + (1 - P.cutback.averageShare) * ratingDelta(r.d, 'awareness', config.ratings), 0, 1);
      const p = ahead(r, r.t, config);
      commands[r.d.id] = seek(r, { x: clamp(p.x - Math.sign(r.vel.x) * P.cutback.behindYds * aware, 1, config.sport.field.widthYds - 1), y: p.y });
    } else if (job === 'lane') {
      const p = ahead(r, Math.min(P.read.horizonS, r.t + P.lane.laterS * (lanes.indexOf(r) + 1)), config);
      const slot = trail.indexOf(r);
      commands[r.d.id] = seek(r, slot < 0 ? p : { x: clamp(p.x + (slot - (trail.length - 1) / 2) * P.lane.fanYds, 1, config.sport.field.widthYds - 1), y: p.y });
    } else {
      const p = ahead(r, r.t, config);
      const off = job === 'force' ? forceSide * P.team.forceYds : -forceSide * P.team.squeezeYds;
      const cmd = seek(r, { x: p.x + off, y: p.y });
      // The force breaks down as any tackler does (`defense.breakdown`); the squeeze comes through.
      commands[r.d.id] = job === 'force' ? (breakdownCommand(state, r.d, cmd, config) ?? cmd) : cmd;
    }
  }
  return { commands, jobs };
}

/** The last man: over the top while someone else is in front of the carrier; alone, he gives ground until help comes. */
function lastMan(r: Read, others: readonly Read[], between: boolean, force: Read | undefined, carrier: Stone, state: PlayState, config: ResolvedConfig): SteerCommand {
  const P = config.next.pu, L = P.last;
  const d = r.d;
  const meet = ahead(r, r.t, config);
  const go: SteerCommand = { type: 'seek', point: meet, speed: r.speed, arrive: false };
  const attack = breakdownCommand(state, d, go, config) ?? go;
  const goalY = goalLineY(config.sport);
  if (goalY - d.pos.y <= L.goalYds) return attack;
  const gap = distance(d.pos, r.pos);
  if (between && force) {
    // Over the top of the man who should make the play: on the carrier's line, that far past where they meet.
    const at = ahead(force, force.t, config);
    return gap <= L.engageYds ? attack : { type: 'seek', point: { x: at.x, y: Math.min(goalY, at.y + L.overYds) }, speed: r.speed, arrive: true };
  }
  // Alone. Help is the nearest teammate on the carrier's heels: a cut or a hesitation lets him in. With none near,
  // waiting only gives up yards.
  let help: Read | undefined, near = L.helpYds;
  for (const o of others) {
    const far = distance(o.d.pos, r.pos);
    if (far <= near) (near = far), (help = o);
  }
  if (!help || near <= L.arriveYds || gap <= L.engageYds) return attack;
  // Shade to the side his help isn't on, so the carrier's way out is back into it.
  const side = help.d.pos.x >= carrier.pos.x ? -1 : 1;
  const x = clamp(r.pos.x + r.vel.x * config.defense.breakdown.mirrorS + side * L.shadeYds, 1, config.sport.field.widthYds - 1);
  if (gap > L.cushionYds) return { type: 'seek', point: { x, y: Math.max(meet.y, r.pos.y + L.cushionYds) }, speed: r.speed, arrive: true };
  return { type: 'seek', point: { x, y: d.pos.y + L.cushionYds }, speed: r.speed * L.retreatShare, arrive: false };
}
