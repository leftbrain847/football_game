/**
 * Realism harness (tests and tuning only, never shipped): full AI-v-AI games on the clock with franchise-generated
 * lineups, tallied per team per game the way a pro box score reads. Mirrors `engine/tune/stats.ts: simMatch` (the
 * AI's play clock, timeouts, fourth-down calls, kicks, tries, halftime, overtime) and `src/game/session.ts:
 * nextPlay` (each side's personnel package on every snap, the kicker and punter from the K and P slots).
 */
import {
  DEFAULT_GAME_CONFIG,
  afterPlay,
  aiSnapSeconds,
  aiWantsTimeout,
  applyPlay,
  applyTwoPoint,
  beforeSnap,
  callContext,
  callDefense,
  callOffense,
  callTimeout,
  clockEventOfKick,
  clockEventOfPlay,
  conversionCall,
  deepMerge,
  defenseLayer,
  extraPoint,
  fieldGoal,
  fourthDownCall,
  kickoff,
  playSetupOf,
  punt,
  resolveConfig,
  runPlay,
  startClock,
  startSeries,
  twoPointSetup,
  type DeepPartial,
  type GameClock,
  type GameConfig,
  type PlaySetup,
  type PlayState,
  type ResolvedConfig,
  type SeriesState,
  type SimEvent,
  type Team,
} from '../../engine/src';
import { generateFranchise, kickersOf, lineupFor, matchLineups, withPersonnel, type FranchiseState, type TeamLineup } from '../../src/franchise';

/** One team's box score for one game. */
export interface TeamBox {
  points: number;
  /** Offensive snaps (scrimmage plays; kicks and tries not counted). */
  snaps: number;
  carries: number;
  rushYds: number;
  dropbacks: number;
  attempts: number;
  completions: number;
  passYds: number;
  sacks: number;
  sackYds: number;
  interceptions: number;
  fumblesLost: number;
  /** `brokenTackle` events on this team's offensive snaps. */
  brokenTackles: number;
  punts: number;
  fgAttempts: number;
  fgMade: number;
  thirdDowns: number;
  thirdDownConversions: number;
  /** Scrimmage plays gaining 20+ yards. */
  bigPlays: number;
  drives: number;
  touchdowns: number;
  fourthDownTries: number;
  fourthDownConversions: number;
  /** Drives that had a snap inside the 20, and those that ended in a touchdown. */
  redZoneTrips: number;
  redZoneTds: number;
}

const emptyBox = (): TeamBox => ({
  points: 0, snaps: 0, carries: 0, rushYds: 0, dropbacks: 0, attempts: 0, completions: 0, passYds: 0, sacks: 0, sackYds: 0,
  interceptions: 0, fumblesLost: 0, brokenTackles: 0, punts: 0, fgAttempts: 0, fgMade: 0, thirdDowns: 0, thirdDownConversions: 0,
  bigPlays: 0, drives: 0, touchdowns: 0, fourthDownTries: 0, fourthDownConversions: 0, redZoneTrips: 0, redZoneTds: 0,
});

export interface MatchBox {
  teams: [TeamBox, TeamBox];
  overtime: boolean;
  /** Where the game clock went, in s: before snaps (the play clock with the game clock running), during scrimmage plays, kicks; and snaps taken with the clock stopped. */
  time: { between: number; plays: number; kicks: number; stoppedSnaps: number; snaps: number };
  /** Yards a play by play id (all of both teams' snaps). */
  byPlay: Record<string, { n: number; yds: number }>;
}

/** Called with every scrimmage snap (diagnostics). */
export type PlayHook = (p: { playId: string; state: PlayState; events: readonly SimEvent[]; setup: PlaySetup }) => void;

const other = (t: Team): Team => (t === 0 ? 1 : 0);

/**
 * One full clocked game between two franchise teams. `seed` seeds every play; `overrides` layer on the engine's
 * defaults (`clock.quarterSeconds` defaults to 900 here: full-length quarters).
 */
