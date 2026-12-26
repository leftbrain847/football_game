/**
 * Reading the game in front of you (docs/decisions/in_game_reads.md): what each unit of a league game makes of what the
 * other has shown in THIS game, with the engine's own Smarter defense and Smarter offense (`next.ad`, `next.ao`;
 * engine/src/sim/next/ad_*.ts, ao_caller.ts). The film is counted calls and what came of them, kept by the game run
 * (`InGameFilm`, src/league/match.ts); nothing here is handed the call for the snap being chosen.
 *
 * Neither is a second chooser. A staff's weights come from the one adaptive chooser (./choose.ts) as always; the read
 * tilts those weights and the staff's own draw picks from them, so with no film, or with the switch off, the call is the
 * one it would have made. Pure: same film and snap, same answer, which is why a peek and its step agree.
 */
import {
  adLayer, adLook, adMen, adRead, adSaves, aoBite, aoMen, aoWeights, createPlay, secondsLeftInGame, secondsLeftInHalf,
  type AdBook, type AdRead, type AdSnap, type AoMan, type AoPlay, type AoSnap, type AoView, type CoverageType, type DeepPartial, type GameClock,
  type GameConfig, type LayeredConfig, type PlaySetup, type ResolvedConfig, type SeriesState,
} from '../../../engine/src';
import type { AdLearnConfig } from '../../../engine/src/config/next/ad_learn';
import type { NextAoConfig } from '../../../engine/src/config/next/ao';
import { expish } from './choose';
import type { PlayProgram } from './program';
import { playWeights, type CallLean, type Situation, type TeamStaff } from './staff';

/** A game's film so far, by the team with the ball (home, away): what its offense has shown, and what it has been shown. */
export interface InGameFilm {
  /** Each offense's snaps as the other sideline saw them (the defense's read: Smarter defense). */
  ad: [AdSnap[], AdSnap[]];
  /** Each offense's snaps with the call it met and what it gained (the offense's read: Smarter offense). */
  ao: [AoSnap[], AoSnap[]];
}
export const emptyFilm = (): InGameFilm => ({ ad: [[], []], ao: [[], []] });

/**
 * What the reads did in a game (`GameView.reads`), by team (home, away). Offense: calls made with the read on, and
 * those it changed (the staff's own draw landed on another play). Defense: the same for its calls, then snaps played
 * with a key or a shade, with a man sent with the favourite, and behind a disguise.
 */
export interface ReadCounts { offense: [calls: number, changed: number]; defense: [calls: number, changed: number, keyed: number, men: number, looks: number] }
export const emptyReads = (): [ReadCounts, ReadCounts] => [{ offense: [0, 0], defense: [0, 0, 0, 0, 0] }, { offense: [0, 0], defense: [0, 0, 0, 0, 0] }];

// --- the defense reads the offense ------------------------------------------------------------------------------------

/**
 * The defense's read of this offense in this spot, and the tilt it puts on its staff's weights: `sure × maxSwap` of the
 * decision is re-weighted by e^(`perEpa` × the EPA each call saves against what is coming), the rest stays the staff's.
 * The engine's swap (`adCall`) is that same share and that same weight over its coordinator's odds; here the odds are
 * the staff's (its scheme and its season's film). No film: `sure` is 0 and the weights come back as they were.
 */
export function adLean(film: readonly AdSnap[], sit: Pick<Situation, 'distance'>, base: AdBook, L: AdLearnConfig): { read: AdRead; lean: CallLean } {
  const read = adRead(film, sit, base, L), m = Math.max(0, Math.min(1, read.sure * L.maxSwap));
  const lean: CallLean = (options, w) => {
    if (!(m > 0)) return [...w];
    const tilted = options.map((o, i) => Math.max(0, w[i]!) * expish(L.perEpa * adSaves(read, o.coverage, o.blitzers > 0, L)));
    const total = w.reduce((a, b) => a + Math.max(0, b), 0), sum = tilted.reduce((a, b) => a + b, 0);
    return w.map((x, i) => (sum > 0 ? (1 - m) * Math.max(0, x) + (m * total * tilted[i]!) / sum : x));
  };
  return { read, lean };
}

