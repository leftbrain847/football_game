/**
 * A staff's new plays, practiced honestly (lane NP; docs/decisions/honest_practice.md): in place of the whole of classic's
 * inventing for one staff's summer. Classic judges an idea on 32 snaps, which is mostly luck, and keeps that lucky score
 * as film. Here:
 *
 * - **The defense is the one this staff has met.** Each snap's coverage and rushers are drawn from what its own offense was
 *   called against this season with the idea's backs, tight ends and receivers out there (`metCalls`), at every setting
 *   of the coaches slider; not from the engine's default caller, nor from what its own defense calls.
 * - **The yardstick takes the same snaps.** The best play of its kind in the book: same downs, spots and luck, and the
 *   calls its own personnel meets. What is judged is the difference, snap by snap.
 * - **A good first look earns a second one.** An idea that isn't beaten at the first look is tried on fresh snaps, and
 *   those alone decide, by how far ahead it is and how sure that is. They alone become its film.
 * - **What stood out in the matrix gives ideas** (./matrix/memory.ts `findingsFor`): some ideas start from plays of that sort.
 *
 * It may write to `lore`, `names` and `report`, and gives back the staff and its book. Null: classic's way. Pure and seeded.
 */
import type { DeepPartial, GameConfig } from '../../../engine/src';
import { deriveSeed } from '../../franchise/seeds';
import type { FranchiseState, TeamId } from '../../franchise/types';
import { seeded } from '../../teams';
import type { AdaptConfig, OffseasonReport, PlayLore, PracticeMemo, PracticePrep } from '../adapt/learn';
import { programLegal } from '../adapt/legality/view';
import type { EpModel } from '../adapt/epa';
import { ideaFrom, type MutateConfig } from '../adapt/mutate';
import { playName } from '../adapt/names';
import type { PlayProgram } from '../adapt/program';
import { ratesOf } from '../adapt/speed';
import { bookMean, callKey, callOptions, offenseView, scoreOf, type BookEntry, type TeamStaff } from '../adapt/staff';
import type { GameSimConfig } from '../config';
import type { IdeaBar } from './config';
import type { Tape } from '../match';
import { allCalls, callAt } from './matrix/calls';
import { DEFAULT_MATRIX_CONFIG } from './matrix/config';
import { gapOf, type Gap } from './matrix/find';
import { findingsFor } from './matrix/memory';
import { matrixSnap, type MatrixPrep } from './matrix/practice';
import { playFacts, type MatrixCall } from './matrix/table';
import { groupOf, type LearningNow } from './state';

export interface HonestConfig {
  /** First look: the idea and its yardstick each take this many practices (`AdaptConfig.invent.snaps`, 32 snaps). */
  look: number;
  /** The idea goes on to fresh snaps when the first look has it at least this far ahead (EPA a snap; negative: behind). */
  goOn: number;
  /** Practices each then takes on fresh snaps: these alone decide, and are the idea's film. */
  confirm: number;
  /** Halfway through them an idea that is behind is given up: it saves the snaps, and can only make the test harder. */
  halfway: boolean;
  /** Kept when the fresh snaps have it ahead by `AdaptConfig.invent.keepMargin`, and by this many standard errors. */
  errors: number;
  /** Snaps of its own games a staff needs this season before its practice goes by them alone; short of it (the league came to the new system late in a season), by all its film of the calls. */
  leastMet: number;
  /** Film of a personnel group counts against the staff's film of every play as if it had this many more snaps of that. */
  groupDoubt: number;
  /** Ideas drawn again when one can't be lined up, before the staff gives that one up. */
  redraws: number;
  /** Share of ideas that start from what stood out in the matrix, when something has. */
  fromFound: number;
}

export const DEFAULT_HONEST: HonestConfig = { look: 1, goOn: -0.1, confirm: 5, halfway: true, errors: 1.5, leastMet: 100, groupDoubt: 40, redraws: 6, fromFound: 0.5 };

