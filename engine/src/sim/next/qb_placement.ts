import type { ResolvedConfig } from '../../config/game';
import * as det from '../../math/det';
import { clamp, distance, type Vec } from '../../math/vec';
import { trajectory } from '../advanceDisk';
import { diskParams } from '../diskParams';
import { isActiveDefender, isReceiver, type PlayState, type Stone } from '../state';
import type { SteerCommand } from '../steering';
import { nearestThreat } from '../windows';

/**
 * Ball placement (`next.qb.placement`, off by default). A pass meant for a man is put where it beats the defender on
 * him: a ball aimed at him is moved off the defender a little by the passer; one aimed to a side of him (a person's
 * small drag, which arrives as the throw's own spot) goes there. Its height answers the coverage: over a man
 * underneath, under a man over the top. Then the catch: who can play it (`placementEdge`) and what speed he keeps
 * (`throughCatch`). No rolls, and it reads only where everyone is and how he is moving.
 */

export const PLACE_KINDS = ['lead', 'backShoulder', 'side', 'sitting'] as const;
/** Against his run: out in front, behind him, neither; `sitting`: he is not running. */
export type PlaceKind = (typeof PLACE_KINDS)[number];
export const PLACE_HEIGHTS = ['high', 'chest', 'low'] as const;
export type PlaceHeight = (typeof PLACE_HEIGHTS)[number];

/** How a ball in the air was placed (`BallState.place`). */
export interface BallPlace {
  receiverId: string;
  kind: PlaceKind;
  height: PlaceHeight;
  /** Aimed to a side of him, not at him. */
  asked: boolean;
  /** Where it was meant to come down (the ball's own miss is on top). */
  spot: Vec;
  /** Along the throw at the catch (a unit vector, passer to ball). */
  along: Vec;
}

const unit = (v: Vec): Vec | null => {
  const l = det.hypot(v.x, v.y);
  return l > 1e-9 ? { x: v.x / l, y: v.y / l } : null;
};
const dot = (a: Vec, b: Vec): number => a.x * b.x + a.y * b.y;
const minus = (a: Vec, b: Vec): Vec => ({ x: a.x - b.x, y: a.y - b.y });

/** The man a ball that comes down at `aim` in `ticks` is meant for, where he will be then, and how far off him it is aimed. */
function meantFor(state: PlayState, aim: Vec, ticks: number, dots: ((r: Stone) => Vec) | null, config: ResolvedConfig): { man: Stone; at: Stone; off: Vec } | null {
  let best: { man: Stone; at: Stone; off: Vec } | null = null;
  let bestYds = config.next.qb.placement.manYds;
  for (const r of state.disks) {
    if (!isReceiver(r)) continue;
    const at = trajectory(r, config, state.losY, state.timeMs).at(ticks);
    const from = dots ? dots(r) : at.pos;
    const yds = distance(aim, from);
    if (yds > bestYds || (best && yds === bestYds)) continue;
    best = { man: r, at, off: minus(aim, from) };
    bestYds = yds;
  }
  return best;
}

/**
 * Where a pass aimed at `aim` goes, and how it is placed; `null` when it is meant for nobody (open field) or this is off.
 * `dots`: where each receiver's catch dot is, for a person's throw to a spot (he aims off the dot he sees, which is a
 * touch ball's, whatever he throws); `null` measures from where the man will be when this ball comes down.
 */
