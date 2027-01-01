/**
 * Defenses evolve the way offenses do (J, 2026-12-30: "Make defense evolve the way offense does"; docs/decisions/
 * defenses_evolve.md). Every staff holds a book of whole defenses (men, front, rush, coverage), and starts from the same
 * one (./defense_base.ts). Each offseason, as ./learn.ts does for plays:
 *
 * - **ideas** (./defense_mutate.ts) are drawn from its better defenses, two crossed or one edited, each for a situation
 *   where this defense was hurt and the kind of play that hurt it there;
 * - **practice** runs an idea beside the defense it came from, on the same snaps, in that situation: only the
 *   difference counts, so few snaps say a lot. It is kept on promise: plays' own margin and snaps, over its parent;
 * - **real games** decide. In a game the one chooser (./choose.ts) weighs each defense against the call as the
 *   coordinator makes it, by what each has given up in this situation against runs and passes. The worst go, and a
 *   defense that beats a staff's own middle one is copied.
 *
 * Film is by situation, kind of play and package (`evoKey`), beside the call as it is (`OWN`) on the same kind of snap,
 * so a defense played on third and long isn't blamed for third and long. Pure and seeded. Off: none of it happens.
 */
import { createPlay, defenseLayer, resolveConfig, type DeepPartial, type DefenseCall, type GameConfig, type LayeredConfig } from '../../../engine/src';
import { lineupFor, withPersonnel } from '../../franchise';
import { deriveSeed } from '../../franchise/seeds';
import { hashUnit } from '../../franchise/trade';
import type { TeamId } from '../../franchise/types';
import { seeded, type Rand } from '../../teams';
import type { Tape, TapeLine } from '../match';
import { chooseWeights, decisionKey, pickIndex, shrink, type Belief } from './choose';
import { BASE_DEFENSES, defenseFor } from './defense_base';
import type { DefenseBookEntry, DefenseLore } from './defense_book';
import { isDefenseLegal, type DefenseDesign } from './defense_design';
import { DEFAULT_DEFENSE_EVO, EVO_DECISION, type DefenseEvoConfig } from './defense_evo_config';
import { placedLayer } from './defense_ideas';
import { defenseIdeaFrom, defenseText, type DeepSeat } from './defense_mutate';
import type { EpModel, EpaConfig } from './epa';
import { playKindOf } from './play_kinds';
import type { HitSpot } from './landing';
import type { PracticeMemo, PracticePrep } from './learn';
import { playName } from './names';
import { repEpa, type Rep } from './practice_rep';
import { callInputs, carrierIdOf, compileProgram, motionsOf, type PlayProgram } from './program';
import { DEFAULT_CALLER_CONFIG, callKey, chooserOf, filmByCall, type CallerConfig, type TeamStaff } from './staff';

// --- Film -------------------------------------------------------------------------------------------------------------

/** The option that is the coordinator's call as it is. */
export const OWN = 'own';
export type PlayKind = 'run' | 'pass';
/** A film cell: the situation, the kind of play and the package (`late-long:pass:nickel`). */
export const evoCell = (sit: string, kind: PlayKind, packageId: string): string => `${sit}:${kind}:${packageId}`;
export const evoKey = (cell: string, option: string): string => decisionKey(EVO_DECISION, cell, option);
const PREFIX = `${EVO_DECISION}@`;

/** What each team's defense faced and gave up (`Tape.faced`): by situation and kind of play (./play_kinds.ts). */
export const facedKey = (sit: string, playKind: string): string => `${sit}|${playKind}`;

/** Film by option, then by cell; `ALL` pools every option's. */
type EvoFilm = ReadonlyMap<string, ReadonlyMap<string, Belief>>;
const ALL = '*';
function evoFilm(decisions: Readonly<Record<string, Belief>> | undefined): EvoFilm {
  const out = new Map<string, Map<string, Belief>>();
  for (const [k, b] of Object.entries(decisions ?? {})) {
    if (!k.startsWith(PREFIX)) continue;
    const bar = k.indexOf('|'), id = k.slice(bar + 1);
    let m = out.get(id);
    if (!m) out.set(id, (m = new Map()));
    m.set(k.slice(PREFIX.length, bar), b);
  }
  const all = new Map<string, Belief>();
  for (const cells of out.values()) for (const [cell, b] of cells) { const x = all.get(cell) ?? [0, 0]; all.set(cell, [x[0] + b[0], x[1] + b[1]]); }
  return out.set(ALL, all);
}

