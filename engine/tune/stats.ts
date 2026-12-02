import {
  DEFAULT_GAME_CONFIG,
  conversionCall,
  createPlay,
  extraPoint,
  fieldGoal,
  fourthDownCall,
  kickoff,
  punt,
  applyTwoPoint,
  twoPointSetup,
  afterPlay,
  aiSnapSeconds,
  aiWantsTimeout,
  beforeSnap,
  callContext,
  callTimeout,
  clockEventOfKick,
  clockEventOfPlay,
  startClock,
  type GameClock,
  type SeriesState,
  type Team,
  applyPlay,
  callDefense,
  callOffense,
  deepMerge,
  defenseLayer,
  playSetupOf,
  resolveConfig,
  runPlay,
  startSeries,
  type DeepPartial,
  type GameConfig,
  type Ratings,
} from '../src';

/** Box-score totals for a run of AI-vs-AI plays. */
export interface GameStats {
  plays: number;
  dropbacks: number;
  attempts: number;
  completions: number;
  passYds: number;
  sacks: number;
  sackYds: number;
  interceptions: number;
  passTds: number;
  carries: number;
  rushYds: number;
  rushTds: number;
  /** Carries by yards gained. */
  runLoss: number;
  runShort: number;
  runTenPlus: number;
  runTwentyPlus: number;
  /** Completions of 20+ yards. */
  passTwentyPlus: number;
  drives: number;
  driveTds: number;
  drivePlays: number;
  /** The kicking game (with `specialTeams` on). */
  punts: number;
  puntNetYds: number;
  fieldGoals: number;
  fieldGoalsMade: number;
  /** Drives ending in a made field goal. */
  driveFgs: number;
  extraPoints: number;
  extraPointsMade: number;
  twoPoints: number;
  twoPointsMade: number;
  fourthDownTries: number;
  points: number;
}

/** Rates, as a pro box score reads them. */
export interface GameRates {
  cmpPct: number;
  ypa: number;
  ypc: number;
  sackPct: number;
  intPct: number;
  ypCarry: number;
  /** Share of carries for a loss, for 0–3 yards, for 10+ and 20+. */
  runLossPct: number;
  runShortPct: number;
  runTenPlusPct: number;
  runTwentyPlusPct: number;
  passTwentyPlusPct: number;
  tdPerDrive: number;
  playsPerDrive: number;
  passTdPct: number;
  /** Points a drive, field goals and conversions included. */
  pointsPerDrive: number;
  /** Share of drives ending in a punt. */
  puntPct: number;
  /** Field goals made of tried. */
  fgPct: number;
  /** Extra points made of tried. */
  xpPct: number;
  /** Net yards a punt (gross less the return; touchbacks count 20 off). */
  puntNet: number;
}

export interface SimGameOptions {
  plays: number;
  /** Seeds the play-by-play (play n uses seed `seedBase + n`). */
  seedBase?: number;
  overrides?: DeepPartial<GameConfig>;
  /** Ratings per player id, for both teams. */
  ratings?: Record<string, Partial<Ratings>>;
  /** The kicking game: the AI's fourth-down call, punts, field goals, conversions, kickoffs (default on). Off: fourth down always goes. */
  specialTeams?: boolean;
}

