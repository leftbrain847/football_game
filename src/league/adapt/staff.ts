/**
 * A team's staff: its playbook (programs it knows, each with mastery and a history), its style (seeded leanings that
 * make no two staffs alike), and what it believes from film. The callers here pick a play and a defensive call for one
 * snap from those beliefs. Pure and seeded.
 *
 * Beliefs come only from real snaps (the league's film, all of it public), measured in EPA per play (expected points
 * added, `epa.ts`): `[snaps, EPA]` per program, overall and in each situation (`<program>@<situation>`, early or late
 * downs × distance); and EPA allowed per defensive call against each program (`<call>|<program>`) and in each
 * situation (`<call>@<situation>`).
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
import { situationOf } from './epa';

export interface BookEntry {
  program: PlayProgram;
  /** 0–1: how well this staff runs it (reps, seasons). */
  mastery: number;
  /** Season it joined the book. */
  since: number;
  /** `user`: drawn up in the play designer and given to this team by the user. */
  origin: 'base' | 'invented' | 'copied' | 'user';
  /** Copied from this team. */
  from?: TeamId;
  /**
   * Lineage: the program this one grew from. An invented play names the play it was mutated or crossed from; a copy
   * carries its source's parent (the program is the same). Absent: an original (the standard book, a user's design).
   */
  parent?: string;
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
  /**
   * Its defensive scheme (a name in `CallerConfig.schemes`): what the coordinator calls before the film says otherwise.
   * Absent or unknown: the engine coordinator's odds as they are.
   */
  scheme?: string;
  /**
   * The scheme as it has grown (`scheme.ts`): the multiplier on each call's odds. Absent: the named scheme's. When
   * present, `scheme` is the named scheme it's nearest to.
   */
  schemeMix?: Partial<Record<CoverageType, number>>;
  /** The sandbox's coaches (`src/league/sandbox/coaches.ts`); each absent = 1, today's. How big its ideas' edits are. */
  mutation?: number;
  /** How far its scheme drifts on taste each offseason (× the scheme's jitter). */
  drift?: number;
  /** How much of every defensive call it keeps on the menu (× `exploreShare`). */
  explore?: number;
  /** Its appetite for going for it on fourth down (× the go chart's distances). */
  risk?: number;
}

/** `[snaps, EPA summed]`. */
export type Belief = [number, number];

export interface TeamStaff {
  teamId: TeamId;
  style: Style;
  book: BookEntry[];
  /** What the film says each program is worth (programs anywhere in the league), overall and by situation. */
  beliefs: Record<string, Belief>;
  /** EPA allowed by each defensive call (`<coverage>+<rushers>`) against each program and in each situation. */
  defense: Record<string, Belief>;
  /** EPA per carry by who carried it (`<position>:<weight bin>`): which bodies win (prefs.ts). */
  bodies?: Record<string, Belief>;
}

