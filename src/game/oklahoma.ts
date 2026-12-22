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
  type RenderView,
  type SimEvent,
} from '../../engine/src';
import type { CameraConfig } from './config';
import type { FieldDims } from './field_spec';
import { personnelFor, type LineupPlayer } from '../franchise';
import { averageLineup } from './rep';
import { YOU_PLAY, type NextPlay } from './session';

export interface OklahomaConfig {
  /** The play's id in the book this mode adds (a direct snap to the back: `run.directPower`). */
  playId: string;
  runId: string;
  /**
   * The endless field: the engine plays on a field this long with no end zones, so no rep ever reaches a goal line
   * (`field`); the screen draws a shorter one with no goal posts (`drawn`) and shows each rep on it with the line of
   * scrimmage at `drawnLosYds`, moved by whole `shiftStepYds` (the yard lines repeat every 5) so the turf never jumps.
   */
  field: { lengthYds: number; endZoneYds: number };
  drawn: FieldDims;
  drawnLosYds: number;
  shiftStepYds: number;
  /** A carrier this close to the drawn field's far end moves the drawing on (`carryShift`), yards. */
  carryRoomYds: number;
  /** The first rep's spot, and where a rep starts after a touchdown (yards to the goal line; with `field` none comes). */
  startYardsToGoal: number;
  wrapYardsToGoal: number;
  /** The camera on top of the game's: close behind the back, the man he has to beat in the frame. */
  camera: DeepPartial<CameraConfig>;
  /** The camera frames only the players this close to the ball (yards). */
  cameraKeepYds: number;
  /** On a landscape screen the tight strip is at least this wide (metres across; the portrait one is `camera.rig.frame.tight`). */
  landscapeTightM: number;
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
  words: { title: string; tile: string; rep: (n: number) => string; pts: string; best: string; held: string };
}

export const OKLAHOMA: OklahomaConfig = {
  playId: 'oklahoma',
  runId: 'directPower',
  field: { lengthYds: 100000, endZoneYds: 0 },
  drawn: { lengthYds: 300, widthYds: 53.33, endZoneYds: 0 },
  drawnLosYds: 40,
  shiftStepYds: 10,
  carryRoomYds: 180,
  startYardsToGoal: 99960,
  wrapYardsToGoal: 99960,
  camera: {
    broadcast: { landscape: { elevDeg: 18, distM: 34, losAt: 0.55, acrossYds: 30 }, portrait: { elevDeg: 38, distM: 18, losAt: 0.58, acrossYds: 12 } },
    carry: { zoom: 1, leadS: 0.3, maxLeadYds: 2, threats: 0, threatYds: 0, behindYds: 1, sideYds: 2.5, aheadYds: 6, pursuitYds: 0 },
    // Straight behind him wherever he is across the field (the game's rig trails 60% of the way: from this close he'd leave the frame near a sideline).
    rig: { behind: { follow_x: 1 }, frame: { tight: 7 } },
    // Look less far past him, so he sits nearer the middle of the screen, clear of the controls.
    aheadM: { carrier: 3, formation: 3 },
  },
  cameraKeepYds: 5,
  landscapeTightM: 18,
  seed: 0x0c1a,
  // J (2026-12-21): a tackler gives up once the ball is a yard past him (back to waiting, lined up again ahead), so a
  // rep is about the men in front of you, not out-running a chain of chasers.
  // J (2026-12-22, "still chasing after getting beat"): beaten, he is done at once, the man over the ball too; and he stands
  // where he was beaten until he is out of the picture, not gone from it.
  drill: { dropBehindYds: 1, beatenGiveUp: true, wholeDefense: true, recycleBehindYds: 20 },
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
    best: 'Best',
    held: 'He didn\'t bite',
  },
};

/** The base config on the endless field (`field`): the one thing a layer can't change is the sport. */
export function oklahomaBase(base: GameConfig, c: OklahomaConfig = OKLAHOMA): GameConfig {
  return { ...base, sport: { ...base.sport, field: { ...base.sport.field, lengthYds: c.field.lengthYds, endZoneYds: c.field.endZoneYds } } };
}

