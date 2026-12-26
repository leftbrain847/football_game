/**
 * The offseason of an adaptive league: every staff re-reads the rulebook, studies the season's film (all of it public,
 * every snap real), gets better at what it ran, copies what it has seen work (if its players fit the play and it has
 * the proof), and invents: it recombines and mutates its own plays and tries each idea in a small, noisy practice test
 * (real engine snaps against its own defense). Most ideas fail. Survivors get a name and a history. Plays nobody runs
 * any more die. Pure and seeded.
 */
import {
  DEFAULT_GAME_CONFIG,
  applyPlay,
  callDefense,
  deepMerge,
  defenseLayer,
  resolveConfig,
  runPlay,
  startSeries,
  type DeepPartial,
  type GameConfig,
  type PlaySetup,
  type PlayState,
  type ResolvedConfig,
  type SimEvent,
} from '../../../engine/src';
import { lineupFor, matchLineups, withPersonnel } from '../../franchise';
import { overall } from '../../franchise/player';
import { deriveSeed } from '../../franchise/seeds';
import { hashNormal, hashUnit } from '../../franchise/trade';
import type { FranchiseState, TeamId } from '../../franchise/types';
import { seeded } from '../../teams';
import { DEFAULT_LEAGUE_SIM_CONFIG, type GameSimConfig } from '../config';
import { type Tape, type TapeLine } from '../match';
import { DEFAULT_PREFS_CONFIG, type PrefsConfig } from './prefs';
import type { HeightLine } from '../usage/learn';
import { refitWp, type WpModel } from './wp';
import { conversionsOf } from './decisions';
import { DEFAULT_EPA_CONFIG, refitEp, rulePoints, snapEpa, type EpaConfig, type EpModel } from './epa';
import { DEFAULT_MUTATE_CONFIG, leanedIdea, type IdeaLean, type MutateConfig } from './mutate';
import { DEFAULT_INGREDIENT_CONFIG, addLines, foldResiduals, unitLines, ingredientLines, ingredientWorth, ingredientsOf, worthOf, type IngredientConfig, type PlayUnit, type Residuals } from './ingredients';
import { playName } from './names';
import { programLegal } from './legality/view';
import { baseBook, callInputs, carrierIdOf, compileProgram, motionsOf, type PlayProgram } from './program';
import { defenseOffseason, type DefenseBook } from './defense_book';
import { DEFAULT_SCHEME_CONFIG, type SchemeConfig } from './scheme';
import { DEFAULT_CALLER_CONFIG, TRY_SITUATION, bookMean, chooserOf, scoreOf, type Belief, type BookEntry, type CallerConfig, type Style, type TeamStaff } from './staff';

export interface AdaptConfig {
  /** Share of last year's beliefs kept before this season's film is added (old film fades). */
  keep: number;
  /** Share kept when the rulebook changed (old film says little about the new game). */
  keepOnRuleChange: number;
  /** Beliefs with less film than this (snaps, after fading) are forgotten. */
  forgetSnaps: number;
  /** In season, each week's league film is added to what a staff knows, at this weight (0 = staffs learn only between seasons). */
  inSeasonFilm: number;
  /** Decimal places kept in stored film: snaps and EPA sums. */
  round: { snaps: number; epa: number };
  /** A dead play is struck from the lore after this many seasons unless it was ever in this many books. */
  lore: { forgetAfter: number; notableTeams: number };
  /** A staff counts its own snaps this many times (it knows its own plays best). */
  ownWeight: number;
  /** Film study is noisy: each staff misreads a play's EPA per snap by about this much / √(snaps/100). */
  filmSd: number;
  mastery: {
    /** Gain a season just from practice, plus `perShare` × the play's share of the team's snaps. */
    practice: number; perShare: number;
    /** Mastery a copied play and an invented play start at. */
    copied: number; invented: number;
  };
  copy: {
    /** League film a play needs before anyone copies it: this share of the season's snaps (at least `minProof`). */
    proofShare: number;
    minProof: number;
    /** It must beat the staff's own median play of its kind by this much (EPA per snap). */
    margin: number;
    /**
     * Most plays a staff copies in one offseason. A copycat past 1 (only the sandbox sets one) copies up to that many
     * times this, and needs that much less film to believe a play.
     */
    max: number;
    /** A deep pass needs top receivers at least this close (speed points) to the league's median to fit. */
    speedFit: number;
  };
  invent: {
    /** Ideas a staff with curiosity 1 tries in an offseason. */
    maxIdeas: number;
    /**
     * The most ideas one staff practices in an offseason, whatever its curiosity (the sandbox can set curiosity far past
     * 1): each costs practice snaps, so this keeps a season's sim time bounded. Never reached at today's curiosity.
     */
    maxTried: number;
    /** Extra ideas (multiplier) in the offseason after a rule change. */
    ruleChangeBoost: number;
    /** Practice snaps per idea (and for the yardstick play it's paired with). */
    snaps: number;
    /** An idea is kept when its practice EPA per snap beats the yardstick's by this much. */
    keepMargin: number;
    /**
     * The quick cut (J, 2026-12-06: "I don't want to cut innovation but would love to speed up sims"): every idea first
     * runs the first `snaps` of its practice; one whose EPA per snap there falls more than `margin` short of the keep bar
     * (the yardstick + `keepMargin`) is dropped, and only the rest run the remaining practice snaps. The screen's snaps
     * are the full practice's first ones (same seeds, same situations, the sum carried on), so an idea that passes the
     * screen gets exactly the score full practice gives it. `snaps` 0 (or at least `invent.snaps`) turns it off.
     */
    screen: { snaps: number; margin: number };
  };
  book: {
    /**
     * Most plays a staff keeps; the worst by the same film scores it calls them by (`scoreOf`) go first, runs and
     * passes alike. The only floor: the last `keepKind` plays of a kind are never dropped, because the chooser's
     * exploration floor can only explore what is in the book (a league that stopped passing must keep a pass to find
     * passing again when the rules change back).
     */
    max: number;
    keepKind: number;
  };
  /** Staff leanings drawn per team (uniform ranges). */
  style: { runLeanSd: number; trust: [number, number]; curiosity: [number, number]; copycat: [number, number] };
  caller: CallerConfig;
  /** How defensive schemes grow each offseason (`scheme.ts`). */
  scheme: SchemeConfig;
  mutate: MutateConfig;
  epa: EpaConfig;
  prefs: PrefsConfig;
  /**
   * What each ingredient of a play earns across the plays that carry it (ingredients.ts), and invention's lean on it.
   * Absent or `enabled: false`: no such evidence is kept and ideas are drawn exactly as before.
   */
  ingredients?: IngredientConfig;
}

