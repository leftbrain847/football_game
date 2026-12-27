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
import type { DefenseCallerConfig, PlayDef, ReceiverSlot } from '../../config/plays';
import type { ResolvedConfig } from '../../config/game';
import type { RatingKey } from '../../config/ratings';
import * as det from '../../math/det';
import { drawer } from '../../math/rng';
import { assignCoverage } from '../../policies/coverageDefense';
import { observedAt } from '../observe';
import { slotsOf } from '../playbook';
import { ratingDelta } from '../ratings';
import type { PlayState } from '../state';

type Band = 'short' | 'medium' | 'long';
type Depth = 'short' | 'medium' | 'deep';

/** A play the offense could call. */
export interface AoPlay {
  id: string;
  /** Its row in `config.next.ao.edge` (an engine play id); a play with no row uses its kind and depth. */
  key: string;
  kind: 'run' | 'pass';
  depth?: Depth;
  /** A pass's reads, first to last. */
  reads?: readonly ReceiverSlot[];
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
  /** Who it was thrown to (`AoMan.id`). */
  target?: string;
}

/** A receiver on the field for the next snap. */
export interface AoMan {
  slot: ReceiverSlot;
  /** The same man from snap to snap: his player id, or his spot in a game without rosters. */
  id: string;
  /** How good he is, and how weak the man he would draw: 1 is as far from an ordinary player as the table was measured, −1 as far the other way. */
  star: number;
  weak: number;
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
  /** It kicks field goals (on its last down). Without, only a touchdown will do. */
  kicks: boolean;
  /** Its snaps so far on this drive. */
  drivePlays: number;
  /** The snap is being called afresh (`aoSeedAgain`): off the script, whose line the first call may have given away. */
  again?: boolean;
  /** The first snap after taking the ball away. */
  suddenChange: boolean;
  /** The defense lined up as this at the line (`aoLook`): read as what it is about to play, whatever it has shown before. */
  look?: CoverageType;
  /** Its receivers for this snap, when the host knows them. */
  men?: readonly AoMan[];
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

/** What a play is worth (expected points, by the measured table) against a coverage, with or without a blitz. */
export function aoEdge(p: Pick<AoPlay, 'key' | 'kind' | 'depth'>, coverage: CoverageType, blitz: boolean, c: NextAoConfig): number {
  const row = c.edge[p.key] ?? c.edge[p.kind === 'run' ? c.edgeFallback.run : c.edgeFallback[p.depth ?? 'medium']];
  return row ? c.ownShare * row.own + row.coverage[coverage] + (blitz ? row.blitz : 0) : 0;
}

/**
 * What the defense is likely to play here, from what it has shown: recent snaps and like distances count most, on top
 * of an ordinary coordinator's odds worth `read.priorSnaps` snaps. `sure`: 0 before a snap is seen, toward 1.
 */
export function readDefense(v: Pick<AoView, 'distance' | 'history' | 'look'>, c: NextAoConfig, d: DefenseCallerConfig): { coverage: Record<CoverageType, number>; blitz: number; sure: number } {
  const band = bandOf(v.distance, d), coverage = {} as Record<CoverageType, number>;
  if (v.look) {
    for (const t of COVERAGE_TYPES) coverage[t] = t === v.look ? 1 : 0;
    return { coverage, blitz: 0, sure: 1 };
  }
  const total = COVERAGE_TYPES.reduce((a, t) => a + Math.max(0, d.coverage[band][t]), 0) || 1;
  const usualBlitz = d.blitzers > 0 ? d.blitzChance[band] : 0;
  for (const t of COVERAGE_TYPES) coverage[t] = (Math.max(0, d.coverage[band][t]) / total) * c.read.priorSnaps;
  let seen = c.read.priorSnaps, blitz = usualBlitz * c.read.priorSnaps, fade = 1;
  for (let i = v.history.length - 1; i >= 0; i--) {
    const h = v.history[i]!, w = fade * (bandOf(h.distance, d) === band ? 1 : c.read.otherBand);
    coverage[h.coverage] += w;
    if (h.blitzers > 0) blitz += w;
    seen += w;
    fade *= c.read.fade;
  }
  for (const t of COVERAGE_TYPES) coverage[t] /= seen;
  return { coverage, blitz: blitz / seen, sure: 1 - c.read.priorSnaps / seen };
}

/** What each play is worth against what this defense shows, over the book's average here; nothing before it has shown any. */
export function habitEdges(plays: readonly AoPlay[], read: ReturnType<typeof readDefense>, c: NextAoConfig): number[] {
  const worth = plays.map((p) => COVERAGE_TYPES.reduce((e, t) => e + read.coverage[t] * ((1 - read.blitz) * aoEdge(p, t, false, c) + read.blitz * aoEdge(p, t, true, c)), 0));
  let sum = 0, odds = 0;
  plays.forEach((p, i) => { const w = Math.max(0, p.prior); sum += w * worth[i]!; odds += w; });
  return worth.map((x) => read.sure * (x - (odds > 0 ? sum / odds : 0)));
}

/**
 * The receivers and who each would draw, read off the two lineups as they stand: every rating a coach has on his
 * board. Always as if in man coverage with nobody blitzing and no jobs handed out, whatever the snap's config says. Only
 * where the men stand still counts (the package on the field), so hand it a snap lined up before the person's
 * call, except at the line, where a coach can see who is on the field.
 */
export function aoMen(state: PlayState, config: ResolvedConfig, idOf: (spot: string) => string, c: NextAoConfig): AoMan[] {
  const plain: ResolvedConfig = { ...config, defense: { ...config.defense, duties: {}, rush: { ...config.defense.rush, blitzers: 0 } } };
  const slots = slotsOf(state), man = assignCoverage(state, observedAt(state, 0), plain, 'man'), at = (id: string) => state.disks.find((x) => x.id === id);
  const level = (id: string, keys: readonly RatingKey[]): number => { const d = at(id); return d && keys.length ? keys.reduce((a, k) => a + ratingDelta(d, k, config.ratings), 0) / keys.length : 0; };
  const unit = (x: number): number => Math.max(-1, Math.min(1, x)) + 0;
  return Object.keys(slots).sort().map((spot) => {
    const over = Object.keys(man).sort().find((id) => { const a = man[id]!; return a.type === 'man' && a.targetId === spot; });
    return { slot: slots[spot]!, id: idOf(spot), star: unit(level(spot, c.matchup.receiver) / c.matchup.starAt), weak: over ? unit(-level(over, c.matchup.defender) / c.matchup.weakAt) : 0 };
  });
}

/** What each pass gains from who is on the field (the measured table), and from today's throws to the men it goes to. A run: nothing. */
export function matchupEdges(plays: readonly AoPlay[], v: Pick<AoView, 'men' | 'history'>, c: NextAoConfig): number[] {
  const M = c.matchup, all = v.men ?? [], men = all.map((m) => {
    let n = 0, sum = 0;
    for (const h of v.history) if (h.target === m.id) { n++; sum += Math.max(-M.capEpa, Math.min(M.capEpa, h.epa)); }
    // Two men in one slot (two slot receivers) split it.
    return { ...m, today: (M.results * sum) / (n + M.priorThrows), part: 1 / all.filter((x) => x.slot === m.slot).length };
  });
  return plays.map((p) => {
    if (p.kind === 'run') return 0;
    const row = c.man[p.key] ?? c.man['any'], share = c.share[p.key];
    return men.reduce((a, m) => a + m.part * ((row ? m.weak * row.weak[m.slot] + m.star * row.star[m.slot] : 0) + m.today * (share ? share[m.slot] ?? 0 : c.readShare[p.reads?.indexOf(m.slot) ?? -1] ?? 0)), 0);
  });
}

/** The snap's mode (see the file comment). */
export function aoMode(v: AoView, c: NextAoConfig): AoMode {
  const k = v.clock, M = c.twoMinute;
  // Behind or level late, or with time to score before the half: hurry. Never backed up with the half about to end.
  const chasing = !!k && k.half <= M.withinSeconds && (k.secondHalf ? v.lead <= 0 : v.yardsToGoal <= M.halfMaxYardsToGoal);
  if (k && chasing) return k.half <= M.lastPlaySeconds && v.yardsToGoal > M.lastPlayMinYds ? 'lastPlay' : 'twoMinute';
  if (k?.secondHalf && v.lead > 0 && k.game <= c.milk.withinSeconds) return 'milk';
  const S = c.shot, inRange = v.yardsToGoal >= S.minYardsToGoal && v.yardsToGoal <= S.maxYardsToGoal;
  const last = v.history[v.history.length - 1];
  const rested = !v.history.slice(-S.restSnaps).some((h) => h.kind === 'pass' && h.depth === 'deep');
  const moment = (v.down === 2 && v.distance <= S.secondAndShortYds) || (v.down === 1 && (v.suddenChange || (v.drivePlays > 0 && !!last && last.yards >= S.afterGainYds)));
  if (inRange && rested && moment) return 'shot';
  if (!v.again && v.history.length < c.script.snaps && v.down <= 2 && v.distance <= c.script.maxDistance && v.yardsToGoal > c.script.minYardsToGoal) return 'script';
  return 'normal';
}

/**
 * Time for a kick and nothing else: a field goal now, on any down, when it is likely enough (`chance`) and three points help: before halftime always, late only level or down three or fewer.
 */
export function aoKickNow(v: Pick<AoView, 'yardsToGoal' | 'lead' | 'clock'>, chance: number, c: NextAoConfig): boolean {
  const k = v.clock, E = c.endOfHalf;
  if (!k || k.half <= 0 || k.half > (v.yardsToGoal <= E.goalYds ? E.goalSeconds : E.kickWithinSeconds) || chance < E.minChance) return false;
  return !k.secondHalf || (v.lead <= 0 && v.lead >= -3);
}

/** Behind with the game about to end, a punt gives it away. */
export const aoNoPunt = (v: Pick<AoView, 'lead' | 'clock'>, c: NextAoConfig): boolean => !!v.clock?.secondHalf && v.lead < 0 && v.clock.game <= c.endOfHalf.noPuntSeconds;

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

/**
 * What the clock and score make of a play, in a two-minute drill or with a lead to protect: what its odds are times.
 * 1 in any other mode. Exported for hosts that keep their own caller and want only the clock's part (a league staff).
 */
export function aoClockFactor(p: Pick<AoPlay, 'kind' | 'depth'>, v: Pick<AoView, 'down' | 'distance' | 'yardsToGoal' | 'lead' | 'clock' | 'kicks'>, mode: AoMode, c: NextAoConfig): number {
  if (mode === 'milk') {
    const M = c.milk;
    // Third down and a pass's worth to go: the usual odds. A lead isn't kept by giving the ball back.
    if (v.down >= 3 && v.distance >= M.passFromDistance) return 1;
    return p.kind === 'run' ? M.run : M.pass[p.depth ?? 'medium'];
  }
  const M = c.twoMinute;
  if (mode === 'lastPlay') return p.kind === 'pass' && p.depth === 'deep' ? 1 : 0;
  if (mode !== 'twoMinute') return 1;
  const k = v.clock!, goal = v.kicks && (!k.secondHalf || v.lead >= -3) ? M.fieldGoalYardsToGoal : 0;
  // Yards still needed for each snap there is time for (a timeout saves the wait, never the play itself): what decides
  // between the checkdown and the seam.
  const snaps = Math.max(1, Math.floor(Math.min(k.half / M.playSeconds, (k.half + k.timeouts * (M.secondsPerSnap - M.playSeconds)) / M.secondsPerSnap))), need = Math.max(0, v.yardsToGoal - goal) / snaps;
  if (p.kind === 'run') return k.half <= M.runSeconds ? M.runLate : v.yardsToGoal <= M.goalLineYds ? 1 : need <= M.easyYdsPerSnap && k.timeouts > 0 ? M.runWithTimeouts : M.run;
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

/** What the defense shows at the line, from where its men stand and nothing else: a loaded box, or null. */
export function aoLook(state: Pick<PlayState, 'disks' | 'spotX' | 'losY' | 'situation'>, c: NextAoConfig): CoverageType | null {
  const K = c.check, men = state.disks.filter((x) => x.side === 'defense').map((x) => ({ wide: Math.abs(x.pos.x - state.spotX), deep: x.pos.y - state.losY }));
  const box = men.filter((m) => m.wide <= K.boxWideYds && m.deep <= K.boxDeepYds).length, back = men.filter((m) => m.deep >= K.deepYds).length;
  return state.situation.yardsToGoal > K.minYardsToGoal && box >= K.boxMen && back <= K.deepMen ? K.looksLike : null;
}

/** Whether it checks out of `play` at this look: a run into a loaded box, as often as `check.chance` (seeded), unless it is running the clock out. */
export const aoChecks = (play: Pick<AoPlay, 'kind'>, look: CoverageType | null, mode: AoMode, seed: number, c: NextAoConfig): boolean =>
  look !== null && play.kind === 'run' && mode !== 'milk' && drawer((seed ^ c.check.salt) >>> 0)() < c.check.chance;

/** How hard the linebackers bite on play action, times the usual: what the runs since the last fake have earned. */
export function aoBite(history: readonly AoSnap[], c: NextAoConfig): number {
  const B = c.bite;
  let runs = 0;
  for (let i = history.length - 1; i >= 0; i--) {
    const h = history[i]!;
    if (h.key === c.playAction) break;
    if (h.kind === 'run') runs += h.yards >= B.goodYds ? B.good : h.yards <= B.stuffedYds ? B.stuffed : 1;
  }
  return Math.min(B.most, B.cold + B.perRun * runs);
}

/**
 * The snap's seed once the offense has seen a loaded box on it `again` times and been lined up again (the defense was
 * changed): it calls afresh, so what it did at the last look says nothing about what comes now.
 */
export const aoSeedAgain = (seed: number, again: number): number => (seed ^ Math.imul(again, 0x9e3779b1)) >>> 0;

/** Each play's odds here, and the mode they come from. */
export function aoWeights(v: AoView, plays: readonly AoPlay[], c: NextAoConfig, d: DefenseCallerConfig): { mode: AoMode; weights: number[] } {
  const mode = aoMode(v, c), habits = habitEdges(plays, readDefense(v, c, d), c), men = matchupEdges(plays, v, c), script = mode === 'script' ? openingScript(v.gameSeed, c)[v.history.length % c.script.lines.length]! : null;
  const last = v.history[v.history.length - 1], before = v.history[v.history.length - 2];
  const raw = plays.map((p, i) => {
    if (!(p.prior > 0)) return 0;
    let n = 0, sum = 0;
    for (const h of v.history) if (h.id === p.id) { n++; sum += Math.max(-c.results.capEpa, Math.min(c.results.capEpa, h.epa)); }
    const learned = c.habitPull * habits[i]! + c.matchup.pull * men[i]! + (c.results.pull * sum) / (n + c.results.priorSnaps);
    const top = det.log(c.maxTilt), tilt = det.exp(Math.max(-top, Math.min(top, learned)));
    const again = last?.id === p.id ? c.repeat.last : before?.id === p.id ? c.repeat.before : 1;
    const scripted = script ? (fits(script, p, c) ? c.script.boost : 1) * (v.history.some((h) => h.id === p.id) ? c.script.used : 1) : 1;
    const shot = mode === 'shot' && p.kind === 'pass' && p.depth === 'deep' ? c.shot.boost : 1;
    return p.prior * tilt * again * scripted * shot * setupFactor(p, v, c) * aoClockFactor(p, v, mode, c);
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
  let u = drawer((v.seed ^ (v.look ? c.check.pickSalt : c.salt)) >>> 0)(), index = -1;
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
    : { id: p.id, key: p.id, kind: 'pass' as const, depth: p.depth ?? 'medium', ...(p.reads ? { reads: p.reads } : {}), prior: (pass * w(p)) / (passes || 1) });
}