/**
 * The league's choice of how sure to be (`LearningConfig.ideaBar`). `easier` was the loosest setting that kept both an idea
 * no better than its yardstick, and really worse ones among those kept, under 15% on 274 measured ideas.
 */
export const IDEA_BARS: Readonly<Record<IdeaBar, HonestConfig>> = { strict: DEFAULT_HONEST, easier: { ...DEFAULT_HONEST, goOn: -0.3, errors: 0.8 } };

export interface InventInput {
  state: FranchiseState; team: TeamId; year: number; seed: number;
  /** The staff with this season's film studied, and its book with this summer's copies in. */
  staff: TeamStaff; book: BookEntry[];
  tape: Tape; ep: EpModel; rules: DeepPartial<GameConfig>; game: GameSimConfig; cfg: AdaptConfig;
  /** The game the plays are for (the league's rules merged in). */
  base: GameConfig;
  /** Ideas this staff tries (its curiosity, the league's speed, a changed rulebook). 0: none. */
  ideas: number;
  /** The rulebook changed since the staffs last studied. */
  changed: boolean;
  /** What a play is worth on this staff's film. */
  score: (pid: string) => number;
  /** The team's practice field, built once. */
  prep: () => PracticePrep;
  /** Practice already worked out by other threads (`practiceAhead`), and where to leave what is worked out here. */
  memo?: PracticeMemo;
  lore: Record<string, PlayLore>; names: Set<string>; report: OffseasonReport;
}

/** Snaps of each call against each play (`<call>|<play>`) that a team's offense has met this season, in its own games. Null: fewer than `least` (a season played on classic, all or most of it, or with each team's own film off). */
export function metFilm(tape: Pick<Tape, 'own'>, team: TeamId, least: number = DEFAULT_HONEST.leastMet): Record<string, number> | null {
  const out: Record<string, number> = {};
  for (const teams of Object.values(tape.own ?? {})) for (const [k, [n]] of Object.entries(teams[team]?.ball.matchups ?? {})) out[k] = (out[k] ?? 0) + n;
  return Object.values(out).reduce((a, n) => a + n, 0) >= least ? out : null;
}

/**
 * How often this staff's offense has met each of `calls` when it sent out these men: `metFilm` of plays with that
 * personnel, leaning on all of it while there is little of that. Too little filmed by team: all the staff's film of the calls,
 * which is then mostly the league's. No film at all: the coordinator's own odds on first down. Shares, in `calls`' order.
 */
export function metCalls(now: Pick<LearningNow, 'plays'>, staff: TeamStaff, tape: Pick<Tape, 'own'>, group: string, calls: readonly MatrixCall[], base: GameConfig, cfg: Pick<AdaptConfig, 'caller'>, doubt: number = DEFAULT_HONEST.groupDoubt): number[] {
  const at = new Map(calls.map((c, i) => [callKey(c), i])), mine = calls.map(() => 0), all = calls.map(() => 0);
  const film = metFilm(tape, staff.teamId) ?? Object.fromEntries(Object.entries(offenseView(staff).defense).map(([k, b]) => [k, b[0]]));
  for (const [k, n] of Object.entries(film)) {
    const bar = k.indexOf('|'), i = bar < 0 ? undefined : at.get(k.slice(0, bar));
    if (i === undefined || !(n > 0)) continue;
    all[i]! += n;
    if (now.plays[k.slice(bar + 1)]?.group === group) mine[i]! += n;
  }
  const sum = (x: readonly number[]): number => x.reduce((a, b) => a + b, 0);
  let usual = all;
  if (!(sum(all) > 0)) {
    usual = calls.map(() => 0);
    for (const o of callOptions({ style: { runLean: 0, trust: 1, curiosity: 0, copycat: 0 } }, { distance: base.sport.series.yardsForFirstDown }, base, cfg.caller)) { const i = at.get(callKey(o)); if (i !== undefined) usual[i]! += o.w; }
  }
  const n = sum(mine), u = sum(usual);
  return mine.map((v, i) => (u > 0 ? (v + (doubt * usual[i]!) / u) / (n + doubt) : 1 / calls.length));
}

