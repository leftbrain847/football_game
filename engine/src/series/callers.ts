import type { CoverageType } from '../config/defense';
import { COVERAGE_TYPES } from '../config/defense';
import type { GameConfig, LayeredConfig } from '../config/game';
import type { DefenseCall } from '../config/plays';
import type { DeepPartial } from '../math/merge';
import { pickWeighted } from '../math/pickWeighted';
import { drawer } from '../math/rng';
import type { Situation } from '../sim/state';

export * from '../sim/next/ao_caller';

type Band = 'short' | 'medium' | 'long';

/** Short, medium or long yardage for the coordinators. */
export function yardageBand(distance: number, config: Pick<GameConfig, 'defenseCaller'>): Band {
  const c = config.defenseCaller;
  return distance <= c.shortYardageYds ? 'short' : distance >= c.longYardageYds ? 'long' : 'medium';
}

/** Wide receivers the offense puts on the field with this config. */
export function receiversOnField(config: Pick<GameConfig, 'formation'>): number {
  const f = config.formation;
  const n = f.offenseCount - 1 - f.lineCount;
  let wr = 0;
  for (let i = 0; i < n; i++) if ((f.receiverRoles[i % f.receiverRoles.length] ?? 'WR') === 'WR') wr++;
  return wr;
}

/**
 * The defensive coordinator: a package to match the offense's wide receivers
 * (the base package in short yardage), a coverage weighted by distance, and
 * sometimes a blitz. Seeded: same seed, same call.
 */
export function callDefense(situation: Situation, config: Pick<GameConfig, 'defenseCaller' | 'formation'>, seed: number): DefenseCall {
  const c = config.defenseCaller;
  const rand = drawer(seed);
  const band = yardageBand(situation.distance, config);
  const wr = receiversOnField(config);
  const byPersonnel = c.packageByReceivers[Math.min(wr, c.packageByReceivers.length - 1)] ?? c.shortYardagePackage;
  const packageId = band === 'short' ? c.shortYardagePackage : byPersonnel;
  const coverage: CoverageType = pickWeighted([...COVERAGE_TYPES], (t) => c.coverage[band][t], rand()) ?? 'zone';
  const blitzers = rand() < c.blitzChance[band] ? c.blitzers : 0;
  return { packageId, coverage, blitzers };
}

/** A defensive call as a config layer: pass it to `resolveConfig(config, defenseLayer(call))`. */
export const defenseLayer = (call: DefenseCall): DeepPartial<LayeredConfig> => ({
  formation: { defensePackageId: call.packageId },
  defense: { coverage: call.coverage, rush: { blitzers: call.blitzers } },
});

/** The offensive coordinator for computer possessions: run or pass by distance, then a play of that kind from the book (passes weighted by depth for the distance). */
export function callOffense(situation: Situation, config: Pick<GameConfig, 'offenseCaller' | 'defenseCaller' | 'plays'>, seed: number): string {
  const rand = drawer(seed);
  const band = yardageBand(situation.distance, config);
  const run = rand() < config.offenseCaller.runChance[band];
  const pool = config.plays.entries.filter((p) => (p.type === 'run') === run);
  const w = config.offenseCaller.depthWeights[band];
  const pick = pickWeighted(pool, (p) => (p.type === 'pass' ? w[p.depth ?? 'medium'] : 1), rand()) ?? config.plays.entries[0];
  if (!pick) throw new Error('The playbook is empty');
  return pick.id;
}
