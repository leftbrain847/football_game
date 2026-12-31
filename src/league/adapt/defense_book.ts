/**
 * The defense book (Q9 part 3a-iii PR 5, #241): the defense designs each team's staff holds, and how a design gets
 * from one team to the league. It mirrors the offense's book (`TeamStaff.book`, `AdaptState.lore`, `designs.ts`):
 *
 * - per team, `TeamStaff.defenseBook` (absent = empty): entries `{ design, since, origin: 'user' | 'copied', from? }`;
 * - per league, `AdaptState.defenses`: the id counter (`def.<n>`, never reused) and each design's life (`DefenseLore`);
 * - **on film**, the offense's rule reused: a design is on film once the season's tape shows it played in at least
 *   `proof` snaps (`Tape.defDesigns`, the same `proof` the offense's copy rule uses). Only then may another staff pick
 *   it up, in the offseason: it lacks it, the design is legal under next season's rules, it passes its `copycat` draw,
 *   at most `copy.max` per staff. The offense also asks for an EPA score above the book's median and a roster fit;
 *   a defense design has no score yet (learning is a later PR), so the film threshold is the whole test.
 * - a staff's pick for a snap is plain: the first entry that names the called package, else the first with no package,
 *   else none (no layer).
 *
 * Pure, seeded. Every field is optional on the saved league, so a save without a defense book loads and plays unchanged.
 */
import { DEFAULT_GAME_CONFIG, type GameConfig } from '../../../engine/src';
import { hashUnit } from '../../franchise/trade';
import type { TeamId } from '../../franchise/types';
import type { Tape } from '../match';
import { defenseLegalityOf, readDefenseDesign, type DefenseDesign } from './defense_design';
import type { AdaptConfig, AdaptState } from './learn';
import type { TeamStaff } from './staff';

export const DEFENSE_BOOK_VERSION = 1;

export interface DefenseBookEntry {
  design: DefenseDesign;
  /** Season it joined the book. */
  since: number;
  /**
   * `user`: given to this team by the user; `copied`: picked up from film; `invented`: the staff's own idea
   * (./defense_learn.ts, ./defense_evo.ts); `base`: one of the defenses every staff starts with (./defense_base.ts).
   */
  origin: 'user' | 'copied' | 'invented' | 'base';
  /** What practice said of it: snaps, and the points it gave up on them beside the same snaps without it (sum, sum of squares). */
  practiced?: [snaps: number, diff: number, sq: number];
  /** Drawn for an offense strong to the right, and turned over for one strong to the left (a user's design stands as drawn). */
  turns?: true;
  /** Copied from this team. */
  from?: TeamId;
  /** Lineage: the defense it grew from (./defense_evo.ts); a copy carries its source's. */
  parent?: string;
  /** What it was thought to add to its own call when it joined the book (EPA a snap saved), before film of its own: what its parent added to its. */
  start?: number;
  /** The situation it was drawn for, and what practice there said it saves beyond its parent (EPA a snap). */
  drawn?: { sit: string; gain: number };
}

/** A design's life in the league (the offense's `PlayLore`). */
export interface DefenseLore {
  design: DefenseDesign;
  by: TeamId | null;
  /** Drawn up by the user (the original stays the user's, whoever runs it). */
  user?: true;
  born: number;
  died: number | null;
  /** Teams with it in their book now, and the most ever. */
  teams: number;
  peakTeams: number;
  /** League snaps run with it, all time. */
  snaps: number;
  /** As its entries' (`DefenseBookEntry.turns`). */
  turns?: true;
  /** The defense it grew from, and in a cross the one whose coverage it has. */
  parent?: string;
  crossed?: string;
  /** The situation and the kind of play it was drawn for (./defense_evo.ts `Aim`). */
  aim?: { sit: string; playKind: string };
  /** As its first entry's (`DefenseBookEntry.start`, `drawn`). */
  start?: number;
  drawn?: { sit: string; gain: number };
}

