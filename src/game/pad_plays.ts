/**
 * The d-pad's play picker (J's item 4, docs/decisions/pad_play_map.md): a direction, the snap's formation and the
 * plays on offer in; one of those plays out. Each play is lined up by the engine and read by what its men actually run
 * (route depths, the run's hole), not by its label or its `depth`. Left and right pick no new play: they flip the
 * selected one to that side. Called from the line (./pad_swipe.ts, screen.ts `padCall`). Pure: no DOM, no clock, no randomness of its own (the lineup is
 * seeded by the snap's setup).
 */
import { guidedRun } from './next/pb_screen';
import { applyPresnapInputs, createPlay, isReceiver, runDefOf, strongSideOf, type PlayDef, type PlaySetup, type PlayState, type ResolvedConfig } from '../../engine/src';
import { flippedConfig } from './flip';

export type PadDirection = 'up' | 'upRight' | 'right' | 'downRight' | 'down' | 'downLeft' | 'left' | 'upLeft';
/** The directions that pick a play (left and right flip). */
export type PickDirection = Exclude<PadDirection, 'left' | 'right'>;
export type RouteDepth = 'short' | 'medium' | 'deep';
/** Where a run's hole is: between the guards, else between the tackles, else outside them. */
export type HoleBand = 'guards' | 'tackles' | 'outside';

/** One ordering key: a pass's routes of a depth (how many, or their share of its routes), or a run's hole width. */
export interface RankKey {
  of: RouteDepth | 'holeYds';
  /** `share`: of the routes run (default: the count). */
  by?: 'share';
  want: 'most' | 'fewest';
}

/** One rung of a direction's ladder: which plays qualify, and how they rank. `{}` takes any play. */
export interface PlayWant {
  kind?: PlayDef['type'];
  /** A pass must send at least one man on a route of each of these depths. */
  needs?: RouteDepth[];
  /** A run's hole must be in one of these bands. */
  holes?: HoleBand[];
  rank?: RankKey[];
}

export interface PadPlaysConfig {
  /** A route whose furthest point is at least this far downfield of its start is medium, in yards… */
  mediumMinYds: number;
  /** …and at least this far, deep (both match the engine's own route tags). */
  deepMinYds: number;
  /** The guards and the tackles stand this many line splits (`formation.lineSplitYds`) either side of the ball. */
  guardSplits: number;
  tackleSplits: number;
  /** Per direction, the rungs in order: the first with a qualifying play wins. The first rung(s) are the rule, the rest the fallbacks. */
  ladders: Record<PickDirection, PlayWant[]>;
}

const fewestDeep: RankKey = { of: 'deep', want: 'fewest' };
const mediumShare: RankKey = { of: 'medium', by: 'share', want: 'most' };
const shortShare: RankKey = { of: 'short', by: 'share', want: 'most' };
const widest: RankKey = { of: 'holeYds', want: 'most' };

export const DEFAULT_PAD_PLAYS: PadPlaysConfig = {
  mediumMinYds: 9,
  deepMinYds: 18,
  guardSplits: 1,
  tackleSplits: 2,
  ladders: {
    // Deep pass: more deep routes rank higher.
    up: [
      { kind: 'pass', needs: ['deep'], rank: [{ of: 'deep', want: 'most' }] },
      { kind: 'pass', rank: [{ of: 'medium', want: 'most' }] },
      { kind: 'run', rank: [widest] },
      {},
    ],
    // Intermediate pass: the biggest share of medium routes.
    upRight: [
      { kind: 'pass', needs: ['medium'], rank: [mediumShare, fewestDeep] },
      { kind: 'pass', rank: [fewestDeep] },
      { kind: 'run', rank: [widest] },
      {},
    ],
    // Short-to-intermediate pass: both short and medium routes, as little deep as there is.
    downRight: [
      { kind: 'pass', needs: ['short', 'medium'], rank: [fewestDeep, mediumShare] },
      { kind: 'pass', needs: ['medium'], rank: [fewestDeep] },
      { kind: 'pass', rank: [fewestDeep] },
      { kind: 'run' },
      {},
    ],
    // Short pass: as little deep as there is, then the biggest share of short routes.
    down: [
      { kind: 'pass', needs: ['short'], rank: [fewestDeep, shortShare] },
      { kind: 'pass', rank: [fewestDeep, { of: 'medium', want: 'fewest' }] },
      { kind: 'run' },
      {},
    ],
    // Outside run or toss; else the widest run there is; else a short pass.
    upLeft: [
      { kind: 'run', holes: ['outside'] },
      { kind: 'run', rank: [widest] },
      { kind: 'pass', needs: ['short'], rank: [fewestDeep, shortShare] },
      {},
    ],
    // Inside run: between the guards, else between the tackles; else the tightest run there is; else a short pass.
    downLeft: [
      { kind: 'run', holes: ['guards'] },
      { kind: 'run', holes: ['tackles'] },
      { kind: 'run', rank: [{ of: 'holeYds', want: 'fewest' }] },
      { kind: 'pass', needs: ['short'], rank: [fewestDeep, shortShare] },
      {},
    ],
  },
};

/** A play on offer, as the picker lists it. */
export interface PadPlay {
  id: string;
  type: PlayDef['type'];
  /** Its own config when it lines up in its own formation (a designed or staff program, compiled, unflipped); absent: the snap's. */
  config?: ResolvedConfig;
  /** Expected points added a snap, when the caller has it at hand: only breaks ties (absent: 0, an average play). */
  epa?: number;
}

