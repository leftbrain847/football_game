/**
 * The ball's flight on a kick (lane KI), drawn from what the engine already decided (`KickResult`): over the bar or not,
 * how far a punt goes and where it comes down. It never decides anything itself. Yards, in the kicking team's frame.
 * Pure: the small choices left (which side a miss goes) come from the kick's own seed.
 */
import { drawer, fieldGoalDistance, hangSeconds, kickDrift, offLine, placeKickSeconds, pressOf, puntApex, type KickResult, type ResolvedConfig, type SeriesState, type StruckPunt } from '../../../engine/src';

/** A kickoff is teed up this far up the field, in yards. */
export const KICKOFF_FROM_YDS = 35;

export interface FlightConfig {
  /** Goal posts: the inside width and the bar's height, in yards (18 ft 6 in and 10 ft). */
  postsYds: number;
  barYds: number;
  /** A good kick clears the bar by at least this, at its longest; a sound one crosses this much higher up close. */
  clearYds: number;
  clearCloseYds: number;
  /** A miss wide passes this far outside a post, at least and at most, in yards. */
  wideYds: [number, number];
  /** From this far out a miss can come up short, this often (surely, when the leg was held back). */
  shortFromYds: number;
  shortShare: number;
  /** A place kick's top, in yards: this, and this much more for each yard of the kick. */
  apexYds: number;
  apexPerYd: number;
  /** A blocked kick: how high and how far back it comes, in yards, and how long it is up, in seconds. */
  block: { apexYds: number; backYds: number; seconds: number };
  /** The ball is struck this high off the ground, in yards (a punt, off the foot). */
  footYds: { place: number; punt: number };
}

export const DEFAULT_FLIGHT: FlightConfig = {
  postsYds: 6.17, barYds: 3.33, clearYds: 0.7, clearCloseYds: 4.5, wideYds: [0.4, 3], shortFromYds: 48, shortShare: 0.45,
  apexYds: 6.5, apexPerYd: 0.13, block: { apexYds: 2.4, backYds: 5, seconds: 0.9 }, footYds: { place: 0.1, punt: 0.7 },
};

/** Where the ball is: across and up the field, and its height. */
export interface BallAt { x: number; y: number; height: number }

export interface KickFlight {
  kind: 'place' | 'punt';
  from: { x: number; y: number };
  /** Where it comes down (or a block lands). */
  to: { x: number; y: number };
  /** The whole flight, and for a place kick when it reaches the posts (a miss short never does: null). In seconds. */
  seconds: number;
  atPosts: number | null;
  /** Where it crosses the posts' plane (x from the middle of the field). */
  cross: { x: number; height: number } | null;
  apexYds: number;
  at(t: number): BallAt;
}

/** The kick's line of scrimmage, in yards from the kicking team's end line. */
export function kickLine(kind: KickResult['kind'], from: SeriesState, config: ResolvedConfig): number {
  const F = config.sport.field, goal = F.endZoneYds + F.lengthYds;
  if (kind === 'kickoff') return F.endZoneYds + KICKOFF_FROM_YDS;
  return kind === 'extraPoint' ? goal - (config.specialTeams.extraPoint.distanceYds - F.endZoneYds - config.specialTeams.fieldGoal.snapYds) : goal - from.drive.yardsToGoal;
}

/** The kick to draw: what the engine did (`KickTaken`: the kick, its seed, where it was kicked from, how a struck punt came down). */
export interface KickDone { kick: KickResult; seed: number; from: SeriesState; struck?: StruckPunt }

/** The flight of a kick struck `backYds` behind its line at `x`, under `config` (your press in `next.ki`, if it was yours). */
export function kickFlight({ kick, seed, from, struck }: KickDone, config: ResolvedConfig, spot: { x: number; backYds: number }, c: FlightConfig = DEFAULT_FLIGHT): KickFlight {
  const F = config.sport.field, line = kickLine(kick.kind, from, config);
  const start = { x: spot.x, y: line - spot.backYds };
  // The engine's own rolls are the seed's first few; the look draws from another stream, so it can't echo them.
  const rand = drawer((seed ^ 0x6b1c4e55) >>> 0);
  if (kick.blocked) {
    const to = { x: start.x + (rand() - 0.5) * 6, y: line - c.block.backYds * (0.5 + rand()) };
    // Up off the foot into the hands at the line, then back.
    const { seconds, apexYds } = c.block;
    return { kind: kick.kind === 'punt' ? 'punt' : 'place', from: start, to, seconds, atPosts: null, cross: null, apexYds,
      at: (t) => {
        const u = Math.max(0, Math.min(1, t / seconds)), hit = 0.35;
        const y = u < hit ? start.y + (line - start.y) * (u / hit) : line + (to.y - line) * ((u - hit) / (1 - hit));
        return { x: start.x + (to.x - start.x) * u, y, height: 4 * apexYds * u * (1 - u) + c.footYds.place * (1 - u) };
      } };
  }
  return kick.kind === 'punt' || kick.kind === 'kickoff' ? puntFlight(kick, from, struck, config, start, c) : placeFlight(kick, from, config, start, rand, F.endZoneYds * 2 + F.lengthYds, c);
}