export const DEFAULT_ADAPT_CONFIG: AdaptConfig = {
  keep: 0.5,
  keepOnRuleChange: 0.15,
  forgetSnaps: 3,
  round: { snaps: 1, epa: 2 },
  inSeasonFilm: 1,
  lore: { forgetAfter: 3, notableTeams: 3 },
  ownWeight: 2,
  filmSd: 0.1,
  mastery: { practice: 0.15, perShare: 1.5, copied: 0.35, invented: 0.5 },
  copy: { proofShare: 0.002, minProof: 15, margin: 0.05, max: 2, speedFit: 4 },
  invent: { maxIdeas: 4, maxTried: 24, ruleChangeBoost: 2, snaps: 32, keepMargin: 0.1, screen: { snaps: 12, margin: 0.5 } },
  book: { max: 20, keepKind: 2 },
  style: { runLeanSd: 0.06, trust: [0.5, 2], curiosity: [0.2, 1], copycat: [0.2, 0.9] },
  caller: DEFAULT_CALLER_CONFIG,
  scheme: DEFAULT_SCHEME_CONFIG,
  mutate: DEFAULT_MUTATE_CONFIG,
  epa: DEFAULT_EPA_CONFIG,
  prefs: DEFAULT_PREFS_CONFIG,
  ingredients: DEFAULT_INGREDIENT_CONFIG,
};

/** A play's life in the league: who drew it up, when, how far it spread, and when the last team dropped it. */
export interface PlayLore {
  program: PlayProgram;
  by: TeamId | null;
  /** The program it grew from (`BookEntry.parent`); absent for an original. */
  parent?: string;
  /** Drawn up by the user (the original stays the user's, whoever runs it). */
  user?: true;
  born: number;
  died: number | null;
  /** Teams with it in their book now, and the most ever. */
  teams: number;
  peakTeams: number;
  /** League snaps run with it, all time. */
  snaps: number;
}

export interface AdaptState {
  staffs: Record<TeamId, TeamStaff>;
  lore: Record<string, PlayLore>;
  /** Each team's play mix last season (public film: what a defense prepares for). */
  mix: Record<TeamId, Record<string, number>>;
  /** Expected points as the league's film has shown them (refit every offseason). */
  ep: EpModel;
  /**
   * Win probability as the league's film has shown it (./wp.ts: refit every offseason from `Tape.wp`, fourth-down
   * conversions from `Tape.decisions`). Absent until the first offseason; fourth down is valued on EPA until it's ready.
   */
  wp?: WpModel;
  /** The defense designs in the league and their lives (./defense_book.ts). Absent until one is given. */
  defenses?: DefenseBook;
  /** Rules the staffs last studied (a change resets what they know). */
  rulesKey: string;
  /**
   * Each program's film against its kind (ingredients.ts `foldResiduals`): what the league reads each ingredient's
   * worth from. League-wide, like the film itself. Absent with the ingredient switch off, and in every older save
   * (the evidence then starts with the next season's film).
   */
  residuals?: Residuals;
  /**
   * What the league's practice has shown of each ingredient (ingredients.ts `unitLines`, one line an ingredient: every
   * idea taken to practice against the other ideas of its kind, faded like the film). Absent as `residuals` is.
   */
  practiced?: Record<string, HeightLine>;
}

