/**
 * The two systems' memories, side by side (docs/decisions/new_learning.md). `LeagueWorld.adapt` is classic's and only
 * classic ever writes it; `LeagueWorld.adaptNew` is the new system's. The first summer or game on `new` starts from what
 * classic knew. The system that isn't making the calls goes on studying every season (`idleStudy`: film, tendencies,
 * what points are worth, how well it runs its book), so a league switched back carries on. Its books wait as they are: no
 * play drawn up (that would cost a summer's practice twice over), copied or dropped. Pure.
 */
import type { TeamId } from '../../franchise/types';
import type { GameSimConfig } from '../config';
import { DEFAULT_DEFENSE_IDEAS } from '../adapt/defense_ideas';
import { DEFAULT_DEFENSE_EVO, EVO_DECISION } from '../adapt/defense_evo_config';
import { sameFootball, type AdaptConfig, type AdaptState } from '../adapt/learn';
import { playKindOf, type PlayKind } from '../adapt/play_kinds';
import type { PlayProgram } from '../adapt/program';
import type { TeamStaff } from '../adapt/staff';
import type { Tape } from '../match';
import type { LeagueWorld } from '../world';
import { filmKey } from './film';
import { newLearning, type LearningConfig } from './config';
import { groupOf } from './men';
import { matrixNow, type MatrixFilm, type MatrixMemory } from './matrix';
import { trialNow, trialStudied, type TrialMemory, type TrialNow } from './trial_film';

/** The new system's memory: classic's shape, plus what its parts keep. A part adds its own optional field here and its name to `EXTRAS`. */
export type LearningState = AdaptState & { matrix?: MatrixMemory; matrixFilm?: MatrixFilm; trial?: TrialMemory };
/** The fields of `LearningState` the shared offseason doesn't know: carried from one year to the next as they are. */
const EXTRAS: readonly (keyof LearningState)[] = ['matrix', 'matrixFilm', 'trial'];

/** What a play is, for a staff that thinks in kinds of play: its kind (../adapt/play_kinds.ts) and the men it sends out ("1-1-3": backs, tight ends, receivers). */
export interface PlayFacts { kind: PlayKind; group: string }

/** The new system as a season's staffs carry it (`Coaching.learning`, `TeamStaff.learning`): plain data, so a worker can be sent it. */
export interface LearningNow {
  config: LearningConfig;
  /** Every play in the league, by program id. A summer's own new ideas aren't in it: `factsOf` the program. */
  plays: Readonly<Record<string, PlayFacts>>;
  /** Teams in the league. Absent (a hand-made one, in a test): one. */
  teams?: number;
  /** The football now played (./film.ts `filmKey`): film from another is worth less. Absent: not said, all of it counts whole. */
  filmKey?: string;
  /** What the staffs remember from before this season is about other rules than these. */
  oldRules?: true;
  /** What the tries have shown (./matrix.ts), once there are any. */
  matrix?: MatrixMemory;
  /** The games its teams tried it out in before this season (./trial.ts), when it was new or had changed. */
  trial?: TrialNow | undefined;
}

export { groupOf };
export const factsOf = (p: PlayProgram): PlayFacts => ({ kind: playKindOf(p), group: groupOf(p.formation.receivers) });

type Held = Pick<LeagueWorld, 'adapt' | 'adaptNew'> & { /** The league's rulebook now: what was tried under another isn't carried. Absent: taken as the same. */ rules?: LeagueWorld['rules'] } & { franchise: Pick<LeagueWorld['franchise'], 'extra'> & { clock?: { year: number } } };

/** The memory making the league's calls: classic's, or the new system's when the league learns by it. Null: a standard league. */
export const adaptInUse = (w: Held): LearningState | null => (w.adapt && w.adaptNew && newLearning(w.franchise) ? w.adaptNew : w.adapt);