/** A game of AI-called plays (both coordinators), with drives carried by `applyPlay`. */
export function simGame({ plays, seedBase = 0, overrides = {}, ratings, specialTeams = true }: SimGameOptions): GameStats {
  const base = deepMerge(DEFAULT_GAME_CONFIG, overrides);
  let series = startSeries(resolveConfig(base));
  const s: GameStats = {
    plays: 0, dropbacks: 0, attempts: 0, completions: 0, passYds: 0, sacks: 0, sackYds: 0, interceptions: 0, passTds: 0,
    carries: 0, rushYds: 0, rushTds: 0, runLoss: 0, runShort: 0, runTenPlus: 0, runTwentyPlus: 0, passTwentyPlus: 0,
    drives: 0, driveTds: 0, drivePlays: 0,
    punts: 0, puntNetYds: 0, fieldGoals: 0, fieldGoalsMade: 0, driveFgs: 0, extraPoints: 0, extraPointsMade: 0, twoPoints: 0, twoPointsMade: 0, fourthDownTries: 0, points: 0,
  };
  const kickCfg = resolveConfig(base);
  for (let n = 1; n <= plays; n++) {
    const seed = seedBase + n;
    if (specialTeams && series.drive.down >= kickCfg.sport.series.downsPerSeries) {
      const call = fourthDownCall(series, kickCfg);
      if (call !== 'go') {
        const ytg = series.drive.yardsToGoal;
        const k = call === 'punt' ? punt(series, kickCfg, seed * 17) : fieldGoal(series, kickCfg, seed * 17);
        series = k.series;
        if (call === 'punt') {
          s.punts++;
          // Net: from the line to where they take over (a return touchdown counts the whole field).
          s.puntNetYds += k.kick.returnTd ? ytg - kickCfg.sport.field.lengthYds : ytg - (kickCfg.sport.field.lengthYds - series.drive.yardsToGoal);
        } else {
          s.fieldGoals++;
          if (k.kick.good) {
            s.fieldGoalsMade++;
            s.driveFgs++;
          }
        }
        s.drives++;
        continue;
      }
      s.fourthDownTries++;
    }
    const setup = { ...playSetupOf(series, seed), ...(ratings ? { ratings } : {}) };
    const cfg = resolveConfig(base, defenseLayer(callDefense(setup, base, seed * 7)));
    const playId = callOffense(setup, base, seed * 13);
    const { state } = runPlay({ config: cfg, setup, inputs: [{ tick: 0, input: { type: 'callPlay', playId } }, { tick: 1, input: { type: 'snap' } }], log: false });
    const r = state.result!;
    const td = r.outcome === cfg.sport.outcomeMapping.receiverWinsInGoal;
    s.plays++;
    if (state.call.type === 'run') {
      s.carries++;
      s.rushYds += r.yards;
      if (td) s.rushTds++;
      if (r.yards < 0) s.runLoss++;
      else if (r.yards <= 3) s.runShort++;
      if (r.yards >= 10) s.runTenPlus++;
      if (r.yards >= 20) s.runTwentyPlus++;
    } else {
      s.dropbacks++;
      if (r.reason === 'sack') {
        s.sacks++;
        s.sackYds -= r.yards;
      } else {
        s.attempts++;
        if (r.kind === 'receiverWins') {
          s.completions++;
          s.passYds += r.yards;
          if (td) s.passTds++;
          if (r.yards >= 20) s.passTwentyPlus++;
        }
        if (r.kind === 'defenderWins') s.interceptions++;
      }
    }
    const driveBefore = series.drive.offense;
    series = applyPlay(series, state, cfg);
    s.drivePlays++;
    const out = series.last!.outcome;
    if (out === 'touchdown') s.driveTds++;
    if (series.drive.offense !== driveBefore) s.drives++;
    if (specialTeams && out === 'touchdown') {
      // The try, then the kickoff.
      if (conversionCall(series, kickCfg) === 'two') {
        s.twoPoints++;
        const setup2 = { ...twoPointSetup(series, kickCfg, seed * 19), ...(ratings ? { ratings } : {}) };
        const cfg2 = resolveConfig(base, defenseLayer(callDefense(setup2, base, seed * 23)));
        const id2 = callOffense(setup2, base, seed * 29);
        const t = runPlay({ config: cfg2, setup: setup2, inputs: [{ tick: 0, input: { type: 'callPlay', playId: id2 } }, { tick: 1, input: { type: 'snap' } }], log: false });
        const r2 = applyTwoPoint(series, t.state, cfg2);
        if (r2.kick.good) s.twoPointsMade++;
        series = r2.series;
      } else {
        s.extraPoints++;
        const x = extraPoint(series, kickCfg, seed * 19);
        if (x.kick.good) s.extraPointsMade++;
        series = x.series;
      }
    }
    if (specialTeams && (out === 'touchdown' || out === 'safety')) series = kickoff(series, kickCfg, seed * 31).series;
  }
  s.points = series.score[0] + series.score[1];
  return s;
}

