/**
 * Learning the new rules (one expected-points source, docs/decisions/one_expected_points.md): a league's first season
 * under a rulebook starts from a bootstrap sim of practice games (src/league/ep_bootstrap.ts). The app runs it here,
 * once, with a plain line saying what it is doing: in the league sim's workers when it has them (all the games at
 * once), else a game at a time with the page alive between games. It saves the
 * file with the result (`learningRules`), so opening the season again, your own game included, only reads it. The
 * league sim runs it as its first step (./sim.ts); a game you start before any sim runs it first (./learn_first.ts).
 * Opening a franchise starts it early (`learnAhead`), so the first game's wait is shorter or gone.
 * With the switch off there is never anything to learn and none of this runs.
 */
import type { FranchiseState } from '../../franchise';
import { DEFAULT_LEAGUE_SIM_CONFIG, type LeagueSimConfig } from '../../league/config';
import { DEFAULT_ONE_EP } from '../../league/adapt/ep_table';
import { bootstrapJobs, foldBootstrap, type EpLearning } from '../../league/ep_bootstrap';
import type { EpModel } from '../../league/adapt/epa';
import { gameFranchise } from '../../league/season';
import { withWorkedOut } from '../../league/learning/state';
import { openPool, poolSize, type SimPool } from './pool';
import { isAsk, type PracticeAsk, type PracticeJob, type PracticeSnap } from '../../league/trait_practice';
import { leagueFor, leagueOf, withLeague } from '../../league/saved';
import { learningRules, learnsFirst, NOT_GAMES, practiceGames, rulesToLearn } from '../../league/store/rewind';

/** "Getting the league ready: 24 practice games", and how far it is once a game is done (the rules may be the standard ones). */
export function learnWords(l: EpLearning): string {
  if (l.traits === 'trial') return `Teams are trying the game out before they play for real: ${l.done}%`;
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
  const early = await joinAhead(state, cfg, onStep, stopped);
  return early ?? playPractice(state, cfg, onStep, stopped, pool);
}

/** `learnRules`' own work, for a file with rules to learn. */
async function playPractice(state: FranchiseState, cfg: LeagueSimConfig, onStep: (l: EpLearning) => void, stopped: () => boolean, pool: SimPool | null): Promise<FranchiseState> {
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
  if (!rulesToLearn(state, cfg)) return state;
  const early = await joinAhead(state, cfg, onStep, stopped);
  if (early) return early;
  const pool = open();
  if (pool) {
    // Stopped (the league sim took over): the workers are dropped at the next game that comes in, not once all are.
    const halt = (): boolean => { const s = stopped(); if (s) pool.close(); return s; };
    try { return await learnRules(state, cfg, onStep, halt, pool); } catch (e) { console.warn('Learning in workers failed; carrying on on the main thread.', e); } finally { pool.close(); }
  }
  return learnRules(state, cfg, onStep, stopped);
}

/** `state` with the start `learned` carries (the file may have changed while the practice games ran: its changes stay). */
export function withLearned(state: FranchiseState, learned: FranchiseState): FranchiseState {
  const from = leagueOf(learned), ep = from?.ep, traits = from?.traits, physicsTraits = from?.physicsTraits, now = leagueFor(state), adaptNew = from?.adaptNew && withWorkedOut(now.adaptNew, from.adaptNew);
  return ep || traits || physicsTraits || adaptNew ? withLeague(state, { ...now, ...(ep ? { ep } : {}), ...(traits ? { traits } : {}), ...(physicsTraits ? { physicsTraits } : {}), ...(adaptNew ? { adaptNew } : {}) }) : state;
}

/** Practice started before anyone asked for it: one at a time, for the franchise opened last. */
interface Ahead {
  /** The file it learns from (`madeFrom`): what it learned is only for this one. */
  from: ReadonlyMap<string, unknown>;
  /** The settings it was given. */
  cfg: LeagueSimConfig;
  /** How many games and sims are waiting on it. */
  waiting: number;
  /** How long nothing new has come while someone waited, and when that was last looked at: kept here, so a sim that starts its wait over (../league/job.ts) doesn't start the count over. */
  quietMs: number;
  lookedAt: number;
  heard: EpLearning | null;
  /** How far it is, as `learnRules` says it. */
  at: EpLearning | null;
  /** The file it learned; null while it runs, and for good if it failed or was dropped. */
  learned: FranchiseState | null;
  over: boolean;
  drop(): void;
}
let ahead: Ahead | null = null;

export const AHEAD = {
  /** How often a game or a sim waiting on it looks how far it is, ms. */
  lookMs: 100,
  /**
   * Nothing new from it for this long while someone waits: its workers are gone (a phone drops them without a word
   * while the app is away), so it is dropped and learned again. Only time the page is awake counts; a practice game
   * takes 3 to 7 s on a slow phone.
   */
  quietMs: 30_000,
};

