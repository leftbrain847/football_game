/**
 * A team's staff: its playbook (programs it knows, each with mastery and a history), its style (seeded leanings that
 * make no two staffs alike), and what it believes from film. The callers here pick a play and a defensive call for one
 * snap from those beliefs. Pure and seeded.
 *
 * Beliefs come only from real snaps (the league's film, all of it public): `[snaps, yards, successes]` per program,
 * and yards allowed per defensive call against each program.
 */
import {
  COVERAGE_TYPES,
  deepMerge,
  receiversOnField,
  resolveConfig,
  yardageBand,
  type CoverageType,
  type DeepPartial,
  type DefenseCall,
  type GameConfig,
  type LayeredConfig,
} from '../../../engine/src';
import type { TeamId } from '../../franchise/types';
import { compileProgram, type PlayProgram, type MasteryConfig } from './program';

export interface BookEntry {
  program: PlayProgram;
  /** 0–1: how well this staff runs it (reps, seasons). */
  mastery: number;
  /** Season it joined the book. */
  since: number;
  origin: 'base' | 'invented' | 'copied';
  /** Copied from this team. */
  from?: TeamId;
}

export interface Style {
  /** Shift on the run share (−0.2…0.2). */
  runLean: number;
  /** How hard it leans on what the film says works (0 = calls evenly, high = only the best). */
  trust: number;
  /** Ideas tried each offseason (0–1 of the config's most). */
  curiosity: number;
  /** Readiness to copy other teams' plays (0–1). */
  copycat: number;
}

/** `[snaps, yards, successes]`. */
export type Belief = [number, number, number];

export interface TeamStaff {
  teamId: TeamId;
  style: Style;
  book: BookEntry[];
  /** What the film says each program is worth (programs anywhere in the league). */
  beliefs: Record<string, Belief>;
  /** Yards allowed by each defensive call (`<coverage>+<rushers>`) against each program: `[snaps, yards]`. */
  defense: Record<string, [number, number]>;
}

export interface CallerConfig {
  /** Snaps of prior (at the league average) a belief starts with: a play needs film to stand out. */
  priorSnaps: number;
  /** A program's score: success rate plus yards per snap over this. */
  yardsScale: number;
  /** Most and least share of calls any one program gets in a situation (keeps books in use and tendencies readable). */
  maxShare: number;
  /** Run share shift from the style is clamped to the engine caller's run chance ± this. */
  runLeanCap: number;
  /** How hard a defense leans away from calls that the opponent's plays have beaten (per yard). */
  counterTrust: number;
  /** Snaps of prior for a defensive matchup belief. */
  defensePriorSnaps: number;
  mastery: MasteryConfig;
}

export const DEFAULT_CALLER_CONFIG: CallerConfig = {
  priorSnaps: 60, yardsScale: 20, maxShare: 0.35, runLeanCap: 0.2, counterTrust: 1.2, defensePriorSnaps: 15,
  mastery: { routeSd: 1.2, speedAt0: 0.9 },
};

export interface Situation { down: number; distance: number; yardsToGoal: number }