/** What a staff's film says of its defenses, worked out once (a game's staff doesn't change while it is played). */
export interface EvoMemo { film: EvoFilm | null; edges: CallEdge | null; adds: Map<string, number>; book: readonly DefenseBookEntry[] | null; runs: number | null; /** What it starts with (`startingShare`), for a staff with no book of its own yet. */ start?: readonly DefenseBookEntry[] }
export const evoMemo = (start?: readonly DefenseBookEntry[]): EvoMemo => ({ film: null, edges: null, adds: new Map(), book: null, runs: null, ...(start ? { start } : {}) });

/** The share of all the film that is runs (half, with none). */
function runsOnFilm(film: EvoFilm): number {
  let runs = 0, all = 0;
  for (const [cell, b] of film.get(ALL) ?? []) { all += b[0]; if (cell.includes(':run:')) runs += b[0]; }
  return all > 0 ? runs / all : 0.5;
}
/** The share of an offense's plays (`mix`, by play) that are runs; null when none of them is in its book. */
export function runShareOf(mix: Readonly<Record<string, number>>, book: TeamStaff['book']): number | null {
  let runs = 0, all = 0;
  for (const e of book) { const n = mix[e.program.id] ?? 0; all += n; if (e.program.kind === 'run') runs += n; }
  return all > 0 ? runs / all : null;
}

/**
 * What a defense's snaps in a cell are held against, EPA a snap. One with its own call: what every defense in the league
 * gives up there, the same average its call's worth is measured from (`callEdges`). One laid on the coordinator's call:
 * what that gives up as it is; with little film of it, again what all of them do (third and long costs everyone).
 */
function heldTo(film: EvoFilm, d: DefenseDesign, cell: string, c: DefenseEvoConfig['call']): number {
  const all = film.get(ALL)?.get(cell), usual = all && all[0] > 0 ? all[1] / all[0] : 0;
  return d.call ? usual : shrink(film.get(OWN)?.get(cell), usual, c.sitPriorSnaps);
}

/**
 * What each coverage and blitz count saves beside the average call, EPA a snap, by all the film there is of it (the
 * coordinator's own: `TeamStaff.defense`): in a situation (as `callCounter` reads it), or over all of them (`null`).
 * A defense starts from what its call is known to be worth, so its own few snaps only have to say what its front, its
 * blitz and its jobs add to that.
 */
type CallEdge = (d: DefenseDesign, sit: string | null) => number;
function callEdges(defense: TeamStaff['defense'], c: DefenseEvoConfig['call']): CallEdge {
  const by = filmByCall(defense), sum = (xs: Iterable<Belief>): Belief => { const all: Belief = [0, 0]; for (const b of xs) { all[0] += b[0]; all[1] += b[1]; } return all; };
  const usual = shrink(sum(by.values()), 0, c.priorSnaps), known = new Map<string, number>(), offsets = new Map<string, number>();
  const offsetIn = (sit: string): number => {
    let o = offsets.get(sit);
    if (o === undefined) offsets.set(sit, (o = shrink(sum(Object.entries(defense).filter(([k]) => k.endsWith(`@${sit}`) && k.indexOf('|') < 0).map(([, b]) => b)), usual, c.priorSnaps) - usual));
    return o;
  };
  return (d, sit) => {
    if (!d.call) return 0;
    const key = callKey(d.call), at = `${key}@${sit ?? ''}`;
    let v = known.get(at);
    if (v === undefined) {
      const mean = by.has(key) ? shrink(by.get(key), usual, c.priorSnaps) : usual;
      known.set(at, (v = sit === null ? usual - mean : usual - mean - (shrink(defense[`${key}@${sit}`], mean + offsetIn(sit), c.sitPriorSnaps) - mean - offsetIn(sit))));
    }
    return v;
  };
}
/** What a staff's film says each of its defenses saves beside the average call: in a situation, or over all of them (`null`). */
export function bookWorth(staff: Pick<TeamStaff, 'decisions' | 'defense'>, c: DefenseEvoConfig['call']): (e: Pick<DefenseBookEntry, 'design' | 'start' | 'drawn'>, sit: string | null) => number {
  const film = evoFilm(staff.decisions), edges = callEdges(staff.defense, c);
  return (e, sit) => edges(e.design, sit) + addsOn(film, e.design, edges, e.start ?? 0, c, e.drawn) + (sit !== null && e.drawn?.sit === sit ? e.drawn.gain : 0);
}
const sitOf = (cell: string): string => cell.slice(0, cell.indexOf(':'));

/**
 * What a defense saves beyond its own call (`edge`: what that is known to save there), EPA a snap beside the call as it is on the same kind of snap (above 0: gives up less): its film
 * over every cell, shrunk toward what it was thought to add when it joined the book. `drawn`: leave out what it was
 * expected to save in its own situation, so that isn't counted twice.
 */
