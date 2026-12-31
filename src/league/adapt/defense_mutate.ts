/**
 * New defenses from old ones, the way ./mutate.ts makes new plays from old ones: cross two (one's front and rush with
 * the other's coverage) or edit one. An edit is small: another coverage, one more or one fewer man coming and where he
 * comes from, a man's zone moved or his job changed to a man, a front slid or a safety brought down to fit the run.
 * Every draw is even within its kind. Nothing here says one is good: practice and real games do (./defense_evo.ts).
 *
 * Drawn for an offense strong to the right, as every defense in a staff's book is. Every idea is legal under the rules
 * it is drawn for, or it is no idea. Pure and seeded.
 */
import { COVERAGE_TYPES, type DefenseRole, type GameConfig } from '../../../engine/src';
import type { Rand } from '../../teams';
import { DEFENSE_DESIGN_LIMITS, isDefenseLegal, type DefenseDesign, type DefenseMan } from './defense_design';
import type { DefenseEvoConfig } from './defense_evo_config';
import type { Seat } from './defense_ideas';
import { roomOf } from './field';
import type { HitSpot } from './landing';
import { pickIndex } from './choose';

/** A defender as he lines up: his seat, his position, how far across from the ball and how far past the line. */
export interface DeepSeat extends Seat { y: number }

/** What an idea is drawn with: where each package's men line up, the league's game, and where throws have hurt (may be empty). */
export interface IdeaField { seatsOf: (packageId: string) => readonly DeepSeat[]; base: GameConfig; hits: readonly HitSpot[] }

export type DefenseEdit = keyof DefenseEvoConfig['mutate']['weights'];

const r1 = (v: number): number => Math.round(v * 10) / 10 + 0;
const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
const pick = <T>(rand: Rand, xs: readonly T[]): T => xs[Math.floor(rand() * xs.length)]!;
/** Every zone an idea gives a man is his own, named for his seat (so two parents' zones never clash). */
const areaOf = (seat: number): string => `s${seat}`;

/** A copy to edit, every zone its men play held as each man's own. */
function owned(d: DefenseDesign, base: GameConfig): DefenseDesign {
  const areas: NonNullable<DefenseDesign['areas']> = {};
  const men = d.men.map((m, i): DefenseMan => {
    if (m.duty?.kind !== 'cover') return { at: m.at ? { ...m.at } : null, duty: m.duty ? { ...m.duty } : null };
    const a = d.areas?.[m.duty.area] ?? base.defense.areas[m.duty.area];
    if (!a) return { at: m.at ? { ...m.at } : null, duty: null };
    areas[areaOf(i)] = { ...a };
    return { at: m.at ? { ...m.at } : null, duty: { kind: 'cover', area: areaOf(i) } };
  });
  return { ...d, men, areas, ...(d.call ? { call: { ...d.call } } : {}) };
}

/** Only the zones somebody plays are kept (none: no list at all). */
function tidied(d: DefenseDesign): DefenseDesign {
  const used = new Set(d.men.flatMap((m) => (m.duty?.kind === 'cover' ? [m.duty.area] : [])));
  const areas = Object.fromEntries(Object.entries(d.areas ?? {}).filter(([k]) => used.has(k)).sort(([a], [b]) => (a < b ? -1 : 1)));
  const { areas: _a, ...rest } = d;
  return Object.keys(areas).length ? { ...rest, areas } : rest;
}

/** What a defense is, whatever it is called: two with the same text play the same. */
export const defenseText = (d: DefenseDesign): string => JSON.stringify([d.packageId ?? null, d.call ?? null, d.men, d.areas ?? {}]);

