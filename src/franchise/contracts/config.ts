/**
 * Contracts and the salary cap: every number here. Money is in thousands (a $1.2M salary is 1200), as
 * `Contract.salaries`. The league is fictional; these are its own rules, sized like a modern pro league's.
 */
import type { Position } from '../positions';

export interface ContractConfig {
  /** The salary cap, every season (thousands). */
  cap: number;
  /** The least a player can be paid a season, by seasons of experience (the last entry holds from then on). */
  minSalary: number[];
  /** A practice squad player's season pay (counts against the cap). */
  practiceSalary: number;
  /**
   * The market: a veteran's yearly value is `minSalary + (topShare[pos] × cap − min) × pct^curve`, where pct is his
   * overall's percentile among the league's rostered players at his position (so the market follows the league as it
   * is, whatever its ratings drift to), shaded down for age.
   */
  topShare: Record<Position, number>;
  curve: number;
  /** From this age, each year older takes `agePerYear` off his value, down to `ageFloor` of it. */
  ageFrom: number;
  agePerYear: number;
  ageFloor: number;
  /** Contract length (seasons) by age at signing: the first bucket whose `upTo` holds; `extra` adds 0..extra by seed. */
  years: { upTo: number; base: number; extra: number }[];
  /** Salaries rise this share each year of a deal. */
  raise: number;
  /** Share of a deal paid as a signing bonus (prorated evenly over its years), for deals worth `bonusFrom` × min a year or more. */
  bonusShare: number;
  bonusFrom: number;
  /** Guaranteed share of a veteran deal: `guaranteeBase + guaranteeTop × pct` (never less than the bonus). */
  guaranteeBase: number;
  guaranteeTop: number;
  /**
   * Rookie scale: pick 1's yearly value is `rookieTop × cap`, falling as exp(−(pick − 1) / rookieDecay) to the minimum.
   * Picks are counted as in a league of `rookieScaleTeams` (a league of n teams: pick k is pick 1 + (k − 1) × that / n),
   * so a team's draft class costs the same share of the cap in any size of league. Without it an 8-team league's whole
   * class is priced as the top 56 picks: about 3.4× the rookie money a team, until its cap squeezed rosters below 45.
   */
  rookieTop: number;
  rookieDecay: number;
  rookieScaleTeams: number;
  rookieYears: number;
  /** Picks up to this one (counted as in a league of `rookieScaleTeams`) get fully guaranteed rookie deals; later ones guarantee only the bonus. */
  rookieFullyGuaranteedPicks: number;
  rookieBonusShare: number;
  /** Re-signing: a team keeps an expiring player at or above this percentile at his position, no older than `resignMaxAge`, if he fits. */
  resignPct: number;
  resignMaxAge: number;
  /** Teams leave this share of the cap free when re-signing (room for the draft class and free agency). */
  resignRoom: number;
  /** A team below a position's roster minimum may sign a minimum-salary player over the cap (a team always fields a side). */
  minimumOverCap: boolean;
  /** A new league starts every team at least this share under the cap (veteran deals of a team over it are scaled down). */
  startRoom: number;
  /**
   * Trades: a player's value is multiplied by `1 + tradeSurplus × (market − hit) / max(market, hit)` this season
   * (a bargain is worth more, an overpaid deal less), held to [tradeMin, tradeMax].
   */
  tradeSurplus: number;
  tradeMin: number;
  tradeMax: number;
  /** Dead money is kept this many seasons back (older entries are dropped from the save). */
  deadKeep: number;
}

export const DEFAULT_CONTRACT_CONFIG: ContractConfig = {
  cap: 255_000,
  minSalary: [795, 915, 990, 1065, 1140, 1210, 1255],
  practiceSalary: 250,
  topShare: { QB: 0.19, RB: 0.04, WR: 0.09, TE: 0.05, OT: 0.075, OG: 0.05, C: 0.045, DE: 0.09, DT: 0.065, LB: 0.05, CB: 0.065, S: 0.05, K: 0.018, P: 0.013 },
  curve: 3.5,
  ageFrom: 30,
  agePerYear: 0.1,
  ageFloor: 0.4,
  years: [{ upTo: 25, base: 3, extra: 2 }, { upTo: 28, base: 3, extra: 1 }, { upTo: 30, base: 2, extra: 1 }, { upTo: 99, base: 1, extra: 1 }],
  raise: 0.05,
  bonusShare: 0.3,
  bonusFrom: 3,
  guaranteeBase: 0.1,
  guaranteeTop: 0.45,
  rookieTop: 0.043,
  rookieDecay: 22,
  rookieScaleTeams: 32,
  rookieYears: 4,
  rookieFullyGuaranteedPicks: 32,
  rookieBonusShare: 0.15,
  resignPct: 0.4,
  resignMaxAge: 33,
  resignRoom: 0.06,
  minimumOverCap: true,
  startRoom: 0.03,
  tradeSurplus: 0.4,
  tradeMin: 0.75,
  tradeMax: 1.2,
  deadKeep: 3,
};
