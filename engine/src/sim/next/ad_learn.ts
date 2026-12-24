/**
 * The defense learns what you call (lane AD, docs/decisions/next_ad.md; numbers in config/next/ad_learn.ts).
 *
 * After each of your snaps it writes down what a coach could see (`adSnapOf`): the down and distance, run or pass, the
 * concept, how deep the ball went, which side of your formation it went to, and whether it worked. Before the next snap
 * it reads that film (`adRead`): how far your calls in spots like this one sit from what anyone would call there. The
 * further, and the more snaps it has, the more often it swaps its coordinator's call for one that holds what you lean
 * on (`adCall`), and the harder it keys on it (`adLayer`). Every key is a trade: a defense sitting on the run bites on
 * the fake, one squatting on your short stuff leaves the window behind it, one shading your side is light on the other.
 *
 * It is never told the play you have called for this snap: nothing here takes it. Pure and seeded: same film, same
 * snap, same answer, however often you change your play at the line.
 */
import type { CoverageType } from '../../config/defense';
import { COVERAGE_TYPES } from '../../config/defense';
import type { GameConfig, LayeredConfig, ResolvedConfig } from '../../config/game';
import { AD_KINDS, type AdKind, type AdLearnConfig } from '../../config/next/ad_learn';
import type { DefenseCall } from '../../config/plays';
import * as det from '../../math/det';
import type { DeepPartial } from '../../math/merge';
import { pickWeighted } from '../../math/pickWeighted';
import { drawer } from '../../math/rng';
import { yardageBand } from '../../series/callers';
import type { PlaySetup } from '../createPlay';
import { presnapSpots } from '../createPlay';
import { strongSideOf } from '../playbook';
import type { PlayState, SimEvent, Situation } from '../state';

/** One of your snaps as the other sideline saw it. Plain JSON. */
export interface AdSnap {
  band: 'short' | 'medium' | 'long';
  kind: AdKind;
  /** The play's id: a coach knows a concept when he has seen it. */
  concept: string;
  /** Where the ball went against your formation: 1 the strong side (the tight end's), −1 the weak side, 0 the middle or nowhere. */
  side: -1 | 0 | 1;
  yards: number;
}

/** What the film says about this spot. */
export interface AdRead {
  /** Snaps of film, weighted by how recent they are and how like this spot. */
  snaps: number;
  /** The share of each kind it expects now, and what anyone would call here. */
  share: Record<AdKind, number>;
  usual: Record<AdKind, number>;
  /** How sure it is, 0–1: enough film, and calls far enough from the usual. */
  sure: number;
  /** The kind you lean on most against the usual (null: nothing to key on), and by how much, 0–1. */
  key: AdKind | null;
  keyBy: number;
  /** The side you lean to, −1 (all weak) to 1 (all strong), already shrunk by how little film there is. */
  side: number;
  /** A concept you keep coming back to (null: none). */
  pet: string | null;
}

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));

/** What a finished snap of yours looked like from the other sideline (null: no play ran). `events`: the whole snap's. */
export function adSnapOf(end: PlayState, events: readonly SimEvent[], setup: Pick<PlaySetup, 'distance'>, playId: string, config: ResolvedConfig): AdSnap | null {
  const L = config.next.ad.learn, res = end.result;
  if (!res || res.reason === 'throwaway') return null;
  const thrown = events.find((e) => e.type === 'throw');
  const run = end.call.type === 'run';
  // Depth: where the ball was thrown, else (a sack, a scramble) what the concept is on film as.
  const drawn = config.plays.entries.find((p) => p.id === playId);
  const air = thrown?.type === 'throw' ? thrown.target.y - end.losY : null;
  const depth: AdKind = air !== null ? (air < L.shortAirYds ? 'short' : air < L.deepAirYds ? 'medium' : 'deep') : drawn?.type === 'pass' && drawn.depth ? drawn.depth : 'medium';
  const home = { disks: end.disks.map((d) => ({ ...d, pos: d.home })), spotX: end.spotX, ...(end.mirror ? { mirror: true as const } : {}) };
  const strong = strongSideOf(home);
  const at = thrown?.type === 'throw' ? thrown.target.x : run && end.ball.status === 'dead' ? end.ball.pos.x : undefined;
  const off = at === undefined ? 0 : (at - end.spotX) * strong, wide = run ? L.sideYds.run : L.sideYds.pass;
  return {
    band: yardageBand(setup.distance, config),
    kind: end.call.type === 'run' ? 'run' : end.call.fake ? 'fake' : depth,
    concept: playId,
    side: off > wide ? 1 : off < -wide ? -1 : 0,
    yards: Math.round(res.yards * 10) / 10,
  };
}