export interface CallerConfig {
  /** Snaps of prior (at 0 EPA, an average play) a belief starts with: a play needs film to stand out. */
  priorSnaps: number;
  /** Snaps of prior (at the play's overall EPA) its belief in one situation starts with. */
  sitPriorSnaps: number;
  /** Most and least share of calls any one program gets in a situation (keeps books in use and tendencies readable). */
  maxShare: number;
  /** Run share shift from the style is clamped to the engine caller's run chance ± this. */
  runLeanCap: number;
  /**
   * Run or pass, learned from the film (`runPassSplit`). The prior is the engine caller's run chance for the distance
   * plus the style's lean; the film then moves the odds by the gap between what the staff expects from its runs and
   * from its passes in this situation (each the EPA of the plays it would call there, shrunk as `scoreOf` shrinks):
   * odds × e^(`perEpa` × (gap beyond `deadZone`)), at most `maxShift` either way. `deadZone`: a gap this small is a
   * habit, not a lesson (under the standard rules passes and runs sit within it, so the split stays the engine's).
   * `floor`: neither side ever falls under this share, so a staff keeps some film on both and finds its way back
   * when the rules change again.
   */
  split: { perEpa: number; deadZone: number; maxShift: number; floor: number };
  /** How hard a defense leans away from calls that the opponent's plays have beaten: a call this many EPA per snap worse than the best is dropped at trust 1. */
  counterScale: number;
  counterTrust: number;
  /**
   * Each call's odds before the film are at least this share of the band's total (the coordinator's odds can be near 0
   * for a counter call, e.g. the run blitz on 1st and 10): without it a defense can only lean away from what's beaten,
   * never onto the call that stops it, while an offense piles onto what works.
   */
  counterFloor: number;
  /** Snaps of prior for a defensive matchup belief. */
  defensePriorSnaps: number;
  /**
   * After the film, every call on the menu keeps at least this share of the band's weight: a staff still shows the
   * calls the film has turned it off, so the film on them stays fresh and it can go back to one when the league's
   * offenses move on.
   */
  exploreShare: number;
  /**
   * Defensive schemes (`Style.scheme`): each multiplies the coordinator's odds for some calls (the rest × 1). A staff's
   * scheme is its prior: what it calls on opening day, and how much film it takes to move it.
   */
  schemes: Record<string, Partial<Record<CoverageType, number>>>;
  mastery: MasteryConfig;
}

