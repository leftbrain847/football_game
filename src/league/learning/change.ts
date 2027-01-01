/**
 * What a new league, and a changed one, works out before the season's first game (lane NR), after the practice classic
 * does there. `changeDue`: is there any (cheap: reads only)? `changing`: does it, a step at a time, as `practicing` does.
 * What it works out goes in a field of its own on `world.adaptNew`, named in `EXTRAS` (./state.ts): hosts save those
 * with the practice (`learningRules`, ../store/rewind.ts; `withLearned`, src/client/league/learn.ts), and nothing else of it.
 * `changeDue` must be false once it is there.
 */
import { deepMerge, type DeepPartial, type GameConfig } from '../../../engine/src';
import { epRulesKey } from '../adapt/ep_table';
import { sameFootball } from '../adapt/learn';
import { ratesOf } from '../adapt/speed';
import type { LeagueSimConfig } from '../config';
import type { EpLearning } from '../ep_bootstrap';
import { labOf, rulesKey } from '../lab';
import { gameFranchise, newSeason, withFilm, type Coaching, type GameContext } from '../season';
import { practiceGame, type Dealt, type PracticeJob, type PracticeSnap } from '../trait_practice';
import type { LeagueWorld } from '../world';
import { newLearning, type LearningConfig } from './config';
import { adaptInUse, type LearningState } from './state';
import { filmKey } from './film';
import { addTrial, averageMen, otherMen, trialJobs, trialMatrix, type TrialGame, type TrialWas } from './trial';
import { DEFAULT_TRIAL } from './trial_config';
import type { TrialMemory } from './trial_film';

const clear = (rules: LeagueWorld['rules']): string => JSON.stringify(rules ?? {});

/** Why the league has to try itself out before its next game, if it does. `noted`: it knows this game well enough, and only its men are written down, for the next time they change. */
function tryOut(w: LeagueWorld, now: LearningConfig): 'new' | 'rules' | 'bodies' | 'noted' | null {
  const a = adaptInUse(w), rates = ratesOf(w.franchise);
  // It is film for staffs that study their own (./film.ts), and a league that isn't learning learns nothing from it.
  if (!a || !now.film.enabled || (!rates.offense && !rates.defense) || w.franchise.league.teams.length < 2) return null;
  const rules = clear(w.rules), had = a.trial;
  if (had && !sameFootball(had.rules, rules)) return 'rules';
  if (had) return otherMen(had.bodies, averageMen(w.franchise)) ? 'bodies' : null;
  return !sameFootball(a.rulesKey, rules) ? 'rules' : w.history.length ? 'noted' : 'new';
}

export const changeDue = (w: LeagueWorld, now: LearningConfig): boolean => tryOut(w, now) !== null;

/** The games' share of the wait, when plays are tried against calls after them. */
const GAMES_SHARE = 0.8;

export function* changing(w: LeagueWorld, now: LearningConfig, cfg: LeagueSimConfig, ruled: LeagueSimConfig, coaching: Coaching | undefined, dealt: boolean): Dealt<EpLearning, LeagueWorld> {
  const why = tryOut(w, now), had = adaptInUse(w);
  if (!why || !had) return w;
  let a: LearningState = had;
  const rules = clear(w.rules), year = w.franchise.clock.year;
  const keep = (x: Pick<TrialMemory, 'games' | 'film' | 'moved'>): LeagueWorld => ({ ...w, adaptNew: { ...a, trial: { v: 1, rules, year, bodies: averageMen(w.franchise), ...x } } });
  if (why === 'noted') return keep({ games: 0 });
  // The game its staffs remember: the one they last studied, or the standard one for a new league.
  const changed = !sameFootball(a.rulesKey, rules), engine = changed ? deepMerge(cfg.game.engine as GameConfig, JSON.parse(a.rulesKey) as GameConfig) as DeepPartial<GameConfig> : null;
  const was: TrialWas | undefined = engine ? { engine, ep: a.epKey === epRulesKey(engine) ? a.ep : {} } : undefined;
  const ctx: GameContext = withFilm({ franchise: gameFranchise(w.franchise), game: ruled.game, ...(coaching ? { coaching } : {}), learnBase: w.tendencies ?? {} }, newSeason(w.franchise, ruled));
  const jobs = trialJobs(w.franchise, rules, was, { ...DEFAULT_TRIAL, ...cfg.trial });
  // This season's film from before another change stays on it, and counts for as little as any from other rules.
  let all: TrialGame = { film: a.trial?.year === year ? a.trial.film ?? {} : {}, moved: {} };
  const told = (share: number): EpLearning => ({ done: Math.floor(100 * share), games: 100, traits: 'trial' }), games = now.matrix.enabled ? GAMES_SHARE : 1;
  /** A job's snaps, played here or handed back; `at`: how far it all is. */
  function* played(all: readonly PracticeJob[], g: number, at: (g: number) => number): Dealt<EpLearning, readonly PracticeSnap[]> {
    if (dealt) {
      const handed = yield { ctx, job: all[g]!, next: (n) => all.slice(g + 1, g + 1 + n) };
      if (!handed) throw new Error('a trial game was asked for and not handed back');
      yield told(at(g + 1));
      return handed;
    }
    const out: PracticeSnap[] = [];
    for (const s of practiceGame(ctx, all[g]!)) { out.push(s); yield told(at(g)); }
    return out;
  }
  for (let g = 0; g < jobs.length; g++) for (const s of yield* played(jobs, g, (k) => (games * k) / jobs.length)) if (s.trial) all = addTrial(all, s.trial);
  if (now.matrix.enabled) {
    const key = epRulesKey(ruled.game.engine), m = trialMatrix(a, { world: w, year, game: ruled.game, config: now }, { film: all.film, now: filmKey(ruled.game.engine), epKey: key, ep: coaching?.ep ?? {} }), worth: number[][] = [];
    for (let g = 0; g < m.jobs.length; g++) worth.push((yield* played(m.jobs, g, (k) => games + ((1 - games) * k) / m.jobs.length)).flatMap((s) => s.tries ?? []));
    a = m.done(worth);
  }
  return keep({ games: jobs.length, film: all.film, ...(was ? { moved: all.moved } : {}) });
}

/** Does the new system do its part in this league about a changed game? */
export const changeOn = (w: Pick<LeagueWorld, 'franchise'>): boolean => newLearning(w.franchise)?.change.enabled === true;

/**
 * Do the staffs still read the rules lab's values of each position (../usage/model.ts)? They are a guess from before
 * anyone had played, about the rules of that day: the new system reads them until there is a season of film, and only
 * while the league still plays by those rules. Classic reads them for good.
 */
export function labStands(w: Pick<LeagueWorld, 'franchise' | 'rules' | 'usage'>): boolean {
  if (!changeOn(w)) return true;
  const lab = labOf(w.franchise);
  return !!lab && (w.usage?.seasons ?? 0) === 0 && lab.rulesKey === rulesKey(w.rules);
}