const per = (a: number, b: number): number => (b === 0 ? 0 : a / b);

export function rates(s: GameStats): GameRates {
  return {
    cmpPct: 100 * per(s.completions, s.attempts),
    ypa: per(s.passYds, s.attempts),
    ypc: per(s.passYds, s.completions),
    sackPct: 100 * per(s.sacks, s.dropbacks),
    intPct: 100 * per(s.interceptions, s.attempts),
    ypCarry: per(s.rushYds, s.carries),
    runLossPct: 100 * per(s.runLoss, s.carries),
    runShortPct: 100 * per(s.runShort, s.carries),
    runTenPlusPct: 100 * per(s.runTenPlus, s.carries),
    runTwentyPlusPct: 100 * per(s.runTwentyPlus, s.carries),
    passTwentyPlusPct: 100 * per(s.passTwentyPlus, s.completions),
    tdPerDrive: per(s.driveTds, s.drives),
    playsPerDrive: per(s.drivePlays, s.drives),
    passTdPct: 100 * per(s.passTds, s.attempts),
    pointsPerDrive: per(s.points, s.drives),
    puntPct: 100 * per(s.punts, s.drives),
    fgPct: 100 * per(s.fieldGoalsMade, s.fieldGoals),
    xpPct: 100 * per(s.extraPointsMade, s.extraPoints),
    puntNet: per(s.puntNetYds, s.punts),
  };
}

/** One line per rate, for the tuning report. */
export function report(label: string, s: GameStats): string {
  const r = rates(s);
  const f = (n: number): string => n.toFixed(1);
  return `${label}: ${s.plays} plays, ${s.dropbacks} dropbacks, ${s.carries} carries, ${s.drives} drives
  pass  cmp ${f(r.cmpPct)}%  ${f(r.ypa)} y/att  ${f(r.ypc)} y/cmp  sack ${f(r.sackPct)}%  int ${f(r.intPct)}%  td ${f(r.passTdPct)}%  20+ ${f(r.passTwentyPlusPct)}% of cmp
  run   ${f(r.ypCarry)} y/carry  loss ${f(r.runLossPct)}%  0-3 ${f(r.runShortPct)}%  10+ ${f(r.runTenPlusPct)}%  20+ ${f(r.runTwentyPlusPct)}%
  drive ${r.tdPerDrive.toFixed(2)} td/drive  ${r.pointsPerDrive.toFixed(2)} pts/drive  ${f(r.playsPerDrive)} plays/drive  punt ${f(r.puntPct)}% of drives
  kick  fg ${s.fieldGoalsMade}/${s.fieldGoals} (${f(r.fgPct)}%)  xp ${s.extraPointsMade}/${s.extraPoints}  2pt ${s.twoPointsMade}/${s.twoPoints}  punt net ${f(r.puntNet)}  4th-down tries ${s.fourthDownTries}`;
}

/** The same ratings for every player of a role, for every player id the default formation and packages use. */
export function ratingsByRole(roles: Partial<Record<string, Partial<Ratings>>>): Record<string, Partial<Ratings>> {
  const out: Record<string, Partial<Ratings>> = {};
  for (const pkg of DEFAULT_GAME_CONFIG.formation.defensePackages) {
    const s = createPlay(resolveConfig(DEFAULT_GAME_CONFIG, { formation: { defensePackageId: pkg.id } }), { seed: 1, down: 1, distance: 10, yardsToGoal: 75 });
    for (const d of s.disks) {
      const r = roles[d.role];
      if (r) out[d.id] = r;
    }
  }
  return out;
}

/** One AI-v-AI game with the clock. */
export interface MatchStats {
  score: [number, number];
  /** Scrimmage plays (kicks and tries not counted). */
  plays: number;
  overtime: boolean;
  winner: Team | null;
  timeoutsUsed: number;
  /** Possessions (drives) in the game. */
  drives: number;
  clock: GameClock;
}

/**
 * A full AI-v-AI game on the clock: the AI's play clock use and timeouts,
 * fourth-down calls and conversions with the time left, kicks, halftime and
 * overtime. Seeded: same seed, same game. `maxPlays` guards against a clock
 * that never runs out.
 */
