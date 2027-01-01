/**
 * What a defense sees before it picks its package (lane ND). Classic learns it by wide receivers alone, so one back and
 * two look the same. Here it is learned by the backs, tight ends and receivers on the field ("2-1-2") and the distance:
 * its film is kept under its own decision (`PACKAGE_MEN_DECISION`), beside classic's, which goes on being filmed. The
 * coordinator's map is still where a staff starts (`callCounter`); which package answers which men is only ever learned.
 */
import type { ResolvedConfig } from '../../../engine/src';
import { groupOf } from './men';
import type { LearningNow } from './state';

/** The new system's package decision (in `NEW_DECISIONS`, ./state.ts, and a defense's: ../adapt/speed.ts `sideOfDecision`). */
export const PACKAGE_MEN_DECISION = 'pkgmen';

/** The men the offense puts on the field with this config ("2-1-2"), counted as `receiversOnField` counts its receivers. */
export function menOnField(config: Pick<ResolvedConfig, 'formation'>): string {
  const f = config.formation, roles = f.receiverRoles;
  return groupOf(Array.from({ length: Math.max(0, f.offenseCount - 1 - f.lineCount) }, (_, i) => roles[i % roles.length] ?? 'WR'));
}

/** The situation the package is learned in: the men shown and the distance band. */
export const packageMen = (_now: LearningNow, shown: ResolvedConfig, band: string): string | null => `${menOnField(shown)}-${band}`;
