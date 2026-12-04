/**
 * "Test it": a designed program run headless for a few snaps against a spread of defenses, every snap the real engine
 * (neutral players, the standard rules or the league's). What it reports is what happened, snap by snap; nothing is
 * scored or judged. Pure and seeded: the same play tests the same way every time.
 */
import {
  DEFAULT_GAME_CONFIG,
  callDefense,
  defenseLayer,
  deepMerge,
  resolveConfig,
  runPlay,
  type CoverageType,
  type DeepPartial,
  type GameConfig,
  type PlayResult,
  type PlaySetup,
  type RunPlayResult,
} from '../../../engine/src';
import { compileProgram, type PlayProgram } from './program';

export interface TryoutDefense { label: string; coverage: CoverageType; blitzers: number }

export interface TryoutConfig {
  /** The defenses, one snap each, in order. */
  defenses: TryoutDefense[];
  /** The situation every snap starts from. */
  down: number;
  distance: number;
  yardsToGoal: number;
  /** Where the ball sits across the field, snap by snap (cycled): yards from the middle (negative = the left hash). */
  spots: number[];
  /** How cleanly the staff runs it (a new play in the league starts lower; 1 = as drawn). */
  mastery: number;
  seed: number;
}

export const DEFAULT_TRYOUT: TryoutConfig = {
  defenses: [
    { label: 'Cover 2', coverage: 'zone', blitzers: 0 },
    { label: 'Cover 3', coverage: 'cover3', blitzers: 0 },
    { label: 'Man', coverage: 'man', blitzers: 0 },
    { label: 'Quarters', coverage: 'quarters', blitzers: 0 },
    { label: 'Cover 1 blitz', coverage: 'cover1', blitzers: 1 },
    { label: 'Tampa 2', coverage: 'tampa', blitzers: 0 },
    { label: 'Run blitz', coverage: 'runBlitz', blitzers: 0 },
    { label: 'Cover 2 sink', coverage: 'sink', blitzers: 0 },
  ],
  down: 1, distance: 10, yardsToGoal: 35,
  spots: [0, -3.08, 3.08],
  mastery: 1,
  seed: 1,
};

export interface TryoutSnap {
  defense: string;
  /** The engine's outcome (`catch`, `incomplete`, `interception`, `touchdown`, `sack`, `run`, `fumble`). */
  outcome: string;
  yards: number;
  /** The whole snap, for a film. */
  run: RunPlayResult;
}

export interface Tryout {
  snaps: TryoutSnap[];
  /** "8 snaps: 6.1 yards a snap · 5 of 7 complete · 1 sack · best 22 (Cover 3)". */
  line: string;
}

const outcomeOf = (r: PlayResult | null): string => r?.outcome ?? 'incomplete';

/** Run `program` against each defense once. `rules` are the league's (empty: standard). */
export function tryProgram(program: PlayProgram, rules: DeepPartial<GameConfig> = {}, cfg: TryoutConfig = DEFAULT_TRYOUT): Tryout {
  const base = deepMerge(DEFAULT_GAME_CONFIG, rules as DeepPartial<GameConfig>);
  const width = base.sport.field.widthYds;
  const snaps: TryoutSnap[] = cfg.defenses.map((def, i) => {
    const seed = (cfg.seed * 7919 + i * 104729) >>> 0;
    const setup: PlaySetup = { seed, down: cfg.down, distance: cfg.distance, yardsToGoal: cfg.yardsToGoal, spotX: width / 2 + (cfg.spots[i % cfg.spots.length] ?? 0) };
    const pkg = callDefense(setup, base, seed).packageId;
    const config = resolveConfig(base, compileProgram(program, cfg.mastery, seed ^ 0x2545f491), defenseLayer({ packageId: pkg, coverage: def.coverage, blitzers: def.blitzers }));
    const run = runPlay({ config, setup, inputs: [{ tick: 0, input: { type: 'callPlay', playId: program.id } }, { tick: 1, input: { type: 'snap' } }] });
    const r = run.state.result;
    return { defense: def.label, outcome: outcomeOf(r), yards: Math.round(r?.yards ?? 0), run };
  });
  return { snaps, line: summaryOf(snaps, program.kind) };
}

/** The result line: yards a snap, and what the snaps were (counts, no judgement). */
export function summaryOf(snaps: readonly Pick<TryoutSnap, 'defense' | 'outcome' | 'yards'>[], kind: 'pass' | 'run'): string {
  if (!snaps.length) return 'No snaps.';
  const n = snaps.length, total = snaps.reduce((a, s) => a + s.yards, 0);
  const count = (o: string): number => snaps.filter((s) => s.outcome === o).length;
  const parts = [`${n} snaps: ${(total / n).toFixed(1)} yards a snap`];
  if (kind === 'pass') {
    const thrown = n - count('sack') - count('run');
    const caught = count('catch') + count('touchdown');
    if (thrown > 0) parts.push(`${caught} of ${thrown} complete`);
  }
  for (const [o, one, many] of [['touchdown', 'touchdown', 'touchdowns'], ['sack', 'sack', 'sacks'], ['interception', 'interception', 'interceptions'], ['fumble', 'fumble', 'fumbles']] as const) {
    const c = count(o);
    if (c) parts.push(`${c} ${c === 1 ? one : many}`);
  }
  const best = [...snaps].sort((a, b) => b.yards - a.yards)[0]!;
  parts.push(`best ${best.yards} (${best.defense})`);
  return parts.join(' · ');
}