export interface InGameConfig {
  /**
   * The league's own switch over the whole read, on top of the two features' (`next.ad.enabled`, `next.ao.enabled`).
   * Off (as shipped): a league game keeps no film, leans on nothing and adds no layer: the league before, bit for bit.
   * Turning it on changes game results, so it is a golden re-pin and its own PR (docs/decisions/goldens.md).
   */
  enabled: boolean;
  /**
   * A league defense leans on its key, and shades to a side, in this many even steps from nothing to all the way (0: the
   * engine's own, any amount). A lean under half a step is no lean. The same few layers then come up again and again, so a
   * game's play log keeps one copy of each instead of one a snap (measured in docs/decisions/in_game_reads.md).
   */
  leanSteps: number;
}
export const DEFAULT_INGAME_CONFIG: InGameConfig = { enabled: false, leanSteps: 10 };

/** A read with its key and its side in whole steps (`InGameConfig.leanSteps`); the call's tilt reads the film as it is. */
export function steppedRead(read: AdRead, cfg: Pick<InGameConfig, 'leanSteps'> = DEFAULT_INGAME_CONFIG): AdRead {
  if (!(cfg.leanSteps > 0)) return read;
  const q = (v: number): number => Math.round(v * cfg.leanSteps) / cfg.leanSteps + 0, keyBy = q(read.keyBy);
  return { ...read, keyBy, key: keyBy > 0 ? read.key : null, side: q(read.side) };
}

/** How a read defense plays its call: the layers, in order, and what they are. */
export interface AdPlayed { layers: DeepPartial<LayeredConfig>[]; keyed: boolean; man: boolean; look: string | null }

/**
 * How the defense plays the call it made, as the game screen's `AdMemory.lineUp` does (src/game/next/ad_plan.ts): it keys
 * on what it has read (`adLayer`), then sends a man with the receiver the offense keeps throwing to (`adMen`), else shows
 * one thing and plays another (`adLook`). `lined`: the snap's config with these layers after every other; `setup`: the
 * snap with its men on it. Each is built on the snap as the ones before it left it.
 */
export function adPlayed(film: readonly AdSnap[], read: AdRead, lined: (more: readonly DeepPartial<LayeredConfig>[]) => ResolvedConfig, setup: PlaySetup, cfg: Pick<InGameConfig, 'leanSteps'> = DEFAULT_INGAME_CONFIG): AdPlayed {
  const first = lined([]), key = adLayer(steppedRead(read, cfg), first, setup), layers = key ? [key] : [], keyed = key ? lined(layers) : first;
  const men = adMen(film, keyed, setup);
  if (men) return { layers: [...layers, men.layer], keyed: !!key, man: true, look: null };
  const look = adLook({ config: keyed, setup, seed: setup.seed, passShare: 1 - read.share.run });
  return { layers: look ? [...layers, look.layer] : layers, keyed: !!key, man: false, look: look ? look.id : null };
}

// --- the offense reads the defense ------------------------------------------------------------------------------------

type Shape = Pick<AoPlay, 'id' | 'key' | 'kind' | 'depth' | 'reads'>;

/** A book program as the caller knows it: the standard play it is, else the nearest one by its run, or its fake. */
export function shapeOfProgram(p: PlayProgram): Shape {
  const own = p.id.startsWith('base.') ? p.id.slice('base.'.length) : null;
  if (p.kind === 'run') return { id: p.id, key: own ?? p.run?.runId ?? '', kind: 'run' };
  return { id: p.id, key: own ?? (p.pass?.fakeRunId ? 'paBoot' : ''), kind: 'pass', depth: p.pass?.depth ?? 'medium', ...(p.pass ? { reads: p.pass.reads } : {}) };
}

