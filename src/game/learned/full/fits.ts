/**
 * The six drills as they are used in a full play (docs/decisions/learned_matchups.md). What a man sees, can do and sends is
 * the drill's own code; a fit only tells it what the play is about here where the drill made that up for itself: the gap,
 * the seconds to hold, the spot and the time, the men a passer can throw to, the lane a carrier runs in.
 */
import type { PlayState, ResolvedConfig, Stone } from '../../../../engine/src';
import type { CoreJob } from '../core_plays';
import { withStrength, type Drill, type Men } from '../drill';
import { AT_THE_BALL } from '../drills/at_the_ball';
import { COVERAGE } from '../drills/coverage';
import type { CoverageSit } from '../drills/coverage_rep';
import { OKLAHOMA } from '../drills/oklahoma';
import { PASSER } from '../drills/passer';
import { castOf, openPass, passOrders, seePass, type Cast } from '../drills/passer_mind';
import { PASS_BLOCK } from '../drills/pass_block';
import { RUN_BLOCK } from '../drills/run_block';
import { MATCHUP } from '../matchup';
import type { MatchupId } from '../record';
import type { Situation } from '../situation';

export type Jobs = Readonly<Record<string, CoreJob>>;
export interface Fit {
  /** The drill (null: not built). */
  drill: Drill | null;
  /** The play as the drill knows it, where its field is another one. */
  view?(s: PlayState, config: ResolvedConfig, men: Men): PlayState;
  /** The play's situation with what the drill keeps in it. */
  sit?(s: PlayState, sit: Situation, men: Men, jobs: Jobs): Situation;
  /** His job is settled at this moment, not at the whistle, ms on the play clock. */
  dueMs?(s: PlayState, men: Men, jobs: Jobs): number | null;
}

const on = (d: Drill | null): Drill | null => (d ? withStrength(d) : null);
const manOf = (s: PlayState, id: string): Stone | undefined => s.disks.find((d) => d.id === id);

/** How far to move the field across so a spot sits in a lane `laneYds` wide: in its middle, or as near a sideline as he really is. */
export const laneShift = (x: number, fieldYds: number, laneYds: number): number => (x < laneYds / 2 ? 0 : fieldYds - x < laneYds / 2 ? laneYds - fieldYds : laneYds / 2 - x);

/** Who the passer is looking at is his choice (`targetsOf`); the rusher needs none, so any other man of the offense's stands in. */
const cast = (s: PlayState, men: Men, target?: string): Cast => castOf(s, men.back, target ?? s.disks.find((d) => d.side === 'offense' && d.id !== men.back)!.id, men.tackler || null);
/** The passer's drill, looking at `target`. Its own rep decides when the rusher is let go; here the blocks do. */
export const passerAt = (target?: string): Drill | null => on(PASSER && {
  ...PASSER,
  see: (s, { config, sit }, side, men, out, at) => seePass(s, config, sit, side, cast(s, men, target), out, at),
  open: (s, { config }, side, men) => openPass(s, config, side, cast(s, men, target)),
  inputs: (s, { config }, side, option, men) => passOrders(s, config, side, option, cast(s, men, target)),
});
/** The men a passer can throw to, in the order the play reads them. */
export const targetsOf = (s: PlayState, passer: string, jobs: Jobs): string[] => { const j = jobs[passer]; return (j?.kind === 'throw' ? j.order : []).filter((id) => manOf(s, id)); };

/** A receiver's spot as the coverage drill says it. With no route of his own (kept in, or the play broke down) it is where he is heading. */
function spotOf(s: PlayState, sit: Situation, receiver: string, jobs: Jobs): CoverageSit {
  const r = manOf(s, receiver)!, j = jobs[receiver], side: 1 | -1 = r.home.x >= s.spotX ? 1 : -1;
  const at = j?.kind === 'route' ? j.spot : { x: r.pos.x + r.vel.x, y: r.pos.y + r.vel.y }, ms = j?.kind === 'route' ? j.byMs : s.timeMs - (s.snapTimeMs ?? s.timeMs) + 1000;
  return { ...sit, spot: { across: (r.home.x - at.x) * side, up: at.y - s.losY, ms }, side, splitYds: 12, cushionYds: 5 };
}

export const FITS: Readonly<Record<MatchupId, Fit>> = {
  run_block: {
    drill: on(RUN_BLOCK),
    // The blocker's gap, yards across from the ball. The defender's own eyes never read it.
    sit: (s, sit, men, jobs) => { const j = jobs[men.back]; return { ...sit, ask: j?.kind === 'open_gap' ? j.gapX - s.spotX : 0 }; },
  },
  pass_block: {
    drill: on(PASS_BLOCK),
    sit: (_s, sit, men, jobs) => { const j = jobs[men.back]; return { ...sit, ...(j?.kind === 'protect' ? { ask: j.untilMs / 1000 } : {}) }; },
  },
  coverage: {
    drill: on(COVERAGE),
    sit: (s, sit, men, jobs) => spotOf(s, sit, men.back, jobs),
    dueMs: (s, men, jobs) => { const j = jobs[men.back]; return j?.kind === 'route' ? (s.snapTimeMs ?? 0) + j.byMs : null; },
  },
  passer: { drill: passerAt() },
  at_ball: { drill: on(AT_THE_BALL) },
  tackle: {
    drill: on(OKLAHOMA),
    // Learned in a narrow lane with one tackler: the lane goes with him, and the man he reads is the one he is matched with.
    view(s, config, men) {
      const b = manOf(s, men.back), dx = b ? laneShift(b.pos.x, config.sport.field.widthYds, MATCHUP.lane.widthYds) : 0;
      return { ...s, disks: s.disks.filter((d) => d.id === men.back || d.id === men.tackler).map((d): Stone => ({ ...d, pos: { x: d.pos.x + dx, y: d.pos.y } })) };
    },
  },
};