/** A play as practice runs it, with what the defense calls against its men. */
export interface Trier { program: PlayProgram; mastery: number; calls: readonly number[] }
/** What a practice showed: how far ahead the idea was, and how sure that is. */
export interface Trial extends Gap { /** The idea's own EPA a snap. */ mine: number }

/** Snaps `from` to `to` (end excluded) of `t`: snap i of a `stage` has the same downs, spot and luck whoever runs it, and the same draw for the call. */
export function practiceSnaps(field: MatrixPrep, t: Trier, calls: readonly MatrixCall[], seed: number, stage: string, from: number, to: number, ep: EpModel, cfg: Pick<AdaptConfig, 'epa'>): number[] {
  const how = { mastery: t.mastery, familiarity: DEFAULT_MATRIX_CONFIG.familiarity };
  return Array.from({ length: Math.max(0, to - from) }, (_, k) => k + from).map((i) => matrixSnap(field, t.program, callAt(stage, i, calls, t.calls, seed), seed, stage, i, ep, how, cfg.epa));
}

/**
 * One idea's practice: a first look, and if it isn't beaten there, fresh snaps that alone say whether it is better, by
 * `margin` and by enough standard errors. `trial` plays a stage's snaps. Null: cut at the first look.
 */
export function practiceIdea(trial: (stage: 'look' | 'confirm', practices: number) => Trial, margin: number, H: HonestConfig = DEFAULT_HONEST): { kept: true; fresh: Trial } | { kept: false; fresh: Trial | null } | null {
  if (trial('look', H.look).gap < H.goOn) return null;
  if (H.halfway && trial('confirm', H.confirm / 2).gap < 0) return { kept: false, fresh: null };
  const fresh = trial('confirm', H.confirm);
  return { kept: fresh.gap >= margin && fresh.gap >= H.errors * fresh.error, fresh };
}

const scaled = (m: MutateConfig, k: number | undefined): MutateConfig => (k === undefined ? m : { ...m, maxEdits: Math.max(1, Math.round(m.maxEdits * k)), bendYds: m.bendYds * k });