/** `AdaptState.defenses`. */
export interface DefenseBook {
  v: typeof DEFENSE_BOOK_VERSION;
  /** The next design number (`def.<next>`): ids are never reused. */
  next: number;
  lore: Record<string, DefenseLore>;
  /** The season its staffs were given their first defenses (./defense_start.ts); absent: not yet. */
  started?: number;
}

export interface DefenseBookConfig {
  /** Most designs one team's book holds. */
  max: number;
  /** Texts a refusal gives. */
  text: { full: string; noLeague: string; gone: string };
}

export const DEFAULT_DEFENSE_BOOK: DefenseBookConfig = {
  max: 12,
  text: {
    full: 'That team\'s defense book is full.',
    noLeague: 'The league plays the standard book (the adaptive league is off), so it has no defense books.',
    gone: 'That defense is gone.',
  },
};

export const emptyDefenseBook = (): DefenseBook => ({ v: DEFENSE_BOOK_VERSION, next: 1, lore: {} });

/** The book as the league holds it (an absent or unknown one reads as empty). */
export const defenseBookOf = (a: AdaptState): DefenseBook => (a.defenses && a.defenses.v === DEFENSE_BOOK_VERSION ? a.defenses : emptyDefenseBook());

/** A team's designs, in book order. */
export const defenseEntriesOf = (staff: Pick<TeamStaff, 'defenseBook'>): readonly DefenseBookEntry[] => staff.defenseBook ?? [];

/** The designs that count against `max`: everything but the whole defenses the staff itself keeps (./defense_evo.ts has its own limit). */
const givenIn = (book: readonly DefenseBookEntry[]): number => book.filter((e) => e.origin === 'user' || !e.design.call).length;

/** A fresh id (`def.<n>`) and the league with its counter moved on. */
export function newDefenseId(a: AdaptState): { id: string; adapt: AdaptState } {
  const b = defenseBookOf(a);
  return { id: `def.${b.next}`, adapt: { ...a, defenses: { ...b, next: b.next + 1 } } };
}

export type GiveDefense = { ok: true; adapt: AdaptState; teams: TeamId[] } | { ok: false; reasons: string[] };

/**
 * Put a design in these teams' books (replacing an earlier version of it there, same id) and in the league's lore.
 * Only a legal design goes in. A team whose book is full (and lacks it) is skipped. `base` is the game the league plays.
 */
export function giveDefense(a: AdaptState, design: DefenseDesign, teams: readonly TeamId[], year: number, base: GameConfig = DEFAULT_GAME_CONFIG, by: TeamId | null = null, cfg: DefenseBookConfig = DEFAULT_DEFENSE_BOOK): GiveDefense {
  const reasons = defenseLegalityOf(design, base);
  if (reasons.length) return { ok: false, reasons };
  const valid = teams.filter((t) => a.staffs[t]);
  const staffs = { ...a.staffs }, given: TeamId[] = [];
  for (const t of valid) {
    const st = staffs[t]!, book = defenseEntriesOf(st);
    const at = book.findIndex((e) => e.design.id === design.id);
    if (at < 0 && givenIn(book) >= cfg.max) continue;
    const entry: DefenseBookEntry = { design, since: year, origin: 'user' };
    staffs[t] = { ...st, defenseBook: at < 0 ? [...book, entry] : book.map((e, i) => (i === at ? entry : e)) };
    given.push(t);
  }
  if (!given.length) return { ok: false, reasons: [cfg.text.full] };
  const b = defenseBookOf(a), prior = b.lore[design.id];
  const n = Number(design.id.slice('def.'.length));
  const next = Number.isFinite(n) ? Math.max(b.next, n + 1) : b.next;
  const lore: DefenseLore = prior
    ? { ...prior, design, teams: 0, peakTeams: prior.peakTeams, died: null }
    : { design, by: by ?? given[0] ?? null, user: true, born: year, died: null, teams: 0, peakTeams: 0, snaps: 0 };
  const out: AdaptState = { ...a, staffs, defenses: { ...b, next, lore: { ...b.lore, [design.id]: lore } } };
  return { ok: true, adapt: { ...out, defenses: withTeamCounts(out) }, teams: given };
}

