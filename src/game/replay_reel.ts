/**
 * Watch in 3D: a logged snap as the game screen's 3D field plays it back (J, 2026-12-06: "any logged play can be
 * watched again in 3D on the real field with real players"). The reel is every state `replayPlay` sees (src/league/
 * replay.ts: before each step, then the final one), so the 3D replay is that snap tick for tick: no inputs of its
 * own, no difficulty layer, nothing saved. Plus what the field needs to draw it: which team had the ball, the two
 * team ids, and each spot's body (the row's players, `figureBodiesOf`) and jersey when the host knows him. The
 * playback clock (`reelCursor`) is pure too: play, pause, restart and speed are only where it reads. Pure.
 */
import { renderView, type PlaySetup, type PlayState, type RenderView, type ResolvedConfig, type Team, type Vec } from '../../engine/src';
import { figureBodiesOf, type FigureBody } from '../franchise/bridge';
import type { Position } from '../franchise/positions';
import { COL, SLOTS, type Warehouse } from '../league/playlog';
import { replayPlay, snapOf } from '../league/replay';

export interface Replay3dConfig {
  /** The speeds offered, shares of real time (the first is the slowest). */
  speeds: readonly number[];
  /** The speed it opens at. */
  speed: number;
  /** How long the lined-up formation holds before the snap plays, ms of sim time. */
  leadInMs: number;
  /** How long the last frame holds after the whistle before it stops (the pile settles), ms of sim time. */
  holdEndMs: number;
  /** The lead-in holds this long at most for the real players to load, ms of real time (then the stand-ins play). */
  kitWaitMs: number;
}

export const DEFAULT_REPLAY_3D: Replay3dConfig = {
  speeds: [0.25, 0.5, 1],
  speed: 1,
  leadInMs: 700,
  holdEndMs: 1800,
  kitWaitMs: 8000,
};

/** What a host knows of a logged player (by his `dim_player` id): his position (his build) and his jersey. */
export interface ReelPerson { position?: Position; jersey?: number }

export interface ReplayReel {
  /** The row it replays. */
  row: number;
  /** The team with the ball: 0 the home team, 1 the away team (the row's `offense`). */
  offense: Team;
  /** The game's team ids (`dim_game`). */
  home: string;
  away: string;
  config: ResolvedConfig;
  setup: PlaySetup;
  /** Every state of the replay in order: `replayPlay`'s, before each step, then the final one. */
  states: PlayState[];
  /** Each state as the field reads it (`renderView`). */
  views: RenderView[];
  /** Where playback starts: the last state before the snap (the formation lined up; 0 if none). */
  start: number;
  /** The first state after the snap (the route lines are read just before it), or `states.length` if it never snapped. */
  snap: number;
  /** Spot → the body the figure is drawn with (exactly the engine's for the snap, with the player's position when known). */
  bodies: Record<string, FigureBody>;
  /** Spot → jersey, when the host knows the player. */
  numbers: Record<string, number>;
  /** Spot → the logged player's id. */
  players: Record<string, string>;
}

/**
 * Row `i` of `wh` as a reel. Throws as `replayPlay` does (a kick row, another engine version). `person` looks a
 * logged player up in the host (a franchise): his position and jersey; absent, neutral builds by the spot's body.
 */
export function replayReel(wh: Warehouse, i: number, person: (playerId: string) => ReelPerson | undefined = () => undefined): ReplayReel {
  const states: PlayState[] = [];
  let config: ResolvedConfig | null = null;
  replayPlay(wh, i, {
    each: (s, c) => {
      config ??= c;
      states.push(s);
    },
  });
  return reelOfStates(wh, i, states, config!, person);
}

/**
 * Row `i`'s reel drawn from `states` the host already holds (the game screen's recorded frames of a recent snap,
 * src/game/pause_menu.ts): the field plays exactly those states, nothing is run again. `config` is the snap's resolved
 * config (`snapOf(wh, i).config`). The players, bodies and jerseys come from the row, as `replayReel`'s do.
 */