/** The game's own coordinators and standard book. Never a snap's config: a designed play's layer replaces the book with itself, which would tell the defense the call. */
export type AdBook = Pick<GameConfig, 'defenseCaller' | 'offenseCaller' | 'plays'>;

/** What anyone calls in this spot: the engine's own coordinator's odds over the standard book. */
function usualShares(band: AdSnap['band'], config: Pick<GameConfig, 'offenseCaller' | 'plays'>): Record<AdKind, number> {
  const o = config.offenseCaller, w = o.depthWeights[band], out: Record<AdKind, number> = { run: clamp01(o.runChance[band]), short: 0, medium: 0, deep: 0, fake: 0 };
  let total = 0;
  for (const p of config.plays.entries) if (p.type === 'pass') total += w[p.depth ?? 'medium'];
  if (total > 0) for (const p of config.plays.entries) if (p.type === 'pass') out[p.fake ? 'fake' : (p.depth ?? 'medium')] += ((1 - out.run) * w[p.depth ?? 'medium']) / total;
  return out;
}

/** Read the film for this spot. */
export function adRead(film: readonly AdSnap[], situation: Pick<Situation, 'distance'>, base: AdBook, L: AdLearnConfig): AdRead {
  const band = yardageBand(situation.distance, base);
  const usual = usualShares(band, base);
  const sum: Record<AdKind, number> = { run: 0, short: 0, medium: 0, deep: 0, fake: 0 };
  const seen = film.slice(-L.window);
  let snaps = 0, side = 0, sided = 0;
  const pets = new Map<string, number>();
  seen.forEach((s, i) => {
    const age = seen.length - 1 - i, w = det.pow(0.5, age / L.halfLifeSnaps) * (s.band === band ? 1 : L.otherBand);
    snaps += w;
    sum[s.kind] += w;
    if (s.side !== 0) { side += w * s.side; sided += w; }
    if (age < L.pet.window) pets.set(s.concept, (pets.get(s.concept) ?? 0) + 1);
  });
  const share = {} as Record<AdKind, number>;
  let far = 0, key: AdKind | null = null, most = 0;
  for (const k of AD_KINDS) {
    share[k] = (sum[k] + usual[k] * L.priorSnaps) / (snaps + L.priorSnaps);
    const d = share[k] - usual[k];
    if (d > 0) far += d;
    if (d > most) { most = d; key = k; }
  }
  // The shares are already held toward the usual by `priorSnaps`, so thin film can't look far from it.
  let keyBy = clamp01(most / L.fullLean);
  // A play you keep coming back to: its kind is the one to sit on.
  let pet: string | null = null, petN = L.pet.times - 1;
  for (const [id, n] of pets) if (n > petN) { pet = id; petN = n; }
  if (pet !== null) {
    key = seen.filter((s) => s.concept === pet).at(-1)!.kind;
    keyBy = clamp01(Math.max(0, share[key] - usual[key]) / L.fullLean + L.pet.extra);
  }
  return { snaps, share, usual, sure: clamp01(far / L.fullLean), key: keyBy > 0 ? key : null, keyBy, side: sided > 0 ? side / (sided + L.sidePriorSnaps) : 0, pet };
}

/**
 * The defense's call once it has read you: its coordinator's (or staff's) own `call`, or, up to `maxSwap` of the time as
 * it gets surer, one drawn from the coordinator's odds tilted toward what has held your calls (`holds`: EPA allowed by
 * each call against each kind of play). No film, no lean: `call` untouched. The package stays the coordinator's.
 */
