import type { ResolvedConfig } from '../config/game';
import { length } from '../math/vec';
import { diskParams } from './diskParams';
import type { Stone } from './state';

/** His mass against his role's neutral body, in `body.lbPerUnit` units, clamped; 0 with no body. */
export function massUnits(p: Pick<Stone, 'role' | 'body'>, config: Pick<ResolvedConfig, 'body'>): number {
  const B = config.body;
  if (!p.body) return 0;
  const u = (p.body.weightLb - B.neutral[p.role].weightLb) / B.lbPerUnit;
  return Math.max(-B.maxUnits, Math.min(B.maxUnits, u));
}

/** A carrier's momentum: his mass units times the share of his top speed he's carrying (0…1). */
export function momentumUnits(p: Stone, config: ResolvedConfig): number {
  const m = massUnits(p, config);
  if (m === 0) return 0;
  const top = diskParams(config, p).maxSpeed;
  return top > 0 ? m * Math.min(1, length(p.vel) / top) : 0;
}