/** A staff's mutation size (the sandbox's coaches): more edits per idea and bigger bends (at least one edit). */
const scaledMutate = (m: MutateConfig, k: number): MutateConfig => ({ ...m, maxEdits: Math.max(1, Math.round(m.maxEdits * k)), bendYds: m.bendYds * k });

const between = (seed: number, [lo, hi]: [number, number], ...labels: (string | number)[]): number => lo + (hi - lo) * hashUnit(seed, ...labels);

export function newAdaptState(state: FranchiseState, cfg: AdaptConfig = DEFAULT_ADAPT_CONFIG): AdaptState {
  const year = state.clock.year, book = baseBook(), staffs: Record<TeamId, TeamStaff> = {}, lore: Record<string, PlayLore> = {};
  for (const t of state.league.teams) {
    const style: Style = {
      runLean: hashNormal(state.seed, 'style-run', t.id) * cfg.style.runLeanSd,
      trust: between(state.seed, cfg.style.trust, 'style-trust', t.id),
      curiosity: between(state.seed, cfg.style.curiosity, 'style-curiosity', t.id),
      copycat: between(state.seed, cfg.style.copycat, 'style-copy', t.id),
    };
    const schemes = Object.keys(cfg.caller.schemes).sort();
    if (schemes.length) style.scheme = schemes[Math.floor(hashUnit(state.seed, 'style-scheme', t.id) * schemes.length) % schemes.length]!;
    staffs[t.id] = { teamId: t.id, style, book: book.map((program) => ({ program, mastery: 1, since: year, origin: 'base' })), beliefs: {}, defense: {} };
  }
  for (const p of book) lore[p.id] = { program: p, by: null, born: year, died: null, teams: state.league.teams.length, peakTeams: state.league.teams.length, snaps: 0 };
  return { staffs, lore, mix: {}, ep: {}, rulesKey: '{}' };
}

const fade = (b: readonly number[], k: number): number[] => b.map((x) => x * k);
const add = (a: readonly number[], b: readonly number[], w = 1): number[] => a.map((x, i) => x + (b[i] ?? 0) * w);

/** A staff studies the film: old beliefs fade, the season's snaps are added (its own count double), read with a little noise. */
export function studyFilm(seed: number, year: number, staff: TeamStaff, tape: Tape, keep: number, cfg: AdaptConfig = DEFAULT_ADAPT_CONFIG): TeamStaff {
  const beliefs: TeamStaff['beliefs'] = {}, defense: TeamStaff['defense'] = {};
  // Film too old to matter (under `forgetSnaps` left after fading) is forgotten: a save doesn't grow forever.
  for (const [k, b] of Object.entries(staff.beliefs)) if (b[0] * keep >= cfg.forgetSnaps) beliefs[k] = fade(b, keep) as TeamStaff['beliefs'][string];
  for (const [k, b] of Object.entries(staff.defense)) if (b[0] * keep >= cfg.forgetSnaps) defense[k] = fade(b, keep) as [number, number];
  const own = tape.teams[staff.teamId] ?? {};
  for (const [pid, l] of Object.entries(tape.plays)) {
    const mine = own[pid];
    // Their misreading: a seeded error on EPA per snap, smaller the more film there is.
    const err = hashNormal(seed, 'film', year, staff.teamId, pid) * cfg.filmSd / Math.sqrt(Math.max(1, l[0] / 100));
    const w = cfg.ownWeight - 1, n = l[0] + w * (mine?.[0] ?? 0);
    beliefs[pid] = add(beliefs[pid] ?? [0, 0], [n, (l[5] + w * (mine?.[5] ?? 0)) / 100 + err * n]) as Belief;
  }
  for (const [k, l] of Object.entries(tape.sits ?? {})) beliefs[k] = add(beliefs[k] ?? [0, 0], [l[0], l[5] / 100]) as Belief;
  const bodies: Record<string, Belief> = {};
  for (const [k, b] of Object.entries(staff.bodies ?? {})) if (b[0] * keep >= cfg.forgetSnaps) bodies[k] = fade(b, keep) as Belief;
  for (const [k, l] of Object.entries(tape.carriers)) bodies[k] = add(bodies[k] ?? [0, 0], [l[0], l[5] / 100]) as Belief;
  for (const src of [tape.matchups, tape.defSits ?? {}]) for (const [k, l] of Object.entries(src)) defense[k] = add(defense[k] ?? [0, 0], [l[0], l[5] / 100]) as Belief;
  // The situational decisions' film (fourth down, the try, the package): faded and added the same way.
  const decisions: Record<string, Belief> = {};
  for (const [k, b] of Object.entries(staff.decisions ?? {})) if (b[0] * keep >= cfg.forgetSnaps) decisions[k] = fade(b, keep) as Belief;
  for (const [k, l] of Object.entries(tape.decisions ?? {})) decisions[k] = add(decisions[k] ?? [0, 0], [l[0], l[5] / 100]) as Belief;
  const out: TeamStaff = { ...staff, beliefs: tidy(beliefs, cfg), defense: tidy(defense, cfg), bodies: tidy(bodies, cfg) };
  if (Object.keys(decisions).length) out.decisions = tidy(decisions, cfg);
  return out;
}