/** One's front and rush (its linemen, its linebackers, how many come) with the other's coverage (its call, its corners and safeties). */
export function crossDefenses(front: DefenseDesign, back: DefenseDesign, f: IdeaField): DefenseDesign {
  const a = owned(front, f.base), b = owned(back, f.base), mine = f.seatsOf(front.packageId!), theirs = f.seatsOf(back.packageId!);
  const deep: readonly DefenseRole[] = ['CB', 'S'];
  for (const role of deep) {
    const from = theirs.filter((s) => s.role === role);
    mine.filter((s) => s.role === role).forEach((s, k) => {
      const m = from[k] ? b.men[from[k]!.seat]! : { at: null, duty: null };
      a.men[s.seat] = { at: m.at, duty: m.duty?.kind === 'cover' ? { kind: 'cover', area: areaOf(s.seat) } : m.duty };
      if (m.duty?.kind === 'cover') a.areas![areaOf(s.seat)] = b.areas![m.duty.area]!;
    });
  }
  return { ...a, call: { coverage: b.call!.coverage, blitzers: a.call!.blitzers } };
}

/** One edit of a kind, made to `d` in place. */
function edit(d: DefenseDesign, kind: DefenseEdit, rand: Rand, f: IdeaField, cfg: DefenseEvoConfig['mutate']): void {
  const seats = f.seatsOf(d.packageId!), room = roomOf(f.base), z = f.base.defense.zone, call = d.call!, men = d.men;
  const of = (...roles: DefenseRole[]): DeepSeat[] => seats.filter((s) => roles.includes(s.role));
  const spotOf = (s: DeepSeat): { x: number; y: number } => men[s.seat]!.at ?? { x: s.x, y: s.y };
  const at = (x: number, y: number): { x: number; y: number } => ({ x: r1(clamp(x, -room, room)), y: r1(clamp(y, 0.5, DEFENSE_DESIGN_LIMITS.maxDepthYds)) });
  const by = (yds: number): number => (rand() * 2 - 1) * yds;
  const zone = (seat: number, x: number, y: number): void => { const p = at(x, y); d.areas![areaOf(seat)] = { ...p, deep: p.y > (z.underneathDepthYds + z.deepDepthYds) / 2 }; men[seat]!.duty = { kind: 'cover', area: areaOf(seat) }; };
  /** Somewhere to send a man: where throws have hurt, or one of the call's own landmarks, a little either way. */
  const target = (): { x: number; y: number } => {
    const hurt = f.hits.filter((h) => h.epa > 0), marks = Object.values(f.base.defense.areas);
    const p = hurt.length && rand() < 0.5 ? hurt[pickIndex(hurt.map((h) => h.epa), rand())]! : pick(rand, marks);
    return { x: p.x + by(cfg.moveYds.across), y: p.y + by(cfg.moveYds.depth) };
  };
  if (kind === 'coverage') { d.call = { ...call, coverage: pick(rand, COVERAGE_TYPES.filter((c) => c !== call.coverage)) }; return; }
  if (kind === 'blitz') {
    const roll = Math.floor(rand() * 4), coming = seats.filter((s) => men[s.seat]!.duty?.kind === 'pressure');
    // One more or one fewer of the call's own blitzers.
    if (roll === 0) { d.call = { ...call, blitzers: clamp(call.blitzers + (rand() < 0.5 ? 1 : -1), 0, Math.min(DEFENSE_DESIGN_LIMITS.maxBlitzers, of('LB').length)) }; return; }
    // A man who was coming doesn't any more.
    if (roll === 1 && coming.length) { const m = men[pick(rand, coming).seat]!; m.duty = null; m.at = null; return; }
    // A lineman drops under the throw.
    if (roll === 2) { const s = pick(rand, of('DL')); zone(s.seat, s.x + by(cfg.moveYds.across * 2), z.underneathDepthYds + by(cfg.moveYds.depth / 2)); return; }
    // A man off the line comes, from somewhere near it: up the middle, off the edge, or from where he stands.
    const s = pick(rand, of('LB', 'CB', 'S')), m = men[s.seat]!;
    m.duty = { kind: 'pressure' };
    if (rand() < 0.67) m.at = at(by(9), 1 + rand() * 4);
    return;
  }
  if (kind === 'zone') {
    const s = pick(rand, of('LB', 'CB', 'S')), m = men[s.seat]!, roll = Math.floor(rand() * 3), area = m.duty?.kind === 'cover' ? d.areas![m.duty.area] : undefined;
    // His job goes back to the call's; the zone he has moves; or he gets one, and may line up on the way to it.
    if (roll === 0 && m.duty) { m.duty = null; return; }
    if (roll === 1 && area) { zone(s.seat, area.x + by(cfg.moveYds.across), area.y + by(cfg.moveYds.depth)); return; }
    const p = target(), from = spotOf(s), k = rand();
    zone(s.seat, p.x, p.y);
    if (rand() < 0.5) m.at = at(from.x + (p.x - from.x) * k, from.y + (p.y - from.y) * k);
    return;
  }
  if (kind === 'man') {
    const s = pick(rand, of('LB', 'CB', 'S')), m = men[s.seat]!, roll = Math.floor(rand() * 3);
    // He has one receiver wherever he goes, he has the passer, or he only plays closer or further off.
    if (roll === 0) m.duty = { kind: 'guard', targetId: pick(rand, receiversOf(f.base)) };
    else if (roll === 1) m.duty = { kind: 'watch' };
    else { const p = spotOf(s); m.at = at(p.x + by(cfg.moveYds.across / 2), p.y + by(cfg.moveYds.depth)); }
    return;
  }
  // Run fits: the front slid, one lineman moved, a linebacker moved or stepped up, a safety brought down into the box.
  const roll = Math.floor(rand() * 4), line = of('DL');
  if (roll === 0) { const dx = by(2.5); for (const s of line) { const p = spotOf(s); men[s.seat]!.at = at(p.x + dx, p.y); } return; }
  if (roll === 1) { const s = pick(rand, line), p = spotOf(s); men[s.seat]!.at = at(p.x + by(3), p.y); return; }
  if (roll === 2) { const lbs = of('LB'); if (!lbs.length) return; const s = pick(rand, lbs), p = spotOf(s); men[s.seat]!.at = at(p.x + by(4), p.y + by(3)); return; }
  const deep = of('S');
  if (deep.length) men[pick(rand, deep).seat]!.at = at(by(8), 4 + rand() * 5);
}

