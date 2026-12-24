import type { ResolvedConfig } from '../config/game';
import { length } from '../math/vec';
import { diskParams } from './diskParams';
import type { Stone } from './state';
import { extraMassUnits, type SizeConfig } from './next/bz_size';

/** His mass against his role's neutral body, in `body.lbPerUnit` units, clamped; 0 with no body. */
export function massUnits(p: Pick<Stone, 'role' | 'body'>, config: SizeConfig): number {
  const B = config.body;
  if (!p.body) return 0;
  const u = (p.body.weightLb - B.neutral[p.role].weightLb) / B.lbPerUnit;
  return Math.max(-B.maxUnits, Math.min(B.maxUnits, u)) + extraMassUnits(p, config);
}

/** A carrier's momentum: his mass units times the share of his top speed he's carrying (0…1). */
export function momentumUnits(p: Stone, config: ResolvedConfig): number {
  const m = massUnits(p, config);
  if (m === 0) return 0;
  const top = diskParams(config, p).maxSpeed;
  return top > 0 ? m * Math.min(1, length(p.vel) / top) : 0;
}

/** His weight: his body's, else his role's neutral body's (lb). */
export const weightOf = (p: Pick<Stone, 'role' | 'body'>, config: Pick<ResolvedConfig, 'body'>): number => p.body?.weightLb ?? config.body.neutral[p.role].weightLb;

/** Contact moves: the carrier's real weight against the tackler's, in `body.lbPerUnit` units, clamped (`body.moves`). */
export function weightEdgeUnits(carrier: Pick<Stone, 'role' | 'body'>, tackler: Pick<Stone, 'role' | 'body'>, config: SizeConfig): number {
  const B = config.body;
  const u = (weightOf(carrier, config) - weightOf(tackler, config)) / B.lbPerUnit;
  return Math.max(-B.maxUnits, Math.min(B.maxUnits, u)) + extraMassUnits(carrier, config) - extraMassUnits(tackler, config);
}

/** The share of his top speed he's carrying (0…1). */
export function speedShare(p: Stone, config: ResolvedConfig): number {
  const top = diskParams(config, p).maxSpeed;
  return top > 0 ? Math.min(1, length(p.vel) / top) : 0;
}