/** A deterministic draw from a snap seed. */
function unit(seed: number, salt: number): number {
  let h = (seed ^ Math.imul(salt, 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** A belief's score, shrunk toward the league average by `priorSnaps`. */
export function scoreOf(b: Belief | undefined, avg: { succ: number; ypp: number }, cfg: CallerConfig = DEFAULT_CALLER_CONFIG): number {
  const n = (b?.[0] ?? 0) + cfg.priorSnaps;
  const succ = ((b?.[2] ?? 0) + cfg.priorSnaps * avg.succ) / n, ypp = ((b?.[1] ?? 0) + cfg.priorSnaps * avg.ypp) / n;
  return succ + ypp / cfg.yardsScale;
}

/** Call weights for a pool of entries: exp(trust × score difference) × mastery, capped at `maxShare` each. */
export function weightsFor(staff: TeamStaff, pool: readonly BookEntry[], avg: { succ: number; ypp: number }, cfg: CallerConfig = DEFAULT_CALLER_CONFIG): number[] {
  if (!pool.length) return [];
  const scores = pool.map((e) => scoreOf(staff.beliefs[e.program.id], avg, cfg));
  const top = Math.max(...scores);
  // exp without Math.exp: (1 + x/64)^64 is close enough for a weight and is the same in every JavaScript engine.
  const expish = (x: number): number => { let v = 1 + x / 64; v = v < 0 ? 0 : v; for (let i = 0; i < 6; i++) v *= v; return v; };
  let w = scores.map((s, i) => expish(staff.style.trust * 10 * (s - top)) * (0.25 + 0.75 * pool[i]!.mastery));
  // Cap any one play's share, handing the excess to the rest in proportion.
  for (let round = 0; round < 4 && pool.length > 1; round++) {
    const sum = w.reduce((a, b) => a + b, 0), cap = cfg.maxShare * sum;
    if (!w.some((x) => x > cap)) break;
    w = w.map((x) => Math.min(x, cap));
  }
  return w;
}

function pickIndex(w: readonly number[], r: number): number {
  const sum = w.reduce((a, b) => a + b, 0);
  let t = r * sum;
  for (let i = 0; i < w.length; i++) { t -= w[i]!; if (t < 0) return i; }
  return w.length - 1;
}

/** League averages a belief is shrunk to: success share and yards per snap. */
export interface LeagueNorm { succ: number; ypp: number }
export const DEFAULT_NORM: LeagueNorm = { succ: 0.45, ypp: 5.5 };

/** The staff's call for one snap: a program from its book and the layer that runs it. */
export function callProgram(staff: TeamStaff, sit: Situation, base: GameConfig, seed: number, norm: LeagueNorm = DEFAULT_NORM, cfg: CallerConfig = DEFAULT_CALLER_CONFIG): { entry: BookEntry; layer: DeepPartial<LayeredConfig> } {
  const band = yardageBand(sit.distance, base);
  const runs = staff.book.filter((e) => e.program.kind === 'run'), passes = staff.book.filter((e) => e.program.kind === 'pass');
  const lean = Math.max(-cfg.runLeanCap, Math.min(cfg.runLeanCap, staff.style.runLean));
  const runChance = runs.length && passes.length ? Math.max(0.05, Math.min(0.95, base.offenseCaller.runChance[band] + lean)) : runs.length ? 1 : 0;
  const pool = unit(seed, 1) < runChance ? runs : passes;
  const dw = base.offenseCaller.depthWeights[band];
  const w = weightsFor(staff, pool, norm, cfg).map((x, i) => (pool[i]!.program.kind === 'pass' ? x * dw[pool[i]!.program.pass!.depth] : x));
  const entry = pool[pickIndex(w, unit(seed, 2))]!;
  return { entry, layer: compileProgram(entry.program, entry.mastery, (seed ^ 0x2545f491) >>> 0, cfg.mastery) };
}

export const callKey = (c: Pick<DefenseCall, 'coverage' | 'blitzers'>): string => `${c.coverage}+${c.blitzers}`;

/**
 * The staff's defensive call: the engine caller's package and its odds for each coverage and pressure, leaned away
 * from calls the opponent's plays have beaten on film (weighted by how often the opponent calls each play).
 */
export function callCounter(staff: TeamStaff, sit: Situation, base: GameConfig, withOffense: DeepPartial<LayeredConfig>, oppMix: Readonly<Record<string, number>>, seed: number, cfg: CallerConfig = DEFAULT_CALLER_CONFIG): DefenseCall {
  const c = base.defenseCaller, band = yardageBand(sit.distance, base);
  const shown = resolveConfig(deepMerge(base, withOffense as DeepPartial<GameConfig>));
  const wr = receiversOnField(shown);
  const packageId = band === 'short' ? c.shortYardagePackage : (c.packageByReceivers[Math.min(wr, c.packageByReceivers.length - 1)] ?? c.shortYardagePackage);
  const options: { coverage: CoverageType; blitzers: number; w: number }[] = [];
  for (const coverage of COVERAGE_TYPES) {
    const cw = c.coverage[band][coverage] ?? 0;
    if (cw <= 0) continue;
    options.push({ coverage, blitzers: 0, w: cw * (1 - c.blitzChance[band]) });
    if (c.blitzChance[band] > 0) options.push({ coverage, blitzers: c.blitzers, w: cw * c.blitzChance[band] });
  }
  const mixTotal = Object.values(oppMix).reduce((a, b) => a + b, 0);
  if (mixTotal > 0) {
    // Expected yards allowed by each option against this opponent's mix (each matchup shrunk toward the option's overall mean).
    const exp = options.map((o) => {
      const key = callKey(o);
      let all = [0, 0];
      for (const [k, v] of Object.entries(staff.defense)) if (k.startsWith(`${key}|`)) all = [all[0]! + v[0], all[1]! + v[1]];
      const mean = all[0]! ? all[1]! / all[0]! : DEFAULT_NORM.ypp;
      let e = 0;
      for (const [pid, f] of Object.entries(oppMix)) {
        const m = staff.defense[`${key}|${pid}`] ?? [0, 0];
        e += (f / mixTotal) * ((m[1] + cfg.defensePriorSnaps * mean) / (m[0] + cfg.defensePriorSnaps));
      }
      return e;
    });
    const best = Math.min(...exp);
    options.forEach((o, i) => { const x = Math.max(0, 1 - cfg.counterTrust * (exp[i]! - best) / 4); o.w *= x * x; });
  }
  const pick = options[pickIndex(options.map((o) => o.w), unit(seed, 3))] ?? { coverage: 'zone' as CoverageType, blitzers: 0 };
  return { packageId: packageId ?? '', coverage: pick.coverage, blitzers: pick.blitzers };
}
