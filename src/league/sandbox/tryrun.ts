/**
 * "Try it" at a size (J, 2026-12-27: "100 snaps, 500 snaps, and 1,000 snaps. With adaptive coaching on … the data
 * visualization needs to show how things changed over the course of that 1,000 snaps"): a house rule played over that
 * many scrimmage snaps of real league games (`startGame`, the league's own game loop and Next gameplay) between two
 * teams of average men (the rules lab's), each with an adaptive staff. The staffs start with no film and the whole
 * book (the standard plays and the engine's new plays); after every game they study the run's own film, exactly as a
 * league's staffs study a season week by week (`staffsOf`: `withSeasonFilm`, `mixInSeason`), so over the run their
 * calls move toward what the rule pays and the defense's toward what stops it. Nothing is told to them.
 *
 * The run is cut into equal windows (`TryRunConfig.windows`) and counted: the mix of calls, points and EPA a snap,
 * how often the rule fired and what it paid, the coverages called. The takeaway line is built from those counts.
 * `adaptive: false` plays the same games with the engine's own callers (no staffs): the comparison.
 *
 * A run advances a few snaps at a time (`TryRun.advance`), so a screen can stay responsive. Pure and seeded.
 */
import { customRuleWords, type CustomRule, type DeepPartial, type GameConfig } from '../../../engine/src';
import { PB_PLAYS } from '../../../engine/src/config/next/pb';
import { deriveSeed } from '../../franchise/seeds';
import type { FranchiseState } from '../../franchise/types';
import { conceptProgram } from '../adapt/concept';
import { familyOf } from '../adapt/family';
import { baseBook, type PlayProgram } from '../adapt/program';
import type { Style, TeamStaff } from '../adapt/staff';
import { DEFAULT_LEAGUE_SIM_CONFIG, type GameSimConfig } from '../config';
import { COVERAGE_WORDS, familyLabel, words } from '../insight/labels';
import { labLineup } from '../lab';
import { baseProgram, emptyTape, mergeTape, startGame, type GameRun, type Tape } from '../match';
import { staffsOf, type Coaching } from '../season';
import { sandboxEngine, type SandboxSettings } from './index';
import { DEFAULT_TRY_IT, ordinal, raisedFor, type TryBoost } from './tryit';

export interface TryRunConfig {
  /** The sizes offered, scrimmage snaps (J: 100, 500, 1,000). */
  sizes: readonly number[];
  /**
   * How a run is cut into equal windows: as many as give each at least `minSnaps` snaps, never more than `most` nor
   * fewer than `least` (100 snaps: 2 windows of 50; 500: 5 of 100; 1,000: 10 of 100).
   */
  windows: { most: number; least: number; minSnaps: number };
  /** Quarter length of the run's games, seconds: the staffs study the film after every game, so this is how often they learn. */
  quarterSeconds: number;
  /** Both staffs' style: how hard they lean on film (`Style.trust`, the middle of a league's range) and no run lean. */
  style: Style;
  /** Injuries in the run's games (off: the same average men play every snap). */
  injuries: boolean;
  /** The engine's new plays (`next.pb`) are in both staffs' books from the start (a league's staffs reach them by ideas, over offseasons). */
  newPlays: boolean;
  /** Lines drawn in the call-mix and coverage charts: the options whose share moved most, first window to last. */
  lines: number;
  /**
   * When a share's move, first window to last, is called a shift (the takeaway's words; the coverage chart is drawn
   * only for one): at least `min` of all calls, and at least `z` standard errors of the difference of two shares
   * counted on that many snaps. The biggest of twenty-odd moves is picked, so `z` is set high: with the engine's own
   * callers (nobody adapting) no move in 1,000 snaps passed it (test/league/tryrun.test.ts).
   */
  shift: { min: number; z: number };
  /** Examples kept for the screen. */
  examples: number;
  boosts: readonly TryBoost[];
}

export const DEFAULT_TRY_RUN: TryRunConfig = {
  sizes: [100, 500, 1000],
  windows: { most: 10, least: 2, minSnaps: 100 },
  quarterSeconds: 120,
  style: { runLean: 0, trust: 1.25, curiosity: 0, copycat: 0 },
  injuries: false,
  newPlays: true,
  lines: 4,
  shift: { min: 0.05, z: 3 },
  examples: DEFAULT_TRY_IT.examples,
  boosts: DEFAULT_TRY_IT.boosts,
};

/** How many windows a run of `size` snaps is cut into. */
export function windowsFor(size: number, cfg: TryRunConfig = DEFAULT_TRY_RUN): number {
  const w = cfg.windows;
  return Math.max(1, Math.min(size, Math.max(w.least, Math.min(w.most, Math.floor(size / w.minSnaps)))));
}

