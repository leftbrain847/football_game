/**
 * Learning the new rules before a game you start yourself (./learn.ts): your season game or an exhibition, opened
 * before any league sim has run in a first season under a rulebook. The DOM half: a card over the page saying what is
 * going on, with a tip and a line about a followed player (../tips/wait.ts).
 */
import type { FranchiseState, TeamId } from '../../franchise';
import { DEFAULT_LEAGUE_SIM_CONFIG, type LeagueSimConfig } from '../../league/config';
import { rulesToLearn } from '../../league/store/rewind';
import { toast } from '../kit';
import { followedLines } from '../tips/followed';
import { waitCard, type WaitCard } from '../tips/wait';
import { learnPool, learnRulesOnce, learnWords, withLearned } from './learn';

let learning = false;
/** A game you started is learning its rules right now. */
export const learningNow = (): boolean => learning;

export interface LearnHost {
  /** The file as it is now. */
  state: () => FranchiseState;
  save: (next: FranchiseState) => Promise<void>;
  /** The league sim took the file meanwhile (it learns the rules itself): drop this run's result. */
  busy: () => boolean;
  /** The two teams of the game waited for: the line about a followed player is about one of theirs. None: anyone you follow. */
  teams?: readonly TeamId[];
}

/**
 * Before a game is built from the file (your season game, an exhibition): if its season has rules to learn, learn
 * them first, saying so, save the file, then call `then`; returns true (the caller stops: `then` starts the game).
 * False when there is nothing to learn: the caller goes on at once.
 */
export function learnFirst(host: LearnHost, then: () => void, cfg: LeagueSimConfig = DEFAULT_LEAGUE_SIM_CONFIG, pool: typeof learnPool = learnPool): boolean {
  const from = host.state();
  if (!learning && !rulesToLearn(from, cfg)) return false;
  if (learning) { toast('Still getting the league ready: one moment.'); return true; }
  learning = true;
  let card: WaitCard | null = null;
  const closeCard = (): void => { card?.close(); };
  void (async () => {
    try {
      const learned = await learnRulesOnce(from, cfg, (l) => { (card ??= waitCard(() => followedLines(host.state(), host.teams))).tell(learnWords(l), l.done / Math.max(1, l.games)); }, host.busy, pool);
      if (host.busy()) return;
      if (learned !== from) await host.save(withLearned(host.state(), learned));
      // Learned already while you looked around (`learnAhead`): nothing was said, so nothing is over.
      if (card) toast('League ready.');
      learning = false;
      closeCard();
      then();
    } catch (e) {
      toast(`The league couldn’t get ready: ${(e as Error).message}`, 'bad', 4000);
    } finally {
      closeCard();
      learning = false;
    }
  })();
  return true;
}
