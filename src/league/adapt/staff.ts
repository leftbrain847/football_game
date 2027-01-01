/**
 * A team's staff: its playbook (programs it knows, each with mastery and a history), its style (seeded leanings that
 * make no two staffs alike), and what it believes from film. The callers here pick a play and a defensive call for one
 * snap from those beliefs. Pure and seeded.
 *
 * Beliefs come only from real snaps (the league's film, all of it public), measured in EPA per play (expected points
 * added, `epa.ts`): `[snaps, EPA]` per program, overall and in each situation (`<program>@<situation>`, early or late
 * downs × distance); and EPA allowed per defensive call against each program (`<call>|<program>`) and in each
 * situation (`<call>@<situation>`); and each situational decision's film (`decisions`).
 *
 * Every call goes through the one adaptive chooser (`choose.ts`): today's rule is the prior, the film moves it.
 */
import {
  COVERAGE_TYPES,
  deepMerge,
  receiversOnField,
  resolveConfig,
  yardageBand,
  type CoverageType,
  type DeepPartial,
  type DefenseCall,
  type GameConfig,
  type LayeredConfig,
} from '../../../engine/src';
import type { TeamId } from '../../franchise/types';
import type { DefenseBookEntry } from './defense_book';
import type { LearningNow } from '../learning/state';
import { ownFilmOn } from '../learning/film';
import { weighing } from '../learning/weigh';
import { callStart, matchupWorth, playStart } from '../learning/matchup';
import { packageMen, PACKAGE_MEN_DECISION } from '../learning/personnel';
import type { BorrowMemo } from '../learning/borrow';
import { compileProgram, type PlayProgram, type MasteryConfig } from './program';
import { situationOf } from './epa';
import { programLegal } from './legality/view';
import { DEFAULT_ADAPTIVE_CONFIG, chooseWeights, decide, expish, pickIndex, rulePriors, shrink, type AdaptiveConfig, type Belief, type Chooser } from './choose';

export interface BookEntry {
  program: PlayProgram;
  /** 0–1: how well this staff runs it (reps, seasons). */
  mastery: number;
  /** Season it joined the book. */
  since: number;
  /** `user`: drawn up in the play designer and given to this team by the user. */
  origin: 'base' | 'invented' | 'copied' | 'user';
  /** Copied from this team. */
  from?: TeamId;
  /**
   * Lineage: the program this one grew from. An invented play names the play it was mutated or crossed from; a copy
   * carries its source's parent (the program is the same). Absent: an original (the standard book, a user's design).
   */
  parent?: string;
}

export interface Style {
  /** Shift on the run share (−0.2…0.2). */
  runLean: number;
  /** How hard it leans on what the film says works, in every decision (0 = the prior alone, high = only the best). */
  trust: number;
  /** Ideas tried each offseason (0–1 of the config's most). */
  curiosity: number;
  /** Readiness to copy other teams' plays (0–1). */
  copycat: number;
  /**
   * Its defensive scheme (a name in `CallerConfig.schemes`): what the coordinator calls before the film says otherwise.
   * Absent or unknown: the engine coordinator's odds as they are.
   */
  scheme?: string;
  /**
   * The scheme as it has grown (`scheme.ts`): the multiplier on each call's odds. Absent: the named scheme's. When
   * present, `scheme` is the named scheme it's nearest to.
   */
  schemeMix?: Partial<Record<CoverageType, number>>;
  /** The sandbox's coaches (`src/league/sandbox/coaches.ts`); each absent = 1, today's. How big its ideas' edits are. */
  mutation?: number;
  /** How far its scheme drifts on taste each offseason (× the scheme's jitter). */
  drift?: number;
  /** How much of every decision it leaves to the prior (× the chooser's `explore`, `choose.ts`): its exploration. */
  explore?: number;
  /** Its appetite for going for it on fourth down (× the go chart's distances). */
  risk?: number;
}

export type { Belief };
export { expish };

