/**
 * Oklahoma Run (J, 2026-12-21; docs/decisions/oklahoma_run.md): the Oklahoma drill on the real engine. Each rep is a
 * real engine play on the game screen: a direct snap to a lone back, one man over the ball and the engine's drill rows
 * (`engine/src/config/drill.ts`: tacklers waiting in rows who wake as he nears). You carry it with the game's own stick
 * and moves; the engine's tackle and move odds decide every contact. Tackled: he gets up and the next rep snaps from
 * where he went down, for ever. A touchdown pays a bonus and the next rep starts back at `wrapYardsToGoal`.
 *
 * Points ride on the engine's events: yards, every tackler a move beats (by move), every broken tackle, a combo for
 * beats in a row, and the touchdown. Pure and seeded: rep n of a session is the same snap.
 */
import {
  createPlay,
  applyPresnapInputs,
  DEFAULT_GAME_CONFIG,
  EXTRA_RUN_PLAYS,
  resolveConfig,
  type DeepPartial,
  type DrillConfig,
  type GameConfig,
  type LayeredConfig,
  type MoveKind,
  type PlaySetup,
  type PlayState,
  type SimEvent,
} from '../../engine/src';
import { personnelFor, type LineupPlayer } from '../franchise';
import { averageLineup } from './rep';
import { YOU_PLAY, type NextPlay } from './session';

export interface OklahomaConfig {
  /** The play's id in the book this mode adds (a direct snap to the back: `run.directPower`). */
  playId: string;
  runId: string;
  /** The first rep's spot, and where a rep starts after a touchdown (yards to the goal line). */
  startYardsToGoal: number;
  wrapYardsToGoal: number;
  /** A rep's seed: `seed` + the session's seed × `seedStride` + n. */
  seed: number;
  /** The engine's drill rows on top of its defaults (`enabled` is set on). */
  drill: DeepPartial<DrillConfig>;
  /** The formation: the QB split wide out of the way, the back alone behind the ball, one man over it. */
  formation: { qbSpot: { x: number; y: number }; backSpot: { x: number; y: number } };
  /** A rep has no stall whistle and runs this long at most, ms. */
  maxRepMs: number;
  /** After the whistle, the next rep snaps after this long (he gets up), and the snap this long after the line-up, ms. */
  getUpMs: number;
  snapDelayMs: number;
  scoring: {
    perYard: number;
    /** A tackler beaten by a move, by move. */
    beat: Record<MoveKind, number>;
    /** A tackle he ran through (the engine's `brokenTackle`). */
    broken: number;
    /** Beats and broken tackles within this long of the last chain them: ×2, ×3 … to `comboMax`. */
    comboWindowMs: number;
    comboMax: number;
    touchdown: number;
  };
  words: { title: string; tile: string; rep: (n: number) => string; pts: string; best: string };
}

export const OKLAHOMA: OklahomaConfig = {
  playId: 'oklahoma',
  runId: 'directPower',
  startYardsToGoal: 90,
  wrapYardsToGoal: 90,
  seed: 0x0c1a,
  drill: {},
  formation: { qbSpot: { x: -18, y: 1 }, backSpot: { x: 0, y: 5 } },
  maxRepMs: 5 * 60 * 1000,
  getUpMs: 1800,
  snapDelayMs: 700,
  scoring: {
    perYard: 1,
    beat: { juke: 100, spin: 150, stiffArm: 125, truck: 175, hurdle: 200, burst: 0, protect: 0, slide: 0 },
    broken: 60,
    comboWindowMs: 3000,
    comboMax: 8,
    touchdown: 500,
  },
  words: {
    title: 'Oklahoma Run',
    tile: 'Endless reps · make them miss',
    rep: (n) => `Rep ${n}`,
    pts: 'pts',
    best: 'Best rep',
  },
};

/** The engine layers that make a rep: the book's Oklahoma play, the drill rows, the formation, no stall whistle. */
export function oklahomaLayer(base: GameConfig = DEFAULT_GAME_CONFIG, c: OklahomaConfig = OKLAHOMA): DeepPartial<LayeredConfig> {
  const runs = base.run.plays.some((p) => p.id === c.runId) ? base.run.plays : [...base.run.plays, ...EXTRA_RUN_PLAYS.filter((p) => p.id === c.runId)];
  return {
    run: { plays: runs },
    plays: { entries: [...base.plays.entries.filter((p) => p.id !== c.playId), { id: c.playId, label: c.words.title, type: 'run', runId: c.runId, side: 'strong' }] },
    formation: { offenseCount: 2, defenseCount: 1, lineCount: 0, defensePackageId: null, receiverRoles: ['RB'], qbSpot: c.formation.qbSpot, backSpots: [c.formation.backSpot] },
    drill: { ...c.drill, enabled: true },
    yac: { maxMs: c.maxRepMs, stallMs: 0 },
    sim: { maxPlayDurationMs: c.maxRepMs },
  };
}