function puntFlight(kick: KickResult, from: SeriesState, struck: StruckPunt | undefined, config: ResolvedConfig, start: { x: number; y: number }, c: FlightConfig): KickFlight {
  const F = config.sport.field, line = kickLine('punt', from, config);
  // A touchback is logged as the yards to the goal line: it came down (or rolled) a few yards past it.
  const gross = kick.distanceYds + (kick.touchback ? 4 : 0);
  const x = Math.max(0, Math.min(F.widthYds, struck ? struck.landX : from.drive.spotX));
  const to = { x, y: line + gross };
  const apexYds = puntApex(gross), seconds = hangSeconds(apexYds, config), foot = c.footYds.punt;
  return { kind: 'punt', from: start, to, seconds, atPosts: null, cross: null, apexYds,
    at: (t) => {
      const u = Math.max(0, Math.min(1, t / seconds));
      return { x: start.x + (to.x - start.x) * u, y: start.y + (to.y - start.y) * u, height: 4 * apexYds * u * (1 - u) + foot * (1 - u) };
    } };
}

function placeFlight(kick: KickResult, from: SeriesState, config: ResolvedConfig, start: { x: number; y: number }, rand: () => number, endLine: number, c: FlightConfig): KickFlight {
  const F = config.sport.field, mid = F.widthYds / 2, half = c.postsYds / 2;
  const d = kick.kind === 'fieldGoal' ? fieldGoalDistance(from.drive.yardsToGoal, config) : kick.distanceYds;
  const press = pressOf(config), off = press ? offLine(press, d, config) : 0;
  const side = Math.abs(off) > 0.3 ? Math.sign(off) : rand() < 0.5 ? -1 : 1;
  const jitter = rand(), long = Math.min(1, d / 60);
  const apexYds = c.apexYds + c.apexPerYd * d;
  const soft = press ? 1 - press.power : 0;
  // Dead on line but no good: it can only have come up short.
  const aimedIn = press !== null && Math.abs(off) < half * 0.6;
  const short = !kick.good && Math.abs(off) < half && (soft > config.next.ki.meter.evenPower * 1.5 || (d >= c.shortFromYds && (rand() < c.shortShare || (aimedIn && soft > 0))));
  let crossX: number, high: number;
  if (kick.good) {
    crossX = Math.max(-half + 0.35, Math.min(half - 0.35, off * 0.7 + (jitter - 0.5) * 2));
    high = Math.min(apexYds * 0.8, c.barYds + c.clearYds + (1 - long) * c.clearCloseYds + jitter * 1.2);
  } else if (short) {
    crossX = off * 0.7 + (jitter - 0.5) * 2;
    high = c.barYds * (0.15 + 0.6 * jitter);
  } else {
    crossX = side * Math.max(half + c.wideYds[0] + jitter * (c.wideYds[1] - c.wideYds[0]), Math.abs(off));
    high = c.barYds + 1 + (1 - long) * 3 + jitter;
  }
  // The share of the whole flight at the posts, coming down through `high`: 4·apex·u(1−u) = high.
  const u = (1 + Math.sqrt(Math.max(0, 1 - high / apexYds))) / 2;
  const atPosts = placeKickSeconds(d), seconds = atPosts / u;
  const reach = (endLine - start.y) / u;
  // The wind bends it: straight off the foot, more of the drift late.
  const drift = press ? kickDrift(atPosts, config) : 0, straight = mid + crossX - start.x - drift;
  const x = (t: number): number => start.x + straight * (t / atPosts) + drift * (t / atPosts) ** 2;
  return { kind: 'place', from: start, to: { x: x(seconds), y: start.y + reach }, seconds, atPosts, cross: { x: crossX, height: high }, apexYds,
    at: (t) => {
      const s = Math.max(0, Math.min(seconds, t)), v = s / seconds;
      return { x: x(s), y: start.y + reach * v, height: 4 * apexYds * v * (1 - v) + c.footYds.place * (1 - v) };
    } };
}