/** Window `i` of `n` over `size` snaps: snaps `[from, to)`. Equal but for rounding; every snap is in exactly one. */
export const windowBounds = (size: number, n: number, i: number): [from: number, to: number] => [Math.round((size * i) / n), Math.round((size * (i + 1)) / n)];

/** One scrimmage snap of a run, as counted. */
export interface TrySnap {
  /** The play called: its concept family (`run:jet_sweep`, `pass:slant/short/quick`; adapt/family.ts). */
  play: string;
  coverage: string;
  /** Points put on the scoreboard on this snap's step (either team: the snap, its try, a kick that followed). */
  points: number;
  epa: number;
  /** A house rule ruled on it. */
  fired: boolean;
  /** Points the rule put on the scoreboard for it. */
  rulePoints: number;
}

export interface TryWindow {
  /** Snaps `from + 1 … to` of the run. */
  from: number;
  to: number;
  snaps: number;
  points: number;
  epa: number;
  fired: number;
  rulePoints: number;
  /** Calls by play family, and by coverage. */
  plays: Record<string, number>;
  coverages: Record<string, number>;
}

/** One line of a chart: a value per window. */
export interface TryLine { id: string; label: string; values: number[] }

export interface TryRunResult {
  rule: string;
  size: number;
  snaps: number;
  adaptive: boolean;
  /** Games started (the staffs studied the film after each finished one). */
  games: number;
  fired: number;
  rulePoints: number;
  examples: string[];
  raised: string[];
  windows: TryWindow[];
  /** Each window in words: "1–100". */
  labels: string[];
  /** The play families whose share of calls moved most (first window to last), share by window; biggest move first. */
  mix: TryLine[];
  /** `mix[0]` moved by more than chance would (`TryRunConfig.shift`). */
  mixShifted: boolean;
  /** The same for coverages. */
  coverage: TryLine[];
  coverageShifted: boolean;
  /** Per snap, by window. */
  points: number[];
  epa: number[];
  /** Share of snaps the rule fired on, and the points it paid a snap, by window. */
  firedShare: number[];
  rulePointsPerSnap: number[];
  /** One line in plain words, built from the counts above. */
  takeaway: string;
}

export interface TryRun {
  readonly size: number;
  /** Scrimmage snaps played so far. */
  snaps(): number;
  done(): boolean;
  /** Play up to `most` more snaps (fewer at the end of the run). */
  advance(most: number): void;
  /** The result so far (the whole run once `done`). */
  result(): TryRunResult;
}

const TEAMS = ['try-red', 'try-blue'] as const;
/**
 * All a game with given lineups reads of a franchise: nobody's file (the average men have none), the year, two teams.
 * `test/league/tryrun.test.ts` plays whole runs on it, so a game that came to need more fails there.
 */
const NO_LEAGUE = { players: {}, clock: { year: 0 }, league: { teams: TEAMS.map((id) => ({ id })) } } as unknown as FranchiseState;

const pct = (v: number): string => `${Math.round(v * 100)}%`;
const r2 = (v: number): string => String(Math.round(v * 100) / 100);
const share = (n: number, of: number): number => (of ? n / of : 0);
const num = (n: number): string => n.toLocaleString('en-US');
const yds = (v: number): string => (Math.round(v) >= 0 ? `${Math.max(0, Math.round(v))} yds` : `${Math.round(-v)} yd loss`);
const OUTCOME_WORDS: Record<string, string> = {
  continue: 'next down', firstDown: 'first down', touchdown: 'touchdown', safety: 'safety', turnoverOnDowns: 'turnover on downs',
  interception: 'interception', fumbleLost: 'lost fumble',
};

/** The book both staffs start with: the standard plays, and (with `newPlays`) each of the engine's new plays as it is. */
export function tryBook(cfg: TryRunConfig = DEFAULT_TRY_RUN): PlayProgram[] {
  return [...baseBook(), ...(cfg.newPlays ? PB_PLAYS.map((e) => conceptProgram(e, `try.${e.id}`, e.label ?? words(e.id))) : [])];
}

/** An engine play's family (a run with no staffs): the standard book's, a new play's, else `engine:<id>`. */
const pbMemo = new Map<string, string>();
function engineFamily(playId: string): string {
  const b = baseProgram(playId);
  if (b) return familyOf(b);
  if (!pbMemo.size) for (const e of PB_PLAYS) pbMemo.set(e.id, familyOf(conceptProgram(e, e.id, e.id)));
  return pbMemo.get(playId) ?? `engine:${playId}`;
}