export function realGame(state: FranchiseState, home: string, away: string, seed: number, overrides: DeepPartial<GameConfig> = {}, maxPlays = 400, onPlay?: PlayHook): MatchBox {
  const base = deepMerge(DEFAULT_GAME_CONFIG, deepMerge({ clock: { quarterSeconds: 900 } } as DeepPartial<GameConfig>, overrides) as DeepPartial<GameConfig>);
  const cfg = resolveConfig(base);
  const lineups = matchLineups(state, home, away);
  if (!lineups) throw new Error('no lineups');
  const kick = (t: Team) => kickersOf(lineups[t]);
  const box: [TeamBox, TeamBox] = [emptyBox(), emptyBox()];
  const byPlay: MatchBox['byPlay'] = {};
  const time: MatchBox['time'] = { between: 0, plays: 0, kicks: 0, stoppedSnaps: 0, snaps: 0 };
  const elapsed = (c: GameClock): number => (c.quarter - 1) * cfg.clock.quarterSeconds + (cfg.clock.quarterSeconds - c.secondsLeft);
  let series: SeriesState = startSeries(cfg);
  let clock: GameClock = startClock(series, cfg);
  box[series.drive.offense].drives++;
  let inRedZone = false;
  const step = (after: SeriesState, ev: ReturnType<typeof clockEventOfKick>): void => {
    clock = afterPlay(series, after, clock, ev, cfg);
    if (after.drive.offense !== series.drive.offense) {
      box[after.drive.offense].drives++;
      inRedZone = false;
    }
    series = after;
  };
  const snap = (setup: PlaySetup, pc: ResolvedConfig, playId: string, lineup: readonly [TeamLineup, TeamLineup]) => {
    const off = series.drive.offense;
    const pkg = pc.formation.defensePackageId;
    const p = withPersonnel(pc, setup, lineupFor(lineup[off], 'offense', setup, pkg), lineupFor(lineup[other(off)], 'defense', setup, pkg));
    const events: SimEvent[] = [];
    const r = runPlay({ config: pc, setup: p.setup, inputs: [{ tick: 0, input: { type: 'callPlay', playId } }, { tick: 1, input: { type: 'snap' } }], inputsAt: (s) => { events.push(...s.events); return []; }, log: false });
    return { state: r.state, events: [...events, ...r.state.events] };
  };
  for (let n = 1; n <= maxPlays && clock.phase !== 'final'; n++) {
    const s = (Math.imul(seed, 7919) + Math.imul(n, 2654435761)) >>> 0;
    for (const team of [other(series.drive.offense), series.drive.offense]) {
      if (aiWantsTimeout(series, clock, team, cfg)) clock = callTimeout(clock, team, cfg);
    }
    const before = series.drive.offense;
    const t0 = elapsed(clock), wasRunning = clock.running;
    ({ series, clock } = beforeSnap(series, clock, aiSnapSeconds(series, clock, cfg), cfg));
    if (series.drive.offense !== before) {
      box[series.drive.offense].drives++;
      inRedZone = false;
    }
    if (clock.phase === 'final') break;
    if (!clock.overtime) time.between += Math.max(0, elapsed(clock) - t0);
    const off = series.drive.offense;
    const ctx = callContext(clock, cfg);
    if (series.drive.down >= cfg.sport.series.downsPerSeries) {
      const call = fourthDownCall(series, cfg, ctx, kick(off).kicker);
      if (call !== 'go') {
        const k = call === 'punt' ? punt(series, cfg, s * 17, kick(off).punter) : fieldGoal(series, cfg, s * 17, kick(off).kicker);
        if (call === 'punt') box[off].punts++;
        else {
          box[off].fgAttempts++;
          if (k.kick.good) box[off].fgMade++;
        }
        time.kicks += clockEventOfKick(k.kick, cfg).playSeconds;
        step(k.series, clockEventOfKick(k.kick, cfg));
        if (k.kick.good && call === 'fieldGoal') {
          const ko = kickoff(series, cfg, s * 31);
          step(ko.series, clockEventOfKick(ko.kick, cfg));
        }
        continue;
      }
    }
    const setup = playSetupOf(series, s);
    const pc = resolveConfig(base, defenseLayer(callDefense(setup, base, s * 7)));
    const playId = callOffense(setup, base, s * 13);
    const { state, events } = snap(setup, pc, playId, lineups);
    onPlay?.({ playId, state, events, setup });
    const b = box[off];
    const r = state.result!;
    b.snaps++;
    time.snaps++;
    if (!wasRunning) time.stoppedSnaps++;
    time.plays += r.timeMs / 1000;
    const third = series.drive.down === 3, fourth = series.drive.down === 4;
    if (third) b.thirdDowns++;
    if (fourth) b.fourthDownTries++;
    if (series.drive.yardsToGoal <= 20 && !inRedZone) {
      inRedZone = true;
      b.redZoneTrips++;
    }
    if (state.call.type === 'run') {
      b.carries++;
      b.rushYds += r.yards;
    } else {
      b.dropbacks++;
      if (r.reason === 'sack') {
        b.sacks++;
        b.sackYds -= r.yards;
      } else if (r.kind === 'run') {
        // The QB kept it (a scramble): a carry.
        b.carries++;
        b.rushYds += r.yards;
      } else {
        b.attempts++;
        if (r.kind === 'receiverWins') {
          b.completions++;
          b.passYds += r.yards;
        }
        if (r.kind === 'defenderWins') b.interceptions++;
      }
    }
    if (r.outcome === 'fumbleLost' || r.kind === 'fumbleLost') b.fumblesLost++;
    if (r.yards >= 20 && r.reason !== 'sack') b.bigPlays++;
    b.brokenTackles += events.filter((e) => e.type === 'brokenTackle').length;
    const bp = (byPlay[playId] ??= { n: 0, yds: 0 });
    bp.n++;
    bp.yds += r.yards;
    const after = applyPlay(series, state, pc);
    const out = after.last?.outcome;
    if (third && (out === 'firstDown' || out === 'touchdown')) b.thirdDownConversions++;
    if (fourth && (out === 'firstDown' || out === 'touchdown')) b.fourthDownConversions++;
    if (out === 'touchdown' && inRedZone) b.redZoneTds++;
    if (out === 'fumbleLost' && !(r.outcome === 'fumbleLost' || r.kind === 'fumbleLost')) b.fumblesLost++;
    if (out === 'touchdown') b.touchdowns++;
    step(after, clockEventOfPlay(series, after, state, pc));
    const over = (): boolean => (clock as GameClock).phase === 'final';
    if (out === 'touchdown' && !over()) {
      if (conversionCall(series, cfg, callContext(clock, cfg)) === 'two') {
        const setup2 = twoPointSetup(series, cfg, s * 19);
        const cfg2 = resolveConfig(base, defenseLayer(callDefense(setup2, base, s * 23)));
        const t = snap(setup2, cfg2, callOffense(setup2, base, s * 29), lineups);
        const r2 = applyTwoPoint(series, t.state, cfg2);
        step(r2.series, clockEventOfKick(r2.kick, cfg));
      } else {
        const x = extraPoint(series, cfg, s * 19, kick(series.drive.offense).kicker);
        step(x.series, clockEventOfKick(x.kick, cfg));
      }
    }
    if ((out === 'touchdown' || out === 'safety') && !over()) {
      const ko = kickoff(series, cfg, s * 31);
      step(ko.series, clockEventOfKick(ko.kick, cfg));
    }
  }
  box[0].points = series.score[0];
  box[1].points = series.score[1];
  return { teams: box, overtime: clock.overtime !== null, time, byPlay };
}