/** Stored film is rounded (snaps to `round.snaps`, EPA sums to `round.epa` places): long float tails only bloat a save. */
function tidy<T extends Record<string, readonly number[]>>(m: T, cfg: AdaptConfig): T {
  const r = (x: number, d: number) => { const f = Math.pow(10, d); return Math.round(x * f) / f; };
  for (const k of Object.keys(m)) { const b = m[k]!; (m as unknown as Record<string, number[]>)[k] = [r(b[0]!, cfg.round.snaps), r(b[1]!, cfg.round.epa)]; }
  return m;
}

/** The program a film entry is about (`pid`, `pid@sit`, `call|pid`, `call|pid@sit`), or null for one about a call alone (`call@sit`). */
export function programOfKey(key: string, defense: boolean): string | null {
  if (defense) { const bar = key.indexOf('|'); if (bar < 0) return null; key = key.slice(bar + 1); }
  const at = key.indexOf('@');
  return at < 0 ? key : key.slice(0, at);
}

/** Drops every staff's film on programs no team runs any more: a dead play can't be called, copied or faced. */
export function pruneDeadFilm(staffs: Record<string, TeamStaff>, live: ReadonlySet<string>): void {
  for (const st of Object.values(staffs)) {
    for (const k of Object.keys(st.beliefs)) { const p = programOfKey(k, false); if (p !== null && !live.has(p)) delete st.beliefs[k]; }
    for (const k of Object.keys(st.defense)) { const p = programOfKey(k, true); if (p !== null && !live.has(p)) delete st.defense[k]; }
  }
}

/**
 * A staff during the season: what it knew on opening day plus the league's film so far (`film`, every game played this
 * season). A play nobody has run in a game isn't on it, so a staff can't prepare for an idea before it's been shown, and
 * its read of a new play builds with every rep it sees.
 */
export function withSeasonFilm(staff: TeamStaff, film: Tape, cfg: AdaptConfig = DEFAULT_ADAPT_CONFIG): TeamStaff {
  const w = cfg.inSeasonFilm;
  if (w <= 0 || (!Object.keys(film.plays).length && !film.decisions)) return staff;
  const beliefs: TeamStaff['beliefs'] = { ...staff.beliefs }, defense: TeamStaff['defense'] = { ...staff.defense };
  for (const src of [film.plays, film.sits]) for (const [k, l] of Object.entries(src)) beliefs[k] = add(beliefs[k] ?? [0, 0], [l[0], l[5] / 100], w) as Belief;
  for (const src of [film.matchups, film.defSits]) for (const [k, l] of Object.entries(src)) defense[k] = add(defense[k] ?? [0, 0], [l[0], l[5] / 100], w) as Belief;
  if (!film.decisions) return { ...staff, beliefs, defense };
  const decisions: Record<string, Belief> = { ...(staff.decisions ?? {}) };
  for (const [k, l] of Object.entries(film.decisions)) decisions[k] = add(decisions[k] ?? [0, 0], [l[0], l[5] / 100], w) as Belief;
  return { ...staff, beliefs, defense, decisions };
}

/** An opponent's tendencies as a staff knows them in season: last season's mix plus every snap he has shown this season. */
export function mixInSeason(lastSeason: Readonly<Record<string, number>> | undefined, film: Tape, team: TeamId, cfg: AdaptConfig = DEFAULT_ADAPT_CONFIG): Record<string, number> {
  const out: Record<string, number> = { ...(lastSeason ?? {}) };
  if (cfg.inSeasonFilm > 0) for (const [pid, l] of Object.entries(film.teams[team] ?? {})) out[pid] = (out[pid] ?? 0) + (l as TapeLine)[0] * cfg.inSeasonFilm;
  return out;
}

/** Practice: the EPA per snap of `program` over a fixed set of practice snaps against the team's own defense. */
export function practiceScore(state: FranchiseState, teamId: TeamId, program: PlayProgram, mastery: number, seed: number, rules: DeepPartial<GameConfig>, game: GameSimConfig, ep: EpModel = {}, cfg: AdaptConfig = DEFAULT_ADAPT_CONFIG): number {
  return practiceTotal(state, teamId, program, mastery, seed, rules, game, ep, cfg) / cfg.invent.snaps;
}

/**
 * Practice snaps `from` to `to` (end excluded; the whole practice by default), their EPA added onto `total`: the running
 * sum of the snaps before `from`. Snap i is the same whatever the range, so the screen's first snaps carried on to the
 * end give exactly the full practice's sum.
 */