function addsOn(film: EvoFilm, d: DefenseDesign, edge: CallEdge, start: number, c: DefenseEvoConfig['call'], drawn?: DefenseBookEntry['drawn']): number {
  let n = 0, saved = 0;
  for (const [cell, b] of film.get(d.id) ?? []) { n += b[0]; saved += b[0] * (heldTo(film, d, cell, c) - edge(d, sitOf(cell)) - (drawn && cell.startsWith(`${drawn.sit}:`) ? drawn.gain : 0)) - b[1]; }
  return shrink([n, saved], start, c.priorSnaps);
}

// --- The book ---------------------------------------------------------------------------------------------------------

/** A whole defense: its package and its call are its own. */
const whole = (d: DefenseDesign): boolean => d.packageId !== undefined && d.call !== undefined;
/** One a staff keeps for itself and weighs by film (not the user's, nor a copy of his): nobody's card, and played only while defenses evolve. */
export const evolved = (e: Pick<DefenseBookEntry, 'origin' | 'turns' | 'design'>): boolean => e.origin !== 'user' && !!e.turns && whole(e.design);
/** Every defense a staff can start with. */
export const startingBook = (since: number): DefenseBookEntry[] => BASE_DEFENSES.map((b) => ({ design: b.design, since, origin: 'base', turns: true }));
const STARTING = startingBook(0), MEANT = new Map(BASE_DEFENSES.map((b) => [b.design.id, new Set<string>(b.answers.when)]));
const isMeant = (id: string, sit: string, moments: readonly string[]): boolean => { const when = MEANT.get(id); return !when || when.has(sit) || moments.some((m) => when.has(m)); };
/**
 * A staff's own share of them, drawn for it once and the same whenever it is asked: `startShare` of each package's (and
 * at least two), as this game can play them (./defense_base.ts `defenseFor`). So the staffs of a league start apart, and
 * what one has another can learn.
 */
export function startingShare(seed: number, team: TeamId, base: GameConfig, since: number, cfg: DefenseEvoConfig = DEFAULT_DEFENSE_EVO): DefenseBookEntry[] {
  const all = BASE_DEFENSES.flatMap((b) => { const design = defenseFor(b.design, base); return design ? [design] : []; }), out: DefenseDesign[] = [];
  for (const pkg of new Set(all.map((d) => d.packageId!))) {
    const here = all.filter((d) => d.packageId === pkg).map((d) => ({ d, r: hashUnit(seed, 'startingShare', team, d.id) })).sort((x, y) => x.r - y.r || (x.d.id < y.d.id ? -1 : 1));
    out.push(...here.slice(0, Math.max(2, Math.round(here.length * cfg.book.startShare))).map((x) => x.d));
  }
  return out.map((design) => ({ design, since, origin: 'base', turns: true }));
}
/** The defenses a staff calls from: its book's whole ones that aren't the user's gifts, or before its first offseason what it starts with. */
export function evoBookOf(staff: Pick<TeamStaff, 'defenseBook'>, start: readonly DefenseBookEntry[] = STARTING): readonly DefenseBookEntry[] {
  const mine = (staff.defenseBook ?? []).filter((e) => e.origin !== 'user' && whole(e.design));
  return mine.length ? mine : start;
}

/** Spots and jobs without a coverage of their own, that aren't the user's gift (a copy of one): laid on the coordinator's call, and weighed like the rest. One whose owner said when it is played (`use`) is played by that, or not at all. */
const looseOf = (staff: Pick<TeamStaff, 'defenseBook'>): DefenseBookEntry[] => (staff.defenseBook ?? []).filter((e) => e.origin !== 'user' && !e.use && !whole(e.design));

// --- The call ---------------------------------------------------------------------------------------------------------

/** What a staff called: one of its defenses, or (null) the coordinator's call as it is. */
export interface EvoPick { entry: DefenseBookEntry | null }

/**
 * The staff's choice on a snap, after the coordinator's call (`call`: the package stays his). `runs`: the share of this
 * offense's plays that are runs (null: nothing known of it). Before any film the book has `call.share` of the snaps,
 * shared as the coordinator's own rule weighs each one's coverage and blitzers here (`odds`: `callOptions` by `callKey`).
 * `calls`: what each coverage and blitz count is worth here against this offense, beside what the coordinator would call
 * (`callCounter`'s `note.values`): a defense is worth that, plus what its film says it adds to it. `moments`: what this
 * snap is beside its situation (`goalLine`, `twoMinute`: ./defense_base.ts), for the starting defenses meant for one.
 */