export function simMatch({ seed, overrides = {}, ratings, maxPlays = 1000 }: { seed: number; overrides?: DeepPartial<GameConfig>; ratings?: Record<string, Partial<Ratings>>; maxPlays?: number }): MatchStats {
  const base = deepMerge(DEFAULT_GAME_CONFIG, overrides);
  const cfg = resolveConfig(base);
  let series = startSeries(cfg);
  let clock = startClock(series, cfg);
  let plays = 0;
  let timeoutsUsed = 0;
  let drives = 1;
  const step = (after: SeriesState, ev: ReturnType<typeof clockEventOfKick>) => {
    clock = afterPlay(series, after, clock, ev, cfg);
    if (after.drive.offense !== series.drive.offense) drives++;
    series = after;
  };
  for (let n = 1; n <= maxPlays && clock.phase !== 'final'; n++) {
    const s = (Math.imul(seed, 7919) + n) >>> 0;
    for (const team of [series.drive.offense === 0 ? 1 : 0, series.drive.offense] as Team[]) {
      if (aiWantsTimeout(series, clock, team, cfg)) {
        clock = callTimeout(clock, team, cfg);
        timeoutsUsed++;
      }
    }
    const before = series.drive.offense;
    ({ series, clock } = beforeSnap(series, clock, aiSnapSeconds(series, clock, cfg), cfg));
    if (series.drive.offense !== before) drives++;
    if (clock.phase === 'final') break;
    const ctx = callContext(clock, cfg);
    if (series.drive.down >= cfg.sport.series.downsPerSeries) {
      const call = fourthDownCall(series, cfg, ctx);
      if (call !== 'go') {
        const k = call === 'punt' ? punt(series, cfg, s * 17) : fieldGoal(series, cfg, s * 17);
        step(k.series, clockEventOfKick(k.kick, cfg));
        if (k.kick.good && call === 'fieldGoal') {
          const ko = kickoff(series, cfg, s * 31);
          step(ko.series, clockEventOfKick(ko.kick, cfg));
        }
        continue;
      }
    }
    const setup = { ...playSetupOf(series, s), ...(ratings ? { ratings } : {}) };
    const pc = resolveConfig(base, defenseLayer(callDefense(setup, base, s * 7)));
    const playId = callOffense(setup, base, s * 13);
    const { state } = runPlay({ config: pc, setup, inputs: [{ tick: 0, input: { type: 'callPlay', playId } }, { tick: 1, input: { type: 'snap' } }], log: false });
    plays++;
    const after = applyPlay(series, state, pc);
    step(after, clockEventOfPlay(series, after, state, pc));
    const out = series.last?.outcome;
    // (`step` moves the clock on: read its phase afresh.)
    const over = (): boolean => (clock as GameClock).phase === 'final';
    if (out === 'touchdown' && !over()) {
      if (conversionCall(series, cfg, callContext(clock, cfg)) === 'two') {
        const setup2 = { ...twoPointSetup(series, cfg, s * 19), ...(ratings ? { ratings } : {}) };
        const cfg2 = resolveConfig(base, defenseLayer(callDefense(setup2, base, s * 23)));
        const t = runPlay({ config: cfg2, setup: setup2, inputs: [{ tick: 0, input: { type: 'callPlay', playId: callOffense(setup2, base, s * 29) } }, { tick: 1, input: { type: 'snap' } }], log: false });
        const r2 = applyTwoPoint(series, t.state, cfg2);
        step(r2.series, clockEventOfKick(r2.kick, cfg));
      } else {
        const x = extraPoint(series, cfg, s * 19);
        step(x.series, clockEventOfKick(x.kick, cfg));
      }
    }
    if ((out === 'touchdown' || out === 'safety') && !over()) {
      const ko = kickoff(series, cfg, s * 31);
      step(ko.series, clockEventOfKick(ko.kick, cfg));
    }
  }
  return { score: series.score, plays, overtime: clock.overtime !== null, winner: clock.winner, timeoutsUsed, drives, clock };
}