export interface OklahomaSession {
  seed: number;
  rep: number;
  /** Where the next rep snaps (yards to the goal line). */
  yardsToGoal: number;
  total: number;
  yards: number;
  touchdowns: number;
  beaten: number;
  broken: number;
  bestRep: number;
  bestCombo: number;
  /** This rep so far. */
  now: { points: number; combo: number; lastAt: number | null; beaten: number };
}

export function startOklahoma(seed: number, c: OklahomaConfig = OKLAHOMA): OklahomaSession {
  return { seed: seed >>> 0, rep: 1, yardsToGoal: c.startYardsToGoal, total: 0, yards: 0, touchdowns: 0, beaten: 0, broken: 0, bestRep: 0, bestCombo: 0, now: { points: 0, combo: 0, lastAt: null, beaten: 0 } };
}

/** This rep's setup: the spot, and its own seed. */
export function oklahomaSetup(s: OklahomaSession, c: OklahomaConfig = OKLAHOMA): PlaySetup {
  return { down: 1, distance: 10, yardsToGoal: s.yardsToGoal, seed: (c.seed + Math.imul(s.seed, 7919) + s.rep) >>> 0 };
}

/** The next rep as the game screen plays it (you carry it): its config, setup and the average men at the formation's spots. */
export function oklahomaSnap(base: GameConfig, s: OklahomaSession, extra: readonly DeepPartial<LayeredConfig>[] = [], c: OklahomaConfig = OKLAHOMA): NextPlay {
  const layers = [oklahomaLayer(base, c), YOU_PLAY, ...extra];
  const config = resolveConfig(base, ...layers);
  const setup = oklahomaSetup(s, c);
  const fresh: PlayState = applyPresnapInputs(createPlay(config, setup), [{ type: 'callPlay', playId: c.playId }], config).state;
  const onField: Record<string, LineupPlayer> = personnelFor(fresh, averageLineup(), averageLineup());
  return { offense: 0, setup, config, onField, layers: layers.filter((l) => Object.keys(l).length > 0) };
}

export type OklahomaPop = { kind: 'beat'; move: MoveKind; points: number; combo: number } | { kind: 'broken'; points: number; combo: number } | { kind: 'touchdown'; points: number };

/** Score one step's events (`state.events`): returns the session and what to pop on screen. */
export function scoreEvents(s: OklahomaSession, events: readonly SimEvent[], c: OklahomaConfig = OKLAHOMA): { session: OklahomaSession; pops: OklahomaPop[] } {
  const S = c.scoring;
  let now = s.now, total = s.total, beaten = s.beaten, broken = s.broken, bestCombo = s.bestCombo, touchdowns = s.touchdowns;
  const pops: OklahomaPop[] = [];
  const chain = (at: number, base: number): { points: number; combo: number } => {
    const combo = now.lastAt !== null && at - now.lastAt <= S.comboWindowMs ? now.combo + 1 : 1;
    const points = base * Math.min(combo, S.comboMax);
    now = { ...now, combo, lastAt: at, points: now.points + points };
    total += points;
    bestCombo = Math.max(bestCombo, combo);
    return { points, combo };
  };
  for (const e of events) {
    if (e.type === 'move' && e.outcome === 'beat' && S.beat[e.move] > 0) {
      beaten++;
      now = { ...now, beaten: now.beaten + 1 };
      pops.push({ kind: 'beat', move: e.move, ...chain(e.timeMs, S.beat[e.move]) });
    } else if (e.type === 'brokenTackle') {
      broken++;
      pops.push({ kind: 'broken', ...chain(e.timeMs, S.broken) });
    } else if (e.type === 'touchdown') {
      touchdowns++;
      total += S.touchdown;
      now = { ...now, points: now.points + S.touchdown };
      pops.push({ kind: 'touchdown', points: S.touchdown });
    }
  }
  return { session: { ...s, now, total, beaten, broken, bestCombo, touchdowns }, pops };
}

/**
 * A rep's whistle: its yards are scored, the next rep snaps where he went down (a touchdown, or a spot inside the
 * opponent's 1: back at `wrapYardsToGoal`), and the rep's points count toward the best.
 */
export function endRep(s: OklahomaSession, gained: number, touchdown: boolean, c: OklahomaConfig = OKLAHOMA): OklahomaSession {
  const yards = Math.max(0, gained);
  const yardPts = Math.round(yards * c.scoring.perYard);
  const repPts = s.now.points + yardPts;
  const left = s.yardsToGoal - gained;
  const yardsToGoal = touchdown || left < 1 ? c.wrapYardsToGoal : Math.min(99, Math.round(left));
  return {
    ...s,
    rep: s.rep + 1,
    yardsToGoal,
    total: s.total + yardPts,
    yards: s.yards + yards,
    bestRep: Math.max(s.bestRep, repPts),
    now: { points: 0, combo: 0, lastAt: null, beaten: 0 },
  };
}

/** The rep's points so far (beats, broken tackles, a touchdown) plus its yards. */
export const repPoints = (s: OklahomaSession, gained: number, c: OklahomaConfig = OKLAHOMA): number => s.now.points + Math.round(Math.max(0, gained) * c.scoring.perYard);