export function pickDefense(staff: Pick<TeamStaff, 'defenseBook' | 'decisions' | 'defense' | 'style'>, call: Pick<DefenseCall, 'packageId'>, sit: string, runs: number | null, odds: ReadonlyMap<string, number>, calls: ReadonlyMap<string, number>, moments: readonly string[], draw: number, allowed: (d: DefenseDesign) => boolean, cfg: DefenseEvoConfig = DEFAULT_DEFENSE_EVO, caller: CallerConfig = DEFAULT_CALLER_CONFIG, memo: EvoMemo = evoMemo()): EvoPick {
  const c = cfg.call, book = (memo.book ??= [...evoBookOf(staff, memo.start), ...looseOf(staff)]).filter((e) => (e.design.packageId ?? call.packageId) === call.packageId && allowed(e.design));
  if (!book.length || !(c.share > 0)) return { entry: null };
  const film = (memo.film ??= evoFilm(staff.decisions)), edges = (memo.edges ??= callEdges(staff.defense, c));
  const cells = (['run', 'pass'] as const).map((k) => evoCell(sit, k, call.packageId));
  const seen = cells.map((x) => film.get(OWN)?.get(x)?.[0] ?? 0), all = seen[0]! + seen[1]!;
  // How often a run comes here: the league's film of this situation, leaned the way this offense leans.
  const usual = (memo.runs ??= runsOnFilm(film)), run = Math.max(0, Math.min(1, (all > 0 ? seen[0]! / all : usual) + (runs === null ? 0 : runs - usual))), shares = [run, 1 - run];
  const values = book.map((e) => {
    const id = e.design.id, edge = edges(e.design, sit), here = e.design.call ? calls.get(callKey(e.design.call)) ?? 0 : 0;
    let w = memo.adds.get(id);
    if (w === undefined) memo.adds.set(id, (w = addsOn(film, e.design, edges, e.start ?? 0, c, e.drawn)));
    // What practice showed counts only where it was shown.
    const first = w + (e.drawn?.sit === sit ? e.drawn.gain : 0);
    // What a tryout showed there, all told: what its film is pulled toward, so a season's snaps can still say otherwise.
    const tried = e.tried?.[sit], from = tried ? shrink([tried[0], tried[0] * (tried[1] - here)], first, c.triedPriorSnaps) : first;
    return cells.reduce((sum, cell, i) => { const b = film.get(id)?.get(cell) ?? [0, 0]; return sum + shares[i]! * shrink([b[0], b[0] * (heldTo(film, e.design, cell, c) - edge) - b[1]], from, c.sitPriorSnaps); }, here);
  });
  // One of the starting defenses is called less where it isn't meant for (./defense_base.ts `answers`): film decides from there.
  // A call his rule never makes (more blitzers than he sends) is weighed as the least likely one he does; a design with no
  // call of its own goes on whatever he called, so it is weighed as an average one.
  const rated = [...odds.values()], least = Math.min(...rated), average = rated.reduce((x, y) => x + y, 0) / rated.length, rule = book.map((e) => (!rated.length ? 1 : e.design.call ? odds.get(callKey(e.design.call)) ?? least : average) * (isMeant(e.design.id, sit, moments) ? 1 : c.offMoment)), ruled = rule.reduce((x, y) => x + y, 0), share = Math.min(1, c.share * (c.byStyle && rated.length ? Math.min(1, Math.max(...book.map((e) => (e.design.call ? odds.get(callKey(e.design.call)) ?? least : average))) / Math.max(...rated)) : 1));
  const w = chooseWeights([1 - share, ...rule.map((x) => (share * x) / ruled)], [0, ...values], chooserOf(staff.style), { ...caller.adaptive, perEpa: c.perEpa, explore: c.explore });
  return { entry: book[pickIndex(w, draw) - 1] ?? null };
}

/** The engine's call for a whole defense. */
export const callOf = (d: DefenseDesign): DefenseCall => ({ packageId: d.packageId!, coverage: d.call!.coverage, blitzers: d.call!.blitzers });

// --- Practice ---------------------------------------------------------------------------------------------------------

const SEATS = new WeakMap<GameConfig, Map<string, readonly DeepSeat[]>>();
/** How a package's men line up against a standard offense strong to the right: what a defense is drawn on. */
export function deepSeats(base: GameConfig, packageId: string): readonly DeepSeat[] {
  let m = SEATS.get(base);
  if (!m) SEATS.set(base, (m = new Map()));
  let seats = m.get(packageId);
  if (!seats) {
    const s = createPlay(resolveConfig(base, { formation: { defensePackageId: packageId, defenseSpots: null, mirror: false } }), { seed: 1, down: 1, distance: 10, yardsToGoal: 60 });
    m.set(packageId, (seats = s.disks.filter((d) => d.side === 'defense').map((d) => ({ seat: Number(d.id.slice(1)), role: d.role as DeepSeat['role'], x: d.home.x - s.spotX, y: d.home.y - s.losY }))));
  }
  return seats;
}