/** How far up the field (yards) a rep with its line at `losY` is drawn: the drawn line lands in [drawnLosYds, drawnLosYds + step). */
export function drawShift(losY: number, c: OklahomaConfig = OKLAHOMA): number {
  return Math.max(0, Math.floor((losY - c.drawnLosYds) / c.shiftStepYds) * c.shiftStepYds);
}

/**
 * The shift for a rep in progress: its line's (`drawShift`), moved on by whole `shiftStepYds` while the carrier is
 * within `carryRoomYds` of the drawn field's far end, so a long run never leaves the turf. Grows only.
 */
export function carryShift(shift: number, carrierY: number | null, c: OklahomaConfig = OKLAHOMA): number {
  if (carrierY === null) return shift;
  const over = carrierY - shift - (c.drawn.lengthYds - c.carryRoomYds);
  return over > 0 ? shift + Math.ceil(over / c.shiftStepYds) * c.shiftStepYds : shift;
}

/** The rig's shot asked for `dz` metres further along the field, and its answer brought back: the camera runs on ground that never moves under it. */
export function onBy<T extends { focus: { x: number; z: number }; keep: { x: number; y?: number; z: number }[] }>(shot: T, dz: number): T {
  return { ...shot, focus: { ...shot.focus, z: shot.focus.z + dz }, keep: shot.keep.map((p) => ({ ...p, z: p.z + dz })) };
}
export function backBy<T extends { pos: { z: number }; look: { z: number } }>(shot: T, dz: number): T {
  return { ...shot, pos: { ...shot.pos, z: shot.pos.z - dz }, look: { ...shot.look, z: shot.look.z - dz } };
}

/**
 * A rep's view as the screen draws it: every position `shift` yards back down the field (onto the drawn field; the
 * line's `drawShift` when not given), the QB left out (the engine needs one; he stands aside and does nothing; before
 * the snap the ball he holds is drawn with the back), and no line to gain.
 */
export function drawnView(v: RenderView, shift: number = drawShift(v.losY), c: OklahomaConfig = OKLAHOMA): RenderView {
  const y = (p: { x: number; y: number }) => ({ x: p.x, y: p.y - shift });
  const qb = v.players.find((p) => p.side === 'offense' && p.role === 'QB');
  const back = v.players.find((p) => p.side === 'offense' && p.role === 'RB');
  // Before the snap the engine's QB holds the ball; it's drawn in the back's hands, where it goes at the snap.
  const ball = qb && back && v.ball.carrierId === qb.id ? { ...v.ball, carrierId: back.id, pos: y(back.pos) } : { ...v.ball, pos: y(v.ball.pos) };
  return {
    ...v,
    // No line of scrimmage across the screen: it means nothing in this drill, so it's drawn off the field (behind the
    // drawn turf). The camera frames the back, not the line.
    losY: -c.drawn.lengthYds,
    firstDownY: c.drawn.lengthYds + c.drawn.endZoneYds,
    players: v.players.filter((p) => p !== qb).map((p) => ({ ...p, pos: y(p.pos) })),
    ball,
  };
}

/** What the camera frames: the ball's man and everyone within `cameraKeepYds` of the ball (not the rows far ahead). */
export function cameraView(v: RenderView, c: OklahomaConfig = OKLAHOMA): RenderView {
  const b = v.ball.pos, r = c.cameraKeepYds;
  return { ...v, players: v.players.filter((p) => p.id === v.ball.carrierId || Math.hypot(p.pos.x - b.x, p.pos.y - b.y) <= r) };
}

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
  const config = resolveConfig(oklahomaBase(base, c), ...layers);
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
  const yardsToGoal = touchdown || left < 1 ? c.wrapYardsToGoal : Math.min(c.field.lengthYds - 1, Math.round(left));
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
