/**
 * Measures for the gauntlet's bends (not a test file): one engine-called snap from your 35, 1st and 10, by build.
 * `MEASURE="standard;bombs;noRun+bombs" N=600 npx vitest run test/league/gauntlet_deep.test.ts --reporter=verbose` prints
 * the clear rate (%) of every build on each bend list. Each build is the five average men for their positions with one trade made (ratings on the franchise scale).
 * The QB, TE and tall-receiver builds (J, 2026-12-07) were measured against every bend tried for them: docs/decisions/pinpoint_and_the_builds_that_still_win_nowhere.md.
 */
import { POSITION_SPECS, type Position } from '../../src/franchise';
import { deriveSeed } from '../../src/franchise/seeds';
import { RATING_GROUPS, type RatingGroup } from '../../src/league/sandbox';
import { DEFAULT_GAUNTLET, GAUNTLET_SPECS, PICK_ORDER, simSnapStage, type Gauntlet, type GauntletBend, type PoolPlayer } from '../../src/league/gauntlet';
import type { RatingKey, Ratings } from '../../engine/src';

type Trade = { groups?: Partial<Record<RatingGroup, number>>; weightLb?: number; heightIn?: number };
/** Builds: changes on top of average men, by pick index (0 QB, 1–2 WR, 3 TE, 4 RB). */
export const BUILDS: Record<string, Partial<Record<number, Trade>>> = {
  avg: {},
  heavyBack: { 4: { weightLb: 290, groups: { power: 40, athletic: -25 } } },
  lightBack: { 4: { weightLb: 175, groups: { athletic: 30, carrying: 30 } } },
  deep: { 1: { groups: { athletic: 40, receiving: -15 } }, 2: { groups: { athletic: 40, receiving: -15 } } },
  sureHands: { 1: { groups: { receiving: 40, athletic: -15 } }, 2: { groups: { receiving: 40, athletic: -15 } } },
  strongArm: { 0: { groups: { passing: 40, athletic: -15 } } },
  mobileQb: { 0: { groups: { athletic: 40, carrying: 20, passing: -15 } } },
  bigTe: { 3: { weightLb: 300, groups: { blocking: 40, power: 30, athletic: -20 } } },
  tallWrs: { 1: { heightIn: 79, weightLb: 235, groups: { receiving: 25, power: 15, athletic: -20 } }, 2: { heightIn: 79, weightLb: 235, groups: { receiving: 25, power: 15, athletic: -20 } } },
};

function man(pos: Position, i: number, t: Trade = {}): PoolPlayer {
  const spec = POSITION_SPECS[pos];
  const ratings = { ...spec.baseline } as Ratings;
  for (const [g, d] of Object.entries(t.groups ?? {})) for (const k of RATING_GROUPS[g as RatingGroup] as readonly RatingKey[]) if (ratings[k] !== undefined) ratings[k] += d!;
  return { id: `b-${i}`, pos: pos as PoolPlayer['pos'], firstName: 'A', lastName: 'B', jersey: 10 + i, heightIn: t.heightIn ?? Math.round(spec.heightIn.mean), weightLb: t.weightLb ?? Math.round(spec.weightLb.mean), ratings, tag: '', round: 0 };
}

/** A one-stage gauntlet on these bends with the build's five as the pool. */
export function buildGauntlet(build: string, bends: GauntletBend[], spot = { yardsToGoal: 65, distance: 10 }): { g: Gauntlet; picks: string[] } {
  const b = BUILDS[build]!;
  const pool = PICK_ORDER.map((pos, i) => man(pos, i, b[i]));
  const at = { yardsToGoal: spot.yardsToGoal, distance: Math.min(spot.yardsToGoal, Math.max(spot.distance, ...bends.map((x) => x.toGo ?? 0))) };
  const g: Gauntlet = { date: '2026-12-07', spec: GAUNTLET_SPECS.daily, seed: 1, pool, stages: [{ index: 0, kind: 'snap', bends, spot: at }] };
  return { g, picks: pool.map((p) => p.id) };
}

/** Clear rate (%) of a build on the bends over `n` seeds. */
export function clearRate(build: string, bendIds: string[], n = 300, spot?: { yardsToGoal: number; distance: number }, bends: GauntletBend[] = DEFAULT_GAUNTLET.bends): number {
  const { g, picks } = buildGauntlet(build, bendIds.map((id) => bends.find((x) => x.id === id)!), spot);
  let made = 0;
  for (let s = 0; s < n; s++) if (simSnapStage(g, g.stages[0]!, picks, deriveSeed(77, 'build', s)).cleared) made++;
  return Math.round((made / n) * 1000) / 10;
}

