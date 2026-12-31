/**
 * A defense draws up its own answers (J, 2026-12-29: "Are they not able to build plays that assign players to zones that
 * are currently getting hammered?"; docs/decisions/defenses_learn.md). The defense's side of what offenses already do
 * (./mutate.ts, ./learn.ts): an idea is a small edit of a design it has, or of its own calls. One man it can spare from
 * the line is stood near a spot its film says throws are landing on (./landing.ts), given that spot to cover, or both.
 * Which man, how near and which job are draws; nothing here knows which is good. Practice decides: the same snaps with
 * the idea and without it, and only an idea that clearly gives up fewer points is kept.
 *
 * An idea is drawn for an offense whose strong side is on the right; `placedOn` turns it over for one on the left.
 * Pure and seeded.
 */
import {
  createPlay,
  deepMerge,
  strongSideOf,
  type DefenseRole,
  type DeepPartial,
  type GameConfig,
  type PlayState,
  type ResolvedConfig,
} from '../../../engine/src';
import type { Rand } from '../../teams';
import { DEFENSE_DESIGN_LIMITS, defenseDesignLayer, defenseProgramOf, isDefenseLegal, newDefenseDesign, type DefenseDesign } from './defense_design';
import { DEFAULT_EPA_CONFIG, type EpModel, type EpaConfig } from './epa';
import { roomOf } from './field';
import type { HitSpot } from './landing';
import { repEpa, type Rep } from './practice_rep';

export interface DefenseIdeasConfig {
  /** Off: no staff draws up a defense, and a book design is played as before. */
  enabled: boolean;
  /** Who may be moved: the men not on the line. */
  movers: DefenseRole[];
  /** Edits to one idea: 1 up to this many, each its own man and spot. */
  maxEdits: number;
  /** An edit lands within this of the spot that was hit (yards, either way). */
  near: { acrossYds: number; depthYds: number };
  practice: {
    /** Snaps every idea gets first, and how many of the best go on. */
    screen: number;
    finalists: number;
    /** Fresh snaps a finalist gets (the screen's don't count: the best of many looks better than it is). */
    snaps: number;
    /** Kept when it gives up fewer points by at least this many standard errors. */
    minZ: number;
  };
}

export const DEFAULT_DEFENSE_IDEAS: DefenseIdeasConfig = {
  enabled: false,
  movers: ['LB', 'CB', 'S'],
  maxEdits: 2,
  near: { acrossYds: 4, depthYds: 8 },
  practice: { screen: 12, finalists: 1, snaps: 96, minZ: 2 },
};

/** A defender as he lines up: his seat (the engine's `d<i>`), his position, and how far across from the ball. */
export interface Seat { seat: number; role: DefenseRole; x: number }
export const seatsOf = (s: Pick<PlayState, 'disks' | 'spotX'>): Seat[] =>
  s.disks.filter((d) => d.side === 'defense').map((d) => ({ seat: Number(d.id.slice(1)), role: d.role as DefenseRole, x: d.home.x - s.spotX }));

const r1 = (v: number): number => Math.round(v * 10) / 10 || 0;
const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

/** One idea: `parent` with 1…`maxEdits` men sent at spots drawn by what the throws there cost. Null: nothing has been hit, or it isn't legal. */
export function defenseIdea(parent: DefenseDesign, hits: readonly HitSpot[], seats: readonly Seat[], id: string, rand: Rand, base: GameConfig, cfg: DefenseIdeasConfig = DEFAULT_DEFENSE_IDEAS): DefenseDesign | null {
  const hurt = hits.filter((h) => h.epa > 0), total = hurt.reduce((a, h) => a + h.epa, 0), men = seats.filter((s) => cfg.movers.includes(s.role));
  if (!(total > 0) || !men.length) return null;
  const out: DefenseDesign = { ...parent, id, name: '', rev: 0, men: parent.men.map((m) => ({ ...m })), areas: { ...parent.areas } };
  const room = roomOf(base), z = base.defense.zone, deepFrom = (z.underneathDepthYds + z.deepDepthYds) / 2;
  const edits = 1 + Math.floor(rand() * cfg.maxEdits);
  for (let e = 0; e < edits; e++) {
    let r = rand() * total;
    const spot = hurt.find((h) => (r -= h.epa) < 0) ?? hurt[0]!, man = out.men[men[Math.floor(rand() * men.length)]!.seat]!;
    const about = (): { x: number; y: number } => ({
      x: r1(clamp(spot.x + (rand() * 2 - 1) * cfg.near.acrossYds, -room, room)),
      y: r1(clamp(spot.y + (rand() * 2 - 1) * cfg.near.depthYds, 1, DEFENSE_DESIGN_LIMITS.maxDepthYds)),
    });
    const kind = Math.floor(rand() * 3);
    // Stood there (up to as deep as the spot: he needn't start where the ball ends), given it to cover, or both.
    if (kind !== 1) { const p = about(); man.at = { x: p.x, y: r1(1 + rand() * (p.y - 1)) }; }
    if (kind !== 0) { const p = about(), area = `spot${e + 1}`; out.areas![area] = { ...p, deep: p.y > deepFrom }; man.duty = { kind: 'cover', area }; }
  }
  return isDefenseLegal(out, base) ? out : null;
}