/** The snap being lined up: its config (unflipped) and its setup. */
export interface PadFormation {
  config: ResolvedConfig;
  setup: PlaySetup;
}

/** What is selected now. */
export interface PadSelection {
  playId: string | null;
  flip: boolean;
}

export interface PadPick {
  playId: string;
  flip: boolean;
  /** The ladder rung that chose it (0: the rule itself); `null` for left and right. */
  rung: number | null;
}

/** What a play does as lined up. */
export interface PlayFacts {
  kind: PlayDef['type'];
  /** Routes run by the men on the field, by depth. */
  routes: Record<RouteDepth, number>;
  /** A run's hole, yards across from the ball, and its band (`null`: not a run, or no such run in the config). */
  holeYds: number | null;
  hole: HoleBand | null;
  /** The side it goes to, +1 the offense's right: a run's direction, a pass's strong side. */
  side: 1 | -1;
}

function lineUp(play: PadPlay, f: PadFormation, flip: boolean): { state: PlayState; config: ResolvedConfig } {
  const own = play.config ?? f.config, config = flip ? flippedConfig(own) : own;
  const state = applyPresnapInputs(createPlay(config, f.setup), [{ type: 'callPlay', playId: play.id }], config).state;
  return { state, config };
}

/** Line a play up as it would be snapped and read it. */
export function playFacts(play: PadPlay, f: PadFormation, flip = false, cfg: PadPlaysConfig = DEFAULT_PAD_PLAYS): PlayFacts {
  const { state, config } = lineUp(play, f, flip);
  const routes: Record<RouteDepth, number> = { short: 0, medium: 0, deep: 0 };
  const call = state.call;
  if (play.type === 'run') {
    const runCall = guidedRun(state, config), run = runCall ? runDefOf(config, runCall.runId) : undefined;
    const holeYds = run ? Math.abs(run.hole.x) : null;
    const split = config.formation.lineSplitYds;
    const hole: HoleBand | null = holeYds === null ? null : holeYds <= cfg.guardSplits * split ? 'guards' : holeYds <= cfg.tackleSplits * split ? 'tackles' : 'outside';
    return { kind: 'run', routes, holeYds, hole, side: runCall ? runCall.dir : strongSideOf(state) };
  }
  for (const d of state.disks.filter(isReceiver)) {
    const route = config.routes.entries.find((r) => r.id === d.routeId);
    if (!route) continue;
    const yds = Math.max(0, ...route.waypoints.map((w) => w.dy));
    routes[yds >= cfg.deepMinYds ? 'deep' : yds >= cfg.mediumMinYds ? 'medium' : 'short'] += 1;
  }
  return { kind: 'pass', routes, holeYds: null, hole: null, side: strongSideOf(state) };
}

const qualifies = (x: PlayFacts, w: PlayWant): boolean =>
  (w.kind === undefined || x.kind === w.kind) &&
  (w.needs === undefined || w.needs.every((d) => x.routes[d] > 0)) &&
  (w.holes === undefined || (x.hole !== null && w.holes.includes(x.hole)));

/** A play's value on a key, bigger always better. A run with no known hole ranks last either way. */
function valueOn(x: PlayFacts, key: RankKey): number {
  const sign = key.want === 'most' ? 1 : -1;
  if (key.of === 'holeYds') return x.holeYds === null ? -Number.MAX_VALUE : sign * x.holeYds;
  const total = x.routes.short + x.routes.medium + x.routes.deep;
  return sign * (key.by === 'share' ? x.routes[key.of] / Math.max(1, total) : x.routes[key.of]);
}

/**
 * The play a direction asks for, always one of `plays` (`null` only when none are offered). Up, down and the diagonals
 * walk their ladder; ties go to the higher `epa`, then the offered order; the flip stays as it was. Left and right keep
 * the selected play (none selected, or not on offer: the first offered) and set the flip so it goes that way; already
 * going that way, or unable to, the flip stays.
 */
export function padPick(direction: PadDirection, formation: PadFormation, plays: readonly PadPlay[], current: PadSelection, cfg: PadPlaysConfig = DEFAULT_PAD_PLAYS): PadPick | null {
  const first = plays[0];
  if (!first) return null;
  if (direction === 'left' || direction === 'right') {
    const play = plays.find((p) => p.id === current.playId) ?? first;
    const want = direction === 'left' ? -1 : 1;
    const goes = (flip: boolean): boolean => playFacts(play, formation, flip, cfg).side === want;
    const flip = goes(current.flip) || !goes(!current.flip) ? current.flip : !current.flip;
    return { playId: play.id, flip, rung: null };
  }
  const facts = plays.map((play) => ({ play, facts: playFacts(play, formation, current.flip, cfg) }));
  for (const [rung, want] of cfg.ladders[direction].entries()) {
    const fit = facts.filter((x) => qualifies(x.facts, want));
    if (!fit.length) continue;
    // A stable sort: plays level on every key and on `epa` stay in the offered order.
    const best = [...fit].sort((a, b) => {
      for (const key of want.rank ?? []) {
        const d = valueOn(b.facts, key) - valueOn(a.facts, key);
        if (d !== 0) return d;
      }
      return (b.play.epa ?? 0) - (a.play.epa ?? 0);
    })[0]!;
    return { playId: best.play.id, flip: current.flip, rung };
  }
  // A config whose ladder has no catch-all still ends in a play.
  return { playId: first.id, flip: current.flip, rung: cfg.ladders[direction].length };
}