export interface TeamStaff {
  teamId: TeamId;
  style: Style;
  book: BookEntry[];
  /** What the film says each program is worth (programs anywhere in the league), overall and by situation. */
  beliefs: Record<string, Belief>;
  /** EPA allowed by each defensive call (`<coverage>+<rushers>`) against each program and in each situation. */
  defense: Record<string, Belief>;
  /**
   * Snaps of each play its defense has studied, once the league's two sides learn at different speeds (./speed.ts): how
   * well it knows them (`familiarity`). Absent: the plays' own film (`beliefs`) says it, as ever.
   */
  known?: Record<string, number>;
  /** Snaps of a play its defense has watched closely (`WatchedConfig`): faced in games a person played. Absent: none, and no snap changes. */
  watched?: Record<string, number>;
  /** The new system's own count of how well its defense knows each play (../learning/film.ts), in its own snaps. Absent: never counted; classic never reads it. */
  seen?: Record<string, number>;
  /**
   * Its offense's own copy of the calls-against-plays film (`defense`), once the two sides learn at different speeds:
   * what its reads of a game and its checks at the line go by (./ingame.ts, ./line.ts). Absent: `defense`, as ever.
   */
  callFilm?: Record<string, Belief>;
  /** EPA per carry by who carried it (`<position>:<weight bin>`): which bodies win (prefs.ts). */
  bodies?: Record<string, Belief>;
  /**
   * The situational decisions' film (`decisions.ts`): fourth down, the try, the defensive package, keyed
   * `<decision>@<situation>|<option>`, each `[times, EPA summed]` (points for a try). Absent: none yet.
   */
  decisions?: Record<string, Belief>;
  /**
   * The defense designs this staff holds (./defense_book.ts), in book order: which one it plays on a snap comes from the
   * call's package (`defenseDesignFor`). Absent: none, and no snap changes.
   */
  defenseBook?: DefenseBookEntry[];
  /** The new system (../learning/state.ts), while a game or a summer of a league that learns by it runs. Never saved. Absent: classic. */
  learning?: LearningNow;
}

export interface CallerConfig {
  /**
   * The one adaptive chooser every staff decision goes through (`choose.ts`): plays (runs and passes together),
   * defensive calls and packages, fourth down, the try. Its shrinkage, pull, cap, exploration floor and novel share.
   */
  adaptive: AdaptiveConfig;
  /** The style's run lean moves the prior's run share by at most this. */
  runLeanCap: number;
  /**
   * Each call's prior before the film is at least this share of the band's total (the coordinator's odds can be near 0
   * for a counter call, e.g. the run blitz on 1st and 10): without it a defense can only lean away from what's beaten,
   * never onto the call that stops it, while an offense piles onto what works.
   */
  counterFloor: number;
  /** Rushers beyond the line a defensive call may send: 0 … this (the coordinator's own count has the prior's blitz chance; the others are novel). */
  maxBlitzers: number;
  /**
   * Defensive schemes (`Style.scheme`): each multiplies the coordinator's odds for some calls (the rest × 1). A staff's
   * scheme is its prior: what it calls on opening day, and how much film it takes to move it.
   */
  schemes: Record<string, Partial<Record<CoverageType, number>>>;
  mastery: MasteryConfig;
}

export const DEFAULT_CALLER_CONFIG: CallerConfig = {
  adaptive: DEFAULT_ADAPTIVE_CONFIG, runLeanCap: 0.2, counterFloor: 0.08, maxBlitzers: 2,
  schemes: {
    cover3: { cover3: 2, zone: 0.7 },
    quarters: { quarters: 4, cover3: 0.8, zone: 0.8 },
    tampa2: { tampa: 3, zone: 1.4, sink: 1.5, cover3: 0.6 },
    man: { man: 2, cover1: 4, hybrid: 1.5, zone: 0.5, cover3: 0.5 },
    pressure: { runBlitz: 2, cover1: 1.6, trap: 2, quarters: 0.5 },
  },
  mastery: { routeSd: 1.2, speedAt0: 0.9 },
};

export interface Situation { down: number; distance: number; yardsToGoal: number }

