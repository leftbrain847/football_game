import type { ResolvedConfig } from '../../config/game';
import type { RunPlayDef } from '../../config/run';
import { distance, type Vec } from '../../math/vec';
import { diskParams } from '../diskParams';
import { sideDraw } from '../learning';
import { ratingDelta } from '../ratings';
import type { Engagement, LineState, PlayState, Stone } from '../state';

/**
 * Lanes that develop (`next.ru.lanes`, lane RU): a run block turns its man instead of only walking him back, the way the
 * scheme wants him to go or the way he is running himself, so where the run opens is different each snap and can be
 * seen. Pure; no roll of the play's own is spent. Nothing here runs with `next.ru.enabled` or `lanes.enabled` false.
 */

/** How a blocked defender plays the run (`Engagement.fight`): he holds his side of the hole, or he chases across it. */
export type Fight = 'hold' | 'chase';

/** Whether a defender over-runs the play: more often on a zone run and the less aware he is. */
export function fightOf(d: Stone, rng: number, scheme: RunPlayDef['scheme'], config: ResolvedConfig, wide = false): Fight {
  const L = config.next.ru.lanes;
  const chance = (wide ? config.next.ru.wide.chase : scheme === 'gap' ? L.chaseGap : L.chaseZone) * Math.max(0, 1 - L.chasePerAwareness * ratingDelta(d, 'awareness', config.ratings));
  return sideDraw(rng, `${d.id}:fight`, 'runLane') < chance ? 'chase' : 'hold';
}

/** What a new block on this man remembers: how he plays the snap, and the side of the hole he was met on. Nothing for a man who has no way to play it. */
export function laneFight(line: LineState, d: Stone, holeX: number, dir: 1 | -1): Pick<Engagement, 'fight' | 'holeSide'> {
  const fight = line.ru?.fights[d.id];
  return fight ? { fight, holeSide: (d.pos.x - holeX) * dir >= 0 ? 1 : -1 } : {};
}

/**
 * Which way his man should end up going, as a unit vector. Zone: a man who chases is run on past, toward the play side
 * (the cutback opens behind him); one who holds is turned back inside (the front side opens). Gap: the men inside the
 * hole are driven to the back side and the man outside it is kicked out; one who chases inside (a slant into the hole)
 * goes the other way, and the run bounces or cuts back.
 */
export function laneDrive(side: 1 | -1, fight: Fight, scheme: RunPlayDef['scheme'], dir: 1 | -1, config: ResolvedConfig): Vec {
  const L = config.next.ru.lanes;
  // `side`: which side of the hole he started on, as the play runs (+1 past it, −1 short of it).
  const way = scheme === 'gap' ? (fight === 'hold' ? side : -side) : fight === 'chase' ? 1 : -1;
  const x = way * dir * L.across, y = Math.sqrt(Math.max(0, 1 - L.across * L.across));
  return { x, y };
}

/** The block's line turned toward `want`, at most `most` radians' worth this tick (small steps: the chord stands in for the arc). */
export function turnToward(u: Vec, want: Vec, most: number): Vec {
  const dx = want.x - u.x, dy = want.y - u.y;
  const gap = Math.sqrt(dx * dx + dy * dy);
  if (gap <= most) return want;
  // Opposite ways: turn through upfield, never through the backfield.
  let sx = dx / gap, sy = dy / gap + (u.x * want.x < 0 ? 0.5 : 0);
  const step = Math.sqrt(sx * sx + sy * sy);
  (sx *= most / step), (sy *= most / step);
  const bx = u.x + sx, by = u.y + sy;
  const len = Math.sqrt(bx * bx + by * by);
  return len < 1e-6 ? want : { x: bx / len, y: by / len };
}

/** One tick of a run block that turns its man: its line and how fast he is moved along it (yd/s); `null` = the plain block. */
export function laneBlock(state: PlayState, e: Engagement, play: RunPlayDef, dir: 1 | -1, diff: number, plain: number, waiting: boolean, dt: number, config: ResolvedConfig): { drive: Vec; speed: number } | null {
  const L = config.next.ru.lanes;
  if (!L.enabled || !e.drive || !e.fight) return null;
  // How well the block is won: 1 even, more for the better blocker, never below 0.
  const won = Math.max(0, Math.min(L.maxWon, 1 - L.perPower * diff));
  if (won === 0) return null;
  const drive = turnToward(e.drive, laneDrive(e.holeSide ?? 1, e.fight, play.scheme, dir, config), L.turnPerS * won * dt);
  // A double team waits for its second man before it moves anybody.
  if (waiting) return { drive: e.drive, speed: plain };
  const seconds = (state.timeMs - e.sinceMs) / 1000;
  // He is moved while the block is fresh; after `freshS` it is the plain push again.
  const fresh = Math.max(0, 1 - seconds / L.freshS);
  return { drive, speed: plain + L.moveYdsPerS * won * fresh };
}

/**
 * What a back sees in a lane (`lanes.read`), in yards: the clear grass across the line either side of it (every body
 * counts, blockers too), less the way he must run across to it, less the free men who will be waiting past it by the
 * time he is there.
 */
export function laneRead(state: PlayState, me: Stone, x: number, held: (id: string) => boolean, config: ResolvedConfig): number {
  const R = config.next.ru.lanes.read;
  const los = state.losY;
  let clear = R.maxClearYds;
  let waiting = 0;
  const eta = distance(me.pos, { x, y: los }) / Math.max(1, diskParams(config, me).maxSpeed);
  for (const d of state.disks) {
    if (d.id === me.id || d.role === 'QB') continue;
    if (d.pos.y > los - R.bandYds && d.pos.y < los + R.bandYds) clear = Math.min(clear, Math.abs(d.pos.x - x));
    if (d.side !== 'defense' || held(d.id)) continue;
    const then = { x: d.pos.x + d.vel.x * eta, y: d.pos.y + d.vel.y * eta };
    if (distance(then, { x, y: los + R.pastYds }) < R.pastYds) waiting++;
  }
  return R.perClear * clear - R.perAcross * Math.abs(me.pos.x - x) - R.perWaiting * waiting;
}

/** The lanes a back may read on this play: the play's own, and the ones the scheme opens (`lanes.reads`), nearest the design first on a tie. */
export function lanesOf(play: Pick<RunPlayDef, 'reads' | 'scheme'>, config: ResolvedConfig): readonly number[] {
  const L = config.next.ru.lanes;
  return [...play.reads, ...L.reads[play.scheme].filter((x) => !play.reads.some((r) => Math.abs(r - x) < 1))];
}
