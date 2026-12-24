/**
 * Stamina (lane WX, `next.wx.stamina`): what a tired man loses on the field. The snap's config carries who is tired and
 * how much (`tired`), so a logged snap replays. With `next.wx.enabled` or `stamina.on` false, or nobody over
 * `effects.from`, every function here hands back exactly what it was given.
 */
import type { DiskParams } from '../../config/disk';
import type { ResolvedConfig } from '../../config/game';
import type { NextStaminaConfig } from '../../config/next/wx_stamina';

/** Stamina in force, or null. A config saved before this slot existed has no `next` (or no `stamina`): none. */
function inForce(config: ResolvedConfig): NextStaminaConfig | null {
  const X = config.next?.wx;
  return X?.enabled && X.stamina?.on ? X.stamina : null;
}

/** How much of the full loss a man this tired pays: 0 up to `from`, 1 when spent. */
function share(S: NextStaminaConfig, id: string): number {
  const over = (S.tired[id] ?? 0) - S.effects.from;
  return over > 0 ? Math.min(1, over / (1 - S.effects.from)) : 0;
}

/** A man's params as tired as he is (`p` itself when he is fresh enough). */
export function staminaParams(p: DiskParams, config: ResolvedConfig, id: string): DiskParams {
  const S = inForce(config);
  if (!S) return p;
  const k = share(S, id);
  if (k === 0) return p;
  return {
    ...p,
    maxSpeed: p.maxSpeed * (1 - S.effects.speed * k),
    accel: p.accel * (1 - S.effects.accel * k),
    turnRate: p.turnRate * (1 - S.effects.turn * k),
  };
}

/** A block's balance (rusher's power minus the block's) once tired legs count: the rusher's cost him, the first blocker's help him. */
export function staminaBlock(diff: number, rusher: { id: string }, blockers: readonly { id: string }[], config: ResolvedConfig): number {
  const S = inForce(config);
  if (!S) return diff;
  const lead = blockers[0];
  const swing = (lead ? share(S, lead.id) : 0) - share(S, rusher.id);
  return swing === 0 ? diff : diff + S.effects.block * swing;
}