/** Per team per game averages, as a pro box score reads them. */
export interface RealismRates {
  games: number;
  points: number;
  snaps: number;
  drives: number;
  runShare: number;
  ypc: number;
  cmpPct: number;
  ypa: number;
  /** Net yards a dropback: (pass yards − sack yards) / (attempts + sacks). */
  netPerDropback: number;
  sacks: number;
  interceptions: number;
  fumblesLost: number;
  brokenTackles: number;
  punts: number;
  fgAttempts: number;
  fgPct: number;
  thirdDownPct: number;
  bigPlays: number;
  pointsPerDrive: number;
  overtimePct: number;
  fourthDownTries: number;
  fourthDownPct: number;
  redZoneTrips: number;
  redZoneTdPct: number;
  /** Yards a play (scrimmage, sacks included). */
  yardsPerPlay: number;
}

export function ratesOf(games: MatchBox[]): RealismRates {
  const t = emptyBox();
  let ot = 0;
  for (const g of games) {
    if (g.overtime) ot++;
    for (const b of g.teams) for (const k of Object.keys(t) as (keyof TeamBox)[]) t[k] += b[k];
  }
  const n = games.length * 2;
  const per = (a: number, b: number): number => (b === 0 ? 0 : a / b);
  return {
    games: games.length,
    points: t.points / n,
    snaps: t.snaps / n,
    drives: t.drives / n,
    runShare: 100 * per(t.carries, t.carries + t.dropbacks),
    ypc: per(t.rushYds, t.carries),
    cmpPct: 100 * per(t.completions, t.attempts),
    ypa: per(t.passYds, t.attempts),
    netPerDropback: per(t.passYds - t.sackYds, t.attempts + t.sacks),
    sacks: t.sacks / n,
    interceptions: t.interceptions / n,
    fumblesLost: t.fumblesLost / n,
    brokenTackles: t.brokenTackles / n,
    punts: t.punts / n,
    fgAttempts: t.fgAttempts / n,
    fgPct: 100 * per(t.fgMade, t.fgAttempts),
    thirdDownPct: 100 * per(t.thirdDownConversions, t.thirdDowns),
    bigPlays: t.bigPlays / n,
    pointsPerDrive: per(t.points, t.drives),
    overtimePct: (100 * ot) / games.length,
    fourthDownTries: t.fourthDownTries / n,
    fourthDownPct: 100 * per(t.fourthDownConversions, t.fourthDownTries),
    redZoneTrips: t.redZoneTrips / n,
    redZoneTdPct: 100 * per(t.redZoneTds, t.redZoneTrips),
    yardsPerPlay: per(t.rushYds + t.passYds - t.sackYds, t.snaps),
  };
}

