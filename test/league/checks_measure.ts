/**
 * The check at the line and the end of a half, measured (docs/decisions/league_checks.md; `LONG=1 npx vitest run
 * test/league/checks.test.ts`): full league games with each switch on and off, in the small test league one season in.
 */
import { DEFAULT_GAME_CONFIG, deepMerge, runPlay, type DeepPartial, type GameConfig } from '../../engine/src';
import { DEFAULT_LEAGUE_SIM_CONFIG, startJob, type GameContext, type GameJob, type GameResult, type GameRun, type GameSimConfig } from '../../src/league';
import type { PreparedSnap } from '../../src/league/match';
import { COL, isKickRow, PLAY_KINDS } from '../../src/league/playlog';
import { DEFAULT_INGAME_CONFIG } from '../../src/league/adapt/ingame';
import { DEFAULT_LATE_CONFIG } from '../../src/league/adapt/late';
import { CHECK_DECISION, DEFAULT_LINE_CHECK_CONFIG, type LineCheckConfig } from '../../src/league/adapt/line';
import { played } from './ingame_measure';

/**
 * A league game's config with the two switches as given, at a quarter length. `reads`: the in-game reads (./adapt/ingame.ts),
 * stated here whatever the shipped default is (on since 2026-12-27): off unless asked, so a test of the check or the clock
 * alone is of that alone; the measurement asks for them on, as shipped. The weather and stamina (`conditions`, on by
 * default since the second switch-on, 2026-12-27) are stated off for the same reason: these games are the ones the tests'
 * clock arithmetic was written against (no sky on a kick).
 */
export const checksGame = (check: boolean, late: boolean, quarterSeconds = 900, more: Partial<LineCheckConfig> = {}, engine: DeepPartial<GameConfig> = {}, reads = false): GameSimConfig => ({
  ...DEFAULT_LEAGUE_SIM_CONFIG.game,
  ingame: { ...DEFAULT_INGAME_CONFIG, enabled: reads },
  lineCheck: { ...DEFAULT_LINE_CHECK_CONFIG, enabled: check, ...more },
  late: { ...DEFAULT_LATE_CONFIG, enabled: late },
  // So are the conditions and kicks run back: these games are about the line and the clock.
  conditions: { enabled: false }, kicking: { enabled: false },
  engine: deepMerge(deepMerge(DEFAULT_LEAGUE_SIM_CONFIG.game.engine as GameConfig, { clock: { quarterSeconds } } as DeepPartial<GameConfig>), engine) as DeepPartial<GameConfig>,
});

export interface ChecksReport {
  games: number; points: number; snaps: number;
  /** Scrimmage snaps the offense's staff read a look on, and those it checked on. */
  looked: number; checked: number;
  /** EPA a snap on checked snaps, and on every other scrimmage snap. */
  epaChecked: number; epaRest: number;
  /**
   * The like for like: at a loaded box (8 or more in it) and at any other look, the snaps it stayed with its call and
   * the snaps it checked, `[snaps, EPA a snap]` each (the tape's `check@<look>` film).
   */
  loaded: { stay: [number, number]; check: [number, number] }; plain: { stay: [number, number]; check: [number, number] };
  /** Points a game scored in the last two minutes of the two halves. */
  lateBefore: number; lateAfter: number;
  /** Field goals tried before fourth down, punts by a team behind in the last minute, run share with a lead late and when behind late. */
  earlyKicks: number; latePunts: number; milkRuns: number; chaseRuns: number;
  winners: (string | null)[]; scores: string[];
  msPerGame: number;
}

/** A finished game's rows read for the clock: who scored when, what was called late. */
function clockOf(r: GameResult, quarterSeconds: number, out: { late1: number; late2: number; earlyKicks: number; latePunts: number; milk: [number, number]; chase: [number, number] }): void {
  const wh = r.log!;
  let prev: [number, number] = [0, 0], prevLate: 0 | 1 | 2 = 0;
  const lateOf = (row: number[]): 0 | 1 | 2 => (row[COL.clock]! / 10 <= 120 ? (row[COL.quarter] === 2 ? 1 : row[COL.quarter] === 4 ? 2 : 0) : 0);
  const credit = (now: [number, number]): void => {
    const got = now[0] - prev[0] + now[1] - prev[1];
    if (prevLate === 1) out.late1 += got; else if (prevLate === 2) out.late2 += got;
    prev = now;
  };
  for (const row of wh.plays) {
    const off = row[COL.offense]!, score: [number, number] = off === 0 ? [row[COL.scoreOff]!, row[COL.scoreDef]!] : [row[COL.scoreDef]!, row[COL.scoreOff]!];
    // Points on the board at this row were scored by the rows before it.
    credit(score);
    prevLate = lateOf(row);
    const kind = PLAY_KINDS[row[COL.kind]!], lead = row[COL.scoreOff]! - row[COL.scoreDef]!, left = row[COL.clock]! / 10 + (4 - row[COL.quarter]!) * quarterSeconds;
    if (kind === 'fieldGoal' && row[COL.down]! < 4) out.earlyKicks++;
    if (kind === 'punt' && row[COL.quarter] === 4 && lead < 0 && left <= 60) out.latePunts++;
    if (!isKickRow(row) && kind === 'scrimmage' && row[COL.quarter] === 4) {
      const prog = wh.programs[row[COL.program]!]!, run = prog.kind === 'program' ? prog.program.kind === 'run' : DEFAULT_GAME_CONFIG.plays.entries.find((e) => e.id === prog.id)?.type === 'run';
      if (lead > 0 && left <= 240) { out.milk[0]++; if (run) out.milk[1]++; }
      if (lead <= 0 && row[COL.clock]! / 10 <= 120) { out.chase[0]++; if (run) out.chase[1]++; }
    }
  }
  credit(wh.games[0]!.final ?? prev);
}

