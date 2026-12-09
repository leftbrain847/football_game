/**
 * The Daily Gauntlet's settings (J, 2026-12-06): the daily pool of skill players and how wild it is, the picks, the
 * bends a stage can draw (each a sandbox setting, house rule or commissioner rule that already exists, as the Monthly
 * Challenge's bends are) with a 0–3-word badge and an icon, the stage lists (snap stages, season stages or a mix: the
 * list is data), tries, XP and the shared result's squares. Change a `salt` to reshuffle every future day. Pure data.
 */
import type { CustomRule } from '../../../engine/src';
import type { ChallengeBend } from '../challenge/config';
import type { RatingGroup } from '../sandbox/players';

/** The positions you draft. */
export type GauntletPos = 'QB' | 'WR' | 'TE' | 'RB';

/** A bend as a gauntlet stage shows it: the Monthly Challenge's bend plus a badge, an icon and the stage kinds it suits. */
export interface GauntletBend extends ChallengeBend {
  /** 0–3 words on the stage's badge ("" for an icon alone). */
  badge: string;
  /** One simple icon (an emoji, drawn as text). */
  icon: string;
  /** Stage kinds it can appear in (a rulebook bend about downs means nothing on a single snap). */
  kinds: readonly StageKind[];
  /** The builds it rewards, as the AI drafters read it (`BendFit`); absent: nothing. */
  fit?: BendFit;
  /** Snap stages: at least this many yards to go (held to the goal line); absent: the stage's own distance. */
  toGo?: number;
}

/**
 * What a bend rewards, in overall points an AI drafter adds to a man's value on a stage with it (J, 2026-12-07:
 * "AI picks by a simple fit-to-the-day's-bends value"): `groups` × his rating points over his position's standard in
 * that group (the mean over its keys), `weight` per 10 lb over his position's mean, `pos` flat by position.
 */
export interface BendFit { groups?: Partial<Record<RatingGroup, number>>; weight?: number; pos?: Partial<Record<GauntletPos, number>> }

/** A season stage's game plan (J, 2026-12-07): the league's own levers, `runShift` on the caller's run chance, `risk` on the go chart. */
export interface GauntletPlan { id: string; label: string; runShift: number; risk: number }

export type StageKind = 'snap' | 'season';

/** One stage of a gauntlet's list, before the date fills it in. */
export interface StageTemplate {
  kind: StageKind;
  /** Bends active at once on this stage (1 early, at most 3). */
  bends: number;
  /** Snap stages: yards to the goal line and yards to go, inclusive ranges (to go is held to the goal line). */
  yardsToGoal?: [number, number];
  distance?: [number, number];
}

export interface GauntletSpec {
  id: string;
  title: string;
  /** Mixed into the day's seed (a different spec gives a different day). */
  salt: number;
  stages: StageTemplate[];
  /** What a stage is called on screen and in the share text (default "Stage"). */
  unit?: string;
  /** This gauntlet's tries, in place of the config's. */
  tries?: GauntletConfig['tries'];
}

