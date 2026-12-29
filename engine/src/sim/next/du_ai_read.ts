/**
 * What a passer knows about defenders who go up for the ball (`config.next.du.ai`): each of them, near where he means
 * to throw, will play it whichever way pays the defense best, on that man's usual timing. The same odds, jump and
 * stakes the defender himself weighs (`du_ai.ts`), so the two never disagree about what a jump is worth. No rolls.
 */
import type { ResolvedConfig } from '../../config/game';
import { timingSdMs } from '../aiMoves';
import { contestOdds, type Contestant, type ContestBoost } from '../contest';
import type { PlayState, Stone } from '../state';
import { duAiOn, playWorth, stakesAt } from './du_ai';
import { jumpBoost, leadQuality } from './du_ball';

/** His error in standard deviations, at the middles of equal shares of a normal: what his timing is like on an ordinary throw. */
const ERRORS = [-1.5341, -0.8871, -0.4888, -0.1573, 0.1573, 0.4888, 0.8871, 1.5341];

/** How well timed a jump of his usually is, 0–1 (a throw he would be too soon or too late for counts 0: he stands). */
export function usualQuality(d: Stone, config: ResolvedConfig): number {
  const at = config.defender.playBall.idealMs + config.moves.ai.timing.biasMs, sd = timingSdMs(d, config);
  return ERRORS.reduce((n, z) => { const lead = at + z * sd; return n + (lead > 0 ? leadQuality(lead, config) ?? 0 : 0); }, 0) / ERRORS.length;
}

/** The lead at which a jump is worth `q` of a perfect one (`leadQuality` the other way round, on the late side). */
const leadFor = (q: number, config: ResolvedConfig): number => {
  const p = config.defender.playBall;
  return p.idealMs + (1 - q) * Math.max(1, p.idealMs, p.windowMs - p.idealMs) * (p.windowMs - p.idealMs >= p.idealMs ? 1 : -1);
};

/**
 * The contest for a ball at `toY`, as the passer expects it: `receiver` against `men` (each as near as he can get, his
 * reach not yet applied), every one of them playing it the way that pays best. The chance of a catch and of a pick;
 * `null` when these defenders never go up.
 */
export function readJumps(state: PlayState, receiver: Contestant, men: readonly { d: Stone; as: Contestant }[], toY: number, config: ResolvedConfig): { pCatch: number; pInt: number } | null {
  if (!duAiOn(config)) return null;
  const V = stakesAt(state, toY, config), flat = config.next.du.flat, usual = config.resolution.interceptChance;
  const near = men.filter((m) => m.as.dist <= config.defender.playBall.rangeYds);
  const stand = (m: { as: Contestant }): Contestant => ({ ...m.as, bonus: (m.as.bonus ?? 0) - flat });
  const plays: { c: Contestant; holds: number }[] = near.map((m) => ({ c: stand(m), holds: usual }));
  const odds = (all: readonly { c: Contestant; holds: number }[]): { offense: number; won: number[] } => {
    const inIt = all.map((p) => p.c.dist <= p.c.catchRadiusYds);
    const { probabilities } = contestOdds([receiver, ...all.filter((_, i) => inIt[i]).map((p) => p.c)], config);
    let k = 1;
    return { offense: probabilities[0] ?? 0, won: inIt.map((yes) => (yes ? probabilities[k++] ?? 0 : 0)) };
  };
  near.forEach((m, i) => {
    const lead = leadFor(usualQuality(m.d, config), config);
    const ways = ([null, 'pick', 'swat'] as const).map((how) => {
      const b: ContestBoost | null = how && jumpBoost(m.d, how, lead, config);
      const c = b ? { ...m.as, catchRadiusYds: m.as.catchRadiusYds * b.reachScale, bonus: (m.as.bonus ?? 0) + b.bonus } : stand(m);
      const mine = { c, holds: b?.interceptChance ?? usual };
      const o = odds(plays.map((p, j) => (j === i ? mine : p)));
      return { mine, worth: playWorth(o.won[i]!, o.offense, mine.holds, how, V, config) };
    });
    plays[i] = ways.reduce((a, b) => (b.worth > a.worth ? b : a)).mine;
  });
  const end = odds(plays);
  return { pCatch: end.offense, pInt: end.won.reduce((n, p, i) => n + p * plays[i]!.holds, 0) };
}