export function inventNew(now: LearningNow, x: InventInput, H: HonestConfig = IDEA_BARS[now.config.ideaBar]): { staff: TeamStaff; book: BookEntry[] } | null {
  const { team, year, cfg, base, lore, names, report } = x, I = cfg.invent;
  let { staff, book } = x;
  // As `x.score`, but of the staff as it goes: a play just kept is ranked by the film it earned.
  const mean = bookMean(x.staff, cfg.caller), score = (pid: string): number => scoreOf(staff, pid, null, cfg.caller, mean);
  // Every staff draws up something every summer, however little it likes to; one whose offense isn't learning doesn't.
  const rates = ratesOf(x.state), ideas = rates.offense > 0 && I.maxIdeas > 0 ? Math.max(1, x.ideas) : 0;
  if (!ideas) return { staff, book };
  const prep = x.prep(), field: MatrixPrep = { base: prep.base, rc: prep.rc, pairs: prep.lineups ? [prep.lineups] : [], lineupId: team, spotX: base.sport.field.widthYds / 2 };
  const calls = allCalls(cfg.caller.maxBlitzers), met = new Map<string, number[]>(), seed = deriveSeed(x.seed, 'honest practice', year, team);
  const trier = (program: PlayProgram, mastery: number): Trier => {
    const g = groupOf(program.formation.receivers);
    let c = met.get(g);
    if (!c) met.set(g, (c = metCalls(now, x.staff, x.tape, g, calls, base, cfg, H.groupDoubt)));
    return { program, mastery, calls: c };
  };
  // Each play's snaps of each stage so far: a yardstick's serve every idea measured against it.
  const ran = new Map<string, number[]>();
  const snapsOf = (t: Trier, stage: string, n: number): number[] => {
    const k = `${t.program.id}|${stage}`, had = ran.get(k) ?? [], all = had.length < n ? [...had, ...practiceSnaps(field, t, calls, seed, stage, had.length, n, x.ep, cfg)] : had;
    ran.set(k, all);
    return all.slice(0, n);
  };
  const trial = (idea: Trier, yard: Trier, stage: string, n: number): Trial => {
    const key = `honest|${seed}|${stage}|${n}|${yard.program.id}|${yard.mastery}|${idea.mastery}|${JSON.stringify(idea.program)}`, parts = ['gap', 'error', 'mine'].map((p) => `${key}|${p}`), hit = parts.map((p) => x.memo?.get(p));
    if (hit.every((v) => v !== undefined)) return { gap: hit[0]!, error: hit[1]!, tries: n, mine: hit[2]! };
    const own = snapsOf(idea, stage, n), out: Trial = { ...gapOf(own, snapsOf(yard, stage, n)), mine: own.reduce((a, b) => a + b, 0) / n };
    [out.gap, out.error, out.mine].forEach((v, i) => x.memo?.set(parts[i]!, v));
    return out;
  };
  // What stood out by last summer and still stands. This summer's tries are left for the next: the threads that
  // practice ahead haven't got them, and would work on other ideas.
  const found = findingsFor(now, staff).filter((f) => f.year < year && year - f.year < DEFAULT_MATRIX_CONFIG.stands && f.confirmed.gap > 0);
  // The best play of a kind the staff had before it drew anything up, this summer's copies among them (the best of any, when it has none).
  const ranked = [...x.book].sort((a, b) => score(b.program.id) - score(a.program.id)), yards = (kind: 'run' | 'pass'): BookEntry | undefined => ranked.find((e) => e.program.kind === kind) ?? ranked[0];
  const mutate = scaled(cfg.mutate, staff.style.mutation);
  for (let i = 0; i < ideas; i++) {
    const rand = seeded(deriveSeed(seed, 'idea', i));
    const best = [...book].sort((a, b) => score(b.program.id) - score(a.program.id)).slice(0, Math.max(4, Math.ceil(book.length / 2))).map((e) => e.program);
    const from = found.length && rand() < H.fromFound ? found[Math.floor(rand() * found.length)]! : null;
    const stoodOut = from ? book.map((e) => e.program).filter((p) => from.pattern.play.every((f) => playFacts(p).includes(f))) : [];
    let made: PlayProgram | null = null;
    for (let k = 0; k <= H.redraws && !made; k++) { const m = ideaFrom(stoodOut.length ? stoodOut : best, rand, mutate, base); if (m && programLegal(m, base)) made = m; }
    if (!made) continue;
    // A user's design stays the user's: what a staff grows from it is the staff's own.
    const { origin: _user, ...raw } = made, parent = raw.id, id = `${team}.${year}.${i}`, idea: PlayProgram = { ...raw, id, name: '' };
    report.tried++;
    const beat = yards(idea.kind);
    if (!beat) break;
    const yard = trier(beat.program, beat.mastery), mine = trier(idea, cfg.mastery.invented);
    const done = practiceIdea((stage, practices) => trial(mine, yard, stage, Math.max(2, Math.round(practices * I.snaps))), I.keepMargin, H);
    if (!done) { report.cut = (report.cut ?? 0) + 1; continue; }
    if (!done.kept) continue;
    const t = done.fresh;
    idea.name = playName(rand, names);
    names.add(idea.name);
    book = [...book, { program: idea, mastery: cfg.mastery.invented, since: year, origin: 'invented', parent }];
    lore[id] = { program: idea, by: team, parent, born: year, died: null, teams: 0, peakTeams: 0, snaps: 0 };
    report.invented++;
    report.born.push(id);
    // Believed as far as its fresh snaps go, and no further: the first look had to be good for it to get here.
    staff = { ...staff, beliefs: { ...staff.beliefs, [id]: [t.tries, t.mine * t.tries] }, ...(staff.known && rates.defense ? { known: { ...staff.known, [id]: t.tries } } : {}) };
  }
  return { staff, book };
}