export function placeBall(state: PlayState, qb: Stone, aim: Vec, totalMs: number, dots: ((r: Stone) => Vec) | null, config: ResolvedConfig): { aim: Vec; place: BallPlace } | null {
  const P = config.next.qb.placement;
  if (!config.next.qb.enabled || !P.enabled) return null;
  const found = meantFor(state, aim, Math.max(1, Math.round(totalMs / config.sim.tickMs)), dots, config);
  if (!found) return null;
  const { man, at, off } = found;
  const seconds = totalMs / 1000;
  const threat = nearestThreat(at.pos, seconds, state.disks.filter(isActiveDefender), config, state.losY);
  // Which side of him the defender comes from, and how much he covers him.
  let from: Vec | null = null, cover = 0;
  if (threat.defender) {
    cover = clamp(1 - Math.max(0, threat.marginYds) / P.coverYds, 0, 1);
    const d = threat.defender, s = Math.min(seconds, P.readS);
    from = unit(minus({ x: d.pos.x + d.vel.x * s, y: d.pos.y + d.vel.y * s }, at.pos)) ?? unit(minus(d.pos, man.pos));
  }
  const asked = det.hypot(off.x, off.y) > P.onManYds;
  const move = asked ? off : from ? { x: -from.x * P.autoYds * cover, y: -from.y * P.autoYds * cover } : { x: 0, y: 0 };
  // Asked for: exactly where it was aimed. Else his own small nudge off the aim.
  const to = asked ? aim : { x: clamp(aim.x + move.x, 0, config.sport.field.widthYds), y: aim.y + move.y };
  const run = det.hypot(at.vel.x, at.vel.y) >= P.sittingYdsPerS ? unit(at.vel) : null;
  const side = unit(move);
  const lead = run && side ? dot(run, side) : 0;
  const kind: PlaceKind = !run ? 'sitting' : lead >= P.namedFrom ? 'lead' : lead <= -P.namedFrom ? 'backShoulder' : 'side';
  const along = unit(minus(to, qb.pos)) ?? { x: 0, y: 1 };
  const past = from ? dot(from, along) : 0;
  const height: PlaceHeight = cover < P.height.covered ? 'chest' : past <= -P.height.from ? 'high' : past >= P.height.from ? 'low' : 'chest';
  return { aim: to, place: { receiverId: man.id, kind, height, asked, spot: to, along } };
}

/** What the placement adds to one man's score at the catch: the receiver's body in a defender's way, and the ball's height. */
export function placementEdge(d: Stone, target: Vec, place: BallPlace, state: PlayState, config: ResolvedConfig): number {
  const H = config.next.qb.placement.height;
  if (d.side === 'offense') return place.height === 'chest' ? 0 : H.receiver[place.height];
  const man = state.disks.find((o) => o.id === place.receiverId);
  const S = config.next.qb.placement.shield;
  // How far past the receiver the ball is, seen from this defender.
  const over = man && unit(minus(man.pos, d.pos));
  const shield = man && over ? S.score * clamp(dot(minus(target, man.pos), over) / S.fullYds, 0, 1) : 0;
  if (place.height === 'chest') return shield;
  // Level with the ball he is half kept from it; past it on the side it beats, wholly.
  const past = dot(minus(d.pos, target), place.along) * (place.height === 'high' ? -1 : 1);
  const kept = H.defender[place.height] * clamp(0.5 + past / (2 * H.reachYds), 0, 1) + shield;
  if (place.height === 'low' || !man) return kept;
  const inches = (d.body?.heightIn ?? config.body.neutral[d.role].heightIn) - (man.body?.heightIn ?? config.body.neutral[man.role].heightIn);
  return kept + H.perInch * clamp(inches, -H.maxInches, H.maxInches);
}

/** The receiver working to where a ball put to a side of him was meant to go (the miss is still a miss), to be there as it comes down; `null`: he runs on. */
export function toBall(state: PlayState, config: ResolvedConfig): { id: string; cmd: SteerCommand } | null {
  const ball = state.ball;
  if (ball.status !== 'inFlight' || !ball.place?.asked) return null;
  const leftMs = ball.arriveMs - state.timeMs;
  const man = state.disks.find((d) => d.id === ball.place?.receiverId);
  if (!man || leftMs > config.next.qb.placement.adjustMs || leftMs <= 0) return null;
  const speed = Math.min(diskParams(config, man).maxSpeed, distance(man.pos, ball.place.spot) / (leftMs / 1000));
  return { id: man.id, cmd: { type: 'seek', point: ball.place.spot, speed, arrive: false } };
}

/** The receiver comes through the catch with the speed the ball left him: in stride on a lead, turned round on a back shoulder ball. */
export function throughCatch(state: PlayState, winnerId: string, place: BallPlace | undefined, config: ResolvedConfig): PlayState {
  if (!place || winnerId !== place.receiverId) return state;
  const K = config.next.qb.placement.keepsSpeed;
  const k = K[place.kind] * (place.height === 'chest' ? 1 : K[place.height]);
  if (k === 1) return state;
  return { ...state, disks: state.disks.map((d) => (d.id === winnerId ? { ...d, vel: { x: d.vel.x * k, y: d.vel.y * k } } : d)) };
}
