/**
 * A summer's tryouts (lane NE; docs/decisions/defenses_evolve.md): the matrix for whole defenses. The league's defenses,
 * and the summer's new ideas with them, are tried in the situations it plays most, against the plays it really ran there,
 * between the same pairs of teams, beside the calls their staffs would make without them on the same snaps. Nobody knows
 * which play is coming, so what counts is the whole mix. The worst go after a few snaps and the rest get more.
 *
 * One tryout serves the league, as the matrix does (./matrix.ts): a few hundred snaps of one defense say what one team's
 * own practice never could. What a staff takes from it is what it may know: how the defenses in its own book did, and its
 * own ideas. Another team's defense it may copy, once it has met it enough on its own film. Pure and seeded.
 */
import type { DefenseCall } from '../../../engine/src';
import { matchLineups } from '../../franchise';
import { deriveSeed } from '../../franchise/seeds';
import { hashUnit } from '../../franchise/trade';
import type { FranchiseState, TeamId } from '../../franchise/types';
import { seeded } from '../../teams';
import { pickIndex, shrink } from '../adapt/choose';
import type { DefenseBookEntry, DefenseLore } from '../adapt/defense_book';
import { isDefenseLegal, type DefenseDesign } from '../adapt/defense_design';
import { bookWorth, deepSeats, evolved, facedSnap, startingShare, type FacedPlay, type PracticeField } from '../adapt/defense_evo';
import { EVO_DECISION, type DefenseEvoConfig } from '../adapt/defense_evo_config';
import { defenseIdeaFrom, defenseText } from '../adapt/defense_mutate';
import type { EpModel, EpaConfig } from '../adapt/epa';
import type { PracticeMemo, PracticePrep } from '../adapt/learn';
import { playName } from '../adapt/names';
import { repEpa } from '../adapt/practice_rep';
import { callCounter, counterMemo, type CallerConfig, type TeamStaff } from '../adapt/staff';
import type { Tape } from '../match';

export interface TryoutsConfig {
  /** Situations tried, each with one package of men: the ones the league played most. */
  cells: number;
  /** Most of the league's defenses tried in each, the likeliest first. */
  held: number;
  /** Ideas a staff with curiosity 1 draws up, and the most the whole league tries. */
  ideasEach: number;
  ideas: number;
  /** Rounds: snaps for each one left, and the share left (the best first; never under `atLeast`). */
  rounds: readonly { snaps: number; share: number }[];
  atLeast: number;
  /** Pairs of teams the snaps are shared over. */
  pairs: number;
  /** An idea is kept, and another team's defense copied, when it saves this much more than the best the staff has there (EPA a snap), and is this many standard errors better than its plain calls. */
  margin: number;
  errors: number;
  /** How much of earlier summers' tryouts still counts: offenses move on. */
  keep: number;
}

export const DEFAULT_TRYOUTS: TryoutsConfig = { cells: 1, held: 24, ideasEach: 24, ideas: 240, rounds: [{ snaps: 14, share: 1 }, { snaps: 40, share: 0.2 }, { snaps: 180, share: 0.03 }], atLeast: 4, pairs: 6, margin: 0.05, errors: 1.5, keep: 0.3 };

/** What a tryout showed: snaps, points a snap given up less than the staffs' own calls on them, and how sure that is. */
export interface Shown { snaps: number; saved: number; error: number }
/** What a staff has seen of the league's defenses this season, and how much of one it must have to copy it. */
export interface StaffTries { seen: (id: string) => number; proof: number }

export interface TryoutSummer {
  state: FranchiseState;
  /** Every staff, this season's film studied. */
  staffs: Readonly<Record<TeamId, TeamStaff>>;
  tries: Readonly<Record<TeamId, StaffTries>>;
  prep: PracticePrep;
  tape: Tape;
  /** What the league ran. */
  plays: readonly FacedPlay[];
  year: number; seed: number; rate: number; changed: boolean;
  ep: EpModel; ecfg: EpaConfig; caller: CallerConfig;
  lore: Readonly<Record<string, DefenseLore>>;
  names: Set<string>;
  /** First rounds worked out by other threads, or for them (`only`: this thread's teams; nothing is decided then). */
  memo?: PracticeMemo;
  only?: ReadonlySet<TeamId>;
}
export interface TryoutResult { staffs: Record<TeamId, TeamStaff>; born: DefenseLore[]; report: { tried: number; kept: number; cut: number; copied: number; dropped: number } }