/** The lines that moved most, first window to last: each option's share of its window's snaps. */
function movers(windows: readonly TryWindow[], pick: (w: TryWindow) => Record<string, number>, label: (id: string) => string, lines: number): TryLine[] {
  const ids = [...new Set(windows.flatMap((w) => Object.keys(pick(w))))].sort();
  const all = ids.map((id) => ({ id, label: label(id), values: windows.map((w) => share(pick(w)[id] ?? 0, w.snaps)) }));
  const moved = (l: TryLine): number => Math.abs(l.values[l.values.length - 1]! - l.values[0]!);
  return all.sort((a, b) => moved(b) - moved(a) || (a.id < b.id ? -1 : 1)).slice(0, lines);
}

/** The run's snaps cut into windows and counted (pure: the charts and the takeaway are these numbers). */
export function tryWindows(snaps: readonly TrySnap[], size: number, cfg: TryRunConfig = DEFAULT_TRY_RUN): TryWindow[] {
  const n = windowsFor(size, cfg), out: TryWindow[] = [];
  for (let i = 0; i < n; i++) {
    const [from, to] = windowBounds(size, n, i);
    const w: TryWindow = { from, to, snaps: 0, points: 0, epa: 0, fired: 0, rulePoints: 0, plays: {}, coverages: {} };
    for (const s of snaps.slice(from, to)) {
      w.snaps++; w.points += s.points; w.epa += s.epa; w.rulePoints += s.rulePoints;
      if (s.fired) w.fired++;
      w.plays[s.play] = (w.plays[s.play] ?? 0) + 1;
      w.coverages[s.coverage] = (w.coverages[s.coverage] ?? 0) + 1;
    }
    out.push(w);
  }
  return out;
}

/** The chart lines and the takeaway from a run's windows (windows with no snaps yet, a run in progress, are left out). */
export function trySeries(all: readonly TryWindow[], adaptive: boolean, cfg: TryRunConfig = DEFAULT_TRY_RUN): Pick<TryRunResult, 'labels' | 'mix' | 'mixShifted' | 'coverage' | 'coverageShifted' | 'points' | 'epa' | 'firedShare' | 'rulePointsPerSnap' | 'takeaway'> {
  const windows = all.filter((w) => w.snaps > 0);
  const mix = movers(windows, (w) => w.plays, familyLabel, cfg.lines);
  const coverage = movers(windows, (w) => w.coverages, (id) => COVERAGE_WORDS[id] ?? words(id), cfg.lines);
  const ends = (l: TryLine | undefined): [number, number] => [l?.values[0] ?? 0, l?.values[l.values.length - 1] ?? 0];
  /** A real shift (`TryRunConfig.shift`): two shares, each counted on its window's snaps, further apart than chance puts them. */
  const shifted = (l: TryLine | undefined): boolean => {
    if (!l || windows.length < 2) return false;
    const [a, b] = ends(l), n0 = windows[0]!.snaps, n1 = windows[windows.length - 1]!.snaps, p = (a * n0 + b * n1) / (n0 + n1);
    const se = Math.sqrt(p * (1 - p) * (1 / n0 + 1 / n1));
    return Math.abs(b - a) >= cfg.shift.min && se > 0 && Math.abs(b - a) / se >= cfg.shift.z;
  };
  const firedShare = windows.map((w) => share(w.fired, w.snaps)), rulePointsPerSnap = windows.map((w) => share(w.rulePoints, w.snaps));
  const parts: string[] = [];
  if (windows.length < 2) parts.push('Too few snaps to compare the start of the run with its end');
  else {
    const first = windows[0]!, last = windows[windows.length - 1]!, span = `snaps ${num(first.from + 1)}–${num(first.to)} to ${num(last.from + 1)}–${num(last.to)}`;
    const top = mix[0], [a, b] = ends(top);
    parts.push(shifted(top) ? `${top!.label} ${b > a ? 'rose' : 'fell'} from ${pct(a)} to ${pct(b)} of calls (${span})` : `No play’s share of calls moved by more than chance would (${span})`);
    const f0 = firedShare[0]!, f1 = firedShare[firedShare.length - 1]!, p0 = rulePointsPerSnap[0]!, p1 = rulePointsPerSnap[rulePointsPerSnap.length - 1]!;
    parts.push(`the rule fired on ${pct(f0)} of snaps, then ${pct(f1)}`);
    if (p0 || p1) parts.push(`rule points a snap ${r2(p0)} to ${r2(p1)}`);
    const cov = coverage[0], [c0, c1] = ends(cov);
    if (shifted(cov)) parts.push(`defenses called ${cov!.label} ${pct(c0)}, then ${pct(c1)}`);
  }
  if (!adaptive) parts.push('coaches did not adapt in this run');
  return {
    labels: windows.map((w) => `${num(w.from + 1)}–${num(w.to)}`), mix, mixShifted: shifted(mix[0]), coverage, coverageShifted: shifted(coverage[0]),
    points: windows.map((w) => share(w.points, w.snaps)), epa: windows.map((w) => share(w.epa, w.snaps)), firedShare, rulePointsPerSnap,
    takeaway: `${parts.join('; ')}.`,
  };
}

