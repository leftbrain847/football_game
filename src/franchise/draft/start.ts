/**
 * A new franchise in one of three starts (the new-franchise screen):
 * - post_draft: full rosters, straight into the preseason (the original behaviour).
 * - pre_draft: full rosters and a rookie class; the draft comes first.
 * - full_draft: every player in one pool and empty rosters; every team drafts a whole roster, snake order.
 */
import { DEFAULT_FRANCHISE_CONFIG, type FranchiseConfig } from '../config';
import { generateFranchise, type FranchiseOptions } from '../generate';
import { DEFAULT_GEN, type GenConfig } from '../genconfig';
import type { FranchiseState } from '../types';
import { DEFAULT_DRAFT_CONFIG, type DraftConfig, type StartMode } from './config';
import { startDraft } from './draft';

export function startFranchise(seed: number, mode: StartMode, o: FranchiseOptions = {}, cfg: DraftConfig = DEFAULT_DRAFT_CONFIG, gen: GenConfig = DEFAULT_GEN, fcfg: FranchiseConfig = DEFAULT_FRANCHISE_CONFIG): FranchiseState {
  const state = generateFranchise(seed, o, gen, fcfg);
  if (mode === 'post_draft') return state;
  return startDraft(state, mode === 'pre_draft' ? 'rookie' : 'full', cfg, gen, fcfg);
}
