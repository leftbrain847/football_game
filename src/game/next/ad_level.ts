/**
 * How fast and how hard Smarter defense reads you, as a part of the difficulty (docs/decisions/difficulty.md). A level's numbers live with
 * the rest of the level (src/game/difficulty.ts); this is what they do to the defense's own (`next.ad`, engine/src/config/next/ad.ts).
 *
 * Your two levels can differ, so what they have read decides which counts, never the play you have called for this snap (they
 * aren't told it): the running level while it is your runs they are onto, the passing level while it is your passes, and the
 * passing level for everything about your throws (a man sent with your favourite, what they draw up between drives).
 */
import { adRead, yardageBand, DEFAULT_GAME_CONFIG, type AdBook, type AdRead, type AdSnap, type ResolvedConfig, type Situation } from '../../../engine/src';
import type { NextAdConfig } from '../../../engine/src/config/next/ad';

/** How they read one side of your offense at a level. All 1 (`AS_BUILT`): the defense as built, to the bit. */
export interface ReadLevel {
  /** How slowly they learn: times the calls anyone would make that they hold yours against (`learn.priorSnaps`, `learn.sidePriorSnaps`, `men.priorThrows`). 2 is about twice as many snaps. */
  slow: number;
  /** Times how often one play has to come back in your last ten calls (`learn.pet.times`), and how many throws one man needs (`men.minThrows`), to the nearest whole. */
  repeats: number;
  /** How much of the answer they play: times how far they key and slide, and how often they pick their call over again, send a man, or play what they drew up. */
  hard: number;
}
/** One for your runs, one for your passes. */
export type ReadLevels = Record<'run' | 'pass', ReadLevel>;

export const AS_BUILT: ReadLevel = { slow: 1, repeats: 1, hard: 1 };
export const READS_AS_BUILT: ReadLevels = { run: AS_BUILT, pass: AS_BUILT };
/** However hard the level, something they do "some of the time" never comes more often than this: the call stays a guess. */
export const MOST_OFTEN = 0.9;

/** The defense's own numbers at a level. */
export function adAt(ad: NextAdConfig, l: ReadLevel): NextAdConfig {
  if (l.slow === 1 && l.repeats === 1 && l.hard === 1) return ad;
  const often = (chance: number): number => Math.min(Math.max(chance, MOST_OFTEN), chance * l.hard), L = ad.learn, M = ad.men;
  return {
    ...ad,
    learn: { ...L, priorSnaps: L.priorSnaps * l.slow, sidePriorSnaps: L.sidePriorSnaps * l.slow, pet: { ...L.pet, times: Math.round(L.pet.times * l.repeats) }, maxSwap: often(L.maxSwap), shadeYds: L.shadeYds * l.hard },
    men: { ...M, priorThrows: M.priorThrows * l.slow, minThrows: Math.round(M.minThrows * l.repeats), maxChance: often(M.maxChance) },
  };
}

/** A snap's config with the defense's own numbers at a level: for their reading of it, never for the snap itself (nothing on the field reads them). */
export function configAt(c: ResolvedConfig, l: ReadLevel): ResolvedConfig {
  const ad = adAt(c.next.ad, l);
  return ad === c.next.ad ? c : { ...c, next: { ...c.next, ad } };
}

/** What they make of your film before a snap, as they play it at your levels. */
export interface LevelRead {
  /** Which of your levels it is read at. */
  axis: 'run' | 'pass';
  /** The read, with `keyBy` how far they really key: at half as hard, a full lean is half a key. The line at the snap and the staff report speak from this one number. */
  read: AdRead;
  /** How often they pick their call over again, 0–1. */
  swap: number;
}

/**
 * Your film as they read it at your levels: runs at the running level, passes at the passing one, and whichever of the two they'd key
 * harder on decides the snap. Your film alone, so nothing here can tell them the call.
 */
export function readAt(film: readonly AdSnap[], situation: Pick<Situation, 'distance'>, base: AdBook, ad: NextAdConfig, levels: ReadLevels): LevelRead {
  const at = (axis: 'run' | 'pass'): LevelRead => {
    const l = levels[axis], L = adAt(ad, l).learn, raw = adRead(film, situation, base, L), mine = raw.key === null || (raw.key === 'run') === (axis === 'run');
    // A habit of the other kind isn't this level's to key on.
    return { axis, read: mine && l.hard === 1 ? raw : { ...raw, key: mine ? raw.key : null, keyBy: mine ? raw.keyBy * l.hard : 0 }, swap: raw.sure * L.maxSwap };
  };
  const run = at('run'), pass = at('pass');
  return run.read.key !== null && (pass.read.key === null || run.read.keyBy > pass.read.keyBy) ? run : pass;
}

/** How far they must key on a habit to be sitting on it, 0–1: from here the line at the snap says so, and the staff report counts it (`AD_WORDS.from`). */
export const SITS_FROM = 0.5;
/**
 * How many times running you can call one run (or one short pass), first and ten each time, before they sit on it at a level (null: they
 * never do). Worked out by their own reading, so the settings, the line and the staff report agree.
 */
export function sitsAfter(axis: 'run' | 'pass', l: ReadLevel, base: AdBook = DEFAULT_GAME_CONFIG, ad: NextAdConfig = DEFAULT_GAME_CONFIG.next.ad): number | null {
  const at = { distance: 10 }, levels = { run: l, pass: l }, film: AdSnap[] = [];
  for (let n = 0; n <= ad.learn.window; n++) {
    if (readAt(film, at, base, ad, levels).read.keyBy >= SITS_FROM) return n;
    film.push({ band: yardageBand(at.distance, base), kind: axis === 'run' ? 'run' : 'short', concept: 'one', side: 0, to: null, yards: 0 });
  }
  return null;
}