/** Start a run of `size` scrimmage snaps of `rule` (see the file's head). `adaptive` (default on): staffs that learn from the run's film. */
export function startTryRun(rule: CustomRule, settings: SandboxSettings, seed: number, opts: { size: number; adaptive?: boolean }, cfg: TryRunConfig = DEFAULT_TRY_RUN): TryRun {
  const size = Math.max(1, Math.floor(opts.size)), adaptive = opts.adaptive ?? true;
  const { settings: s, raised } = raisedFor(rule, settings, cfg.boosts);
  const engine = sandboxEngine({ ...s, houseRules: [{ ...rule, off: false }] });
  const league = DEFAULT_LEAGUE_SIM_CONFIG.game;
  const game: GameSimConfig = {
    ...league, engine: { ...league.engine, clock: { quarterSeconds: cfg.quarterSeconds } } as DeepPartial<GameConfig>,
    ...(cfg.injuries ? {} : { injury: { ...league.injury, contact: Object.fromEntries(Object.entries(league.injury.contact).map(([k, v]) => [k, { ...v, base: 0 }])) as typeof league.injury.contact } }),
  };
  const lineups = [labLineup(TEAMS[0]), labLineup(TEAMS[1])] as const;
  const book = tryBook(cfg);
  const staff = (teamId: string): TeamStaff => ({ teamId, style: { ...cfg.style }, book: book.map((program) => ({ program, mastery: 1, since: 0, origin: 'base' as const })), beliefs: {}, defense: {} });
  const coaching: Coaching | undefined = adaptive ? { staffs: { [TEAMS[0]]: staff(TEAMS[0]), [TEAMS[1]]: staff(TEAMS[1]) }, mix: {}, ep: {} } : undefined;

  const snaps: TrySnap[] = [], examples: string[] = [];
  let film: Tape = emptyTape(), games = 0, run: GameRun | null = null, fired = 0, rulePoints = 0;
  const kickoff = (): GameRun => {
    // Home and away swap every game: neither staff is always the one that receives.
    const [h, a] = games % 2 ? [1, 0] as const : [0, 1] as const;
    const staffs = staffsOf(coaching, TEAMS[h], TEAMS[a], film);
    return startGame(NO_LEAGUE, TEAMS[h], TEAMS[a], deriveSeed(seed, 'try-run', games++), { config: game, engine, lineups: [lineups[h], lineups[a]], ...(staffs ? { staffs, ep: {} } : {}) });
  };
  const advance = (most: number): void => {
    for (let k = 0; k < most && snaps.length < size; ) {
      run ??= kickoff();
      const before = run.view(), d = before.series.drive;
      const st = run.step(), v = run.view();
      const points = v.score[0] + v.score[1] - before.score[0] - before.score[1];
      const note = v.snap;
      if (note && note.n !== (before.snap?.n ?? -1)) {
        const hit = note.houseRule >= 0;
        snaps.push({ play: note.program ? familyOf(note.program) : engineFamily(note.playId), coverage: note.coverage, points, epa: note.epa, fired: hit, rulePoints: note.rulePoints });
        rulePoints += note.rulePoints;
        if (hit) {
          fired++;
          if (examples.length < cfg.examples) examples.push(`${ordinal(d.down)} & ${Math.max(1, Math.round(d.distance))}, ${Math.round(d.yardsToGoal)} to the goal: ${note.program?.name ?? words(note.playId)}, ${yds(note.yards)} → ${OUTCOME_WORDS[note.outcome] ?? note.outcome}`);
        }
        k++;
      } else if (points && snaps.length) snaps[snaps.length - 1]!.points += points; // a kick's step: its points go with the drive's last snap
      if (st.done) {
        // The game is on film: both staffs study it before the next one.
        film = mergeTape(film, run.finish().tape);
        run = null;
      }
    }
  };
  return {
    size,
    snaps: () => snaps.length,
    done: () => snaps.length >= size,
    advance,
    result: (): TryRunResult => {
      const windows = tryWindows(snaps, size, cfg);
      return { rule: customRuleWords(rule), size, snaps: snaps.length, adaptive, games, fired, rulePoints, examples: [...examples], raised, windows, ...trySeries(windows, adaptive, cfg) };
    },
  };
}

/** A whole run at once (tests, measurements). */
export function tryRuleSized(rule: CustomRule, settings: SandboxSettings, seed: number, opts: { size: number; adaptive?: boolean }, cfg: TryRunConfig = DEFAULT_TRY_RUN): TryRunResult {
  const run = startTryRun(rule, settings, seed, opts, cfg);
  run.advance(run.size);
  return run.result();
}
