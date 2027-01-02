import { heuristicAfterCatch, type AfterCatchPolicy } from './afterCatch';
import type { DefensePolicy } from './defensePolicy';
import { coverageDefense } from './coverageDefense';
import { heuristicQb } from './heuristicQb';
import { holdDefense } from './holdDefense';
import { standDefense } from './standDefense';
import { playerQb } from './playerQb';
import { pocketExpiryQb } from './pocketExpiryQb';
import type { QbPolicy } from './qbPolicy';
import { kiReturnBlockers, kiReturnCover } from '../sim/next/ki_return_ai';

/** Selectable QB policies, keyed by `config.qb.policy`. */
export const QB_POLICIES: Record<string, QbPolicy> = { heuristic: heuristicQb, player: playerQb, pocketExpiry: pocketExpiryQb };

/** Selectable defense policies, keyed by `config.defense.policy`. */
export const DEFENSE_POLICIES: Record<string, DefensePolicy> = { coverage: coverageDefense, hold: holdDefense, stand: standDefense, ki_return: kiReturnCover };

/** Selectable after-catch offense policies, keyed by `config.yac.policy`. */
export const AFTER_CATCH_POLICIES: Record<string, AfterCatchPolicy> = { heuristic: heuristicAfterCatch, ki_return: kiReturnBlockers };

function lookup<T>(table: Record<string, T>, kind: string, name: string): T {
  const policy = table[name];
  if (!policy) throw new Error(`Unknown ${kind} policy "${name}"`);
  return policy;
}

export const qbPolicy = (name: string): QbPolicy => lookup(QB_POLICIES, 'QB', name);
export const defensePolicy = (name: string): DefensePolicy => lookup(DEFENSE_POLICIES, 'defense', name);
export const afterCatchPolicy = (name: string): AfterCatchPolicy => lookup(AFTER_CATCH_POLICIES, 'after-catch', name);
