/**
 * The seams other franchise work plugs into. Each has a default here so trades work today; swap one in through
 * `TradeModels` when the real model lands:
 *
 * - `FitModel`: how good a player is at a position for a team's scheme (depth-fit's `src/franchise/fit/`).
 * - `ScoutModel`: how a team's scouts misread a player (scouting).
 * - `PickValueModel`: what a draft slot is worth (the draft's pick value chart).
 * - `ContractModel`: what his contract does to his value (contracts and the cap; a stub until they exist).
 */
import { exp, log } from '../../../engine/src/math/det';
import type { Position } from '../positions';
import { DEFAULT_FIT_CONFIG, fitAt } from '../fit';
import type { FranchiseState, Player, TeamId } from '../types';
import type { TradeConfig } from './config';
import { hashNormal, hashUnit } from './noise';
import { contractFactor } from '../contracts/contracts';

export interface FitModel {
  /**
   * How good he'd be at this position on this team, as an overall on the 0–100 scale. `learned`: once he has
   * learned the position (no newcomer's penalty), for "what would he be after a camp there" questions.
   */
  fitAt(state: FranchiseState, teamId: TeamId, player: Player, position: Position, cfg: TradeConfig, learned?: boolean): number;
  /**
   * Positions this team would play him at. The AI default is his listed position only: an AI team doesn't imagine
   * the 330-pound tackle at running back. That blind spot is on purpose: it is where a player's insight pays.
   */
  positionsFor(state: FranchiseState, teamId: TeamId, player: Player, cfg: TradeConfig): Position[];
  /** The team's scheme: a key of `cfg.schemes`. */
  schemeOf(state: FranchiseState, teamId: TeamId, cfg: TradeConfig): string;
  /** Why its scheme makes a man at a position (in words) worth more (`up`) or less to it; none, or null: said from the scheme's name. */
  schemeWords?(state: FranchiseState, teamId: TeamId, position: string, up: boolean): string | null;
}

/** A team's misread of one player, in overall points (added to the truth). */
export interface ScoutRead {
  current: number;
  potential: number;
}

export interface ScoutModel {
  read(state: FranchiseState, teamId: TeamId, player: Player, own: boolean, cfg: TradeConfig): ScoutRead;
  /** The team's scouting staff, 0 (poor) to 1 (excellent). */
  quality(state: FranchiseState, teamId: TeamId): number;
}

export interface PickValueModel {
  /** Value of the `overall`-th pick of a draft (1 = first), in trade value units, before team and year factors. */
  slotValue(overall: number, cfg: TradeConfig): number;
}

export interface ContractModel {
  /** Multiplier on his value from his contract (1 = no effect) and why. */
  factor(state: FranchiseState, teamId: TeamId, player: Player): { factor: number; reason?: string };
}

export interface TradeModels {
  fit: FitModel;
  scout: ScoutModel;
  pickValue: PickValueModel;
  contract: ContractModel;
}

/** The position-fit model (src/franchise/fit): body, familiarity and the position's weights, on its overall scale. */
export const DEFAULT_FIT_MODEL: FitModel = {
  fitAt: (_s, _t, p, pos, _c, learned) => fitAt(p, pos, learned ? { reps: { [pos]: DEFAULT_FIT_CONFIG.familiarity.repsToLearn } } : {}).overall,
  // His listed position and, if he was relisted, where he learned the game (the trade values him at the better).
  positionsFor: (_s, _t, p) => (p.trainedAt && p.trainedAt !== p.position ? [p.position, p.trainedAt] : [p.position]),
  // A draw from the seed, no link to what the team calls: the trade sheet reads the calls instead (src/league/called_scheme.ts).
  schemeOf(state, teamId, cfg) {
    const keys = Object.keys(cfg.schemes).sort();
    return keys[Math.floor(hashUnit(state.seed, 'trade-scheme', teamId) * keys.length)] ?? 'balanced';
  },
};

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/**
 * Every team's staff quality from the seed; errors fixed per team and player, smaller for a team's own players (they
 * see them every day) and pulled toward the league consensus for everyone else's.
 */
export const DEFAULT_SCOUT_MODEL: ScoutModel = {
  quality: (state, teamId) => hashUnit(state.seed, 'trade-scout-quality', teamId),
  read(state, teamId, player, own, cfg) {
    const q = DEFAULT_SCOUT_MODEL.quality(state, teamId), f = own ? cfg.scout.ownPlayerFactor : 1 - cfg.scout.outsideConsensus;
    const sdCur = lerp(cfg.scout.current.max, cfg.scout.current.min, q) * f, sdPot = lerp(cfg.scout.potential.max, cfg.scout.potential.min, q) * f;
    return {
      current: hashNormal(state.seed, 'trade-scout-cur', teamId, player.id) * sdCur,
      potential: hashNormal(state.seed, 'trade-scout-pot', teamId, player.id) * sdPot,
    };
  },
};

/** firstPick × decayPerPick^(n − 1) + floor: steep at the top, a lottery ticket at the bottom. */
export const DEFAULT_PICK_VALUE_MODEL: PickValueModel = {
  slotValue: (n, cfg) => cfg.picks.firstPick * exp((Math.max(1, n) - 1) * log(cfg.picks.decayPerPick)) + cfg.picks.floor,
};

/** His deal against his market value this season (contracts/): a bargain is worth more, an overpay less. */
export const DEFAULT_CONTRACT_MODEL: ContractModel = { factor: (state, _team, player) => contractFactor(state, player) };

export const DEFAULT_TRADE_MODELS: TradeModels = {
  fit: DEFAULT_FIT_MODEL,
  scout: DEFAULT_SCOUT_MODEL,
  pickValue: DEFAULT_PICK_VALUE_MODEL,
  contract: DEFAULT_CONTRACT_MODEL,
};

/** A league-average starter's overall at any position on the fit scale (the zero point of player value). */
export const averageStarterOverall = (_pos: Position): number => DEFAULT_FIT_CONFIG.overall.average;