export const DEFAULT_CALLER_CONFIG: CallerConfig = {
  priorSnaps: 60, sitPriorSnaps: 20, maxShare: 0.35, runLeanCap: 0.2, split: { perEpa: 10, deadZone: 0.3, maxShift: 4, floor: 0.04 }, counterScale: 0.4, counterTrust: 1.2, counterFloor: 0.08, defensePriorSnaps: 15, exploreShare: 0.02,
  schemes: {
    cover3: { cover3: 2, zone: 0.7 },
    quarters: { quarters: 4, cover3: 0.8, zone: 0.8 },
    tampa2: { tampa: 3, zone: 1.4, sink: 1.5, cover3: 0.6 },
    man: { man: 2, cover1: 4, hybrid: 1.5, zone: 0.5, cover3: 0.5 },
    pressure: { runBlitz: 2, cover1: 1.6, trap: 2, quarters: 0.5 },
  },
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

/** Shrink `[snaps, EPA]` toward `prior` EPA per snap by `n` snaps. */
const shrink = (b: Readonly<Belief> | undefined, prior: number, n: number): number => ((b?.[1] ?? 0) + n * prior) / ((b?.[0] ?? 0) + n);

/** A program's EPA per play on film, shrunk toward an average play (0); in a situation, shrunk toward that. */
export function scoreOf(staff: Pick<TeamStaff, 'beliefs'>, pid: string, sit: string | null = null, cfg: CallerConfig = DEFAULT_CALLER_CONFIG): number {
  const all = shrink(staff.beliefs[pid], 0, cfg.priorSnaps);
  return sit === null ? all : shrink(staff.beliefs[`${pid}@${sit}`], all, cfg.sitPriorSnaps);
}

/** exp without Math.exp: (1 + x/64)^64 is close enough for a weight and is the same in every JavaScript engine. */
export const expish = (x: number): number => { let v = 1 + x / 64; v = v < 0 ? 0 : v; for (let i = 0; i < 6; i++) v *= v; return v; };

/** Call weights for a pool of entries in a situation: exp(trust × EPA difference) × mastery, capped at `maxShare` each. */
export function weightsFor(staff: TeamStaff, pool: readonly BookEntry[], sit: string | null, cfg: CallerConfig = DEFAULT_CALLER_CONFIG): number[] {
  if (!pool.length) return [];
  const scores = pool.map((e) => scoreOf(staff, e.program.id, sit, cfg));
  const top = Math.max(...scores);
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

/** A pool's call weights in a situation (`weightsFor`, passes × the band's depth weights). */
function poolWeights(staff: TeamStaff, pool: readonly BookEntry[], sk: string, dw: Readonly<Record<string, number>>, cfg: CallerConfig): number[] {
  return weightsFor(staff, pool, sk, cfg).map((x, i) => (pool[i]!.program.kind === 'pass' ? x * dw[pool[i]!.program.pass!.depth]! : x));
}

/** What the staff expects from a pool in a situation: its plays' shrunk EPA (`scoreOf`), weighted as it would call them. */
function poolValue(staff: TeamStaff, pool: readonly BookEntry[], w: readonly number[], sk: string, cfg: CallerConfig): number {
  let sum = 0, v = 0;
  pool.forEach((e, i) => { sum += w[i]!; v += w[i]! * scoreOf(staff, e.program.id, sk, cfg); });
  return sum > 0 ? v / sum : 0;
}

/**
 * The staff's run share in a situation: the engine caller's run chance for the band plus its style's lean (the
 * prior), moved by what its film says its runs and its passes are worth there (`CallerConfig.split`). With no film,
 * or a gap inside the dead zone, it is the prior exactly.
 */
export function runPassSplit(staff: TeamStaff, sit: Situation, base: GameConfig, cfg: CallerConfig = DEFAULT_CALLER_CONFIG): number {
  const band = yardageBand(sit.distance, base), sk = situationOf(sit, base), dw = base.offenseCaller.depthWeights[band];
  const runs = staff.book.filter((e) => e.program.kind === 'run'), passes = staff.book.filter((e) => e.program.kind === 'pass');
  if (!runs.length || !passes.length) return runs.length ? 1 : 0;
  const lean = Math.max(-cfg.runLeanCap, Math.min(cfg.runLeanCap, staff.style.runLean));
  const sp = cfg.split, lo = sp.floor, hi = 1 - sp.floor;
  const prior = Math.max(lo, Math.min(hi, base.offenseCaller.runChance[band] + lean));
  const gap = poolValue(staff, runs, poolWeights(staff, runs, sk, dw, cfg), sk, cfg) - poolValue(staff, passes, poolWeights(staff, passes, sk, dw, cfg), sk, cfg);
  const past = gap > sp.deadZone ? gap - sp.deadZone : gap < -sp.deadZone ? gap + sp.deadZone : 0;
  if (past === 0) return prior;
  const odds = (prior / (1 - prior)) * expish(Math.max(-sp.maxShift, Math.min(sp.maxShift, sp.perEpa * past)));
  return Math.max(lo, Math.min(hi, odds / (1 + odds)));
}

/** The staff's call for one snap: a program from its book and the layer that runs it. */
export function callProgram(staff: TeamStaff, sit: Situation, base: GameConfig, seed: number, cfg: CallerConfig = DEFAULT_CALLER_CONFIG): { entry: BookEntry; layer: DeepPartial<LayeredConfig> } {
  const band = yardageBand(sit.distance, base), sk = situationOf(sit, base);
  const runs = staff.book.filter((e) => e.program.kind === 'run'), passes = staff.book.filter((e) => e.program.kind === 'pass');
  const pool = unit(seed, 1) < runPassSplit(staff, sit, base, cfg) ? runs : passes;
  const w = poolWeights(staff, pool, sk, base.offenseCaller.depthWeights[band], cfg);
  const entry = pool[pickIndex(w, unit(seed, 2))]!;
  return { entry, layer: compileProgram(entry.program, entry.mastery, (seed ^ 0x2545f491) >>> 0, cfg.mastery) };
}

export const callKey = (c: Pick<DefenseCall, 'coverage' | 'blitzers'>): string => `${c.coverage}+${c.blitzers}`;

/**
 * What `callCounter` works out from a staff's film and an opponent's mix that doesn't change with the snap: each call's
 * film against every play, and each call's expected EPA against the mix. Neither changes during a game, so a game keeps
 * one per defensive staff (`playGame`); without one, every call works it all out again (the same numbers).
 */
export interface CounterMemo { byCall: Map<string, Belief> | null; byKey: Map<string, { mean: number; e: number }> }
export const counterMemo = (): CounterMemo => ({ byCall: null, byKey: new Map() });

/** Each call's film against every play (`<call>|<play>`), summed in the film's order (the same sums as adding them up call by call). */
function filmByCall(defense: Readonly<Record<string, Belief>>): Map<string, Belief> {
  const out = new Map<string, Belief>();
  for (const [k, v] of Object.entries(defense)) {
    const bar = k.indexOf('|');
    if (bar < 0) continue;
    const call = k.slice(0, bar);
    const all = out.get(call);
    if (all) { all[0] += v[0]; all[1] += v[1]; } else out.set(call, [0 + v[0], 0 + v[1]]);
  }
  return out;
}

/**
 * The staff's defensive call. The prior is the engine coordinator's odds for each coverage and pressure, times the
 * staff's scheme (`Style.scheme`), never under `counterFloor` of the band; the film then leans it away from calls the
 * opponent's plays have beaten (weighted by how often the opponent calls each play) and onto the call that holds them,
 * keeping `exploreShare` on every call. So the scheme sets where a staff starts, the film moves it, and when the
 * offenses move on, so does it.
 */
export function callCounter(staff: TeamStaff, sit: Situation, base: GameConfig, withOffense: DeepPartial<LayeredConfig>, oppMix: Readonly<Record<string, number>>, seed: number, cfg: CallerConfig = DEFAULT_CALLER_CONFIG, memo: CounterMemo = counterMemo()): DefenseCall {
  const c = base.defenseCaller, band = yardageBand(sit.distance, base);
  const shown = resolveConfig(deepMerge(base, withOffense as DeepPartial<GameConfig>));
  const wr = receiversOnField(shown);
  const packageId = band === 'short' ? c.shortYardagePackage : (c.packageByReceivers[Math.min(wr, c.packageByReceivers.length - 1)] ?? c.shortYardagePackage);
  const options: { coverage: CoverageType; blitzers: number; w: number }[] = [];
  const total = COVERAGE_TYPES.reduce((a, t) => a + Math.max(0, c.coverage[band][t] ?? 0), 0);
  // The scheme (the staff's prior), then the floor: every call is on the menu.
  const scheme = staff.style.schemeMix ?? (staff.style.scheme !== undefined ? cfg.schemes[staff.style.scheme] : undefined) ?? {};
  for (const coverage of COVERAGE_TYPES) {
    const cw = Math.max((c.coverage[band][coverage] ?? 0) * (scheme[coverage] ?? 1), cfg.counterFloor * total);
    if (cw <= 0) continue;
    options.push({ coverage, blitzers: 0, w: cw * (1 - c.blitzChance[band]) });
    if (c.blitzChance[band] > 0) options.push({ coverage, blitzers: c.blitzers, w: cw * c.blitzChance[band] });
  }
  // Expected EPA allowed by each option: against this opponent's mix (each matchup shrunk toward the option's overall
  // mean), plus how the option does in this situation compared with its overall mean.
  const mixTotal = Object.values(oppMix).reduce((a, b) => a + b, 0), sk = situationOf(sit, base);
  const byCall = (memo.byCall ??= filmByCall(staff.defense));
  const exp = options.map((o) => {
    const key = callKey(o);
    let known = memo.byKey.get(key);
    if (!known) {
      const mean = shrink(byCall.get(key) ?? [0, 0], 0, cfg.defensePriorSnaps);
      let e = mean;
      if (mixTotal > 0) {
        e = 0;
        for (const [pid, f] of Object.entries(oppMix)) e += (f / mixTotal) * shrink(staff.defense[`${key}|${pid}`], mean, cfg.defensePriorSnaps);
      }
      memo.byKey.set(key, (known = { mean, e }));
    }
    const { mean, e } = known;
    return e + shrink(staff.defense[`${key}@${sk}`], mean, cfg.defensePriorSnaps) - mean;
  });
  const best = Math.min(...exp);
  options.forEach((o, i) => { const x = Math.max(0, 1 - (cfg.counterTrust * (exp[i]! - best)) / cfg.counterScale); o.w *= x * x; });
  // Nothing falls off the menu: each call keeps `exploreShare` of the weight (spread over its pressures).
  const sum = options.reduce((a, o) => a + o.w, 0), per = new Map<CoverageType, number>();
  for (const o of options) per.set(o.coverage, (per.get(o.coverage) ?? 0) + 1);
  for (const o of options) o.w = Math.max(o.w, (cfg.exploreShare * (staff.style.explore ?? 1) * sum) / per.get(o.coverage)!);
  const pick = options[pickIndex(options.map((o) => o.w), unit(seed, 3))] ?? { coverage: 'zone' as CoverageType, blitzers: 0 };
  return { packageId: packageId ?? '', coverage: pick.coverage, blitzers: pick.blitzers };
}

/**
 * Film familiarity: defenders read a play faster the more of it their staff has studied. A play nobody has seen gets
 * slow reads (late reactions, a bigger bite on its fake); one the whole league runs is read early. This is what makes a
 * new idea pay at first and fade as it spreads. Film is counted per team (league snaps / teams), so the scale doesn't
 * depend on the league's size; the standard book is known to everyone (`baseKnown`). Familiarity 0.5 is the engine's
 * own calibration (no change).
 */
export interface FamiliarityConfig {
  /** Film per team (snaps) at which familiarity is 0.5. */
  halfSnaps: number;
  /** Film per team every staff has of the standard book (`base.*`) before seeing a snap. */
  baseKnown: number;
  /** Reaction times (read, ball break, fake bite) at familiarity 0 are this much slower, at 1 this much faster. */
  reactionCut: number;
  /** Anticipation added at familiarity 1 (`defense.anticipationWeight`); none below 0.5. */
  anticipation: number;
  /** Off: no layer (the league before familiarity). */
  enabled: boolean;
}

export const DEFAULT_FAMILIARITY: FamiliarityConfig = { halfSnaps: 40, baseKnown: 40, reactionCut: 0.35, anticipation: 0.5, enabled: true };

/** How well `staff` knows program `pid` (0–1), in a league of `teams`. */
export function familiarity(staff: Pick<TeamStaff, 'beliefs'>, pid: string, teams: number, cfg: FamiliarityConfig = DEFAULT_FAMILIARITY): number {
  const x = (staff.beliefs[pid]?.[0] ?? 0) / Math.max(1, teams) + (pid.startsWith('base.') ? cfg.baseKnown : 0);
  return x / (x + cfg.halfSnaps);
}

/** The defense's engine layer for one snap against `pid`: reactions scaled by familiarity (empty when it's off). */
export function familiarityLayer(staff: Pick<TeamStaff, 'beliefs'>, pid: string, teams: number, base: GameConfig, cfg: FamiliarityConfig = DEFAULT_FAMILIARITY): DeepPartial<GameConfig> {
  return cfg.enabled ? familiarityLayerOf(familiarity(staff, pid, teams, cfg), base, cfg) : {};
}

/** The familiarity layer from the familiarity itself (`familiarity`'s 0–1): what a play log row replays from. */
export function familiarityLayerOf(f: number, base: GameConfig, cfg: FamiliarityConfig = DEFAULT_FAMILIARITY): DeepPartial<GameConfig> {
  const k = 1 + cfg.reactionCut * (1 - 2 * f), d = base.defense;
  return {
    defense: {
      reactionDelayMs: Math.round(d.reactionDelayMs * k),
      anticipationWeight: d.anticipationWeight + cfg.anticipation * Math.max(0, 2 * f - 1),
      ballBreak: { underneathReactMs: Math.round(d.ballBreak.underneathReactMs * k), deepReactMs: Math.round(d.ballBreak.deepReactMs * k) },
    },
  };
}
