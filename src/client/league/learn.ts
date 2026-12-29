/**
 * Learning the new rules (one expected-points source, docs/decisions/one_expected_points.md): a league's first season
 * under a rulebook starts from a bootstrap sim of practice games (src/league/ep_bootstrap.ts). The app runs it here,
 * once, a game at a time with the page alive between games and a plain line saying what it is doing, and saves the
 * file with the result (`learningRules`), so opening the season again, your own game included, only reads it. The
 * league sim runs it as its first step (./sim.ts); a game you start before any sim runs it first (./learn_first.ts).
 * With the switch off (the default) there is never anything to learn and none of this runs.
 */
import type { FranchiseState } from '../../franchise';
import { DEFAULT_LEAGUE_SIM_CONFIG, type LeagueSimConfig } from '../../league/config';
import { DEFAULT_ONE_EP } from '../../league/adapt/ep_table';
import type { EpLearning } from '../../league/ep_bootstrap';
import { leagueFor, leagueOf, withLeague } from '../../league/saved';
import { learningRules, learnsFirst, rulesToLearn } from '../../league/store/rewind';

/** "Learning the new rules: 24 practice games", and how far it is once a game is done. */
export function learnWords(l: EpLearning): string {
  if (l.traits) return `Teams are practicing your ${l.traits === 'physics' ? 'physics changes' : 'house rules'}: ${l.done}%`;
  const games = `${l.games} practice game${l.games === 1 ? '' : 's'}`;
  return l.done > 0 ? `Learning the new rules: ${games} (${l.done} of ${l.games} played)` : `Learning the new rules: ${games}`;
}

const nextTask = (): Promise<void> => new Promise((ok) => setTimeout(ok, 0));

/**
 * Run the bootstrap for `state`'s coming season, if it needs one: `onStep` before the first game and after each
 * (the page is free in between), `stopped` checked between games. Returns the file to save, or `state` itself when
 * there was nothing to learn or it was stopped (a stopped sim is run again in full next time: nothing half-learned is
 * kept).
 */
export async function learnRules(state: FranchiseState, cfg: LeagueSimConfig = DEFAULT_LEAGUE_SIM_CONFIG, onStep: (l: EpLearning) => void = () => {}, stopped: () => boolean = () => false): Promise<FranchiseState> {
  if (!rulesToLearn(state, cfg)) return state;
  const run = learningRules(state, cfg), first = learnsFirst(state, cfg);
  onStep(first ? { done: 0, games: 100, traits: first } : { done: 0, games: (cfg.game.oneEp ?? DEFAULT_ONE_EP).bootstrap.games });
  for (;;) {
    await nextTask();
    if (stopped()) return state;
    const r = run.next();
    if (r.done) return r.value;
    onStep(r.value);
  }
}

/** `state` with the start `learned` carries (the file may have changed while the practice games ran: its changes stay). */
export function withLearned(state: FranchiseState, learned: FranchiseState): FranchiseState {
  const from = leagueOf(learned), ep = from?.ep, traits = from?.traits, physicsTraits = from?.physicsTraits;
  return ep || traits || physicsTraits ? withLeague(state, { ...leagueFor(state), ...(ep ? { ep } : {}), ...(traits ? { traits } : {}), ...(physicsTraits ? { physicsTraits } : {}) }) : state;
}