/** An engine play as the caller knows it (null: not in the book). */
export function shapeOfEngine(id: string, base: Pick<GameConfig, 'plays'>): Shape | null {
  const e = base.plays.entries.find((x) => x.id === id);
  return e ? { id: e.id, key: e.id, kind: e.type, ...(e.type === 'pass' ? { depth: e.depth ?? 'medium' } : {}) } : null;
}

/** The staff's book at the odds its own film gives each play here (benched and illegal plays stay at zero). */
export function staffBook(staff: TeamStaff, sit: Situation, base: GameConfig): AoPlay[] {
  const w = playWeights(staff, sit, base);
  return staff.book.map((e, i) => ({ ...shapeOfProgram(e.program), prior: w[i]! }));
}

/** The game before a snap, as the offense's caller reads it. `cfg`: the game's resolved config (its clock). */
export function aoViewOf(g: { seed: number; snapSeed: number; series: Readonly<SeriesState>; clock: Readonly<GameClock> | null; kicks: boolean }, history: readonly AoSnap[], cfg: ResolvedConfig, men: readonly AoMan[] = []): AoView {
  const d = g.series.drive, k = g.clock, out = g.series.last?.outcome;
  return {
    seed: g.snapSeed, gameSeed: g.seed, down: d.down, distance: d.distance, yardsToGoal: d.yardsToGoal,
    lead: g.series.score[d.offense] - g.series.score[d.offense === 0 ? 1 : 0],
    clock: k ? { half: secondsLeftInHalf(k, cfg), game: secondsLeftInGame(k, cfg), secondHalf: k.quarter > Math.ceil(cfg.clock.quarters / 2), timeouts: k.timeouts[d.offense] } : null,
    kicks: g.kicks, drivePlays: d.plays,
    suddenChange: d.plays === 0 && (out === 'interception' || out === 'fumbleLost' || out === 'turnoverOnDowns'),
    men, history,
  };
}

/** The receivers and their matchups for a snap lined up as `config` and `setup` (`onField`: who they are). */
export const menOf = (config: ResolvedConfig, setup: PlaySetup, onField: Readonly<Record<string, { id: string }>>, c: NextAoConfig): AoMan[] =>
  aoMen(createPlay(config, setup), config, (spot) => onField[spot]?.id ?? spot, c);

/**
 * A staff's weights over its book once it has read this defense: the chooser's own (`staffBook`'s priors) tilted by the
 * engine's game-long caller (`aoWeights`: the coverages shown, its own results today, set-ups, the script, shots, the
 * clock). In book order. Null: the book has nothing it may call (the staff's own call stands).
 */
export function aoStaffWeights(view: AoView, book: readonly AoPlay[], c: NextAoConfig, base: Pick<GameConfig, 'defenseCaller'>): number[] | null {
  return book.some((p) => p.prior > 0) ? aoWeights(view, book, c, base.defenseCaller).weights : null;
}

/** A finished scrimmage snap as the offense's film keeps it (what `aoHistory` reads back from a play log row). */
export function aoSnapOf(shape: Shape, call: { coverage: CoverageType; blitzers: number }, d: { down: number; distance: number }, yards: number, epaHundredths: number, target?: string): AoSnap {
  return { ...shape, ...(target ? { target } : {}), coverage: call.coverage, blitzers: call.blitzers, down: d.down, distance: d.distance, yards: Math.round(yards * 100) / 100, epa: epaHundredths / 100 };
}

/**
 * The layer a play-action snap carries: the bite its runs today have earned (`aoBite`). None on any other play.
 * `config`: the snap's own, whose playbook holds the play called.
 */
export function biteLayerOf(playId: string, config: Pick<GameConfig, 'plays'>, history: readonly AoSnap[], c: NextAoConfig): DeepPartial<LayeredConfig>[] {
  const p = config.plays.entries.find((e) => e.id === playId);
  if (p?.type !== 'pass' || !p.fake) return [];
  return [{ plays: { biteMs: Math.round(config.plays.biteMs * aoBite(history, c)) } }];
}