/** The franchise league the harness plays in (one per seed, cached). */
const leagues = new Map<number, FranchiseState>();
export function leagueOf(seed: number): FranchiseState {
  if (!leagues.has(seed)) leagues.set(seed, generateFranchise(seed));
  return leagues.get(seed)!;
}

/** Game `i` of a batch: two different teams of the league, picked by the index (seeded, reproducible). */
export function batchGame(leagueSeed: number, i: number, overrides: DeepPartial<GameConfig> = {}, onPlay?: PlayHook): MatchBox {
  const state = leagueOf(leagueSeed);
  const ids = state.league.teams.map((t) => t.id);
  const h = (Math.imul(i + 1, 2654435761) >>> 0) % ids.length;
  const a = (h + 1 + ((Math.imul(i + 7, 40503) >>> 0) % (ids.length - 1))) % ids.length;
  return realGame(state, ids[h]!, ids[a]!, (Math.imul(leagueSeed, 31) + i) >>> 0, overrides, 400, onPlay);
}

/** A table of rates for a report. */
export function formatRates(label: string, r: RealismRates): string {
  const f = (x: number, d = 1): string => x.toFixed(d);
  return [
    `${label} (${r.games} games, per team per game)`,
    `  points ${f(r.points)}  snaps ${f(r.snaps)}  drives ${f(r.drives)}  pts/drive ${f(r.pointsPerDrive, 2)}  run share ${f(r.runShare)}%  OT ${f(r.overtimePct)}%`,
    `  run ${f(r.ypc, 2)} y/carry   pass cmp ${f(r.cmpPct)}%  ${f(r.ypa, 2)} y/att  net ${f(r.netPerDropback, 2)}/dropback  sacks ${f(r.sacks, 2)}  ints ${f(r.interceptions, 2)}  fumbles lost ${f(r.fumblesLost, 2)}`,
    `  broken tackles ${f(r.brokenTackles, 2)}  punts ${f(r.punts, 2)}  FG ${f(r.fgAttempts, 2)} att ${f(r.fgPct)}%  3rd down ${f(r.thirdDownPct)}%  20+ plays ${f(r.bigPlays, 2)}`,
    `  yds/play ${f(r.yardsPerPlay, 2)}  4th down ${f(r.fourthDownTries, 2)} tries ${f(r.fourthDownPct)}%  red zone ${f(r.redZoneTrips, 2)} trips ${f(r.redZoneTdPct)}% TD`,
  ].join('\n');
}
