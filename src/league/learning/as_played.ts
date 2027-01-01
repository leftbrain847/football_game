/**
 * The new system as a season was played by it (docs/decisions/new_learning.md, "An older season plays again by its own
 * parts"). A league saves only what it changed, so which parts were on is today's word (`DEFAULT_LEARNING`), and that
 * moves. A season's stored start (../store/season_log.ts) therefore says every one of them, and playing it again reads
 * them from there. Classic has no parts: it says nothing and nothing here touches it. Pure.
 */
import type { FranchiseState } from '../../franchise/types';
import { LEARNING_PARTS, fullLearning, learningOf, newLearning, trimLearning, type LearningConfig, type LeagueLearning } from './config';

type Has = { franchise: FranchiseState };
const settingOf = (state: FranchiseState): LeagueLearning | undefined => (state.extra?.['sandbox'] as { learning?: LeagueLearning } | undefined)?.learning;

/** Everything the league learns by now, said in full: what a season's start keeps. Undefined on classic. */
export const partsNow = (state: FranchiseState): LearningConfig | undefined => newLearning(state);

/** The world with its learning setting said as `said`, all else the same. */
function saying<W extends Has>(w: W, said: LeagueLearning | undefined): W {
  const { learning: _was, ...rest } = (w.franchise.extra?.['sandbox'] ?? {}) as Record<string, unknown>;
  return { ...w, franchise: { ...w.franchise, extra: { ...w.franchise.extra, sandbox: { ...rest, ...(said ? { learning: said } : {}) } } } };
}

/**
 * The world to play a season again from: with the parts it was played by (`was`). A part `was` doesn't name came later,
 * so it was off. The world itself when that is what today's defaults give anyway, when it learns by classic, or when its
 * start was stored before this was kept (`was` absent, or not a setting of the new system).
 */
export function asPlayed<W extends Has>(w: W, was: LearningConfig | undefined): W {
  if (was?.system !== 'new' || !newLearning(w.franchise)) return w;
  const all = fullLearning(was);
  for (const p of LEARNING_PARTS) all[p] = { ...all[p], enabled: was[p]?.enabled === true };
  const said = trimLearning(all);
  return JSON.stringify(said) === JSON.stringify(trimLearning(learningOf(w.franchise))) ? w : saying(w, said);
}

/** A world played on from `asPlayed(from)`, with the league's own setting back: what it changed, and no more. */
export const asSaved = <W extends Has>(w: W, from: Has): W => {
  const own = settingOf(from.franchise);
  return settingOf(w.franchise) === own || !newLearning(from.franchise) ? w : saying(w, own);
};