export function practiceTotal(state: FranchiseState, teamId: TeamId, program: PlayProgram, mastery: number, seed: number, rules: DeepPartial<GameConfig>, game: GameSimConfig, ep: EpModel = {}, cfg: AdaptConfig = DEFAULT_ADAPT_CONFIG, from = 0, to = cfg.invent.snaps, total = 0, prep: PracticePrep = practicePrep(state, teamId, rules, game)): number {
  const { base, rc, lineups } = prep;
  if (!lineups) return 0;
  for (let i = from; i < to; i++) {
    const s = deriveSeed(seed, 'practice', i);
    // Situations cycle through the downs and distances a play gets called on.
    const down = 1 + (i % 3), distance = [10, 7, 4, 2][i % 4]!, ytg = 20 + ((i * 17) % 60);
    const series0 = startSeries(rc);
    const series = { ...series0, drive: { ...series0.drive, down, distance: Math.min(distance, ytg), yardsToGoal: ytg } };
    const setup: PlaySetup = { seed: s, down, distance: Math.min(distance, ytg), yardsToGoal: ytg, spotX: series.drive.spotX };
    const layer = compileProgram(program, mastery, s ^ 0x2545f491, cfg.caller.mastery);
    const pc = resolveConfig(base, layer, defenseLayer(callDefense(setup, base, s * 7)));
    const pkg = pc.formation.defensePackageId;
    const p = withPersonnel(pc, setup, lineupFor(lineups[0], 'offense', setup, pkg), lineupFor(lineups[1], 'defense', setup, pkg));
    // House rules read the whole play's events (kept only when there are any).
    const seen: SimEvent[] | undefined = pc.customRules.list.length ? [] : undefined;
    const r = runPlay({ config: pc, setup: p.setup, inputs: callInputs(program.id, carrierIdOf(program), motionsOf(program)), ...(seen ? { inputsAt: (st: PlayState) => { seen.push(...st.events); return []; } } : {}), log: false });
    const after = applyPlay(series, r.state, pc, seen ? [...seen, ...r.state.events] : undefined), last = after.last ?? { outcome: 'continue' as const, yards: 0 };
    const nd = after.drive;
    // What a house rule put on the scoreboard for the rep counts too (`rulePoints`; standard rules skip it).
    const plain = seen && cfg.epa.rulePoints ? applyPlay(series, r.state, { ...pc, customRules: { ...pc.customRules, list: [] } }, [...seen, ...r.state.events]) : null;
    const ruled = plain ? rulePoints(series.score, { score: after.score, outcome: last.outcome }, { score: plain.score, outcome: plain.last?.outcome ?? 'continue' }, series.drive.offense, cfg.epa) : 0;
    total += snapEpa(ep, series.drive, last.outcome, { down: nd.down, distance: nd.distance, yardsToGoal: nd.yardsToGoal, sameOffense: nd.offense === series.drive.offense }, cfg.epa) + ruled;
  }
  return total;
}

/**
 * What every practice snap of one team shares (the rules merged and resolved, the team's lineups against itself): about
 * 10 ms to build, so the offseason builds it once per staff instead of once per practice.
 */
export interface PracticePrep { base: GameConfig; rc: ResolvedConfig; lineups: ReturnType<typeof matchLineups> }
export function practicePrep(state: FranchiseState, teamId: TeamId, rules: DeepPartial<GameConfig>, game: GameSimConfig): PracticePrep {
  const base = deepMerge(deepMerge(DEFAULT_GAME_CONFIG, game.engine), rules);
  return { base, rc: resolveConfig(base), lineups: matchLineups(state, teamId, teamId) };
}

/** The screen's snaps for this config, or 0 when the quick cut is off. */
export const screenSnaps = (cfg: AdaptConfig = DEFAULT_ADAPT_CONFIG): number => {
  const n = cfg.invent.screen?.snaps ?? 0;
  return n > 0 && n < cfg.invent.snaps ? Math.floor(n) : 0;
};

/** Does a team's roster fit a program? Its formation's backs and tight ends exist, and a deep pass has the speed. */
export function fits(state: FranchiseState, teamId: TeamId, p: PlayProgram, speedMedian: number, cfg: AdaptConfig = DEFAULT_ADAPT_CONFIG): boolean {
  const roster = (state.rosters[teamId]?.active ?? []).map((id) => state.players[id]!);
  const count = (pos: string): number => roster.filter((x) => x.position === pos).length;
  const need = (role: string): number => p.formation.receivers.filter((r) => r === role).length;
  if (need('TE') > count('TE') || need('RB') > count('RB') + count('TE')) return false;
  if (p.kind === 'pass' && p.pass?.depth === 'deep') return topSpeed(state, teamId) >= speedMedian - cfg.copy.speedFit;
  return true;
}

/** The mean speed of a team's three best receivers. */
export function topSpeed(state: FranchiseState, teamId: TeamId): number {
  const wrs = (state.rosters[teamId]?.active ?? []).map((id) => state.players[id]!).filter((x) => x.position === 'WR').sort((a, b) => overall(b) - overall(a)).slice(0, 3);
  return wrs.length ? wrs.reduce((a, x) => a + x.ratings.speed, 0) / wrs.length : 0;
}

export interface OffseasonReport {
  invented: number; tried: number; copied: number; dropped: number; born: string[]; died: string[];
  /** Ideas dropped at the quick cut's screen, before full practice (only while the screen is on). */
  cut?: number;
}