/** A play on the season's film: what it is, its kind, how often the league ran it. */
export interface FacedPlay { program: PlayProgram; playKind: string; snaps: number }
/** What an idea is for: a situation, and the kind of play that hurt this defense there. */
export interface Aim { sit: string; playKind: string }

interface Cell extends Aim { snaps: number; epa: number }
const cellsOf = (faced: Readonly<Record<string, TapeLine>> | undefined): Cell[] =>
  Object.entries(faced ?? {}).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, l]) => { const bar = k.indexOf('|'); return { sit: k.slice(0, bar), playKind: k.slice(bar + 1), snaps: l[0], epa: l[5] / 100 }; });

/** Down, distance and spot for a practice snap in a situation (the engine's own bands). */
function spotIn(sit: string, base: GameConfig, r: Rand): { down: number; distance: number; yardsToGoal: number } {
  const [when, band] = sit.split('-') as [string, string], c = base.defenseCaller, downs = base.sport.series.downsPerSeries, lateFrom = Math.max(2, downs - 1);
  const down = when === 'late' ? lateFrom : 1 + Math.floor(r() * (lateFrom - 1)), first = base.sport.series.yardsForFirstDown;
  const lo = band === 'short' ? 1 : band === 'medium' ? c.shortYardageYds + 1 : c.longYardageYds, hi = band === 'short' ? c.shortYardageYds : band === 'medium' ? c.longYardageYds - 1 : Math.max(first, c.longYardageYds + 3);
  const distance = band === 'long' && when === 'early' ? Math.max(first, lo) : Math.max(1, Math.round(lo + r() * Math.max(0, hi - lo)));
  return { down, distance, yardsToGoal: Math.max(distance, 20 + Math.floor(r() * 60)) };
}

export interface PracticeField { prep: PracticePrep; faced: readonly { sit: string; playKind: string; snaps: number }[]; plays: readonly FacedPlay[]; ep: EpModel; ecfg: EpaConfig; mastery: number; caller: CallerConfig }

/**
 * Practice snap `i` of an aim: the situation, and a play as the league runs it: of the kind it is aimed at for
 * `aimedShare` of them, else of any kind this defense faced there, as often as it did. Null: nothing to run.
 */
export const practiceSnap = (f: PracticeField, aim: Aim, seed: number, i: number, aimedShare: number): ((d: DefenseDesign | DefenseCall) => Rep) | null => facedSnap(f, aim, seed, i, aimedShare)?.rep ?? null;
/** The same snap, with its down and the offense's settings for whoever calls something against it. */
export function facedSnap(f: PracticeField, aim: Aim, seed: number, i: number, aimedShare: number): { rep: (d: DefenseDesign | DefenseCall) => Rep; setup: { seed: number; down: number; distance: number; yardsToGoal: number }; offense: DeepPartial<LayeredConfig> } | null {
  const { base, rc, lineups } = f.prep;
  if (!lineups) return null;
  const s = deriveSeed(seed, i), r = seeded(s), sit = spotIn(aim.sit, base, r), u = r();
  const there = f.faced.filter((c) => c.sit === aim.sit && f.plays.some((p) => p.playKind === c.playKind));
  // The aimed snaps are spread evenly through the practice, so a short one has its share of both.
  const aimed = there.length === 0 || Math.floor((i + 1) * aimedShare) > Math.floor(i * aimedShare);
  const playKind = aimed ? aim.playKind : there[pickIndex(there.map((c) => c.snaps), u)]!.playKind;
  const pool = f.plays.filter((p) => p.playKind === playKind);
  if (!pool.length) return null;
  const { program } = pool[pickIndex(pool.map((p) => p.snaps), r())]!, layer = compileProgram(program, f.mastery, s ^ 0x2545f491, f.caller.mastery), setup = { seed: s, ...sit };
  const rep = (d: DefenseDesign | DefenseCall): Rep => {
    const config = playedWith(base, layer, d, setup);
    const men = withPersonnel(config, setup, lineupFor(lineups[0], 'offense', setup, d.packageId!), lineupFor(lineups[1], 'defense', setup, d.packageId!));
    return { drive: rc, config, setup: men.setup, inputs: callInputs(program.id, carrierIdOf(program), motionsOf(program)) };
  };
  return { rep, setup, offense: layer };
}

/** The snap's settings with a whole defense on it, turned to the side the offense is strong on. */
function playedWith(base: GameConfig, offense: DeepPartial<LayeredConfig>, d: DefenseDesign | DefenseCall, setup: { seed: number; down: number; distance: number; yardsToGoal: number }) {
  if (!('men' in d)) return resolveConfig(base, offense, defenseLayer(d));
  const call = defenseLayer(callOf(d)), plain = resolveConfig(base, offense, call), on = placedLayer(d, deepSeats(base, d.packageId!), createPlay(plain, setup));
  return on ? resolveConfig(base, offense, call, on as DeepPartial<LayeredConfig>) : plain;
}

