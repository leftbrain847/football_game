/**
 * What an interview told you of a prospect's growth type, in words with what it would mean for him: how long he grows,
 * how fast, and when he fades, from the code that ages him (`developPlayer`). Null until you have interviewed him, and
 * once he is in the league, where his type is known. Pure.
 */
import type { DevCurveId } from '../../franchise/config';
import { draftOf } from '../../franchise/draft/draft';
import { guessType, wasInterviewed, type TypeGuess } from '../../franchise/mind/interviews';
import { ageOf, careerAges } from '../../franchise/player';
import type { FranchiseState, Player, PlayerId } from '../../franchise/types';
import { DEFAULT_LEAGUE_SIM_CONFIG, type AgingConfig } from '../config';
import { growthRate, growthShown } from '../develop';
import { characterIn } from './know';

export interface TypeRead extends TypeGuess {
  /** Reads after "Probably": "a late bloomer". */
  words: string;
  /** "Right about 6 times in 10." */
  odds: string;
  /** What it means for him if it is right. */
  means: string;
}

export const TYPE_WORDS: Record<DevCurveId, string> = { early: 'an early bloomer', standard: 'an ordinary grower', late: 'a late bloomer', lasting: 'built to last' };

/** The summers he would still grow in, on this type: his first as a pro comes after his rookie season (`seasonYear`). */
export const summersLeft = (p: Pick<Player, 'birthYear' | 'position'>, type: TypeGuess['type'], seasonYear: number): number =>
  Math.max(0, careerAges({ devCurve: type, position: p.position }).peakAge - ageOf(p, seasonYear + 1));

export function typeRead(state: FranchiseState, id: PlayerId, cfg: AgingConfig = DEFAULT_LEAGUE_SIM_CONFIG.aging): TypeRead | null {
  const d = draftOf(state), p = state.players[id];
  if (!d || !p || !d.pool.includes(id) || !wasInterviewed(state, id)) return null;
  const guess = guessType(state.seed, p), as = { devCurve: guess.type, position: p.position };
  const n = summersLeft(p, guess.type, d.seasonYear), { declineAge } = careerAges(as);
  // His work ethic as you know it, never the true one.
  const each = growthRate(as, characterIn(state, id)!.character.workEthic.mean, cfg) * growthShown(p, cfg);
  const means = n
    ? `If so, he grows for ${n} more summer${n === 1 ? '' : 's'}, about ${each.toFixed(1)} overall points ${n === 1 ? '' : 'each '}and never past his ceiling, and fades from ${declineAge}.`
    : `If so, he has done his growing, and he fades from ${declineAge}.`;
  return { ...guess, words: TYPE_WORDS[guess.type], odds: `Right about ${Math.round(guess.chance * 10)} times in 10.`, means };
}