/** The new system for a world's coming games or summer (`a`: the memory it goes by; `engine`: the game they are, the league's rules merged in); undefined in a classic or a standard league. */
export function learningNow(w: Held, a: LearningState | null = adaptInUse(w), engine?: unknown): LearningNow | undefined {
  const config = newLearning(w.franchise);
  if (!config || !a) return undefined;
  const plays: Record<string, PlayFacts> = {};
  for (const l of Object.values(a.lore)) plays[l.program.id] = factsOf(l.program);
  for (const st of Object.values(a.staffs)) for (const e of st.book) plays[e.program.id] ??= factsOf(e.program);
  const rules = w.rules && JSON.stringify(w.rules), oldRules = rules !== undefined && !sameFootball(a.rulesKey, rules), trial = trialNow(a.trial, w.franchise.clock?.year);
  return {
    config, plays, teams: Object.keys(a.staffs).length, ...(engine !== undefined ? { filmKey: filmKey(engine) } : {}), ...(oldRules ? { oldRules: true as const } : {}),
    ...(a.matrix ? { matrix: rules !== undefined ? matrixNow(a.matrix, rules) : a.matrix } : {}), ...(trial ? { trial } : {}),
  };
}

/** A staff carrying the new system into a game or a summer; the staff itself without it. */
export const withLearning = <T extends TeamStaff>(staff: T, learning: LearningNow | undefined): T => (learning ? { ...staff, learning } : staff);

/** The staffs as they are saved: the new system is the league's, not each staff's. */
export const withoutLearning = (staffs: Record<TeamId, TeamStaff>): Record<TeamId, TeamStaff> =>
  Object.fromEntries(Object.entries(staffs).map(([t, { learning: _l, ...st }]) => [t, st]));

/** A summer's result with what the new system's parts keep carried over from `was`. */
export function withExtras(next: AdaptState, was: LearningState): LearningState {
  const out: LearningState = { ...next };
  for (const k of EXTRAS) if (was[k] !== undefined && out[k] === undefined) (out as unknown as Record<string, unknown>)[k] = was[k];
  // Its games are in the staffs' own film now.
  if (out.trial) out.trial = trialStudied(out.trial);
  return out;
}

/** `now` with what the parts worked out in `done` (the same league, worked on while a person went on changing it: its books and film stay `now`'s). */
export function withWorkedOut(now: LearningState | undefined, done: LearningState | undefined): LearningState | undefined {
  if (!now || !done) return now ?? done;
  const out: LearningState = { ...now };
  for (const k of EXTRAS) if (done[k] !== undefined) (out as unknown as Record<string, unknown>)[k] = done[k];
  return out;
}

/** The settings of a summer for the system that isn't making the calls: it studies, and its books stay as they are. It draws up nothing, and copies and drops nothing either, or the plays a team comes back to wouldn't be the ones it left. */
export const idleStudy = (acfg: AdaptConfig, game: GameSimConfig): { acfg: AdaptConfig; game: GameSimConfig } => ({
  acfg: { ...acfg, invent: { ...acfg.invent, maxIdeas: 0 }, copy: { ...acfg.copy, max: 0 }, book: { ...acfg.book, max: Infinity } },
  game: { ...game, defenseIdeas: { ...(game.defenseIdeas ?? DEFAULT_DEFENSE_IDEAS), enabled: false }, defenseEvo: { ...(game.defenseEvo ?? DEFAULT_DEFENSE_EVO), enabled: false } },
});

/** Decisions only the new system keeps film of (`<decision>@…`): classic never reads them, so its memory never holds them. */
export const NEW_DECISIONS: readonly string[] = ['pkgmen'];

/**
 * A season's film as classic would have it: without what only the new system films. The tape itself when there is none.
 * `evolves`: classic's own defenses evolve too (`GameSimConfig.defenseEvo`), so film of defenses is its as well.
 */
export function classicTape(tape: Tape, evolves = DEFAULT_DEFENSE_EVO.enabled): Tape {
  const only = evolves ? NEW_DECISIONS : [...NEW_DECISIONS, EVO_DECISION], isNew = (k: string): boolean => only.some((d) => k.startsWith(`${d}@`));
  if (!tape.decisions || !Object.keys(tape.decisions).some(isNew)) return tape;
  return { ...tape, decisions: Object.fromEntries(Object.entries(tape.decisions).filter(([k]) => !isNew(k))) };
}