/** An idea's practice: snaps, and what it gave up beyond its parent on them (sum, sum of squares; below 0: less). */
export type Paired = [snaps: number, diff: number, sq: number];

/** Practice snaps `from` to `to` of an idea beside its parent, added onto `into`. */
export function practicePaired(f: PracticeField, aim: Aim, idea: DefenseDesign, parent: DefenseDesign, seed: number, from: number, to: number, aimedShare: number, into: Paired = [0, 0, 0]): Paired {
  let [n, diff, sq] = into;
  for (let i = from; i < to; i++) {
    const rep = practiceSnap(f, aim, seed, i, aimedShare);
    if (!rep) continue;
    const d = repEpa(rep(idea), f.ep, f.ecfg) - repEpa(rep(parent), f.ep, f.ecfg);
    n++; diff += d; sq += d * d;
  }
  return [n, diff, sq];
}

/** Did an idea do on fresh snaps what its first look promised? */
export function holdsUp([n, diff, sq]: Readonly<Paired>, c: Pick<DefenseEvoConfig['invent']['confirm'], 'keepMargin' | 'errors'>): boolean {
  const saves = -diff / n, error = n > 1 ? Math.sqrt(Math.max(0, sq - (diff * diff) / n) / (n - 1) / n) : Infinity;
  return saves >= c.keepMargin && saves >= c.errors * error;
}

// --- The offseason ------------------------------------------------------------------------------------------------------

export interface EvoOffseason {
  /** The staff after film study (its `decisions` hold every defense's film in the league). */
  staff: TeamStaff;
  prep: PracticePrep;
  /** What this defense faced last season (`Tape.faced`), and where throws came down on it (./landing.ts). */
  faced: Readonly<Record<string, TapeLine>> | undefined;
  hits: readonly HitSpot[];
  plays: readonly FacedPlay[];
  /** Every defense in the league with its life so far, and who played what last season (`Tape.defDesigns`). */
  lore: Readonly<Record<string, DefenseLore>>;
  played: Tape['defDesigns'];
  leagueSnaps: number;
  year: number;
  seed: number;
  ruleChange: boolean;
  /** How fast the league's defenses adapt (./speed.ts; 1: as ever): × its ideas and its copying. Its film is read at that rate already. */
  rate: number;
  ep: EpModel;
  ecfg: EpaConfig;
  mastery: number;
  /** Snaps of a defense this staff has seen, and how many it needs to copy one. Absent: the league's (`played`), and the league's bar. */
  seen?: (id: string) => number;
  proof?: number;
  /** Names already used in the league; a new defense's is added. */
  names: Set<string>;
  memo?: PracticeMemo;
}
export interface EvoReport { tried: number; cut: number; kept: number; copied: number; dropped: number }
export interface EvoResult { book: DefenseBookEntry[]; born: DefenseLore[]; report: EvoReport }

const r2 = (v: number): number => Math.round(v * 100) / 100 || 0, r3 = (v: number): number => Math.round(v * 1000) / 1000 || 0;