/** Take a design (the user's gift) back out of these teams' books. Copies other staffs made stay theirs. */
export function takeBackDefense(a: AdaptState, id: string, teams: readonly TeamId[]): AdaptState {
  const staffs = { ...a.staffs };
  for (const t of teams) {
    const st = staffs[t];
    if (st?.defenseBook) staffs[t] = { ...st, defenseBook: st.defenseBook.filter((e) => !(e.origin === 'user' && e.design.id === id)) };
  }
  const out: AdaptState = { ...a, staffs };
  return a.defenses ? { ...out, defenses: withTeamCounts(out) } : out;
}

/** The teams whose books hold this design. */
export const teamsWithDefense = (a: AdaptState, id: string): TeamId[] =>
  Object.values(a.staffs).filter((s) => defenseEntriesOf(s).some((e) => e.design.id === id)).map((s) => s.teamId).sort();

/** The lore with each design's team count taken from the books (and peak and death kept up). */
export function withTeamCounts(a: AdaptState, year?: number): DefenseBook {
  const b = defenseBookOf(a), lore: Record<string, DefenseLore> = {};
  for (const [id, l] of Object.entries(b.lore)) lore[id] = { ...l, teams: 0 };
  for (const st of Object.values(a.staffs)) for (const e of defenseEntriesOf(st)) { const l = lore[e.design.id]; if (l) l.teams++; }
  for (const l of Object.values(lore)) {
    l.peakTeams = Math.max(l.peakTeams, l.teams);
    if (year !== undefined && l.teams === 0 && l.died === null) l.died = year;
    else if (l.teams > 0) l.died = null;
  }
  return { ...b, lore };
}

/**
 * Which design a staff plays on a snap, for the defense call it made: the first book entry that names the call's
 * package, else the first with no package, else none. No learning: a later PR chooses by film. (A staff's own whole
 * defenses, ./defense_evo.ts, are only ever weighed: in a league with that off they aren't played.)
 */
export function defenseDesignFor(staff: Pick<TeamStaff, 'defenseBook'>, call: { packageId: string }): DefenseDesign | null {
  const book = staff.defenseBook;
  if (!book?.length) return null;
  const plays = (e: DefenseBookEntry): boolean => e.origin === 'user' || !e.design.call;
  return (book.find((e) => plays(e) && e.design.packageId === call.packageId) ?? book.find((e) => plays(e) && e.design.packageId === undefined))?.design ?? null;
}

/** The packages each design in a book is played on (`defenseDesignFor` asked for every one): empty, and it never plays. */
export function packagesPlayed(staff: Pick<TeamStaff, 'defenseBook'>, packages: readonly string[]): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const e of staff.defenseBook ?? []) out[e.design.id] = [];
  for (const packageId of packages) { const d = defenseDesignFor(staff, { packageId }); if (d) out[d.id]!.push(packageId); }
  return out;
}

/** The snaps a design was played this season, league-wide, from the tape (`Tape.defDesigns`). */
export function defenseFilmOf(tape: Tape, id: string): number {
  let n = 0;
  for (const lines of Object.values(tape.defDesigns ?? {})) n += lines[id]?.[0] ?? 0;
  return n;
}

/** A book as saved JSON and back: every design is read through the codec (a bad one is dropped), the rest kept. */
export function readDefenseBook(raw: unknown): DefenseBook {
  const o = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  if (o['v'] !== DEFENSE_BOOK_VERSION || typeof o['lore'] !== 'object' || o['lore'] === null) return emptyDefenseBook();
  const lore: Record<string, DefenseLore> = {};
  for (const [id, l] of Object.entries(o['lore'] as Record<string, DefenseLore>)) {
    const d = readDefenseDesign((l as { design?: unknown })?.design).design;
    if (d) lore[id] = { ...l, design: d };
  }
  const next = typeof o['next'] === 'number' && o['next'] >= 1 ? Math.floor(o['next']) : 1;
  return { v: DEFENSE_BOOK_VERSION, next, lore, ...(typeof o['started'] === 'number' ? { started: o['started'] } : {}) };
}

