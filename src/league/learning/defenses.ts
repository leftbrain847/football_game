/**
 * Defenses that evolve (../adapt/defense_evo.ts), inside the new system (lane NE; docs/decisions/defenses_evolve.md, "In
 * the new system"): its own switch, `LearningConfig.defenses`, off. On, every staff starts with its half of the starting
 * defenses, draws up more each summer, and copies. What is different from classic's setting (`GameSimConfig.defenseEvo`):
 *
 * - **Its own film.** Ideas are tried against the plays this defense has faced, and a defense is copied once this staff
 *   has met it enough, by the coaches slider, as plays are (./film.ts).
 * - **Two looks.** A good first practice earns a second on fresh snaps, against what it would really face in that
 *   situation, and those alone say what it is worth (`invent.confirm`), as the matrix does with patterns.
 * - **Its own ways.** A staff set on a coverage calls its book less where the book has nothing like it (`byStyle`).
 *
 * Pure.
 */
import type { FranchiseState, TeamId } from '../../franchise/types';
import { DEFAULT_DEFENSE_EVO, EVO_DECISION, type DefenseEvoConfig } from '../adapt/defense_evo_config';
import type { GameSimConfig } from '../config';
import { newLearning } from './config';
import type { Tape } from '../match';
import { gamesOver, weightsAt, type TeamTape } from './film';
import type { LearningNow } from './state';
import { DEFAULT_TRYOUTS } from './tryouts';

/** Classic's numbers but for what the two looks changed. */
export const NEW_DEFENSE_EVO: DefenseEvoConfig = {
  ...DEFAULT_DEFENSE_EVO, enabled: true, tryouts: DEFAULT_TRYOUTS,
  invent: { ...DEFAULT_DEFENSE_EVO.invent, confirm: { snaps: 96, keepMargin: 0.05, errors: 0.5, doubtSnaps: 120 } },
  call: { ...DEFAULT_DEFENSE_EVO.call, byStyle: true },
};

/** How defenses evolve for a staff: the new system's way with its switch on, else what the league's setting says (off as shipped). */
export const evoIn = (game: Pick<GameSimConfig, 'defenseEvo'>, learning: LearningNow | undefined): DefenseEvoConfig =>
  learning?.config.defenses.enabled ? NEW_DEFENSE_EVO : game.defenseEvo ?? DEFAULT_DEFENSE_EVO;

/** Do this league's staffs keep defenses of their own by the new system? */
export const defensesEvolve = (state: Pick<FranchiseState, 'extra'>): boolean => !!newLearning(state)?.defenses.enabled;

/**
 * Snaps of each play a defense has faced this season: every one in its own games, and past 1 on the coaches slider the rest
 * of the league's by its weight. Never its own offense's. A season nobody filmed by team (played on classic): the league's.
 */
export function playsFaced(film: Tape, team: TeamId, now: LearningNow): Record<string, number> {
  const out: Record<string, number> = {}, { far } = weightsAt(now.config.coaches, gamesOver(film, team, now.teams ?? 1));
  const add = (k: string, n: number): void => { if (n > 0) out[k] = (out[k] ?? 0) + n; };
  for (const teams of Object.values(film.own ?? {})) for (const [t, f] of Object.entries(teams)) for (const [k, l] of Object.entries(f.without.plays)) add(k, l[0] * (t === team ? 1 : far));
  if (!Object.keys(out).length) for (const [k, l] of Object.entries(film.plays)) add(k, l[0]);
  return out;
}

const PREFIX = `${EVO_DECISION}@`;
/** Snaps of each defense on a staff's own film this season, by its id. */
export function defensesSeen(mine: Pick<TeamTape, 'decisions'>): (id: string) => number {
  const n = new Map<string, number>();
  for (const [k, l] of Object.entries(mine.decisions ?? {})) if (k.startsWith(PREFIX)) { const id = k.slice(k.indexOf('|') + 1); n.set(id, (n.get(id) ?? 0) + l[0]); }
  return (id) => n.get(id) ?? 0;
}