interface Arm { design: DefenseDesign; /** What is thought of it before: who is tried first when there are too many. */ hope: number; by?: TeamId; parent?: string; crossed?: string }
interface CellUse { sit: string; packageId: string; snaps: number }

const PREFIX = `${EVO_DECISION}@`, r3 = (v: number): number => Math.round(v * 1000) / 1000 || 0;

/** The situations and packages on this season's film of defenses, the most played first. */
export function cellsPlayed(decisions: Tape['decisions']): CellUse[] {
  const n = new Map<string, number>();
  for (const [k, l] of Object.entries(decisions ?? {})) if (k.startsWith(PREFIX)) { const [sit, , pkg] = k.slice(PREFIX.length, k.indexOf('|')).split(':') as [string, string, string], c = `${sit}|${pkg}`; n.set(c, (n.get(c) ?? 0) + l[0]); }
  return [...n].map(([k, snaps]) => ({ sit: k.split('|')[0]!, packageId: k.split('|')[1]!, snaps })).sort((a, b) => b.snaps - a.snaps || (`${a.sit}${a.packageId}` < `${b.sit}${b.packageId}` ? -1 : 1));
}

/** What a defense in a book is thought to save in a situation: its tryouts there, pulled toward what the film says. */
const thought = (e: DefenseBookEntry, sit: string, film: ReturnType<typeof bookWorth>, doubt: number): number => { const t = e.tried?.[sit]; return shrink(t ? [t[0], t[0] * t[1]] : undefined, film(e, sit), doubt); };

/**
 * Plays the rounds of one cell: each arm beside what the defending staff would have called on the same snap. The first
 * round, most of the work, needs nobody's results: threads may each play it for some arms (`only`, by place in the list)
 * and leave what it showed in `memo`.
 */
export function runRounds(fields: readonly { f: PracticeField; staff: TeamStaff }[], mix: Readonly<Record<string, number>>, arms: readonly DefenseDesign[], cell: Pick<CellUse, 'sit' | 'packageId'>, seed: number, cfg: TryoutsConfig, memo?: PracticeMemo, only?: (arm: number) => boolean): Map<string, Shown> {
  const sums = new Map(arms.map((d) => [d.id, [0, 0, 0] as [number, number, number]])), memos = fields.map(() => counterMemo());
  // Most snaps are with other men on the field: looked at and passed over, never played.
  const most = 40 * cfg.rounds.reduce((n, r) => n + r.snaps, 0);
  let left = [...arms], next = 0;
  const key = (d: DefenseDesign, what: string): string => `tryout|${seed}|${cfg.rounds[0]?.snaps}|${defenseText(d)}|${what}`;
  for (const [k, r] of cfg.rounds.entries()) {
    if (k > 0 && only) break;
    const mean = (d: DefenseDesign): number => { const v = sums.get(d.id)!; return v[1] / Math.max(1, v[0]); };
    left = [...left].sort((a, b) => mean(b) - mean(a) || (a.id < b.id ? -1 : 1)).slice(0, Math.max(cfg.atLeast, Math.ceil(arms.length * r.share)));
    let play = left;
    if (k === 0) {
      if (only) left = arms.filter((_, i) => only(i));
      // Whoever was tried elsewhere is done with this round; the rest play it here.
      for (const d of left) { const n = memo?.get(key(d, 'n')); if (n !== undefined) { sums.set(d.id, [n, memo!.get(key(d, 's'))!, memo!.get(key(d, 'q'))!]); next = Math.max(next, memo!.get(key(d, 'next'))!); } }
      play = left.filter((d) => memo?.get(key(d, 'n')) === undefined);
      if (!play.length) continue;
      next = 0;
    }
    for (let n = 0; n < r.snaps && next < most;) {
      const i = next++, { f, staff } = fields[i % fields.length]!, s = facedSnap(f, { sit: cell.sit, playKind: '' }, seed, i, 0);
      if (!s) return new Map();
      const own: DefenseCall = callCounter(staff, s.setup, f.prep.base, s.offense, mix, deriveSeed(seed, 'own', i), f.caller, memos[i % fields.length]);
      if (own.packageId !== cell.packageId) continue;
      const plain = repEpa(s.rep(own), f.ep, f.ecfg);
      for (const d of play) { const v = sums.get(d.id)!, x = plain - repEpa(s.rep(d), f.ep, f.ecfg); v[0]++; v[1] += x; v[2] += x * x; }
      n++;
    }
    if (k === 0 && memo) for (const d of play) { const v = sums.get(d.id)!; memo.set(key(d, 'n'), v[0]).set(key(d, 's'), v[1]).set(key(d, 'q'), v[2]).set(key(d, 'next'), next); }
  }
  return new Map([...sums].filter(([, v]) => v[0] > 1).map(([id, [n, s, q]]) => [id, { snaps: n, saved: s / n, error: Math.sqrt(Math.max(0, q - (s * s) / n) / (n - 1) / n) }]));
}