/** A deterministic draw from a snap seed. */
export function unit(seed: number, salt: number): number {
  let h = (seed ^ Math.imul(salt, 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** The situation key of a try: its own, since a try is scored in points, not by a down. */
export const TRY_SITUATION = 'try';

/** Who a staff is when it decides: its trust and its exploration. */
export const chooserOf = (style: Pick<Style, 'trust' | 'explore'>): Chooser => ({ trust: style.trust, ...(style.explore !== undefined ? { explore: style.explore } : {}) });

/**
 * The book's film pooled (every play's snaps and EPA summed): the decision's own mean, what a play with little film is
 * shrunk toward. `sk` pools the book's film in that situation instead.
 */
export function bookFilm(staff: Pick<TeamStaff, 'beliefs' | 'book'>, sk?: string): Belief {
  const all: Belief = [0, 0];
  for (const e of staff.book) { const b = staff.beliefs[sk === undefined ? e.program.id : `${e.program.id}@${sk}`]; if (b) { all[0] += b[0]; all[1] += b[1]; } }
  return all;
}

/**
 * The calling decision's mean on film (`bookFilm` shrunk toward an average play, 0): what each play's own film is
 * shrunk toward. Without it a play with little film would read as an average play while the league's snaps run above
 * or below 0, so the plays a staff calls most (the most film) would look better or worse just for being called.
 */
export const bookMean = (staff: Pick<TeamStaff, 'beliefs' | 'book'>, cfg: CallerConfig = DEFAULT_CALLER_CONFIG): number => shrink(bookFilm(staff), 0, cfg.adaptive.priorSnaps);

/**
 * A program's value on film, shrunk hierarchically: its EPA a snap toward `mean` (the decision's: `bookMean`; 0 = an
 * average play), and in a situation toward that plus the situation's own offset (`sitOffset`: the book's mean there
 * less its mean overall; on a try, scored in points, the try's mean less the overall).
 */
export function scoreOf(staff: Pick<TeamStaff, 'beliefs'>, pid: string, sit: string | null = null, cfg: CallerConfig = DEFAULT_CALLER_CONFIG, mean = 0, sitOffset = 0): number {
  const a = cfg.adaptive, all = shrink(staff.beliefs[pid], mean, a.priorSnaps);
  return sit === null ? all : shrink(staff.beliefs[`${pid}@${sit}`], all + sitOffset, a.sitPriorSnaps);
}

/**
 * Today's rule for a play, as the chooser's prior: the engine caller's run chance for the band (plus the style's
 * lean) split over the runs, the rest over the passes by the band's depth weights, each × the staff's command of it
 * (0.25 + 0.75 × mastery). A book with one kind only gives it every call.
 */
export function playPriors(staff: Pick<TeamStaff, 'book' | 'style'>, sit: Situation, base: GameConfig, cfg: CallerConfig = DEFAULT_CALLER_CONFIG): number[] {
  const band = yardageBand(sit.distance, base), dw = base.offenseCaller.depthWeights[band];
  const lean = Math.max(-cfg.runLeanCap, Math.min(cfg.runLeanCap, staff.style.runLean));
  const run = Math.max(0, Math.min(1, base.offenseCaller.runChance[band] + lean));
  // A play the league's formation rules make illegal is benched: kept in the book, never called (`benched`). A book
  // with no legal play left calls as before, so a team always has an offense.
  const legal = staff.book.map((e) => programLegal(e.program, base));
  const anyLegal = legal.some(Boolean);
  const raw = staff.book.map((e, i) => (anyLegal && !legal[i] ? 0 : (0.25 + 0.75 * e.mastery) * (e.program.kind === 'pass' ? dw[e.program.pass!.depth] ?? 1 : 1)));
  let runs = 0, passes = 0;
  staff.book.forEach((e, i) => { if (e.program.kind === 'run') runs += raw[i]!; else passes += raw[i]!; });
  const rs = passes > 0 ? run : 1, ps = runs > 0 ? 1 - run : 1;
  return staff.book.map((e, i) => (e.program.kind === 'run' ? (runs > 0 ? (rs * raw[i]!) / runs : 0) : passes > 0 ? (ps * raw[i]!) / passes : 0));
}

/**
 * The staff's weights over its whole book in a situation, runs and passes together (the run/pass split falls out of
 * them): today's rule as the prior (`playPriors`), each play's film in the situation (`scoreOf`), the one chooser.
 * `sk` overrides the situation key (a try's call: `TRY_SITUATION`). `plus` (./ingame.ts `playEdges`): EPA a snap added to
 * each play's value, in book order: what the calls this defense is making today add to it. Absent: the weights as ever.
 */
export function playWeights(staff: TeamStaff, sit: Situation, base: GameConfig, cfg: CallerConfig = DEFAULT_CALLER_CONFIG, sk: string = situationOf(sit, base), plus?: readonly number[]): number[] {
  // The hierarchy: the book in this situation → the book overall → an average play (0).
  const mean = bookMean(staff, cfg), offset = shrink(bookFilm(staff, sk), mean, cfg.adaptive.priorSnaps) - mean;
  const lean = weighing(staff, chooserOf(staff.style), cfg.adaptive, 'offense'), sits = lean.sitSnaps === cfg.adaptive.sitPriorSnaps ? cfg : { ...cfg, adaptive: { ...cfg.adaptive, sitPriorSnaps: lean.sitSnaps } };
  const values = staff.book.map((e, i) => scoreOf(staff, e.program.id, sk, sits, playStart(staff, e.program.id, mean), offset) + (plus?.[i] ?? 0));
  return chooseWeights(playPriors(staff, sit, base, cfg), values, lean.who, lean.a);
}

/** The share of a staff's calls in a situation that are runs (what `playWeights` gives its runs). */
export function runShare(staff: TeamStaff, sit: Situation, base: GameConfig, cfg: CallerConfig = DEFAULT_CALLER_CONFIG, sk?: string): number {
  const w = playWeights(staff, sit, base, cfg, sk);
  return staff.book.reduce((a, e, i) => a + (e.program.kind === 'run' ? w[i]! : 0), 0);
}

/** The staff's call for one snap: a program from its book and the layer that runs it. `sk`: as `playWeights`. */
export function callProgram(staff: TeamStaff, sit: Situation, base: GameConfig, seed: number, cfg: CallerConfig = DEFAULT_CALLER_CONFIG, sk?: string): { entry: BookEntry; layer: DeepPartial<LayeredConfig> } {
  const entry = staff.book[pickIndex(playWeights(staff, sit, base, cfg, sk), unit(seed, 2))]!;
  return { entry, layer: compileProgram(entry.program, entry.mastery, (seed ^ 0x2545f491) >>> 0, cfg.mastery) };
}

export const callKey = (c: Pick<DefenseCall, 'coverage' | 'blitzers'>): string => `${c.coverage}+${c.blitzers}`;

/** The defensive package decision (`decisions.ts` film): its name. */
export const PACKAGE_DECISION = 'pkg';
/** The package decision's situation: wide receivers the offense shows and the distance band. */
export const packageSituation = (wr: number, band: string): string => `${wr}wr-${band}`;
/** A staff as its offense reads the calls it meets: with its own copy of their film, when it keeps one. */
export const offenseView = (s: TeamStaff): TeamStaff => (s.callFilm ? { ...s, defense: s.callFilm } : s);

/** Every package the coordinator's map can call, in order. */
export const packageOptions = (c: GameConfig['defenseCaller']): string[] => [...new Set([c.shortYardagePackage, ...c.packageByReceivers])];

/**
 * What `callCounter` works out from a staff's film and an opponent's mix that doesn't change with the snap: each call's
 * film against every play, and each call's expected EPA against the mix. Neither changes during a game, so a game keeps
 * one per defensive staff (`playGame`); without one, every call works it all out again (the same numbers).
 */
export interface CounterMemo { byCall: Map<string, Belief> | null; byKey: Map<string, { mean: number; e: number }>; pooled?: number; sits?: Map<string, number>; cells?: Map<string, Map<string, number>>; /** The new system's: ../learning/borrow.ts. */ borrow?: BorrowMemo }
export const counterMemo = (): CounterMemo => ({ byCall: null, byKey: new Map() });

/** Each call's film against every play (`<call>|<play>`), summed in the film's order (the same sums as adding them up call by call). */
export function filmByCall(defense: Readonly<Record<string, Belief>>): Map<string, Belief> {
  const out = new Map<string, Belief>();
  for (const [k, v] of Object.entries(defense)) {
    const bar = k.indexOf('|');
    if (bar < 0) continue;
    const call = k.slice(0, bar);
    const all = out.get(call);
    if (all) { all[0] += v[0]; all[1] += v[1]; } else out.set(call, [0 + v[0], 0 + v[1]]);
  }
  return out;
}

/** Every call the coordinator can make in a situation (coverage × blitzers) with today's rule's weight for it: the call's prior (see `callCounter`). */
export function callOptions(staff: Pick<TeamStaff, 'style'>, sit: Pick<Situation, 'distance'>, base: GameConfig, cfg: CallerConfig = DEFAULT_CALLER_CONFIG): { coverage: CoverageType; blitzers: number; w: number }[] {
  const c = base.defenseCaller, band = yardageBand(sit.distance, base), a = cfg.adaptive;
  const options: { coverage: CoverageType; blitzers: number; w: number }[] = [];
  const total = COVERAGE_TYPES.reduce((x, t) => x + Math.max(0, c.coverage[band][t] ?? 0), 0);
  // The scheme (the staff's prior), then the floor: every call is on the menu.
  const scheme = staff.style.schemeMix ?? (staff.style.scheme !== undefined ? cfg.schemes[staff.style.scheme] : undefined) ?? {};
  const bc = Math.max(0, Math.min(1, c.blitzChance[band])), most = Math.max(cfg.maxBlitzers, c.blitzers), novelCounts = most + 1 - (c.blitzers > 0 ? 2 : 1);
  for (const coverage of COVERAGE_TYPES) {
    const cw = Math.max((c.coverage[band][coverage] ?? 0) * (scheme[coverage] ?? 1), cfg.counterFloor * total);
    if (cw <= 0) continue;
    for (let b = 0; b <= most; b++) {
      const ruledShare = b === 0 ? (c.blitzers > 0 ? 1 - bc : 1) : b === c.blitzers ? bc : 0;
      const w = b === 0 || b === c.blitzers ? cw * ruledShare * (novelCounts > 0 ? 1 - a.novel : 1) : (cw * a.novel) / novelCounts;
      if (w > 0) options.push({ coverage, blitzers: b, w });
    }
  }
  return options;
}

/**
 * The staff's defensive call, through the one chooser (`choose.ts`), in two decisions.
 *
 * The package: the coordinator's map from the offense's wide receivers (the base package in short yardage) is the
 * prior, the film of each package in that situation (`PACKAGE_DECISION`) moves it.
 *
 * The call (coverage × rushers): the prior is the engine coordinator's odds for each coverage times the staff's scheme
 * (`Style.scheme`), never under `counterFloor` of the band, split by its blitz chance between no blitz and its
 * blitzer count (other counts up to `maxBlitzers` novel). The value is the EPA the film says each allows against the
 * opponent's mix (each matchup shrunk toward the call's mean), plus how it does in this situation against its mean,
 * negated. So the scheme sets where a staff starts, the film moves it, and when the offenses move on, so does it.
 * `sk` overrides the situation key (a try: `TRY_SITUATION`). `note.packageSituation` gets the package's situation
 * (`note.packageMen`: the new system's own, ../learning/personnel.ts).
 * `mixNow` (./ingame.ts: the opponent's mix as of now, the season's film blended with what it has called in this game)
 * stands in for `oppMix` in the value, and nothing else changes: the same film values it, the same chooser weighs it,
 * the same draw picks. With it, `note.own` gets the call the same draw would have made from `oppMix` alone. Absent or
 * null: the call as it always was. `note.values`, a map to fill, gets what each call is worth here (the value it was weighed
 * by) less the average of the calls this staff would make (./defense_evo.ts reads it).
 */
export function callCounter(staff: TeamStaff, sit: Situation, base: GameConfig, withOffense: DeepPartial<LayeredConfig>, oppMix: Readonly<Record<string, number>>, seed: number, cfg: CallerConfig = DEFAULT_CALLER_CONFIG, memo: CounterMemo = counterMemo(), sk: string = situationOf(sit, base), note?: { packageSituation?: string; packageMen?: string; own?: Pick<DefenseCall, 'coverage' | 'blitzers'>; values?: Map<string, number> }, mixNow?: Readonly<Record<string, number>> | null): DefenseCall {
  const c = base.defenseCaller, band = yardageBand(sit.distance, base), a = cfg.adaptive, who = chooserOf(staff.style), lean = weighing(staff, who, a);
  const shown = resolveConfig(deepMerge(base, withOffense as DeepPartial<GameConfig>));
  const wr = receiversOnField(shown);
  const ruled = band === 'short' ? c.shortYardagePackage : (c.packageByReceivers[Math.min(wr, c.packageByReceivers.length - 1)] ?? c.shortYardagePackage);
  const pkgs = packageOptions(c), psit = packageSituation(wr, band);
  if (note) note.packageSituation = psit;
  const men = staff.learning?.config.personnel.enabled ? packageMen(staff.learning, shown, band) : null;
  if (note && men !== null) note.packageMen = men;
  const packageId = pkgs.length > 1 ? decide(staff.decisions, men === null ? PACKAGE_DECISION : PACKAGE_MEN_DECISION, men ?? psit, pkgs, rulePriors(pkgs, ruled, a), who, unit(seed, 4), a, true) : ruled;
  const options = callOptions(staff, sit, base, cfg);
  // Expected EPA allowed by each option, shrunk hierarchically: against this opponent's mix (each matchup shrunk toward
  // the option's overall mean, that toward every call's pooled mean), plus how the option does in this situation
  // against that (shrunk toward its mean plus the situation's own offset: every call there pooled, less overall; on a
  // try, scored in points, the try's mean).
  const mixTotal = Object.values(oppMix).reduce((x, y) => x + y, 0);
  const byCall = (memo.byCall ??= filmByCall(staff.defense));
  if (memo.pooled === undefined) {
    const all: Belief = [0, 0];
    for (const v of byCall.values()) { all[0] += v[0]; all[1] += v[1]; }
    memo.pooled = shrink(all, 0, a.priorSnaps);
  }
  const pooled = memo.pooled, sits = (memo.sits ??= new Map());
  let offset = sits.get(sk);
  if (offset === undefined) {
    const all: Belief = [0, 0], tail = `@${sk}`;
    for (const [k, v] of Object.entries(staff.defense)) if (k.endsWith(tail) && k.indexOf('|') < 0) { all[0] += v[0]; all[1] += v[1]; }
    sits.set(sk, (offset = shrink(all, pooled, a.priorSnaps) - pooled));
  }
  const values = options.map((o) => {
    const key = callKey(o);
    let known = memo.byKey.get(key);
    if (!known) {
      const mean = shrink(byCall.get(key) ?? [0, 0], callStart(staff, key, pooled), a.priorSnaps);
      let e = mean;
      if (mixTotal > 0) {
        e = 0;
        for (const [pid, f] of Object.entries(oppMix)) e += (f / mixTotal) * matchupWorth(staff, staff.defense[`${key}|${pid}`], key, pid, mean, a.sitPriorSnaps, memo);
      }
      memo.byKey.set(key, (known = { mean, e }));
    }
    const { mean, e } = known;
    return -(e + shrink(staff.defense[`${key}@${sk}`], mean + offset, lean.sitSnaps) - mean - offset);
  });
  const priors = options.map((o) => o.w), chosen = chooseWeights(priors, values, lean.who, lean.a), r = unit(seed, 3);
  let w = chosen, now = values;
  if (mixNow) {
    // The same value against the mix as it stands now (not kept in the memo: it moves with every snap of the game).
    let nowTotal = 0;
    for (const f of Object.values(mixNow)) nowTotal += f;
    if (nowTotal > 0) {
      const kept = (memo.cells ??= new Map());
      now = options.map((o) => {
        const key = callKey(o), mean = memo.byKey.get(key)!.mean;
        // Each matchup's film is the game's: worked out once a call and play (`memo.cells`).
        let cells = kept.get(key);
        if (!cells) kept.set(key, (cells = new Map()));
        let e = 0;
        for (const pid in mixNow) {
          let v = cells.get(pid);
          if (v === undefined) cells.set(pid, (v = matchupWorth(staff, staff.defense[`${key}|${pid}`], key, pid, mean, a.sitPriorSnaps, memo)));
          e += (mixNow[pid]! / nowTotal) * v;
        }
        return -(e + shrink(staff.defense[`${key}@${sk}`], mean + offset, lean.sitSnaps) - mean - offset);
      });
      w = chooseWeights(priors, now, lean.who, lean.a);
    }
    if (note) { const o = options[pickIndex(chosen, r)]; note.own = { coverage: o?.coverage ?? 'zone', blitzers: o?.blitzers ?? 0 }; }
  }
  if (note?.values) { const usual = now.reduce((x, v, i) => x + v * w[i]!, 0); options.forEach((o, i) => note.values!.set(callKey(o), now[i]! - usual)); }
  const pick = options[pickIndex(w, r)] ?? { coverage: 'zone' as CoverageType, blitzers: 0 };
  return { packageId: packageId ?? '', coverage: pick.coverage, blitzers: pick.blitzers };
}

/**
 * Film familiarity: defenders read a play faster the more of it their staff has studied. A play nobody has seen gets
 * slow reads (late reactions, a bigger bite on its fake); one the whole league runs is read early. This is what makes a
 * new idea pay at first and fade as it spreads. Film is counted per team (league snaps / teams), so the scale doesn't
 * depend on the league's size; the standard book is known to everyone (`baseKnown`). Familiarity 0.5 is the engine's
 * own calibration (no change).
 */
export interface FamiliarityConfig {
  /** Film per team (snaps) at which familiarity is 0.5. */
  halfSnaps: number;
  /** Film per team every staff has of the standard book (`base.*`) before seeing a snap. */
  baseKnown: number;
  /** Reaction times (read, ball break, fake bite) at familiarity 0 are this much slower, at 1 this much faster. */
  reactionCut: number;
  /** Anticipation added at familiarity 1 (`defense.anticipationWeight`); none below 0.5. */
  anticipation: number;
  /** Off: no layer (the league before familiarity). */
  enabled: boolean;
}

export const DEFAULT_FAMILIARITY: FamiliarityConfig = { halfSnaps: 40, baseKnown: 40, reactionCut: 0.35, anticipation: 0.5, enabled: true };

/**
 * What a defense gets from games a person played, over the league's film of them (J, 2026-12-30: huge outcomes "until a
 * defense sees what's being targeted and adjusts"; docs/decisions/they_adjust.md). League film is shared out over the
 * teams, since each staff studies all of it; these are snaps one staff has to itself, so they count whole.
 */
export interface WatchedConfig {
  /** A snap this defense was on the field for: worth this many studied ones (what a staff's own snaps are worth to it, `AdaptConfig.ownWeight`). */
  faced: number;
  /** A snap its next opponent has shown this season: watched before the game. */
  scouted: number;
}
export const DEFAULT_WATCHED: WatchedConfig = { faced: 2, scouted: 1 };

/** A staff with more snaps of some plays that it has watched closely (`by` each; at 0 the staff itself). */
export function withWatched<T extends Pick<TeamStaff, 'watched'>>(staff: T, plays: Readonly<Record<string, number>> | undefined, by: number): T {
  if (!plays || by <= 0 || !Object.keys(plays).length) return staff;
  const watched = { ...(staff.watched ?? {}) };
  for (const [pid, n] of Object.entries(plays)) watched[pid] = (watched[pid] ?? 0) + n * by;
  return { ...staff, watched };
}

/** How well `staff` knows program `pid` (0–1), in a league of `teams`; `more`: snaps of it studied closely on top (this game's own). */
export function familiarity(staff: Pick<TeamStaff, 'beliefs' | 'known' | 'watched' | 'seen' | 'learning'>, pid: string, teams: number, cfg: FamiliarityConfig = DEFAULT_FAMILIARITY, more = 0): number {
  // The new system counts a staff's own snaps, whole (../learning/film.ts).
  const own = staff.seen && ownFilmOn(staff) ? staff.seen[pid] ?? 0 : null;
  const x = (own ?? ((staff.known ? staff.known[pid] : staff.beliefs[pid]?.[0]) ?? 0) / Math.max(1, teams)) + (pid.startsWith('base.') ? cfg.baseKnown : 0) + (staff.watched?.[pid] ?? 0) + more;
  return x / (x + cfg.halfSnaps);
}

/** The defense's engine layer for one snap against `pid`: reactions scaled by familiarity (empty when it's off). */
export function familiarityLayer(staff: Pick<TeamStaff, 'beliefs' | 'known' | 'watched' | 'seen' | 'learning'>, pid: string, teams: number, base: GameConfig, cfg: FamiliarityConfig = DEFAULT_FAMILIARITY, more = 0): DeepPartial<GameConfig> {
  return cfg.enabled ? familiarityLayerOf(familiarity(staff, pid, teams, cfg, more), base, cfg) : {};
}

/** The familiarity layer from the familiarity itself (`familiarity`'s 0–1): what a play log row replays from. */
export function familiarityLayerOf(f: number, base: GameConfig, cfg: FamiliarityConfig = DEFAULT_FAMILIARITY): DeepPartial<GameConfig> {
  const k = 1 + cfg.reactionCut * (1 - 2 * f), d = base.defense;
  return {
    defense: {
      reactionDelayMs: Math.round(d.reactionDelayMs * k),
      anticipationWeight: d.anticipationWeight + cfg.anticipation * Math.max(0, 2 * f - 1),
      ballBreak: { underneathReactMs: Math.round(d.ballBreak.underneathReactMs * k), deepReactMs: Math.round(d.ballBreak.deepReactMs * k) },
    },
  };
}