export interface GauntletConfig {
  /**
   * Players in the day's pool by position, and how many you draft at each. The pool comes out in rounds (one a
   * pick): a position's men are split evenly over the rounds, and within a round their talent is drawn stratified
   * (one from each slice of the talent curve), so every round brings very good and very bad men.
   */
  pool: Record<GauntletPos, number>;
  picks: Record<GauntletPos, number>;
  /**
   * The snake draft (J, 2026-12-07: "AI teams draft against you from the same pool"): `teams` drafters (you and the
   * AI), your seat drawn from the day; each AI takes the man with the best value at a position it still needs (his
   * overall + the bends' `fit` over the gauntlet's stages, + seeded noise of sd `noise` points), from the men out so
   * far (this round's and earlier rounds' leftovers).
   */
  draft: { teams: number; noise: number };
  /**
   * How wild the pool is. Each player's rating groups are drawn as standard scores, spread `spread`, then centered so
   * they sum to his talent (drawn with `talentSd`): every man is great at something and bad at something. A group's
   * standard score becomes a rating on the position's standard distribution with its IQR widened `iqrScale`×, held to
   * the sandbox's limits. Bodies: weight and height scores with sd `bodySpread` on the position's distributions with
   * the IQR widened `weightIqrScale`× and `heightIqrScale`×, held to `weightLb` and `heightIn`; heavier men are slower by `weightSpeedTrade` of their weight score.
   */
  variance: { spread: number; talentSd: number; iqrScale: number; weightIqrScale: number; heightIqrScale: number; keyNoise: number; bodySpread: number; weightSpeedTrade: number; heightWithWeight: number; weightLb: [number, number]; heightIn: [number, number] };
  /** A build tag when a body score passes this (Giant / Featherweight), else the strongest group's. */
  tagBodyZ: number;
  bends: GauntletBend[];
  /** Snap stages keep the ball at least this far inside a short field. */
  spotMarginYds: number;
  /**
   * Tries: `refill` gives every stage `perStage` tries; `shared` gives the whole run `shared` misses. A run is over
   * when they're gone.
   */
  tries: { mode: 'refill' | 'shared'; perStage: number; shared: number };
  /**
   * XP (J, 2026-12-06: "Every x plays or season, you get xp points to build your 5 players' ability"): `snapAmount`
   * every `snapEvery` snap stages cleared, `seasonAmount` every season stage cleared (per clear, never per try).
   * Spent between stages on one player's rating group: the k-th point bought on that group (k from 0) costs
   * `cost.base + floor(k / cost.stepEvery) × cost.step` XP. Caps: `maxPerGroup` points on one group of one player,
   * `maxPerPlayer` on one player; a rating never passes the sandbox's limit.
   */
  xp: {
    snapEvery: number;
    snapAmount: number;
    seasonAmount: number;
    cost: { base: number; step: number; stepEvery: number };
    maxPerGroup: number;
    maxPerPlayer: number;
    /** Groups XP can raise (kicking never). */
    groups: readonly RatingGroup[];
  };
  /**
   * Season stages: a small league (`divisions` × `teamsPerDivision`, one conference) whose games are `quarterSeconds`
   * a quarter, `games` each over `weeks` weeks (byes in `byeWindow`); make the top `playoffTeams` to clear. Your team
   * is average men around your five (the snap stages' team); the other teams are the league's own. No playoffs are
   * played (the stage is decided by the standings). Chosen (J, 2026-12-07: "longer games so skill beats luck") so a
   * strong drafted five clears most of the time and a weak one almost never, with a stage under ~10 s on one core.
   */
  season: { divisions: number; teamsPerDivision: number; quarterSeconds: number; games: number; weeks: number; byeWindow: { first: number; last: number }; playoffTeams: number };
  /** Season stages: the game plans you pick from before a try (the first is the default). */
  plans: GauntletPlan[];
  /** Shared result: a stage cleared on the first try, the second, later, the stage you fell on. */
  squares: { first: string; second: string; later: string; fell: string };
  /** Past this many levels the share text counts the squares instead of listing them (40 squares don't paste well). */
  shareMaxSquares: number;
}

const NO_FORWARD_PASS: CustomRule = { name: 'No forward passes', when: [{ id: 'forwardPass' }], then: { id: 'incomplete' } };
const NO_RUNS: CustomRule = { name: 'No designed runs', when: [{ id: 'run' }], then: { id: 'incomplete' } };
const SCREENS_MOVE: CustomRule = { name: 'Behind-the-line catches move the chains', when: [{ id: 'catchBehindLine' }], then: { id: 'firstDown' } };
const BREAK_ONE: CustomRule = { name: 'A broken tackle moves the chains', when: [{ id: 'brokenTackle' }], then: { id: 'firstDown' } };
const BOTH: readonly StageKind[] = ['snap', 'season'];
const SNAP: readonly StageKind[] = ['snap'];
const SEASON: readonly StageKind[] = ['season'];