export function tryoutSummer(x: TryoutSummer, cfg: TryoutsConfig, evo: DefenseEvoConfig): TryoutResult {
  const { state, year, seed, prep } = x, { base } = prep, doubt = evo.call.triedPriorSnaps, teams = Object.keys(x.staffs).sort(), born: DefenseLore[] = [], report = { tried: 0, kept: 0, cut: 0, copied: 0, dropped: 0 };
  const legal = (d: DefenseDesign): boolean => base.formation.defensePackages.some((p) => p.id === d.packageId) && isDefenseLegal(d, base);
  // Each staff's book: its own, or what it starts with. What earlier tryouts said fades; of another game it says nothing.
  const faded = (e: DefenseBookEntry): DefenseBookEntry => {
    if (!e.tried) return e;
    const { tried, ...rest } = e, left = x.changed ? [] : Object.entries(tried).map(([s, [n, v]]) => [s, [Math.round(n * cfg.keep), v]] as const).filter(([, [n]]) => n >= 5);
    return left.length ? { ...rest, tried: Object.fromEntries(left) as Record<string, [number, number]> } : rest;
  };
  const books = new Map(teams.map((t) => { const mine = (x.staffs[t]!.defenseBook ?? []).filter(evolved), start = startingShare(seed, t, base, year - 1, evo); return [t, mine.some((e) => legal(e.design)) ? mine.map(faded) : [...mine, ...start.filter((e) => !mine.some((m) => m.design.id === e.design.id))]]; }));
  const film = new Map(teams.map((t) => [t, bookWorth(x.staffs[t]!, evo.call)]));
  const faced: { sit: string; playKind: string; snaps: number }[] = [], sums = new Map<string, number>();
  for (const m of Object.values(x.tape.faced ?? {})) for (const [k, l] of Object.entries(m)) sums.set(k, (sums.get(k) ?? 0) + l[0]);
  for (const [k, snaps] of [...sums].sort(([a], [b]) => (a < b ? -1 : 1))) faced.push({ sit: k.slice(0, k.indexOf('|')), playKind: k.slice(k.indexOf('|') + 1), snaps });
  const cells = cellsPlayed(x.tape.decisions).filter((c) => faced.some((f) => f.sit === c.sit)).slice(0, cfg.cells), arms = cells.map(() => new Map<string, Arm>());
  cells.forEach((c, k) => {
    for (const t of teams) for (const e of books.get(t)!) if (e.design.packageId === c.packageId && legal(e.design)) { const hope = thought(e, c.sit, film.get(t)!, doubt), had = arms[k]!.get(e.design.id); if (!had || had.hope < hope) arms[k]!.set(e.design.id, { design: e.design, hope }); }
    const best = [...arms[k]!.values()].sort((a, b) => b.hope - a.hope || (a.design.id < b.design.id ? -1 : 1)).slice(0, cfg.held);
    arms[k] = new Map(best.map((a) => [a.design.id, a]));
  });
  // Ideas: each from the better half of the staff's own defenses for that cell, the cells by how much they are played.
  const wants = teams.map((t) => Math.round(cfg.ideasEach * x.staffs[t]!.style.curiosity * x.rate * (x.changed ? evo.invent.ruleChangeBoost : 1))), total = wants.reduce((a, b) => a + b, 0), cut = total > cfg.ideas ? cfg.ideas / total : 1;
  const field = { seatsOf: (p: string) => deepSeats(base, p), base, hits: [] };
  teams.forEach((t, k) => {
    const rand = seeded(deriveSeed(seed, 'evoIdeas', year, t)), book = books.get(t)!.filter((e) => legal(e.design)), known = new Set(book.map((e) => defenseText(e.design))), n = Math.floor(wants[k]! * cut + hashUnit(seed, 'evoIdeas', year, t, 'n'));
    for (let i = 0; i < n && cells.length; i++) {
      const c = pickIndex(cells.map((y) => y.snaps), rand()), cell = cells[c]!, here = book.filter((e) => e.design.packageId === cell.packageId).sort((a, b) => thought(b, cell.sit, film.get(t)!, doubt) - thought(a, cell.sit, film.get(t)!, doubt) || (a.design.id < b.design.id ? -1 : 1));
      const made = defenseIdeaFrom(here.slice(0, Math.max(evo.mutate.minParents, Math.ceil(here.length * evo.mutate.parentShare))).map((e) => e.design), book.map((e) => e.design), `def.${t}.${year}.${i}`, rand, field, evo.mutate);
      if (!made || known.has(defenseText(made.idea))) continue;
      known.add(defenseText(made.idea));
      arms[c]!.set(made.idea.id, { design: made.idea, hope: 0, by: t, parent: made.from.id, ...(made.crossed ? { crossed: made.crossed } : {}) });
      report.tried++;
    }
  });
  // The same pairs of teams for everything, spread over the league by id.
  const mix = Object.fromEntries(x.plays.map((p) => [p.program.id, p.snaps])), half = Math.max(1, teams.length >> 1), fields = Array.from({ length: Math.min(cfg.pairs, teams.length) }, (_, k) => {
    const i = Math.floor((k * teams.length) / Math.min(cfg.pairs, teams.length)), o = teams[i]!, d = teams[(i + half) % teams.length]!;
    return { staff: byFilm(x.staffs[d]!), f: { prep: { ...prep, lineups: matchLineups(state, o, d) }, faced, plays: x.plays, ep: x.ep, ecfg: x.ecfg, mastery: MASTERY, caller: x.caller } satisfies PracticeField };
  }).filter((p) => p.f.prep.lineups);
  const shown = cells.map((c, k) => (fields.length && x.plays.length ? runRounds(fields, mix, [...arms[k]!.values()].map((a) => a.design), c, deriveSeed(seed, 'tryout', year, c.sit, c.packageId), cfg, x.memo, x.only && ((i) => x.only!.has(teams[i % teams.length]!))) : new Map<string, Shown>()));
  if (x.only) return { staffs: { ...x.staffs }, born, report };
  const full = cfg.rounds.reduce((n, r) => n + r.snaps, 0), staffs: Record<TeamId, TeamStaff> = {};
  for (const t of teams) {
    const st = x.staffs[t]!, f = film.get(t)!, { seen, proof } = x.tries[t] ?? { seen: () => 0, proof: Infinity }, copycat = st.style.copycat * x.rate, mostCopied = Math.round(evo.copy.max * Math.max(1, copycat));
    let book = books.get(t)!, copied = 0;
    cells.forEach((c, k) => {
      const got = shown[k]!;
      book = book.map((e) => { const s = got.get(e.design.id), was = e.tried?.[c.sit]; if (!s || e.design.packageId !== c.packageId) return e; const n = s.snaps + (was?.[0] ?? 0); return { ...e, tried: { ...e.tried, [c.sit]: [n, r3((s.snaps * s.saved + (was ? was[0] * was[1] : 0)) / n)] as [number, number] } }; });
      // Its plain calls save nothing beside themselves: that is the least it has.
      const best = Math.max(0, ...book.filter((e) => e.design.packageId === c.packageId && e.since < year).map((e) => thought(e, c.sit, f, doubt))), have = new Set(book.map((e) => e.design.id));
      const better = [...arms[k]!.values()].flatMap((a) => { const s = got.get(a.design.id); return s && s.snaps >= full && !have.has(a.design.id) && s.saved >= best + cfg.margin && s.saved >= cfg.errors * s.error ? [{ a, s }] : []; }).sort((p, q) => q.s.saved - p.s.saved || (p.a.design.id < q.a.design.id ? -1 : 1));
      for (const { a, s } of better) {
        const tried: Record<string, [number, number]> = { [c.sit]: [s.snaps, r3(s.saved)] };
        if (a.by === t) {
          const design: DefenseDesign = { ...a.design, name: playName(seeded(deriveSeed(seed, 'evoName', year, a.design.id)), x.names) };
          x.names.add(design.name);
          book = [...book, { design, since: year, origin: 'invented', turns: true, parent: a.parent!, tried }];
          born.push({ design, by: t, born: year, died: null, teams: 1, peakTeams: 1, snaps: 0, turns: true, parent: a.parent!, ...(a.crossed ? { crossed: a.crossed } : {}) });
          report.kept++;
        } else if (!a.by && copied < mostCopied && seen(a.design.id) >= proof && !x.lore[a.design.id]?.user && hashUnit(seed, 'copyEvo', year, t, a.design.id) < copycat) {
          const from = Object.entries(x.tape.defDesigns ?? {}).filter(([o, m]) => o !== t && m[a.design.id]).sort((p, q) => q[1][a.design.id]![0] - p[1][a.design.id]![0] || (p[0] < q[0] ? -1 : 1))[0]?.[0], parent = x.lore[a.design.id]?.parent;
          book = [...book, { design: a.design, since: year, origin: 'copied', turns: true, ...(from ? { from } : {}), ...(parent ? { parent } : {}), tried }];
          copied++; report.copied++;
        }
      }
    });
    // The trim: what the rules no longer allow, then the one thought least of wherever it is best; never a package's last few, nor this summer's.
    const worth = (e: DefenseBookEntry): number => Math.max(f(e, null), ...Object.keys(e.tried ?? {}).map((s) => thought(e, s, f, doubt)));
    while (book.length > evo.book.max) {
      const left = new Map<string, number>(), worst = (xs: DefenseBookEntry[]): DefenseBookEntry | undefined => [...xs].sort((p, q) => worth(p) - worth(q) || (p.design.id < q.design.id ? -1 : 1))[0];
      for (const e of book) if (legal(e.design)) left.set(e.design.packageId!, (left.get(e.design.packageId!) ?? 0) + 1);
      const old = book.filter((e) => e.since < year), out = worst(old.filter((e) => !legal(e.design))) ?? worst(old.filter((e) => left.get(e.design.packageId!)! > evo.book.keepPackage));
      if (!out) break;
      book = book.filter((e) => e !== out);
      report.dropped++;
    }
    staffs[t] = { ...st, defenseBook: [...(st.defenseBook ?? []).filter((e) => !evolved(e)), ...book] };
  }
  report.cut = report.tried - report.kept;
  return { staffs, born, report };
}

/** The staff without this summer's matrix: threads working ahead haven't got it, and its calls must be theirs too. It calls by its film, as it did all season. */
const byFilm = (st: TeamStaff): TeamStaff => { if (!st.learning?.matrix) return st; const { matrix: _m, ...learning } = st.learning; return { ...st, learning }; };

/** How well the offense runs every play in a tryout, as a team that has run it a while. */
const MASTERY = 0.85;