/**
 * Per-game averages over `jobs` under `game`, with what the checks and the clock did, from each game's own log.
 * `play`: the job's game played to the end with its log (a caller that already has it hands it over).
 */
export function checksReport(ctx: Omit<GameContext, 'game'>, jobs: readonly GameJob[], game: GameSimConfig, quarterSeconds = 900, play = (j: GameJob): { run: GameRun; result: GameResult } => { const run = startJob({ ...ctx, game, log: true }, j); return { run, result: played(run).result }; }): ChecksReport {
  const c = { late1: 0, late2: 0, earlyKicks: 0, latePunts: 0, milk: [0, 0] as [number, number], chase: [0, 0] as [number, number] };
  let points = 0, snaps = 0, looked = 0, checked = 0, eC = 0, eR = 0, nR = 0;
  const by = { loaded: { stay: [0, 0], check: [0, 0] }, plain: { stay: [0, 0], check: [0, 0] } };
  const winners: (string | null)[] = [], scores: string[] = [], t0 = Date.now();
  for (const j of jobs) {
    const { run, result: r } = play(j);
    points += r.score[0] + r.score[1]; winners.push(r.winner); scores.push(r.score.join('-'));
    for (const t of run.view().checks ?? []) { looked += t[0]; checked += t[1]; }
    const at = new Set((r.log!.games[0]!.checks ?? []).map((x) => x[0]));
    for (const row of r.log!.plays) {
      if (isKickRow(row) || PLAY_KINDS[row[COL.kind]!] !== 'scrimmage') continue;
      snaps++;
      if (at.has(row[COL.n]!)) eC += row[COL.epa]! / 100; else { eR += row[COL.epa]! / 100; nR++; }
    }
    clockOf(r, quarterSeconds, c);
    for (const [k, l] of Object.entries(r.tape.decisions ?? {})) {
      if (!k.startsWith(`${CHECK_DECISION}@`)) continue;
      const look = k.slice(CHECK_DECISION.length + 1, k.indexOf('|')), into = by[Number(look.split('-')[0]) >= 8 ? 'loaded' : 'plain'][k.endsWith('|check') ? 'check' : 'stay'];
      into[0]! += l[0]; into[1]! += l[5] / 100;
    }
  }
  const per = (x: number[]): [number, number] => [x[0]!, +(x[0] ? x[1]! / x[0]! : 0).toFixed(3)];
  const n = jobs.length, f = (x: number, d = 2): number => +x.toFixed(d);
  return {
    games: n, points: f(points / n), snaps: f(snaps / n), looked, checked, epaChecked: f(checked ? eC / checked : 0, 3), epaRest: f(nR ? eR / nR : 0, 3),
    loaded: { stay: per(by.loaded.stay), check: per(by.loaded.check) }, plain: { stay: per(by.plain.stay), check: per(by.plain.check) },
    lateBefore: f(c.late1 / n), lateAfter: f(c.late2 / n), earlyKicks: c.earlyKicks, latePunts: c.latePunts,
    milkRuns: f(c.milk[0] ? c.milk[1] / c.milk[0] : 0), chaseRuns: f(c.chase[0] ? c.chase[1] / c.chase[0] : 0),
    winners, scores, msPerGame: Math.round((Date.now() - t0) / n),
  };
}

/**
 * Like for like: every checked snap of `jobs` played both ways, as it was checked and as it was first called, with the
 * same seed, men and defense (the call first made is the snap a team an override speaks for lines up: no check is made
 * for it). Yards a snap, the share that lost the ball, and the share that scored, each way. Only with the check on and
 * the end of a half off (an override's team keeps its own clock too).
 */
export function pairedChecks(ctx: Omit<GameContext, 'game'>, jobs: readonly GameJob[], game: GameSimConfig): { snaps: number; yardsChecked: number; yardsCalled: number; lostChecked: number; lostCalled: number; tdChecked: number; tdCalled: number } {
  const t = { n: 0, y: [0, 0], lost: [0, 0], td: [0, 0] };
  const run1 = (s: PreparedSnap, i: number): void => {
    const r = runPlay({ config: s.config, setup: s.setup, inputs: [...s.inputs], log: false }).state.result;
    t.y[i]! += r?.yards ?? 0;
    if (/intercept|fumble/i.test(r?.outcome ?? '')) t.lost[i]!++;
    if (r?.outcome === 'touchdown') t.td[i]!++;
  };
  for (const j of jobs) {
    const run = startJob({ ...ctx, game }, j);
    for (;;) {
      const p = run.peek();
      if (!p) break;
      if (p.kind === 'snap') {
        const first = run.peek({ team: p.snap.offense });
        if (first?.kind === 'snap' && first.snap.playId !== p.snap.playId) { t.n++; run1(p.snap, 0); run1(first.snap, 1); }
      }
      if (run.step().done) break;
    }
  }
  const f = (x: number): number => +(t.n ? x / t.n : 0).toFixed(3);
  return { snaps: t.n, yardsChecked: f(t.y[0]!), yardsCalled: f(t.y[1]!), lostChecked: f(t.lost[0]!), lostCalled: f(t.lost[1]!), tdChecked: f(t.td[0]!), tdCalled: f(t.td[1]!) };
}
