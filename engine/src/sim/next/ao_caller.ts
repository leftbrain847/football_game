/**
 * Smarter offense (lane AO, `config.next.ao`): the computer's coordinator across a whole game, not one snap at a time.
 * It takes the plays it could call with the odds its usual caller gives them (`prior`), and tilts those odds by what a
 * coach on the other sideline could see: the coverages and blitzes shown on snaps already played, what its own calls
 * gained, down, distance, field, score and clock. It never sees the call for the snap it is choosing.
 *
 * Modes, first that fits: `lastPlay`, `twoMinute`, `milk`, `shot`, `script`, `normal`. Pure and seeded.
 */
import type { CoverageType } from '../../config/defense';
import { COVERAGE_TYPES } from '../../config/defense';
import type { NextAoConfig } from '../../config/next/ao';
import type { DefenseCallerConfig, PlayDef } from '../../config/plays';
import * as det from '../../math/det';
import { drawer } from '../../math/rng';

type Band = 'short' | 'medium' | 'long';
type Depth = 'short' | 'medium' | 'deep';

/** A play the offense could call. */
export interface AoPlay {
  id: string;
  /** Its row in `config.next.ao.edge` (an engine play id); a play with no row uses its kind and depth. */
  key: string;
  kind: 'run' | 'pass';
  depth?: Depth;
  /** The odds the usual caller gives it here (any scale). */
  prior: number;
}

/** A finished snap of this offense in this game: what everyone in the stadium saw. */
export interface AoSnap {
  id: string;
  key: string;
  kind: 'run' | 'pass';
  depth?: Depth;
  coverage: CoverageType;
  blitzers: number;
  down: number;
  distance: number;
  yards: number;
  /** Expected points added. */
  epa: number;
}

/** The game as the coordinator sees it before the call. */
export interface AoView {
  seed: number;
  /** The game's seed: the opening script is drawn from it. */
  gameSeed: number;
  down: number;
  distance: number;
  yardsToGoal: number;
  /** Its points minus the other team's. */
  lead: number;
  /** Null in a game without a clock. */
  clock: { half: number; game: number; secondHalf: boolean; timeouts: number } | null;
  /** The first snap after taking the ball away. */
  suddenChange: boolean;
  /** This offense's snaps this game, oldest first. */
  history: readonly AoSnap[];
}

export const AO_MODES = ['lastPlay', 'twoMinute', 'milk', 'shot', 'script', 'normal'] as const;
export type AoMode = (typeof AO_MODES)[number];

export interface AoDecision {
  index: number;
  mode: AoMode;
  weights: number[];
}

const bandOf = (distance: number, d: Pick<DefenseCallerConfig, 'shortYardageYds' | 'longYardageYds'>): Band =>
  distance <= d.shortYardageYds ? 'short' : distance >= d.longYardageYds ? 'long' : 'medium';

/** A play's edge (expected points over that play's usual) against a coverage, with or without a blitz. */
export function aoEdge(p: Pick<AoPlay, 'key' | 'kind' | 'depth'>, coverage: CoverageType, blitz: boolean, c: NextAoConfig): number {
  const row = c.edge[p.key] ?? c.edge[p.kind === 'run' ? c.edgeFallback.run : c.edgeFallback[p.depth ?? 'medium']];
  return row ? row.coverage[coverage] + (blitz ? row.blitz : 0) : 0;
}

/**
 * What the defense is likely to play here, from what it has shown: recent snaps and like distances count most, on top
 * of an ordinary coordinator's odds worth `read.priorSnaps` snaps. `confidence` 0 before a snap is seen.
 */
export function readDefense(v: Pick<AoView, 'distance' | 'history'>, c: NextAoConfig, d: DefenseCallerConfig): { coverage: Record<CoverageType, number>; blitz: number; usual: Record<CoverageType, number>; usualBlitz: number } {
  const band = bandOf(v.distance, d), usual = {} as Record<CoverageType, number>, coverage = {} as Record<CoverageType, number>;
  const total = COVERAGE_TYPES.reduce((a, t) => a + Math.max(0, d.coverage[band][t]), 0) || 1;
  const usualBlitz = d.blitzers > 0 ? d.blitzChance[band] : 0;
  for (const t of COVERAGE_TYPES) coverage[t] = (usual[t] = Math.max(0, d.coverage[band][t]) / total) * c.read.priorSnaps;
  let seen = c.read.priorSnaps, blitz = usualBlitz * c.read.priorSnaps, fade = 1;
  for (let i = v.history.length - 1; i >= 0; i--) {
    const h = v.history[i]!, w = fade * (bandOf(h.distance, d) === band ? 1 : c.read.otherBand);
    coverage[h.coverage] += w;
    if (h.blitzers > 0) blitz += w;
    seen += w;
    fade *= c.read.fade;
  }
  for (const t of COVERAGE_TYPES) coverage[t] /= seen;
  return { coverage, blitz: blitz / seen, usual, usualBlitz };
}