export function reelOfStates(wh: Warehouse, i: number, states: readonly PlayState[], config: ResolvedConfig, person: (playerId: string) => ReelPerson | undefined = () => undefined): ReplayReel {
  const views: RenderView[] = states.map((s) => renderView(s, config));
  const r = wh.plays[i]!;
  const g = wh.games[r[COL.game]!]!;
  const units = [...wh.units[r[COL.unitO]!]!, ...wh.units[r[COL.unitD]!]!];
  const players: Record<string, string> = {}, numbers: Record<string, number> = {}, onField: Record<string, { position: Position }> = {};
  const bodies: NonNullable<PlaySetup['bodies']> = {};
  SLOTS.forEach((slot, k) => {
    const key = units[k] ?? -1;
    const p = key >= 0 ? wh.players[key] : undefined;
    if (!p) return;
    players[slot] = p.id;
    if (p.body) bodies[slot] = p.body;
    const who = person(p.id);
    if (who?.position) onField[slot] = { position: who.position };
    if (who?.jersey !== undefined) numbers[slot] = who.jersey;
  });
  const snapAt = states.findIndex((s) => s.phase !== 'presnap');
  const snap = snapAt < 0 ? states.length : snapAt;
  const { setup } = snapOf(wh, i);
  return {
    row: i, offense: r[COL.offense] === 0 ? 0 : 1, home: g.home, away: g.away,
    config, setup, states: [...states], views,
    start: Math.max(0, snap - 1), snap,
    bodies: figureBodiesOf({ bodies }, onField), numbers, players,
  };
}

/** Where playback stands: `at` is sim ms since the reel's start state (negative: the lead-in). */
export interface ReelClock { at: number; playing: boolean; speed: number }

export const reelClock = (cfg: Replay3dConfig = DEFAULT_REPLAY_3D): ReelClock => ({ at: -cfg.leadInMs, playing: true, speed: cfg.speed });

/** The sim ms from the start state to the last state. */
export function reelLengthMs(reel: Pick<ReplayReel, 'states' | 'start' | 'config'>): number {
  return Math.max(0, reel.states.length - 1 - reel.start) * reel.config.sim.tickMs;
}

/** The clock `dtS` of real time later: sim time runs at `speed` while playing, and stops after the hold at the end. */
export function reelStep(c: ReelClock, dtS: number, reel: Pick<ReplayReel, 'states' | 'start' | 'config'>, cfg: Replay3dConfig = DEFAULT_REPLAY_3D): ReelClock {
  if (!c.playing) return c;
  const end = reelLengthMs(reel) + cfg.holdEndMs;
  const at = Math.min(end, c.at + dtS * 1000 * c.speed);
  return { ...c, at, playing: at < end };
}

/** The two states to blend and how far between them (`FieldPlay.frame`'s prev, curr and alpha). */
export function reelAt(c: Pick<ReelClock, 'at'>, reel: Pick<ReplayReel, 'states' | 'start' | 'config'>): { prev: number; curr: number; alpha: number } {
  const last = reel.states.length - 1;
  const ticks = Math.max(0, c.at) / reel.config.sim.tickMs;
  const k = Math.floor(ticks);
  const curr = Math.min(last, reel.start + k + 1);
  const prev = Math.min(last, reel.start + k);
  return { prev, curr, alpha: curr === prev ? 1 : ticks - k };
}

/**
 * The next throw after view `curr`, within `aheadTicks` (the replay knows what is coming: the passer winds up for it,
 * `MotionPickConfig.throwReadyS`): when it leaves his hand (the time of the view that carries the throw) and where it
 * is going. Null when none is that near.
 */
export function throwAhead(reel: Pick<ReplayReel, 'views'>, curr: number, aheadTicks: number): { atMs: number; target: Vec } | null {
  for (let k = Math.max(0, curr + 1); k < reel.views.length && k <= curr + aheadTicks; k++) {
    const v = reel.views[k]!;
    for (const e of v.events) if (e.type === 'throw') return { atMs: v.timeMs, target: { x: e.target.x, y: e.target.y } };
  }
  return null;
}

/** Restart: the lead-in again, still at the chosen speed, playing. */
export const reelRestart = (c: ReelClock, cfg: Replay3dConfig = DEFAULT_REPLAY_3D): ReelClock => ({ ...c, at: -cfg.leadInMs, playing: true });

/** Play or pause; play from the end starts it again. */
export function reelToggle(c: ReelClock, reel: Pick<ReplayReel, 'states' | 'start' | 'config'>, cfg: Replay3dConfig = DEFAULT_REPLAY_3D): ReelClock {
  if (c.playing) return { ...c, playing: false };
  return c.at >= reelLengthMs(reel) + cfg.holdEndMs ? reelRestart(c, cfg) : { ...c, playing: true };
}
