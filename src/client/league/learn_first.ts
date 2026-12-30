/**
 * Learning the new rules before a game you start yourself (./learn.ts): your season game or an exhibition, opened
 * before any league sim has run in a first season under a rulebook. The DOM half: a line saying what is going on.
 */
import type { FranchiseState } from '../../franchise';
import { DEFAULT_LEAGUE_SIM_CONFIG, type LeagueSimConfig } from '../../league/config';
import { rulesToLearn } from '../../league/store/rewind';
import { toast } from '../kit';
import { learnPool, learnRulesOnce, learnWords, withLearned } from './learn';

/** How long the line stays up between two practice games (each game renews it). */
export const LEARN_UI = { toastMs: 60000 };

let learning = false;
/** A game you started is learning its rules right now. */
export const learningNow = (): boolean => learning;

export interface LearnHost {
  /** The file as it is now. */
  state: () => FranchiseState;
  save: (next: FranchiseState) => Promise<void>;
  /** The league sim took the file meanwhile (it learns the rules itself): drop this run's result. */
  busy: () => boolean;
}

/**
 * Before a game is built from the file (your season game, an exhibition): if its season has rules to learn, learn
 * them first, saying so, save the file, then call `then`; returns true (the caller stops: `then` starts the game).
 * False when there is nothing to learn: the caller goes on at once.
 */
export function learnFirst(host: LearnHost, then: () => void, cfg: LeagueSimConfig = DEFAULT_LEAGUE_SIM_CONFIG, pool: typeof learnPool = learnPool): boolean {
  const from = host.state();
  if (!learning && !rulesToLearn(from, cfg)) return false;
  if (learning) { toast('Still learning the new rules: one moment.'); return true; }
  learning = true;
  let told = false;
  void (async () => {
    try {
      const learned = await learnRulesOnce(from, cfg, (l) => { told = true; toast(learnWords(l), 'plain', LEARN_UI.toastMs); }, host.busy, pool);
      if (host.busy()) return;
      if (learned !== from) await host.save(withLearned(host.state(), learned));
      // Learned already while you looked around (`learnAhead`): nothing was said, so nothing is over.
      if (told) toast('Rules learned.');
      learning = false;
      then();
    } catch (e) {
      toast(`The new rules couldn’t be learned: ${(e as Error).message}`, 'bad', 4000);
    } finally {
      learning = false;
    }
  })();
  return true;
}