/** A design as it goes on this snap: as drawn for an offense strong to the right, turned over (men, spots and areas) for one strong to the left. */
export function placedOn(d: DefenseDesign, ref: readonly Seat[], lined: Pick<PlayState, 'disks' | 'spotX' | 'mirror'>): DefenseDesign {
  if (strongSideOf(lined) === 1) return d;
  const now = seatsOf(lined as PlayState), men = d.men.map(() => ({ at: null, duty: null }) as DefenseDesign['men'][number]), taken = new Set<number>();
  // Each man's job goes to the man of his position who lines up nearest its mirror. In a whole defense (`call`) it goes by
  // his place across among them instead: the third corner in from the left is the third in from the right, wherever they stand.
  const across = (xs: readonly Seat[], role: DefenseRole): Seat[] => xs.filter((x) => x.role === role).sort((a, b) => a.x - b.x || a.seat - b.seat);
  for (const s of ref) {
    const m = d.men[s.seat];
    if (!m || (!m.at && !m.duty)) continue;
    const mirrored = d.call ? across(now, s.role)[across(ref, s.role).reverse().findIndex((x) => x.seat === s.seat)] : undefined;
    const to = mirrored && !taken.has(mirrored.seat) ? mirrored : now.filter((x) => x.role === s.role && !taken.has(x.seat)).sort((a, b) => Math.abs(a.x + s.x) - Math.abs(b.x + s.x) || a.seat - b.seat)[0];
    if (!to) continue;
    taken.add(to.seat);
    men[to.seat] = { at: m.at ? { x: -m.at.x + 0, y: m.at.y } : null, duty: m.duty };
  }
  return { ...d, men, ...(d.areas ? { areas: Object.fromEntries(Object.entries(d.areas).map(([k, a]) => [k, { ...a, x: -a.x + 0 }])) } : {}) };
}

/** The layer a design is on a snap lined up as `lined` says (null: it names nothing). */
export const placedLayer = (d: DefenseDesign, ref: readonly Seat[], lined: Pick<PlayState, 'disks' | 'spotX' | 'mirror'>): DeepPartial<GameConfig> | null =>
  defenseDesignLayer(defenseProgramOf(placedOn(d, ref, lined))) as DeepPartial<GameConfig> | null;

/** The same snap with the design on it. */
export function repWith(rep: Rep, d: DefenseDesign, ref: readonly Seat[]): Rep {
  const on = rep.bare ?? rep.config, layer = placedLayer(d, ref, createPlay(on, rep.setup));
  return layer ? { ...rep, config: deepMerge(on, layer as DeepPartial<ResolvedConfig>) } : rep;
}

/** What practice said of an idea: its snaps, and the points it gave up on them beside the same snaps without it (sum, and sum of squares; below 0 = fewer). */
export interface Practiced { design: DefenseDesign; snaps: number; diff: number; sq: number }
export const perSnap = (p: Practiced): number => (p.snaps ? p.diff / p.snaps : 0);
/** How many standard errors below nothing it is (0: no fewer points). */
export function clearBy(p: Practiced): number {
  const m = perSnap(p), se = p.snaps > 1 ? Math.sqrt(Math.max(0, p.sq / p.snaps - m * m) / (p.snaps - 1)) : Infinity;
  return m < 0 && se > 0 ? -m / se : 0;
}

/**
 * Practice, a snap at a time (it yields after each, so a screen can spread it out): every idea runs the screen's
 * snaps against the same snaps without it, and the best `finalists` that gave up fewer points run `snaps` fresh ones.
 * `known`: designs already on the card, which skip the screen and practice again with what they have shown.
 * Returns every finalist with its numbers; `clearBy` at `minZ` or more is a keeper.
 */
export function* practiceDefenses(repOf: (i: number) => Rep, ideas: readonly DefenseDesign[], ref: readonly Seat[], ep: EpModel = {}, cfg: DefenseIdeasConfig['practice'] = DEFAULT_DEFENSE_IDEAS.practice, known: readonly Practiced[] = [], ecfg: EpaConfig = DEFAULT_EPA_CONFIG): Generator<void, Practiced[]> {
  const run = function* (list: Practiced[], from: number, to: number): Generator<void, void> {
    for (let i = from; i < to; i++) {
      const rep = repOf(i), without = repEpa(rep, ep, ecfg);
      yield;
      for (const p of list) { const d = repEpa(repWith(rep, p.design, ref), ep, ecfg) - without; p.snaps++; p.diff += d; p.sq += d * d; yield; }
    }
  };
  const first = ideas.map((design): Practiced => ({ design, snaps: 0, diff: 0, sq: 0 }));
  if (first.length) yield* run(first, 0, cfg.screen);
  const next = first.filter((p) => p.diff < 0).sort((a, b) => a.diff - b.diff || (a.design.id < b.design.id ? -1 : 1)).slice(0, cfg.finalists).map((p): Practiced => ({ design: p.design, snaps: 0, diff: 0, sq: 0 }));
  const final = [...known.map((p) => ({ ...p })), ...next];
  if (final.length) yield* run(final, cfg.screen, cfg.screen + cfg.snaps);
  return final;
}

/** A blank design for a package: its own calls as they are. */
export const blankFor = (packageId: string): DefenseDesign => ({ ...newDefenseDesign('own'), packageId });