/**
 * Practice scores already worked out for this offseason (`practiceScore` is pure: the same team, play, mastery and
 * seed against the same franchise, rules and EP model give the same score). Keyed by `practiceKey`. A host fills one
 * ahead of time in other threads (`practiceAhead` in ../world.ts) so the offseason itself only looks the scores up;
 * a score missing from it is worked out on the spot, so the offseason is the same with or without it. Only valid for
 * the one offseason it was filled for.
 */
export type PracticeMemo = Map<string, number>;

/**
 * A practice entry's key in a `PracticeMemo`: the team, the seed, the mastery, the play as data and the snaps it covers
 * (the entry is the running EPA sum through snap `to`; one from a later `from` carries on from the screen's sum).
 */
export const practiceKey = (teamId: TeamId, program: PlayProgram, mastery: number, seed: number, from = 0, to?: number): string => `${teamId}|${seed}|${mastery}|${from}-${to ?? ''}|${JSON.stringify(program)}`;

/** Options for `adaptOffseason`: a practice memo to read and fill, and (filling one ahead) the teams to work through. */
export interface AdaptOffseasonOptions {
  practice?: PracticeMemo;
  /** Only these staffs (the rest are left out of the result): a host working out practice scores ahead, a share per thread. */
  teams?: readonly TeamId[];
  /** Sees every idea a staff takes to practice, whether it was kept, and its practice (snaps run, EPA over them): a measurement's eyes; changes nothing. */
  onIdea?: (team: TeamId, idea: PlayProgram, kept: boolean, practice: { snaps: number; epa: number }) => void;
}

/**
 * The adaptive offseason for every staff, after `tape` (the season's film) and before next season's games.
 * `rules` is the rulebook in force next season; a change from what the staffs studied fades their beliefs harder and
 * sends them back to the drawing board.
 */