/** How much better a play does against what this defense shows than against an ordinary one (expected points). */
export function habitEdge(p: AoPlay, read: ReturnType<typeof readDefense>, c: NextAoConfig): number {
  let e = 0;
  for (const t of COVERAGE_TYPES) e += (read.coverage[t] - read.usual[t]) * aoEdge(p, t, false, c);
  return e + (read.blitz - read.usualBlitz) * (aoEdge(p, 'zone', true, c) - aoEdge(p, 'zone', false, c));
}

/** The snap's mode (see the file comment). */
export function aoMode(v: AoView, c: NextAoConfig): AoMode {
  const k = v.clock, M = c.twoMinute;
  // Behind or level late, or with time to score before the half: hurry. Never backed up with the half about to end.
  const chasing = !!k && k.half <= M.withinSeconds && (k.secondHalf ? v.lead <= 0 : v.yardsToGoal <= M.halfMaxYardsToGoal);
  if (k && chasing) return k.half <= M.lastPlaySeconds && v.yardsToGoal > M.lastPlayMinYds && !fieldGoalWillDo(v, c) ? 'lastPlay' : 'twoMinute';
  if (k?.secondHalf && v.lead > 0 && k.game <= c.milk.withinSeconds) return 'milk';
  const S = c.shot, inRange = v.yardsToGoal >= S.minYardsToGoal && v.yardsToGoal <= S.maxYardsToGoal;
  const last = v.history[v.history.length - 1];
  const rested = !v.history.slice(-S.restSnaps).some((h) => h.kind === 'pass' && h.depth === 'deep');
  const moment = (v.down === 2 && v.distance <= S.secondAndShortYds) || (v.down === 1 && (v.suddenChange || (!!last && last.yards >= S.afterGainYds)));
  if (inRange && rested && moment) return 'shot';
  if (v.history.length < c.script.snaps && v.down <= 2 && v.distance <= c.script.maxDistance && v.yardsToGoal > c.script.minYardsToGoal) return 'script';
  return 'normal';
}

/** Down by no more than a field goal (or at the end of the first half) and already in range. */
const fieldGoalWillDo = (v: AoView, c: NextAoConfig): boolean => v.yardsToGoal <= c.twoMinute.fieldGoalYardsToGoal && (!v.clock?.secondHalf || v.lead >= -3);

/** The kind of play a script line asks for. */
export type ScriptLine = 'insideRun' | 'outsideRun' | Depth;
const fits = (line: ScriptLine, p: AoPlay, c: NextAoConfig): boolean =>
  p.kind === 'pass' ? line === (p.depth ?? 'medium') : line === (c.script.outsideRuns.includes(p.key) ? 'outsideRun' : 'insideRun');

/** The opening script: a balanced list, in an order of its own each game. */
export function openingScript(gameSeed: number, c: NextAoConfig): ScriptLine[] {
  const rand = drawer((gameSeed ^ c.script.salt) >>> 0), lines = [...c.script.lines];
  for (let i = lines.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [lines[i], lines[j]] = [lines[j]!, lines[i]!];
  }
  return lines;
}

/** What the clock and score make of a play, in a two-minute drill or with a lead to protect. */
function clockFactor(p: AoPlay, v: AoView, mode: AoMode, c: NextAoConfig): number {
  if (mode === 'milk') {
    const M = c.milk;
    if (p.kind === 'run') return M.run;
    return v.down >= 3 && v.distance >= M.passFromDistance ? 1 : M.pass[p.depth ?? 'medium'];
  }
  const M = c.twoMinute;
  if (mode === 'lastPlay') return p.kind === 'pass' && p.depth === 'deep' ? 1 : 0;
  if (mode !== 'twoMinute') return 1;
  const k = v.clock!, goal = !k.secondHalf || v.lead >= -3 ? c.twoMinute.fieldGoalYardsToGoal : 0;
  // Yards still needed for each snap there is time for: what decides between the checkdown and the seam.
  const snaps = Math.max(1, Math.floor(k.half / M.secondsPerSnap) + k.timeouts), need = Math.max(0, v.yardsToGoal - goal) / snaps;
  if (p.kind === 'run') return v.yardsToGoal <= M.goalLineYds && k.half > M.goalLineRunSeconds ? 1 : need <= M.easyYdsPerSnap && k.timeouts > 0 ? M.runWithTimeouts : M.run;
  const far = Math.min(1, need / M.deepYdsPerSnap);
  return p.depth === 'deep' ? M.deepNear + (M.deepFar - M.deepNear) * far : p.depth === 'short' ? M.shortNear + (M.shortFar - M.shortNear) * far : 1;
}