export const DEFAULT_GAUNTLET: GauntletConfig = {
  pool: { QB: 10, WR: 20, TE: 10, RB: 10 },
  picks: { QB: 1, WR: 2, TE: 1, RB: 1 },
  draft: { teams: 8, noise: 4 },
  variance: { spread: 1.3, talentSd: 1, iqrScale: 3, weightIqrScale: 6, heightIqrScale: 3, keyNoise: 0.25, bodySpread: 1.2, weightSpeedTrade: 0.35, heightWithWeight: 0.5, weightLb: [120, 650], heightIn: [60, 90] },
  tagBodyZ: 1.3,
  bends: [
    { id: 'noPass', group: 'play', title: 'No forward passes', badge: 'No passes', icon: '🚫', kinds: BOTH, blurb: 'Every forward pass is ruled incomplete. Screens behind the passer and laterals still count.', sandbox: { houseRules: [NO_FORWARD_PASS] }, fit: { pos: { QB: -12, WR: -12, TE: -4 }, groups: { carrying: 0.5, power: 0.3, athletic: 0.2 } } },
    { id: 'noRun', group: 'play', title: 'No runs', badge: 'Pass only', icon: '🎯', kinds: BOTH, blurb: 'A designed run is ruled dead: throw it, or let your quarterback scramble.', sandbox: { houseRules: [NO_RUNS] }, fit: { pos: { RB: -10 }, groups: { passing: 0.6, receiving: 0.4 } } },
    { id: 'screens', group: 'play', title: 'Screens move the chains', badge: 'Screens', icon: '↩️', kinds: BOTH, blurb: 'A catch behind the line is an automatic first down.', sandbox: { houseRules: [SCREENS_MOVE] }, fit: { groups: { receiving: 0.3, athletic: 0.3, carrying: 0.2 } } },
    { id: 'breakOne', group: 'rules', title: 'Break a tackle, move the chains', badge: 'Break one', icon: '💥', kinds: BOTH, blurb: 'A broken tackle is an automatic first down.', sandbox: { houseRules: [BREAK_ONE] }, fit: { groups: { power: 0.5, carrying: 0.4 }, weight: 1 } },
    { id: 'moon', group: 'weather', title: 'Moon game', badge: 'Moon', icon: '🌙', kinds: BOTH, blurb: 'A sixth of the gravity and no air: passes float, nobody plants a foot.', preset: 'moon', fit: { groups: { power: 0.3, athletic: 0.2, passing: 0.2 } } },
    { id: 'mud', group: 'weather', title: 'Mud bowl', badge: 'Mud', icon: '🟫', kinds: BOTH, blurb: 'Slow and slippery: nobody cuts, the ball squirts loose and passes die.', preset: 'mud', fit: { groups: { carrying: 0.5, athletic: 0.2 } } },
    { id: 'gale', group: 'weather', title: 'Hurricane', badge: 'Gale', icon: '🌀', kinds: BOTH, blurb: 'A gale across the field: deep balls are lottery tickets.', preset: 'hurricane', fit: { pos: { QB: -4, WR: -4 }, groups: { carrying: 0.4, power: 0.3 } } },
    { id: 'turbo', group: 'weather', title: 'Turbo', badge: 'Turbo', icon: '⚡', kinds: BOTH, blurb: 'Everyone runs a third faster.', sandbox: { physics: { topSpeed: 1.35 } }, fit: { groups: { athletic: 0.6 }, weight: -0.5 } },
    { id: 'heavy', group: 'contact', title: 'Weight counts triple', badge: 'Heavy', icon: '🦣', kinds: BOTH, blurb: 'Every pound counts in blocks, tackles and falls, with momentum to match.', sandbox: { physics: { massEffect: 3, momentum: 2 } }, fit: { groups: { power: 0.4 }, weight: 2.5 } },
    { id: 'sticky', group: 'contact', title: 'Sure tackling', badge: 'Sure tackles', icon: '🧲', kinds: BOTH, blurb: 'A defender in reach brings the carrier down far more often.', sandbox: { physics: { tackleForce: 1.8 } }, fit: { groups: { power: 0.3, carrying: 0.3 }, weight: 0.5 } },
    { id: 'slippery', group: 'contact', title: 'Arm tackles', badge: 'Slippery', icon: '🧈', kinds: BOTH, blurb: 'Tacklers grab air: half the usual hold.', sandbox: { physics: { tackleForce: 0.5 } }, fit: { groups: { athletic: 0.4, carrying: 0.3 } } },
    { id: 'bigHands', group: 'ball', title: 'Big hands', badge: 'Big hands', icon: '🙌', kinds: BOTH, blurb: 'Everyone reaches farther for the ball.', sandbox: { physics: { catchRadius: 1.6 } }, fit: { groups: { receiving: 0.2, passing: 0.2 } } },
    { id: 'smallHands', group: 'ball', title: 'Small hands', badge: 'Small hands', icon: '🤏', kinds: BOTH, blurb: 'Nobody reaches far for a ball, and throws scatter.', sandbox: { physics: { catchRadius: 0.6, throwScatter: 1.5 } }, fit: { groups: { receiving: 0.5, passing: 0.4 } } },
    { id: 'fumbles', group: 'ball', title: 'Butterfingers', badge: 'Fumbles', icon: '🫳', kinds: BOTH, blurb: 'Tackles knock the ball loose four times as often.', sandbox: { physics: { fumbles: 4 } }, fit: { groups: { carrying: 0.6 } } },
    { id: 'narrow', group: 'field', title: 'Narrow field', badge: 'Narrow', icon: '↔️', kinds: BOTH, blurb: 'Sidelines 35 yards apart: nowhere to run around anybody.', sandbox: { physics: { fieldWidth: 35 } }, fit: { groups: { power: 0.4 }, weight: 1 } },
    { id: 'wide', group: 'field', title: 'Wide field', badge: 'Wide', icon: '🏟️', kinds: BOTH, blurb: 'Sidelines 80 yards apart: room for speed.', sandbox: { physics: { fieldWidth: 80 } }, fit: { groups: { athletic: 0.6 }, weight: -0.5 } },
    // J, 2026-12-07: a bend where deep, fast receivers are worth drafting. A ball nearly twice as fast (the sandbox's
    // throw speed at its planned top) and 20 yards to go: measured in CLAUDE.md ("Long bombs").
    { id: 'bombs', group: 'flight', title: 'Long bombs', badge: 'Bombs', icon: '🚀', kinds: SNAP, blurb: 'Passes fly nearly twice as fast, and you need 20 yards: go deep.', sandbox: { physics: { throwSpeed: 40 } }, toGo: 20, fit: { pos: { WR: 4 }, groups: { athletic: 0.5, passing: 0.3 }, weight: -0.5 } },
    // J, 2026-12-07: a bend where a sharp-armed quarterback is worth drafting. Throws scatter 2.5× as wide (the
    // sandbox's throw scatter) and designed runs are dead (so the back can't carry it): measured in CLAUDE.md ("Pinpoint").
    { id: 'pinpoint', group: 'play', title: 'Pinpoint passing', badge: 'Pinpoint', icon: '💪', kinds: SNAP, blurb: 'Throws scatter wide and designed runs are ruled dead: only a sharp arm gets it there.', sandbox: { houseRules: [NO_RUNS], physics: { throwScatter: 2.5 } }, fit: { pos: { QB: 6, RB: -8 }, groups: { passing: 0.8 } } },
    { id: 'threeDowns', group: 'downs', title: 'Three downs', badge: '3 downs', icon: '3️⃣', kinds: SEASON, blurb: 'Three plays to make ten yards.', rulebook: { downs: 3 }, fit: { groups: { passing: 0.3, receiving: 0.2 } } },
    { id: 'fifteen', group: 'downs', title: '15 to go', badge: 'Go 15', icon: '📏', kinds: SEASON, blurb: 'Fifteen yards for a first down.', rulebook: { firstDown: 15 }, fit: { groups: { passing: 0.4, receiving: 0.3 } } },
    { id: 'trucks', group: 'contact', title: 'Runaway trucks', badge: 'Trucks', icon: '🚚', kinds: SEASON, blurb: 'A carrier’s weight and speed count triple in a tackle, the tackler’s half.', rulebook: { truck: 3, tacklerSize: 0.5 }, fit: { groups: { power: 0.5 }, weight: 2.5 } },
  ],
  spotMarginYds: 5,
  tries: { mode: 'refill', perStage: 3, shared: 6 },
  xp: {
    snapEvery: 2,
    snapAmount: 6,
    seasonAmount: 8,
    cost: { base: 1, step: 1, stepEvery: 5 },
    maxPerGroup: 20,
    maxPerPlayer: 40,
    groups: ['athletic', 'power', 'blocking', 'receiving', 'passing', 'carrying', 'coverage'],
  },
  season: { divisions: 2, teamsPerDivision: 4, quarterSeconds: 300, games: 8, weeks: 9, byeWindow: { first: 2, last: 8 }, playoffTeams: 4 },
  plans: [
    { id: 'balanced', label: 'Balanced', runShift: 0, risk: 1 },
    { id: 'run', label: 'Run heavy', runShift: 0.25, risk: 1 },
    { id: 'pass', label: 'Pass heavy', runShift: -0.25, risk: 1 },
    { id: 'aggressive', label: 'Go for it', runShift: 0, risk: 2.5 },
  ],
  squares: { first: '🟩', second: '🟨', later: '🟧', fell: '🟥' },
  shareMaxSquares: 12,
};

