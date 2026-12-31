/**
 * The monthly challenge's settings: the bends a month can draw (rule and body changes, each one a sandbox setting or a
 * commissioner rule that already exists), the questions it can ask, and how each answer is counted from the league's
 * history. Change `salt` to reshuffle every future month. Pure data.
 */
import type { CustomRule } from '../../../engine/src';
import type { StatKey } from '../../franchise/career/stats';
import type { Position } from '../../franchise/positions';
import type { LeagueAverages } from '../history';
import type { RuleValue } from '../rulebook';
import type { SandboxSettings } from '../sandbox';

/** One bend of the rules or the bodies. Bends of the same `group` never come together in a month. */
export interface ChallengeBend {
  id: string;
  group: string;
  title: string;
  blurb: string;
  /** A sandbox preset whose settings (and rulebook) it takes, by id (`SANDBOX_PRESETS`). */
  preset?: string;
  /** Sandbox settings of its own, on top of the preset's. */
  sandbox?: SandboxSettings;
  /** Commissioner rules (rulebook ids). */
  rulebook?: Record<string, RuleValue>;
}

/** A per-team-game league average from the history (`SeasonSummary.averages`). */
export type AverageStat = keyof LeagueAverages;

/**
 * How a question is answered from the history, counted, never estimated:
 * - `reaches`: does the league average `stat` go past `value` (`above` or `below`) in any season up to the last? Yes / No.
 * - `change`: the last season's `stat` against season 1's: up or down by more than `band` (a share of season 1's), or about the same.
 * - `starterWeight`: the starters at `pos` in the last season against season 1 (the history's archetypes): heavier or
 *   lighter by more than `bandLb`, or about the same.
 * - `champions`: different champions over the seasons, in buckets ending at each of `edges` (and one past the last).
 * - `leaderGroup`: the position group of the last season's leader in `stat` (the history's leaders, listed position).
 */
export type ChallengeMeasure =
  | { kind: 'reaches'; stat: AverageStat; dir: 'above' | 'below'; value: number; unit: string }
  | { kind: 'change'; stat: AverageStat; band: number; noun: string }
  | { kind: 'starterWeight'; pos: Position; bandLb: number; noun: string }
  | { kind: 'champions'; edges: number[] }
  | { kind: 'leaderGroup'; stat: StatKey; noun: string; groups: { id: string; label: string; positions: Position[] }[]; other: string };

export interface ChallengeQuestion {
  id: string;
  /** The question; `{n}` is the season it's answered in. */
  text: string;
  /** Seasons to sim before it's answered (season 1 is the first one played). */
  seasons: number;
  measure: ChallengeMeasure;
  /** Bends that make the answer a foregone conclusion: never asked with them. */
  obviousWith?: string[];
}

export interface ChallengeConfig {
  title: string;
  /** Mixed into every month's seed. */
  salt: number;
  /** Bends a month draws (from different groups). */
  bendsPerMonth: number;
  bends: ChallengeBend[];
  questions: ChallengeQuestion[];
  /** Shared result marks: called right, called wrong, played off the challenge's rules. */
  marks: { right: string; wrong: string; offScript: string };
}

const NO_FORWARD_PASS: CustomRule = { name: 'No forward passes', when: [{ id: 'forwardPass' }], then: { id: 'incomplete' } };

export const DEFAULT_CHALLENGE: ChallengeConfig = {
  title: 'Monthly Challenge',
  salt: 0x2f6b9e31,
  bendsPerMonth: 2,
  bends: [
    { id: 'noForwardPass', group: 'passing', title: 'No forward passes', blurb: 'Every forward pass is ruled incomplete. Screens and laterals still count.', sandbox: { houseRules: [NO_FORWARD_PASS] } },
    { id: 'giants', group: 'bodies', title: 'Giants league', blurb: 'Draft classes of giants: backs and receivers the size of linemen, and weight that counts.', preset: 'giants' },
    { id: 'fourAndFifteen', group: 'downs', title: '4 downs to go 15', blurb: 'Fifteen yards for a first down instead of ten.', rulebook: { firstDown: 15 } },
    { id: 'threeDowns', group: 'downs', title: 'Three downs', blurb: 'Three plays to make ten yards. Punts come early.', rulebook: { downs: 3 } },
    { id: 'moon', group: 'physics', title: 'Moon game', blurb: 'A sixth of the gravity and no air: passes float, kicks sail, nobody plants a foot.', preset: 'moon' },
    { id: 'mud', group: 'physics', title: 'Mud bowl', blurb: 'Slow and slippery: nobody cuts, the ball squirts loose and passes die.', preset: 'mud' },
    { id: 'runawayTrucks', group: 'contact', title: 'Runaway trucks', blurb: 'A ball carrier’s weight and speed count triple in a tackle, the tackler’s half.', rulebook: { truck: 3, tacklerSize: 0.5 } },
  ],
  questions: [
    { id: 'runShare', text: 'Does the league’s run share pass 70% by season {n}?', seasons: 20, measure: { kind: 'reaches', stat: 'runShare', dir: 'above', value: 70, unit: '%' }, obviousWith: ['noForwardPass'] },
    { id: 'points', text: 'Points a game in season {n}: up, down or about the same as season 1?', seasons: 10, measure: { kind: 'change', stat: 'points', band: 0.15, noun: 'Points a game' } },
    { id: 'rbWeight', text: 'Starting running backs in season {n}: heavier or lighter than in season 1?', seasons: 15, measure: { kind: 'starterWeight', pos: 'RB', bandLb: 10, noun: 'Starting running backs' }, obviousWith: ['giants'] },
    { id: 'champions', text: 'How many different champions in {n} seasons?', seasons: 15, measure: { kind: 'champions', edges: [5, 9] } },
    {
      id: 'breaker', text: 'Who leads the league in broken tackles in season {n}?', seasons: 10,
      measure: { kind: 'leaderGroup', stat: 'bt', noun: 'The broken-tackle leader', groups: [{ id: 'rb', label: 'A running back', positions: ['RB'] }, { id: 'catcher', label: 'A receiver or tight end', positions: ['WR', 'TE'] }], other: 'Anyone else' },
    },
  ],
  marks: { right: '✅', wrong: '❌', offScript: '🔧' },
};