/** Earlier calls that make this one work: play action off a run they have been stopping, a counter off the flow. */
function setupFactor(p: AoPlay, v: AoView, c: NextAoConfig): number {
  for (const s of c.setups) {
    if (!s.plays.includes(p.key)) continue;
    let n = 0;
    for (let i = v.history.length - 1; i >= 0; i--) {
      const h = v.history[i]!;
      if (s.plays.includes(h.key)) break;
      if (s.after.includes(h.key)) n++;
    }
    return n >= s.need ? s.ready : n === 0 ? s.cold : 1;
  }
  return 1;
}

/** Each play's odds here, and the mode they come from. */
export function aoWeights(v: AoView, plays: readonly AoPlay[], c: NextAoConfig, d: DefenseCallerConfig): { mode: AoMode; weights: number[] } {
  const mode = aoMode(v, c), read = readDefense(v, c, d), script = mode === 'script' ? openingScript(v.gameSeed, c)[v.history.length % c.script.lines.length]! : null;
  const last = v.history[v.history.length - 1], before = v.history[v.history.length - 2];
  const raw = plays.map((p) => {
    if (!(p.prior > 0)) return 0;
    let n = 0, sum = 0;
    for (const h of v.history) if (h.id === p.id) { n++; sum += Math.max(-c.results.capEpa, Math.min(c.results.capEpa, h.epa)); }
    const learned = c.habitPull * habitEdge(p, read, c) + (c.results.pull * sum) / (n + c.results.priorSnaps);
    const top = det.log(c.maxTilt), tilt = det.exp(Math.max(-top, Math.min(top, learned)));
    const again = last?.id === p.id ? c.repeat.last : before?.id === p.id ? c.repeat.before : 1;
    const scripted = script ? (fits(script, p, c) ? c.script.boost : 1) * (v.history.some((h) => h.id === p.id) ? c.script.used : 1) : 1;
    const shot = mode === 'shot' && p.kind === 'pass' && p.depth === 'deep' ? c.shot.boost : 1;
    return p.prior * tilt * again * scripted * shot * setupFactor(p, v, c) * clockFactor(p, v, mode, c);
  });
  const total = raw.reduce((a, b) => a + b, 0), priors = plays.reduce((a, p) => a + Math.max(0, p.prior), 0);
  if (!(total > 0)) return { mode, weights: plays.map((p) => (priors > 0 ? Math.max(0, p.prior) / priors : 1 / plays.length)) };
  // A share of the usual odds always stays in, so no read of it is ever certain. Not when the clock decides.
  const mix = mode === 'lastPlay' || mode === 'twoMinute' ? 0 : c.surprise;
  return { mode, weights: raw.map((w, i) => ((1 - mix) * w) / total + (mix * Math.max(0, plays[i]!.prior)) / priors) };
}

/** The call: one of `plays`, drawn by its odds from the snap's seed. */
export function aoCall(v: AoView, plays: readonly AoPlay[], c: NextAoConfig, d: DefenseCallerConfig): AoDecision {
  if (!plays.length) throw new Error('The playbook is empty');
  const { mode, weights } = aoWeights(v, plays, c, d);
  let u = drawer((v.seed ^ c.salt) >>> 0)(), index = -1;
  for (let i = 0; i < weights.length; i++) {
    if (!(weights[i]! > 0)) continue;
    index = i;
    u -= weights[i]!;
    if (u < 0) break;
  }
  return { index: Math.max(0, index), mode, weights };
}

/** The engine's own book as plays to choose from, at the odds `callOffense` gives them. */
export function aoBook(entries: readonly PlayDef[], distance: number, o: { runChance: Record<Band, number>; depthWeights: Record<Band, Record<Depth, number>> }, d: DefenseCallerConfig): AoPlay[] {
  const band = bandOf(distance, d), dw = o.depthWeights[band], w = (p: PlayDef): number => (p.type === 'pass' ? dw[p.depth ?? 'medium'] : 1);
  const sum = (t: PlayDef['type']): number => entries.reduce((a, p) => a + (p.type === t ? w(p) : 0), 0), runs = sum('run'), passes = sum('pass');
  const run = passes > 0 ? o.runChance[band] : 1, pass = runs > 0 ? 1 - o.runChance[band] : 1;
  return entries.map((p) => p.type === 'run'
    ? { id: p.id, key: p.id, kind: 'run' as const, prior: (run * w(p)) / (runs || 1) }
    : { id: p.id, key: p.id, kind: 'pass' as const, depth: p.depth ?? 'medium', prior: (pass * w(p)) / (passes || 1) });
}
