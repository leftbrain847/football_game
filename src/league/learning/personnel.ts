/**
 * What a defense sees before it picks its package (lane ND). Classic learns it by wide receivers alone, so one back and
 * two look the same. This names the situation the choice is learned by instead: its film is kept under its own decision
 * (`PACKAGE_MEN_DECISION`), beside classic's, which goes on being filmed. Null: classic's situation decides.
 */
import type { ResolvedConfig } from '../../../engine/src';
import type { LearningNow } from './state';

/** The new system's package decision (in `NEW_DECISIONS`, ./state.ts, and a defense's: ../adapt/speed.ts `sideOfDecision`). */
export const PACKAGE_MEN_DECISION = 'pkgmen';

export function packageMen(_now: LearningNow, _shown: ResolvedConfig, _band: string): string | null {
  return null;
}
