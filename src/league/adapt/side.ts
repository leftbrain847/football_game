/**
 * A play and its mirror are one play; the side is its own tendency (J, 2026-12-12, docs/decisions/side_tendency.md).
 *
 * Sport-neutral: nothing here knows football. A "play" is whatever a caller picks (its id is the play's, drawn or
 * mirrored alike, so every play-keyed record counts both as the same play); a "situation" is any string the sport's
 * caller keys its side decision by; the side is `keep` (as drawn) or `flip` (its mirror). This module keeps one
 * team's side record (`SideFilm`: tape lines by `<situation>|<keep|flip>`) and turns it into a lean for the other
 * team: which way to expect the play to go, and how often to lean that way. What a lean does on the field is the
 * sport's own (football's: `sideLeanLayer` in ./flip.ts).
 *
 * Pure and seeded: the lean's draw is the caller's `u` (a unit draw from the snap's seed), no clock, no Math.random.
 */
import type { TapeLine } from '../match';

/** One team's side record: tape lines (snaps first) by `sideKey`. */
export type SideFilm = Record<string, TapeLine>;

export interface SideConfig {
  /** The share of mirrored calls assumed before any film (shrinks a thin record toward it). */
  prior: number;
  /** Pseudo-snaps of the prior added to the record (more = a record must be longer to move the lean). */
  shrinkSnaps: number;
  /** Fewer snaps than this in a situation: no lean at all (the sport's own default stands). */
  minSnaps: number;
  /** The most a lean ever commits to one side, as a share of snaps (so the other side is never left bare). */
  maxLean: number;
  /** The most the whole defense shades toward its expected side, in yards, at the strongest lean (the sport's own scale; football's: the engine's `defense.shade.maxYds`, 3). */
  shadeYds: number;
  /** The lean draw's salt on the snap seed (one per decision, so no other draw moves). */
  salt: number;
}

/** Defaults: a coin flip before film; 12 pseudo-snaps; any film at all leans; never more than 85% one way; shade up to 3 yd; salt 9. */
export const DEFAULT_SIDE_CONFIG: SideConfig = { prior: 0.5, shrinkSnaps: 12, minSnaps: 1, maxLean: 0.85, shadeYds: 3, salt: 9 };

/** The two sides of a call: as drawn, or its mirror (the flip decision's options, ./flip.ts). */
export const SIDE_OPTIONS = ['keep', 'flip'] as const;
const [KEEP, FLIP] = SIDE_OPTIONS;

/** The record's key: the situation and the side the play went (`keep` as drawn, `flip` its mirror). */
export const sideKey = (sit: string, mirrored: boolean): string => `${sit}|${mirrored ? FLIP : KEEP}`;

/** Add one snap's line to a team's side record. */
export function addSide(into: SideFilm, sit: string, mirrored: boolean, line: Readonly<TapeLine>): void {
  const k = sideKey(sit, mirrored), c = into[k];
  into[k] = c ? (c.map((x, i) => x + (line[i] ?? 0)) as TapeLine) : [...line];
}

/** Snaps in a situation, and how many went to the mirror. */
export function sideCounts(film: Readonly<SideFilm> | undefined, sit: string): { snaps: number; mirrored: number } {
  const kept = film?.[sideKey(sit, false)]?.[0] ?? 0, mirrored = film?.[sideKey(sit, true)]?.[0] ?? 0;
  return { snaps: kept + mirrored, mirrored };
}

/** The share of a situation's calls the team mirrors, shrunk toward the prior by `shrinkSnaps`. */
export function mirrorShare(film: Readonly<SideFilm> | undefined, sit: string, cfg: SideConfig = DEFAULT_SIDE_CONFIG): number {
  const { snaps, mirrored } = sideCounts(film, sit), k = Math.max(0, cfg.shrinkSnaps), p = clamp01(cfg.prior);
  return snaps + k > 0 ? (mirrored + p * k) / (snaps + k) : p;
}

/**
 * Which way to lean against a call whose drawn side is `drawn` (+1 or −1 on any axis): toward the mirror's side (−drawn)
 * with the record's mirror share, bounded to [1 − maxLean, maxLean], else toward the drawn side. `null` when the
 * record is thinner than `minSnaps` (no lean: the sport's own default). `u` is the snap's unit draw.
 */
export function leanSide(film: Readonly<SideFilm> | undefined, sit: string, drawn: 1 | -1, u: number, cfg: SideConfig = DEFAULT_SIDE_CONFIG): 1 | -1 | null {
  if (sideCounts(film, sit).snaps < Math.max(1, cfg.minSnaps)) return null;
  const hi = Math.max(0.5, Math.min(1, cfg.maxLean));
  const p = Math.max(1 - hi, Math.min(hi, mirrorShare(film, sit, cfg)));
  return u < p ? (drawn === 1 ? -1 : 1) : drawn;
}

/**
 * How committed the lean is, 0 to 1: how far the bounded mirror share sits from a coin flip, as a share of the most
 * the bound allows (`maxLean`). A record that mirrors half its calls gives 0 (no side to shade to); one at or past
 * the bound gives 1. 0 when `maxLean` allows no commitment.
 */
export function leanStrength(film: Readonly<SideFilm> | undefined, sit: string, cfg: SideConfig = DEFAULT_SIDE_CONFIG): number {
  const hi = Math.max(0.5, Math.min(1, cfg.maxLean));
  if (hi === 0.5) return 0;
  const p = Math.max(1 - hi, Math.min(hi, mirrorShare(film, sit, cfg)));
  return Math.abs(p - 0.5) / (hi - 0.5);
}

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));