/** The men who can be thrown to, by the engine's own ids (`o0` is the passer, then these, then the line). */
const receiversOf = (base: GameConfig): string[] => {
  const n = base.formation.offenseCount, from = 1, k = n - 1 - base.formation.lineCount;
  return Array.from({ length: k }, (_, i) => `o${from + i}`);
};

/**
 * An idea from one of `parents` (whole defenses: a package and a call each), crossed perhaps with one of `partners`. Null: what came out isn't legal, or it is
 * its parent again. `from` is the parent it is practiced against: the one it was edited from, or in a cross the one
 * whose front it has.
 */
export function defenseIdeaFrom(parents: readonly DefenseDesign[], partners: readonly DefenseDesign[], id: string, rand: Rand, f: IdeaField, cfg: DefenseEvoConfig['mutate']): { idea: DefenseDesign; from: DefenseDesign; crossed: string | null } | null {
  if (!parents.length) return null;
  const from = pick(rand, parents), others = partners.filter((p) => p !== from), cross = others.length > 0 && rand() < cfg.crossChance;
  const other = cross ? pick(rand, others) : null;
  let d = other ? crossDefenses(from, other, f) : owned(from, f.base);
  const kinds = Object.keys(cfg.weights) as DefenseEdit[], edits = other ? Math.floor(rand() * cfg.maxEdits) : 1 + Math.floor(rand() * cfg.maxEdits);
  for (let i = 0; i < edits; i++) edit(d, kinds[pickIndex(kinds.map((k) => cfg.weights[k]), rand())]!, rand, f, cfg);
  d = tidied({ ...d, id, name: '', rev: 0 });
  if (defenseText(d) === defenseText(tidied(owned(from, f.base))) || !isDefenseLegal(d, f.base)) return null;
  return { idea: d, from, crossed: other?.id ?? null };
}
