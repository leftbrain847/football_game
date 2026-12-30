/**
 * Interviews: before he is drafted you can sit down with a few prospects a year (docs/decisions/who_he_is.md). One
 * interview is one more look at who he is (`characterOf`'s `interviewed`) and a guess at his growth type, which stays
 * hidden until a man is in the league. Neither is ever the exact truth: the look has its own miss, and the guess is
 * the wrong type some of the time. Both are seeded, so asking again tells you nothing new.
 *
 * Only the ids are saved, by draft year, in the franchise's `extra.interviews` (no save version bump: an absent or
 * broken one reads as none). Computer teams never read them. Pure: no DOM, no clock.
 */
import { DEV_CURVE_IDS, type DevCurveId } from '../config';
import { availablePlayers, draftOf } from '../draft/draft';
import { DEFAULT_GEN } from '../genconfig';
import { hashUnit } from '../trade/noise';
import type { FranchiseState, Player, PlayerId } from '../types';

/** The key in `extra`. Nothing a game, a sim or a draft board does may read it. */
export const INTERVIEWS_KEY = 'interviews';

export interface InterviewConfig {
  /** Interviews a year. */
  perYear: number;
  /** How often he comes across as the growth type he really is; the rest of the time he looks like another one. */
  typeRight: number;
}
export const DEFAULT_INTERVIEW_CONFIG: InterviewConfig = { perYear: 10, typeRight: 0.7 };

/** Interviews held, by draft year: only men still in the franchise, each once. */
export function interviewsOf(state: FranchiseState): Record<string, PlayerId[]> {
  const raw = state.extra?.[INTERVIEWS_KEY], out: Record<string, PlayerId[]> = {};
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return out;
  for (const [year, ids] of Object.entries(raw)) {
    if (!Array.isArray(ids)) continue;
    const real = [...new Set(ids)].filter((id): id is PlayerId => typeof id === 'string' && state.players[id] !== undefined);
    if (real.length) out[year] = real;
  }
  return out;
}

export const wasInterviewed = (state: FranchiseState, id: PlayerId): boolean => Object.values(interviewsOf(state)).some((ids) => ids.includes(id));

/** This draft's interviews, in the order they were held; null when there is no rookie draft on or you have no team. */
export function interviewsNow(state: FranchiseState, cfg: InterviewConfig = DEFAULT_INTERVIEW_CONFIG): { held: PlayerId[]; left: number } | null {
  const d = draftOf(state);
  if (!d || d.kind !== 'rookie' || !state.userTeamId) return null;
  const held = interviewsOf(state)[d.year] ?? [];
  return { held, left: Math.max(0, cfg.perYear - held.length) };
}

/** Whether he can be interviewed now: a prospect nobody has taken, not seen yet, with an interview left. */
export function canInterview(state: FranchiseState, id: PlayerId, cfg: InterviewConfig = DEFAULT_INTERVIEW_CONFIG): boolean {
  const now = interviewsNow(state, cfg);
  return !!now && now.left > 0 && !now.held.includes(id) && availablePlayers(draftOf(state)!).includes(id);
}

/** Spend an interview on him (it can't be taken back). The same state when he can't be interviewed. */
export function interview(state: FranchiseState, id: PlayerId, cfg: InterviewConfig = DEFAULT_INTERVIEW_CONFIG): FranchiseState {
  if (!canInterview(state, id, cfg)) return state;
  const all = interviewsOf(state), year = draftOf(state)!.year;
  return { ...state, extra: { ...state.extra, [INTERVIEWS_KEY]: { ...all, [year]: [...(all[year] ?? []), id] } } };
}

/** A growth type and how likely it is to be right (0 to 1). */
export interface TypeGuess { type: DevCurveId; chance: number }

/**
 * The growth type he comes across as, and how likely that is to be right given how common each type is
 * (`GenConfig.devCurves`): wrong reads fall on the other types as often as those turn up.
 */
export function guessType(seed: number, p: Pick<Player, 'id' | 'devCurve'>, cfg: InterviewConfig = DEFAULT_INTERVIEW_CONFIG, common: Record<DevCurveId, number> = DEFAULT_GEN.devCurves): TypeGuess {
  const all = DEV_CURVE_IDS.reduce((a, t) => a + common[t], 0);
  /** Chance a man of type `is` comes across as `as`. */
  const reads = (is: DevCurveId, as: DevCurveId): number => (is === as ? cfg.typeRight : ((1 - cfg.typeRight) * common[as]) / (all - common[is]));
  let r = hashUnit(seed, 'interview-type', p.id), type = p.devCurve;
  for (const t of DEV_CURVE_IDS) { r -= reads(p.devCurve, t); if (r < 0) { type = t; break; } }
  const of = (is: DevCurveId): number => common[is] * reads(is, type);
  return { type, chance: of(type) / DEV_CURVE_IDS.reduce((a, t) => a + of(t), 0) };
}
