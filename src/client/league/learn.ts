/**
 * Learning the new rules (one expected-points source, docs/decisions/one_expected_points.md): a league's first season
 * under a rulebook starts from a bootstrap sim of practice games (src/league/ep_bootstrap.ts). The app runs it here,
 * once, with a plain line saying what it is doing: in the league sim's workers when it has them (all the games at
 * once), else a game at a time with the page alive between games. It saves the
 * file with the result (`learningRules`), so opening the season again, your own game included, only reads it. The
 * league sim runs it as its first step (./sim.ts); a game you start before any sim runs it first (./learn_first.ts).
 * With the switch off (the default) there is never anything to learn and none of this runs.
 */
import type { FranchiseState } from '../../franchise';
import { DEFAULT_LEAGUE_SIM_CONFIG, type LeagueSimConfig } from '../../league/config';
import { DEFAULT_ONE_EP } from '../../league/adapt/ep_table';
import { bootstrapJobs, foldBootstrap, type EpLearning } from '../../league/ep_bootstrap';
import type { EpModel } from '../../league/adapt/epa';
import { gameFranchise } from '../../league/season';
import { openPool, poolSize, type SimPool } from './pool';
import { isAsk, type PracticeAsk, type PracticeJob, type PracticeSnap } from '../../league/trait_practice';
import { leagueFor, leagueOf, withLeague } from '../../league/saved';
import { learningRules, learnsFirst, practiceGames, rulesToLearn } from '../../league/store/rewind';

/** "Getting the league ready: 24 practice games", and how far it is once a game is done (the rules may be the standard ones). */
export function learnWords(l: EpLearning): string {
  if (l.traits) return `Teams are practicing your ${l.traits === 'physics' ? 'physics changes' : 'house rules'}: ${l.done}%`;
  const games = `${l.games} practice game${l.games === 1 ? '' : 's'}`;
  return l.done > 0 ? `Getting the league ready: ${games} (${l.done} of ${l.games} played)` : `Getting the league ready: ${games}`;
}

/** The workers' context key for the practice games: below every key a season uses (./sim.ts), so never one of them. */
export const BOOT_CONTEXT = -2;

const nextTask = (): Promise<void> => new Promise((ok) => setTimeout(ok, 0));

/**
 * Run the bootstrap for `state`'s coming season, if it needs one: `onStep` before the first game and after each
 * (the page is free in between), `stopped` checked between games. Returns the file to save, or `state` itself when
 * there was nothing to learn or it was stopped (a stopped sim is run again in full next time: nothing half-learned is
 * kept). With a `pool` the practice games, and the teams' own practice, play in its workers and fold in game order, to the same file; a worker that
 * fails throws (the caller runs it again without the pool).
 */
export async function learnRules(state: FranchiseState, cfg: LeagueSimConfig = DEFAULT_LEAGUE_SIM_CONFIG, onStep: (l: EpLearning) => void = () => {}, stopped: () => boolean = () => false, pool: SimPool | null = null): Promise<FranchiseState> {
  if (!rulesToLearn(state, cfg)) return state;
  const first = learnsFirst(state, cfg);
  onStep(first ? { done: 0, games: 100, traits: first } : { done: 0, games: (cfg.game.oneEp ?? DEFAULT_ONE_EP).bootstrap.games });
  let played: EpModel | undefined;
  const due = pool ? practiceGames(state, cfg) : null;
  if (pool && due) {
    await nextTask();
    if (stopped()) return state;
    try {
      pool.setContext(BOOT_CONTEXT, { franchise: gameFranchise(due.franchise), game: due.game });
      played = foldBootstrap(await pool.bootstrap(BOOT_CONTEXT, bootstrapJobs(due.franchise, due.seed, due.games), (done) => { if (!stopped()) onStep({ done, games: due.games }); }));
    } catch (e) {
      // Stopping closes the pool mid-game.
      if (stopped()) return state;
      throw e;
    }
  }
  const run = learningRules(state, cfg, played, !!pool), deal = pool ? dealer(pool) : null;
  let snaps: readonly PracticeSnap[] | undefined;
  for (;;) {
    await nextTask();
    if (stopped()) return state;
    const r = run.next(snaps);
    snaps = undefined;
    try {
      if (r.done) { await deal?.settle(); return stopped() ? state : r.value; }
      if (isAsk(r.value)) snaps = await deal!.play(r.value);
      else onStep(r.value);
    } catch (e) {
      if (stopped()) return state;
      throw e;
    }
  }
}

/**
 * The teams' practice in the workers: the game asked for, and enough of those likely to follow to keep every worker
 * busy. Which games count, and how much of each, is the practice's own to say (src/league/trait_practice.ts), so one
 * played ahead and never asked for changes nothing.
 */
function dealer(pool: SimPool): { play(ask: PracticeAsk): Promise<readonly PracticeSnap[]>; settle(): Promise<void> } {
  let ctx: PracticeAsk['ctx'] | null = null, key = BOOT_CONTEXT;
  const out = new Map<string, Promise<PracticeSnap[]>>(), idOf = (j: PracticeJob): string => `${j.half}|${j.g}`;
  /** Every game dealt is in: the workers can be given another context. */
  const settle = async (): Promise<void> => { const all = [...out.values()]; out.clear(); await Promise.all(all); };
  return {
    settle,
    async play(ask) {
      if (ask.ctx !== ctx) { await settle(); ctx = ask.ctx; pool.setContext(--key, ctx); }
      for (const job of [ask.job, ...ask.next(pool.size)]) {
        if (out.has(idOf(job))) continue;
        const p = pool.teamPractice(key, job);
        // A failure is told when its game is asked for (or `settle`), not as an unhandled one before that.
        p.catch(() => {});
        out.set(idOf(job), p);
      }
      const mine = out.get(idOf(ask.job))!;
      out.delete(idOf(ask.job));
      return mine;
    },
  };
}

/** The workers a one-off learn opens for itself: as many as the league sim would, null without any. */
export const learnPool = (): SimPool | null => openPool(poolSize(typeof navigator === 'undefined' ? undefined : navigator.hardwareConcurrency));

/**
 * `learnRules` for a host with no sim running (a game you start yourself, ./learn_first.ts): in workers opened for it
 * and closed after, or here without them or when one fails. The same file either way.
 */
export async function learnRulesOnce(state: FranchiseState, cfg: LeagueSimConfig, onStep: (l: EpLearning) => void, stopped: () => boolean, open: () => SimPool | null = learnPool): Promise<FranchiseState> {
  const pool = rulesToLearn(state, cfg) ? open() : null;
  if (pool) {
    // Stopped (the league sim took over): the workers are dropped at the next game that comes in, not once all are.
    const halt = (): boolean => { const s = stopped(); if (s) pool.close(); return s; };
    try { return await learnRules(state, cfg, onStep, halt, pool); } catch (e) { console.warn('Learning in workers failed; carrying on on the main thread.', e); } finally { pool.close(); }
  }
  return learnRules(state, cfg, onStep, stopped);
}

/** `state` with the start `learned` carries (the file may have changed while the practice games ran: its changes stay). */
export function withLearned(state: FranchiseState, learned: FranchiseState): FranchiseState {
  const from = leagueOf(learned), ep = from?.ep, traits = from?.traits, physicsTraits = from?.physicsTraits;
  return ep || traits || physicsTraits ? withLeague(state, { ...leagueFor(state), ...(ep ? { ep } : {}), ...(traits ? { traits } : {}), ...(physicsTraits ? { physicsTraits } : {}) }) : state;
}