export function adCall(film: readonly AdSnap[], situation: Pick<Situation, 'distance'>, base: AdBook, L: AdLearnConfig, call: DefenseCall, seed: number): { call: DefenseCall; read: AdRead } {
  const read = adRead(film, situation, base, L), rand = drawer((seed ^ L.salt) >>> 0);
  if (rand() >= read.sure * L.maxSwap) return { call, read };
  const c = base.defenseCaller, band = yardageBand(situation.distance, base), odds = c.coverage[band];
  const total = COVERAGE_TYPES.reduce((n, t) => n + Math.max(0, odds[t]), 0);
  const menu: { coverage: CoverageType; blitzers: number; w: number }[] = [];
  for (const coverage of COVERAGE_TYPES) {
    for (const blitzers of c.blitzers > 0 ? [0, c.blitzers] : [0]) {
      const held = L.holds[coverage][blitzers > 0 ? 1 : 0];
      let gain = 0;
      AD_KINDS.forEach((k, i) => { gain -= (read.share[k] - read.usual[k]) * (held[i] ?? 0); });
      const prior = Math.max(odds[coverage], L.menuFloor * total) * (c.blitzers > 0 ? (blitzers > 0 ? c.blitzChance[band] : 1 - c.blitzChance[band]) : 1);
      menu.push({ coverage, blitzers, w: prior * det.exp(L.perEpa * gain) });
    }
  }
  const pick = pickWeighted(menu, (m) => m.w, rand());
  return { call: pick ? { packageId: call.packageId, coverage: pick.coverage, blitzers: pick.blitzers } : call, read };
}

/**
 * How the defense plays its call once it has read you, as a layer on the snap's config (`config`: everything else on the
 * snap, so a difficulty's numbers are scaled, not replaced). Null: nothing to key on.
 */
export function adLayer(read: AdRead, config: ResolvedConfig, setup: PlaySetup): DeepPartial<LayeredConfig> | null {
  const L: AdLearnConfig = config.next.ad.learn, K = L.keys, D = config.defense, n = (v: number) => Math.round(v * 1000) / 1000;
  const defense: DeepPartial<LayeredConfig['defense']> = {}, out: DeepPartial<LayeredConfig> = {};
  const by = read.keyBy;
  if (read.key === 'run') {
    // Sitting on the run: the backers are gone at the snap, and they go for the fake too.
    out.run = { lbReadMs: n(config.run.lbReadMs * (1 - K.run.readFaster * by)) };
    out.plays = { biteMs: n(config.plays.biteMs * (1 + K.run.biteLonger * by)) };
  } else if (read.key !== null) {
    // Sitting on the pass: the backers are slow to a run.
    out.run = { lbReadMs: n(config.run.lbReadMs * (1 + K.pass.readSlower * by)) };
    if (read.key === 'fake') out.plays = { biteMs: n(config.plays.biteMs * (1 - K.fake.biteShorter * by)) };
    if (read.key === 'short') {
      // Squatting: they drive on the quick throw, and what runs behind them is open.
      defense.ballBreak = { underneathReactMs: n(D.ballBreak.underneathReactMs * (1 - K.short.reactFaster * by)), underneathRangeYds: n(D.ballBreak.underneathRangeYds + K.short.rangeYds * by) };
      defense.zone = { underneathDepthYds: n(D.zone.underneathDepthYds - K.short.shallowerYds * by), carryYds: n(D.zone.carryYds - K.short.carryLessYds * by) };
    } else if (read.key === 'medium') {
      // Walling the digs and crossers: deeper drops, the flats and drags are free.
      defense.zone = { underneathDepthYds: n(D.zone.underneathDepthYds + K.medium.deeperYds * by) };
      defense.ballBreak = { underneathRangeYds: n(D.ballBreak.underneathRangeYds + K.medium.rangeYds * by) };
    } else if (read.key === 'deep') {
      // Bailing: nothing over the top, more room underneath.
      defense.zone = { deepDepthYds: n(D.zone.deepDepthYds + K.deep.deeperYds * by), deepCushionYds: n(D.zone.deepCushionYds + K.deep.cushionYds * by) };
      defense.man = { cushionYds: n(D.man.cushionYds + K.deep.manCushionYds * by) };
    }
  }
  const { spotX, spots } = presnapSpots(config, setup);
  const strong = strongSideOf({ disks: spots as unknown as PlayState['disks'], spotX, ...(config.formation.mirror ? { mirror: true as const } : {}) });
  const lean = Math.abs(read.side) < L.sideFrom ? 0 : Math.max(-1, Math.min(1, read.side / L.sideFull));
  if (lean !== 0) defense.shade = { yds: n(D.shade.yds + lean * strong * K.shadeYds) };
  if (Object.keys(defense).length) out.defense = defense;
  return Object.keys(out).length ? out : null;
}