export function adaptOffseason(state: FranchiseState, a: AdaptState, tape: Tape, year: number, rules: DeepPartial<GameConfig>, game: GameSimConfig = DEFAULT_LEAGUE_SIM_CONFIG.game, cfg: AdaptConfig = DEFAULT_ADAPT_CONFIG, o: AdaptOffseasonOptions = {}): { adapt: AdaptState; report: OffseasonReport } {
  const rulesKey = JSON.stringify(rules), changed = rulesKey !== a.rulesKey;
  const keep = changed ? cfg.keepOnRuleChange : cfg.keep, seed = state.seed;
  // What situations are worth, refit from this season's snaps (old film fades like the beliefs do).
  const ep = refitEp(a.ep, tape.ep ?? {}, keep);
  const wp = tape.wp || a.wp ? refitWp(a.wp, tape.wp, conversionsOf(tape.decisions), keep) : undefined;
  const lore: Record<string, PlayLore> = {};
  for (const [k, v] of Object.entries(a.lore)) lore[k] = { ...v, snaps: v.snaps + (tape.plays[k]?.[0] ?? 0) };
  const names = new Set(Object.values(lore).map((l) => l.program.name));
  const speeds = state.league.teams.map((t) => topSpeed(state, t.id)).sort((x, y) => x - y), speedMedian = speeds[Math.floor(speeds.length / 2)] ?? 0;
  const leagueSnaps = Object.values(tape.plays).reduce((x, l) => x + l[0], 0);
  const proof = Math.max(cfg.copy.minProof, cfg.copy.proofShare * leagueSnaps);
  const report: OffseasonReport = { invented: 0, tried: 0, copied: 0, dropped: 0, born: [], died: [], ...(screenSnaps(cfg) ? { cut: 0 } : {}) };
  const staffs: Record<TeamId, TeamStaff> = {};
  const memo = o.practice;
  // Practice sums (snaps `from` to `to`, carried on from `total`, the sum of the snaps before), looked up when a host
  // worked them out ahead. A later range's entry is keyed on the same play and seed, so its `total` is always the same.
  const preps = new Map<TeamId, PracticePrep>();
  const prepOf = (t: TeamId): PracticePrep => { let p = preps.get(t); if (!p) preps.set(t, p = practicePrep(state, t, rules, game)); return p; };
  const practiced = (t: TeamId, program: PlayProgram, mastery: number, pseed: number, ep: EpModel, from: number, to: number, total: number): number => {
    if (!memo) return practiceTotal(state, t, program, mastery, pseed, rules, game, ep, cfg, from, to, total, prepOf(t));
    const k = practiceKey(t, program, mastery, pseed, from, to), hit = memo.get(k);
    if (hit !== undefined) return hit;
    const v = practiceTotal(state, t, program, mastery, pseed, rules, game, ep, cfg, from, to, total, prepOf(t));
    memo.set(k, v);
    return v;
  };
  const full = cfg.invent.snaps, screen = screenSnaps(cfg);
  const practice = (t: TeamId, program: PlayProgram, mastery: number, pseed: number, ep: EpModel): number => practiced(t, program, mastery, pseed, ep, 0, full, 0) / full;
  // The league's ingredient film (ingredients.ts): this season's residuals folded in, then what each ingredient is
  // believed to be worth. League-wide: the film is public, and one staff's twenty plays are too few programs to say.
  const ing = cfg.ingredients?.enabled ? cfg.ingredients : null;
  const residuals = ing ? foldResiduals(a.residuals, tape.sits ?? {}, (pid) => lore[pid]?.program, keep, ing, TRY_SITUATION) : undefined;
  // Film and practice are each read against their own average play, then their lines add: one belief an ingredient.
  const worth = ing && residuals ? ingredientWorth(addLines(ing.practice ? a.practiced : undefined, ingredientLines(residuals, (pid) => lore[pid]?.program, (p) => ingredientsOf(p, ing), ing.capSnaps)), ing.rule) : {};
  /** Every idea practiced this offseason (kept or not): next offseason's practice evidence. */
  const practicedNow: PlayUnit[] = [];
  const believed = ing !== null && Object.keys(worth).length > 0;
  const only = o.teams ? new Set(o.teams) : null;
  const teamIds = state.league.teams.map((t) => t.id).filter((t) => !only || only.has(t));
  for (const t of teamIds) {
    let st = studyFilm(seed, year, a.staffs[t]!, tape, keep, cfg);
    const own = tape.teams[t] ?? {}, ownTotal = Object.values(own).reduce((x, l) => x + l[0], 0) || 1;
    // Mastery: practice plus reps.
    let book: BookEntry[] = st.book.map((e) => ({ ...e, mastery: Math.min(1, e.mastery + cfg.mastery.practice + cfg.mastery.perShare * ((own[e.program.id]?.[0] ?? 0) / ownTotal)) }));
    // Plays are scored as the chooser scores them: each one's film shrunk toward the book's mean (`bookMean`).
    const bm = bookMean(st, cfg.caller);
    const score = (pid: string): number => scoreOf(st, pid, null, cfg.caller, bm);
    const median = (kind: 'run' | 'pass'): number => { const s = book.filter((e) => e.program.kind === kind).map((e) => score(e.program.id)).sort((x, y) => x - y); return s[Math.floor(s.length / 2)] ?? 0; };
    // Copy: proven plays from the film this staff doesn't have, that its roster fits.
    const have = new Set(book.map((e) => e.program.id));
    // The league's formation rules (as of next season): a play they make illegal is never copied or invented.
    const legalBase = deepMerge(deepMerge(DEFAULT_GAME_CONFIG, game.engine), rules);
    const eager = Math.max(1, st.style.copycat), needs = eager > 1 ? proof / eager : proof;
    const candidates = Object.entries(tape.plays).filter(([pid, l]) => !have.has(pid) && lore[pid] && l[0] >= needs)
      .map(([pid]) => pid).filter((pid) => score(pid) > median(lore[pid]!.program.kind) + cfg.copy.margin && fits(state, t, lore[pid]!.program, speedMedian, cfg) && programLegal(lore[pid]!.program, legalBase))
      .sort((x, y) => score(y) - score(x) || (x < y ? -1 : 1));
    let copied = 0;
    for (const pid of candidates) {
      if (copied >= (eager > 1 ? Math.round(cfg.copy.max * eager) : cfg.copy.max)) break;
      if (hashUnit(seed, 'copy', year, t, pid) >= st.style.copycat) continue;
      const from = Object.entries(tape.teams).filter(([, m]) => m[pid]).sort((x, y) => (y[1][pid]![0] - x[1][pid]![0]) || (x[0] < y[0] ? -1 : 1))[0]?.[0];
      const parent = lore[pid]!.parent;
      book.push({ program: lore[pid]!.program, mastery: cfg.mastery.copied, since: year, origin: 'copied', ...(from ? { from } : {}), ...(parent ? { parent } : {}) });
      copied++;
    }
    report.copied += copied;
    // Invent: ideas from its own book, each tried in practice against a yardstick of the same kind.
    const ideas = Math.min(cfg.invent.maxTried ?? Infinity, Math.round(cfg.invent.maxIdeas * st.style.curiosity * (changed ? cfg.invent.ruleChangeBoost : 1)));
    const rand = seeded(deriveSeed(seed, 'ideas', year, t));
    const fieldBase = deepMerge(deepMerge(DEFAULT_GAME_CONFIG, game.engine), rules);
    const yard: Partial<Record<'run' | 'pass', number>> = {};
    for (let i = 0; i < ideas; i++) {
      const parents = [...book].sort((x, y) => score(y.program.id) - score(x.program.id)).slice(0, Math.max(4, Math.ceil(book.length / 2))).map((e) => e.program);
      // The idea keeps its first parent's id until it's renamed: that's its lineage. A user's design stays the user's:
      // what a staff grows from it is the staff's own.
      // An idea off the field (a route past the sideline margin that can't be pulled back) isn't a play: none this time.
      // With the ingredient film on and something believed, the idea leans toward ingredients that have paid (`leanedIdea`).
      const lean: IdeaLean | undefined = believed ? { value: (p) => worthOf(ingredientsOf(p, ing!), worth), candidates: ing!.candidates, who: chooserOf(st.style), adaptive: cfg.caller.adaptive, usable: (p) => programLegal(p, legalBase) } : undefined;
      const made = leanedIdea(parents, rand, st.style.mutation === undefined ? cfg.mutate : scaledMutate(cfg.mutate, st.style.mutation), fieldBase, lean);
      if (!made || !programLegal(made, legalBase)) continue;
      const { origin: _user, ...raw } = made;
      const parent = raw.id, id = `${t}.${year}.${i}`;
      const idea: PlayProgram = { ...raw, id, name: '' };
      const pseed = deriveSeed(seed, 'practice', year, t, i);
      const kind = idea.kind;
      if (yard[kind] === undefined) {
        const best = book.filter((e) => e.program.kind === kind).sort((x, y) => score(y.program.id) - score(x.program.id))[0];
        yard[kind] = best ? practice(t, best.program, best.mastery, pseed, ep) : 0;
      }
      report.tried++;
      const bar = yard[kind]! + cfg.invent.keepMargin;
      let mine: number;
      if (screen) {
        // The quick cut: the first `screen` snaps; a clear loser goes now, the rest carry the same sum on to the end.
        const first = practiced(t, idea, cfg.mastery.invented, pseed, ep, 0, screen, 0);
        if (first / screen < bar - cfg.invent.screen.margin) { report.cut = (report.cut ?? 0) + 1; practicedNow.push({ p: idea, w: screen, e: first * 100 }); o.onIdea?.(t, idea, false, { snaps: screen, epa: first }); continue; }
        mine = practiced(t, idea, cfg.mastery.invented, pseed, ep, screen, full, first) / full;
      } else mine = practice(t, idea, cfg.mastery.invented, pseed, ep);
      practicedNow.push({ p: idea, w: full, e: mine * full * 100 });
      o.onIdea?.(t, idea, mine >= bar, { snaps: full, epa: mine * full });
      if (mine < bar) continue;
      idea.name = playName(rand, names);
      names.add(idea.name);
      book.push({ program: idea, mastery: cfg.mastery.invented, since: year, origin: 'invented', parent });
      lore[id] = { program: idea, by: t, parent, born: year, died: null, teams: 0, peakTeams: 0, snaps: 0 };
      report.invented++;
      report.born.push(id);
      // A new play is believed in as much as its practice showed: a little film of its own.
      st = { ...st, beliefs: { ...st.beliefs, [id]: [cfg.invent.snaps, mine * cfg.invent.snaps] } };
    }
    // Trim the book: the worst by the film go first, runs and passes alike, but never a kind's last `keepKind` (what
    // the exploration floor needs). A play the user gave the team stays until the user takes it back.
    while (book.length > cfg.book.max) {
      const runs = book.filter((e) => e.program.kind === 'run').length, passes = book.length - runs;
      const droppable = book.filter((e) => (e.program.kind === 'run' ? runs : passes) > cfg.book.keepKind && e.since < year && e.origin !== 'user');
      if (!droppable.length) break;
      const worst = droppable.sort((x, y) => score(x.program.id) - score(y.program.id) || (x.program.id < y.program.id ? -1 : 1))[0]!;
      book = book.filter((e) => e !== worst);
      report.dropped++;
    }
    staffs[t] = { ...st, book };
  }
  // Lore: who runs what now; a play no team keeps has died.
  for (const l of Object.values(lore)) l.teams = 0;
  for (const st of Object.values(staffs)) for (const e of st.book) if (lore[e.program.id]) lore[e.program.id]!.teams++;
  for (const [id, l] of Object.entries(lore)) {
    l.peakTeams = Math.max(l.peakTeams, l.teams);
    if (l.teams === 0 && l.died === null) { l.died = year; report.died.push(id); }
    if (l.died !== null && year - l.died >= cfg.lore.forgetAfter && l.peakTeams < cfg.lore.notableTeams) delete lore[id];
  }
  const live = new Set<string>();
  for (const st of Object.values(staffs)) for (const e of st.book) live.add(e.program.id);
  pruneDeadFilm(staffs, live);
  const mix: AdaptState['mix'] = {};
  for (const [t, m] of Object.entries(tape.teams)) mix[t] = Object.fromEntries(Object.entries(m).map(([k, l]) => [k, (l as TapeLine)[0]]));
  // The defense book: designs on film are picked up (nothing happens for a league with no defense designs).
  const dd = a.defenses ? defenseOffseason(a, staffs, tape, year, seed, teamIds, deepMerge(deepMerge(DEFAULT_GAME_CONFIG, game.engine), rules), proof, cfg) : null;
  // A program the lore has forgotten takes its residual with it.
  if (residuals) for (const pid of Object.keys(residuals)) if (!lore[pid]) delete residuals[pid];
  return { adapt: { staffs: dd ? dd.staffs : staffs, lore, mix, ep, ...(wp ? { wp } : {}), ...(dd ? { defenses: dd.defenses } : {}), rulesKey, ...(residuals ? { residuals } : {}), ...(ing?.practice ? { practiced: addLines(a.practiced, unitLines(practicedNow, (p) => ingredientsOf(p, ing)), keep, ing.forgetSnaps) } : {}) }, report };
}