const snap = (bends: number, yardsToGoal: [number, number], distance: [number, number]): StageTemplate => ({ kind: 'snap', bends, yardsToGoal, distance });

/** The two dailies (J: "Daily Gauntlet" and "Season Gauntlet"), one engine: only the stage lists differ. */
/** The daily's ten stages: bends, spot (yards to goal), distance. */
const DAILY_SPOTS: readonly [number, [number, number], [number, number]][] = [
  [1, [60, 70], [3, 5]], [1, [40, 60], [5, 8]], [1, [8, 15], [8, 15]],
  [2, [40, 70], [8, 11]], [2, [20, 35], [10, 14]], [2, [3, 6], [3, 6]],
  [3, [50, 75], [12, 16]], [3, [25, 40], [15, 20]], [3, [15, 22], [15, 22]], [3, [40, 60], [20, 30]],
];

export const GAUNTLET_SPECS: Record<'season' | 'breaking', GauntletSpec> = {
  // Breaking Football (J, 2026-12-08: the Reddit entry, and since then the Daily Gauntlet itself): 40 levels, each a
  // first down or a touchdown under 1 to 3 bends; 5 lives for the whole run; your deepest level is your score.
  breaking: {
    id: 'breaking', title: 'Breaking Football', salt: 0x0b4ea6f1, unit: 'Level',
    tries: { mode: 'shared', perStage: 5, shared: 5 },
    // 40 levels (J, 2026-12-08): the old Daily Gauntlet's ten stages first, easing in from 1 bend to 3, then its ten spots
    // three times more at 3 bends each.
    stages: [...DAILY_SPOTS.map(([b, y, d]) => snap(b, y, d)), ...Array.from({ length: 3 }, () => DAILY_SPOTS.map(([, y, d]) => snap(3, y, d))).flat()],
  },
  season: {
    id: 'season', title: 'Season Gauntlet', salt: 0x5ea50e75,
    stages: [{ kind: 'season', bends: 1 }, { kind: 'season', bends: 1 }, { kind: 'season', bends: 2 }, { kind: 'season', bends: 2 }, { kind: 'season', bends: 3 }],
  },
};