/** One staff's offseason with its defenses: copies, ideas, the trim. */
export function evolveDefenses(p: EvoOffseason, cfg: DefenseEvoConfig = DEFAULT_DEFENSE_EVO, caller: CallerConfig = DEFAULT_CALLER_CONFIG): EvoResult {
  const { staff, prep, year, seed } = p, t = staff.teamId, { base } = prep, report: EvoReport = { tried: 0, cut: 0, kept: 0, copied: 0, dropped: 0 }, born: DefenseLore[] = [];
  const theirs = (staff.defenseBook ?? []).filter((e) => e.origin === 'user' || !whole(e.design));
  const legal = (d: DefenseDesign): boolean => base.formation.defensePackages.some((x) => x.id === d.packageId) && isDefenseLegal(d, base);
  const held = (staff.defenseBook ?? []).filter((e) => e.origin !== 'user' && whole(e.design));
  let book = held.some((e) => legal(e.design)) ? [...held] : [...held, ...startingShare(seed, t, base, year - 1, cfg).filter((e) => !held.some((h) => h.design.id === e.design.id))];
  // What a defense saves beside the plain call: what its own call is known to, plus what it adds.
  const film = evoFilm(staff.decisions), edges = callEdges(staff.defense, cfg.call), start = new Map(book.map((e) => [e.design.id, { d: e.design, start: e.start ?? 0 }]));
  const worth = (id: string): number => { const x = start.get(id) ?? { d: p.lore[id]!.design, start: p.lore[id]!.start ?? 0 }; return edges(x.d, null) + addsOn(film, x.d, edges, x.start, cfg.call); };
  const best = (xs: readonly DefenseBookEntry[]): DefenseBookEntry[] => [...xs].sort((x, y) => worth(y.design.id) - worth(x.design.id) || (x.design.id < y.design.id ? -1 : 1));

  // Copy: a defense with the film to prove it that beats this staff's own middle one.
  const snapsOf = p.seen ?? ((id: string): number => Object.values(p.played ?? {}).reduce((n, m) => n + (m[id]?.[0] ?? 0), 0));
  const ranked = best(book), middle = ranked.length ? worth(ranked[Math.floor(ranked.length / 2)]!.design.id) : 0, have = new Set(book.map((e) => e.design.id));
  const copycat = staff.style.copycat * p.rate, eager = Math.max(1, copycat), proof = p.proof ?? Math.max(cfg.copy.minProof, cfg.copy.proofShare * p.leagueSnaps) / eager, most = Math.round(cfg.copy.max * eager);
  const wanted = Object.entries(p.lore).filter(([id, l]) => !l.user && whole(l.design) && !have.has(id) && snapsOf(id) >= proof && worth(id) > middle + cfg.copy.margin && legal(l.design))
    .sort(([x], [y]) => worth(y) - worth(x) || (x < y ? -1 : 1));
  for (const [id, l] of wanted) {
    if (report.copied >= most) break;
    if (hashUnit(seed, 'copyEvo', year, t, id) >= copycat) continue;
    const from = Object.entries(p.played ?? {}).filter(([x, m]) => x !== t && m[id]).sort((x, y) => y[1][id]![0] - x[1][id]![0] || (x[0] < y[0] ? -1 : 1))[0]?.[0];
    book.push({ design: l.design, since: year, origin: 'copied', turns: true, ...(from ? { from } : {}), ...(l.parent ? { parent: l.parent } : {}), ...(l.start !== undefined ? { start: l.start } : {}), ...(l.drawn ? { drawn: l.drawn } : {}) });
    report.copied++;
  }

  // Ideas: each for a situation and a kind of play that cost this defense, the costliest most often.
  const cells = cellsOf(p.faced).filter((c) => p.plays.some((x) => x.playKind === c.playKind)), hurt = cells.filter((c) => c.epa > 0), aims = hurt.length ? hurt : cells;
  const f: PracticeField = { prep, faced: cells, plays: p.plays, ep: p.ep, ecfg: p.ecfg, mastery: p.mastery, caller };
  const ideas = !aims.length || !prep.lineups ? 0 : Math.min(cfg.invent.maxTried, Math.round(cfg.invent.maxIdeas * staff.style.curiosity * p.rate * (p.ruleChange ? cfg.invent.ruleChangeBoost : 1)));
  const rand = seeded(deriveSeed(seed, 'evoIdeas', year, t)), full = cfg.invent.snaps, screen = cfg.invent.screen.snaps > 0 && cfg.invent.screen.snaps < full ? cfg.invent.screen.snaps : 0;
  const better = (xs: readonly DefenseBookEntry[]): DefenseDesign[] => best(xs).slice(0, Math.max(cfg.mutate.minParents, Math.ceil(xs.length * cfg.mutate.parentShare))).map((e) => e.design);
  const usable = book.filter((e) => legal(e.design)), partners = better(usable), packages = [...new Set(usable.map((e) => e.design.packageId!))].sort();
  // How often each package is on the field in a situation, by the league's film: an idea is drawn for men who will be out there.
  const outThere = (sit: string): number[] => packages.map((x) => { let n = 0; for (const kind of ['run', 'pass'] as const) n += film.get(ALL)?.get(evoCell(sit, kind, x))?.[0] ?? 0; return n; });
  const known = new Set(book.map((e) => defenseText(e.design)));
  for (let i = 0; i < ideas; i++) {
    const c = aims[pickIndex(aims.map((x) => (hurt.length ? x.epa : x.snaps)), rand())]!, aim: Aim = { sit: c.sit, playKind: c.playKind }, id = `def.${t}.${year}.${i}`;
    const use = outThere(aim.sit), packageId = packages[pickIndex(use.some((n) => n > 0) ? use : packages.map(() => 1), rand())];
    const made = defenseIdeaFrom(better(usable.filter((e) => e.design.packageId === packageId)), partners, id, rand, { seatsOf: (x) => deepSeats(base, x), base, hits: p.hits }, cfg.mutate);
    if (!made || known.has(defenseText(made.idea))) continue;
    report.tried++;
    const pseed = deriveSeed(seed, 'evoPractice', year, t, i), key = `evo|${t}|${pseed}|${aim.sit}|${aim.playKind}|${defenseText(made.idea)}|${defenseText(made.from)}`;
    const practiced = (from: number, to: number, into: Paired, fresh = false): Paired => {
      const k = `${key}|${fresh ? 'fresh ' : ''}${from}-${to}`, hit = p.memo?.get(`${k}|n`);
      if (hit !== undefined) return [hit, p.memo!.get(`${k}|d`)!, p.memo!.get(`${k}|q`)!];
      const x = practicePaired(f, aim, made.idea, made.from, fresh ? deriveSeed(pseed, 'fresh') : pseed, from, to, fresh ? 0 : cfg.invent.aimedShare, into);
      p.memo?.set(`${k}|n`, x[0]).set(`${k}|d`, x[1]).set(`${k}|q`, x[2]);
      return x;
    };
    // Gives up at least `keepMargin` less than its parent: kept on that promise. One far short of it early goes now.
    let x: Paired = [0, 0, 0];
    if (screen) { x = practiced(0, screen, x); if (!x[0] || x[1] / x[0] > cfg.invent.screen.margin - cfg.invent.keepMargin) { report.cut++; continue; } }
    x = practiced(screen, full, x);
    if (!x[0] || x[1] / x[0] > -cfg.invent.keepMargin) continue;
    // The first look had to be good for it to get here: where there is a second, only that one counts.
    const again = cfg.invent.confirm;
    if (again.snaps > 0) { x = practiced(0, again.snaps, [0, 0, 0], true); if (!x[0] || !holdsUp(x, again)) continue; }
    // Believed to add to its call what its parent adds to its own, and in its own situation a little more: what practice showed, well doubted (`doubtSnaps`).
    const was = book.find((e) => e.design.id === made.from.id)!, worthNow = r3(addsOn(film, was.design, edges, was.start ?? 0, cfg.call, was.drawn));
    const drawn = { sit: aim.sit, gain: r3((was.drawn?.sit === aim.sit ? was.drawn.gain : 0) - shrink([x[0], x[1]], 0, again.snaps > 0 ? again.doubtSnaps : cfg.invent.doubtSnaps)) }, design: DefenseDesign = { ...made.idea, name: playName(rand, p.names) };
    p.names.add(design.name);
    known.add(defenseText(design));
    start.set(id, { d: design, start: worthNow });
    book.push({ design, since: year, origin: 'invented', turns: true, parent: made.from.id, start: worthNow, drawn, practiced: [x[0], r2(x[1]), r2(x[2])] });
    born.push({ design, by: t, born: year, died: null, teams: 1, peakTeams: 1, snaps: 0, turns: true, parent: made.from.id, ...(made.crossed ? { crossed: made.crossed } : {}), aim, start: worthNow, drawn });
    report.kept++;
  }

  // The trim: one the rules no longer allow first, then the worst on film; never a package's last few that can be played,
  // never one that hasn't had a season.
  const playable = new Set(book.filter((e) => legal(e.design)));
  while (book.length > cfg.book.max) {
    const left = new Map<string, number>(), old = book.filter((e) => e.since < year);
    for (const e of book) if (playable.has(e)) left.set(e.design.packageId!, (left.get(e.design.packageId!) ?? 0) + 1);
    const worst = best(old.filter((e) => !playable.has(e))).at(-1) ?? best(old.filter((e) => left.get(e.design.packageId!)! > cfg.book.keepPackage)).at(-1);
    if (!worst) break;
    book = book.filter((e) => e !== worst);
    report.dropped++;
  }
  return { book: [...theirs, ...book], born, report };
}