/**
 * The file, part by part, by identity (a change makes a new object), without what no game reads (`NOT_GAMES`: a follow
 * kept in the career record, the watchlist, saved views). Everything else counts, read by practice or not, so the
 * season a file gives never depends on what was open before it.
 */
const madeFrom = (s: FranchiseState): ReadonlyMap<string, unknown> => new Map([
  ...Object.entries(s).filter(([k]) => k !== 'extra'),
  ...Object.entries(s.extra ?? {}).filter(([k]) => k !== 'career' && !(NOT_GAMES as readonly string[]).includes(k)).map(([k, v]): [string, unknown] => [`extra.${k}`, v]),
]);
const same = (a: ReadonlyMap<string, unknown>, b: ReadonlyMap<string, unknown>): boolean => a.size === b.size && [...a].every(([k, v]) => b.has(k) && b.get(k) === v);

/** The early run that is learning (or has learned) from just this file, if any. */
function aheadFor(state: FranchiseState, cfg: LeagueSimConfig): Ahead | null {
  const a = ahead;
  return a && !(a.over && !a.learned) && same(a.from, madeFrom(state)) && (a.cfg === cfg || JSON.stringify(a.cfg) === JSON.stringify(cfg)) ? a : null;
}

/** Stop the early run (its franchise is left, or the page is put away), unless a game or a sim is waiting on it. */
export function dropAhead(): void {
  if (ahead && !ahead.waiting) ahead.drop();
}
let watchingPage = false;

/**
 * Start learning a franchise's coming season as it opens, in workers only (never on the page's own thread, where it
 * would freeze what the player is reading), and say nothing. Nothing is saved here: the game or the sim that needs it
 * takes the result over (`joinAhead`) and saves the file as it always has. It is dropped when the franchise is left or the page
 * is put away, and its result is not used for a file that has changed since. Setting it up takes the page 0.3 s here for
 * a new league, so the caller lets its screen draw first.
 */
export function learnAhead(state: FranchiseState, cfg: LeagueSimConfig = DEFAULT_LEAGUE_SIM_CONFIG, open: () => SimPool | null = learnPool): void {
  if (ahead?.waiting || aheadFor(state, cfg) || (typeof document !== 'undefined' && document.hidden)) return;
  ahead?.drop();
  const pool = rulesToLearn(state, cfg) ? open() : null;
  if (!pool) return;
  if (!watchingPage && typeof document !== 'undefined') {
    watchingPage = true;
    document.addEventListener('visibilitychange', () => { if (document.hidden) dropAhead(); });
  }
  let dropped = false;
  const a: Ahead = {
    from: madeFrom(state), cfg, waiting: 0, quietMs: 0, lookedAt: Date.now(), heard: null, at: null, learned: null, over: false,
    drop: () => { dropped = true; pool.close(); a.over = true; a.learned = null; if (ahead === a) ahead = null; },
  };
  ahead = a;
  void playPractice(state, cfg, (l) => { a.at = l; }, () => dropped, pool)
    .then((r) => { if (!dropped && r !== state) a.learned = r; }, (e) => { if (!dropped) console.warn('Learning early failed; it is done when it is needed.', e); })
    .finally(() => { a.over = true; pool.close(); });
}

/** Take over the early run for this file, if there is one: its progress told from here on. Null: learn it here (none, or it failed); `state` itself: stopped. */
async function joinAhead(state: FranchiseState, cfg: LeagueSimConfig, onStep: (l: EpLearning) => void, stopped: () => boolean): Promise<FranchiseState | null> {
  const a = aheadFor(state, cfg);
  if (!a) { dropAhead(); return null; }
  a.waiting++;
  try {
    for (let told: EpLearning | null = null; !a.over; await new Promise((ok) => setTimeout(ok, AHEAD.lookMs))) {
      if (stopped()) return state;
      const now = Date.now();
      // A gap longer than a few looks was the page asleep, or nobody waiting: it doesn't count.
      a.quietMs = a.at === a.heard ? a.quietMs + Math.min(now - a.lookedAt, AHEAD.lookMs * 5) : 0;
      a.heard = a.at;
      a.lookedAt = now;
      if (a.quietMs >= AHEAD.quietMs) { a.drop(); return null; }
      if (a.at && a.at !== told) onStep((told = a.at));
    }
    // Not taken by a caller that has given way: the next one still finds it.
    if (stopped()) return state;
    if (!a.learned) return null;
    const out = withLearned(state, a.learned);
    a.drop();
    return rulesToLearn(out, cfg) ? null : out;
  } finally { a.waiting--; }
}