export interface DefenseOffseason { defenses: DefenseBook; staffs: Record<TeamId, TeamStaff>; copied: number }

/**
 * The offseason's part for the defense book: the season's film is added to each design's lore, designs on film are
 * picked up by staffs that lack them (see the file's header), and the lore's team counts and deaths move on. `staffs`
 * are the offseason's staffs (only `teams` are worked; the rest are returned as given). Nothing happens, and the same
 * objects come back, for a league with no defense designs. `rate`: how fast the league's defenses learn (./speed.ts).
 */
export function defenseOffseason(a: AdaptState, staffs: Record<TeamId, TeamStaff>, tape: Tape, year: number, seed: number, teams: readonly TeamId[], base: GameConfig, proof: number, cfg: AdaptConfig, bcfg: DefenseBookConfig = DEFAULT_DEFENSE_BOOK, rate = 1): DefenseOffseason | null {
  if (!a.defenses) return null;
  const b = defenseBookOf(a), lore: Record<string, DefenseLore> = {};
  for (const [id, l] of Object.entries(b.lore)) lore[id] = { ...l, snaps: l.snaps + defenseFilmOf(tape, id) };
  const out = { ...staffs };
  let copied = 0;
  // Designs on film, the most played first (ties by id), each with the team that played it most.
  // (A whole defense, one with its own call, spreads by what it's worth on film instead: ./defense_evo.ts.)
  const onFilm = Object.keys(lore).filter((id) => !lore[id]!.design.call).map((id) => ({ id, snaps: defenseFilmOf(tape, id) })).filter((f) => f.snaps >= proof)
    .sort((x, y) => y.snaps - x.snaps || (x.id < y.id ? -1 : 1));
  for (const t of rate > 0 ? teams : []) {
    const st = out[t];
    if (!st) continue;
    const book = [...defenseEntriesOf(st)], have = new Set(book.map((e) => e.design.id));
    const copycat = st.style.copycat * rate, eager = Math.max(1, copycat), needs = eager > 1 ? proof / eager : proof, cap = eager > 1 ? Math.round(cfg.copy.max * eager) : cfg.copy.max;
    let n = 0;
    for (const f of onFilm) {
      if (n >= cap || givenIn(book) >= bcfg.max) break;
      if (have.has(f.id) || f.snaps < needs) continue;
      const design = lore[f.id]!.design;
      if (defenseLegalityOf(design, base).length) continue;
      if (hashUnit(seed, 'copyDefense', year, t, f.id) >= copycat) continue;
      const from = Object.entries(tape.defDesigns ?? {}).filter(([, m]) => m[f.id]).sort((x, y) => (y[1][f.id]![0] - x[1][f.id]![0]) || (x[0] < y[0] ? -1 : 1))[0]?.[0];
      book.push({ design, since: year, origin: 'copied', ...(from ? { from } : {}), ...(lore[f.id]!.turns ? { turns: true as const } : {}) });
      n++;
    }
    if (n) { out[t] = { ...st, defenseBook: book }; copied += n; }
  }
  const after: AdaptState = { ...a, staffs: out, defenses: { ...b, lore } };
  const defenses = withTeamCounts(after, year);
  // A design no team keeps for `forgetAfter` seasons is forgotten, unless it was ever in `notableTeams` books.
  for (const [id, l] of Object.entries(defenses.lore)) if (l.died !== null && year - l.died >= cfg.lore.forgetAfter && l.peakTeams < cfg.lore.notableTeams) delete defenses.lore[id];
  return { defenses, staffs: out, copied };
}