/** A staff's film without the defenses it doesn't hold (they were read to choose what to copy): a save stays small. */
export function forgetOthers(staff: TeamStaff): TeamStaff {
  if (!staff.decisions) return staff;
  const mine = new Set([OWN, ...evoBookOf(staff).map((e) => e.design.id), ...looseOf(staff).map((e) => e.design.id)]);
  return { ...staff, decisions: Object.fromEntries(Object.entries(staff.decisions).filter(([k]) => !k.startsWith(PREFIX) || mine.has(k.slice(k.indexOf('|') + 1)))) };
}

/** The league's plays as practice runs them. */
export const facedPlays = (plays: readonly { program: PlayProgram; snaps: number }[]): FacedPlay[] => plays.filter((x) => x.snaps > 0).map((x) => ({ ...x, playKind: playKindOf(x.program) }));
/** The lives of the starting defenses, as this game can play them (how many teams hold each is counted with the rest: ./defense_book.ts). */
export const baseLore = (year: number, base: GameConfig): Record<string, DefenseLore> =>
  Object.fromEntries(BASE_DEFENSES.flatMap((b) => { const design = defenseFor(b.design, base); return design ? [[design.id, { design, by: null, born: year, died: null, teams: 0, peakTeams: 0, snaps: 0, turns: true as const }]] : []; }));
