/**
 * A play as something to look at (the League section's play page): the config it lines up in, and one representative
 * snap of it run headless, as frames of every player's spot and the ball per tick. A program is compiled clean
 * (mastery 1), against the defense the engine's coordinator calls on a neutral first and ten; the snap is the first of
 * `PLAY_VIEW.seeds` that shows the idea (no sack, no throwaway), so the same play always shows the same snap. Pure.
 */
import {
  applyPresnapInputs,
  callDefense,
  createPlay,
  DEFAULT_GAME_CONFIG,
  deepMerge,
  defenseLayer,
  findPath,
  isReceiver,
  renderView,
  resolveConfig,
  runPlay,
  type CoverageType,
  type DefenseCall,
  type DeepPartial,
  type GameConfig,
  type PathDef,
  type PlaySetup,
  type PlayState,
  type ResolvedConfig,
} from '../../engine/src';
import { callInputs, carrierIdOf, compileProgram, motionsOf, type PlayProgram } from './adapt/program';
import { routeType } from './adapt/family';
import { familyLabel } from './insight/labels';
import { DEFAULT_LEAGUE_SIM_CONFIG } from './config';

export const PLAY_VIEW = {
  /** The neutral situation the play is shown in: first and ten, ball in the middle of the field. */
  situation: { down: 1, distance: 10, yardsToGoal: 65 },
  /** Snap seeds tried in order; the first whose result shows the play is kept. */
  seeds: [11, 23, 37, 41, 53, 67, 79, 97],
  /** Results that hide the idea (the ball never went where the play sends it). */
  hides: ['sack', 'throwaway', 'pocketExpired'],
};

/** One player at one tick (field yards; `y` downfield from the offense's own end line). */
export interface FramePlayer { id: string; side: 'offense' | 'defense'; role: string; x: number; y: number }
export interface Frame {
  t: number;
  players: FramePlayer[];
  ball: { x: number; y: number; status: 'held' | 'inFlight' | 'dead'; carrierId: string | null };
  /** Event types this tick (snap, handoff, throw, catch, tackle…). */
  events: string[];
}
export interface PlayFilm {
  playId: string;
  type: 'run' | 'pass';
  losY: number;
  firstDownY: number;
  spotX: number;
  tickMs: number;
  /** The field's width (yards), for drawing it. */
  widthYds: number;
  frames: Frame[];
  /** What happened: the engine's result outcome and yards. */
  outcome: string;
  yards: number;
  /** The defense it was run against (`<coverage>+<blitzers>`). */
  defense: string;
}

/** The league's game config with the commissioner's rules on top (what a league snap is played under). */
export const leagueBase = (rules: DeepPartial<GameConfig> = {}): GameConfig =>
  deepMerge(deepMerge(DEFAULT_GAME_CONFIG, DEFAULT_LEAGUE_SIM_CONFIG.game.engine as DeepPartial<GameConfig>), rules);

/** The config a play lines up in: a program compiled clean, or the engine's own play by id. */
export function playConfig(play: PlayProgram | string, base: GameConfig = leagueBase(), extra: DeepPartial<GameConfig>[] = []): { config: ResolvedConfig; playId: string } {
  if (typeof play === 'string') return { config: resolveConfig(base, ...extra), playId: play };
  return { config: resolveConfig(base, compileProgram(play, 1, 0), ...extra), playId: play.id };
}

const r2 = (v: number): number => Math.round(v * 100) / 100;

/** One tick as a frame (the film's unit; a logged snap's replay uses it too). */
export function frameOf(s: PlayState, config: ResolvedConfig): Frame {
  const v = renderView(s, config);
  return {
    t: v.timeMs,
    players: v.players.map((p) => ({ id: p.id, side: p.side, role: p.role, x: r2(p.pos.x), y: r2(p.pos.y) })),
    ball: { x: r2(v.ball.pos.x), y: r2(v.ball.pos.y), status: v.ball.status, carrierId: v.ball.carrierId },
    events: v.events.map((e) => e.type),
  };
}

/** The film at a fractional frame index (clamped), positions eased linearly between the two ticks around it. */
export function frameAt(film: PlayFilm, at: number): Frame {
  const last = film.frames.length - 1;
  const i = Math.max(0, Math.min(last, Math.floor(at))), a = film.frames[i]!, b = film.frames[Math.min(last, i + 1)]!;
  const k = Math.max(0, Math.min(1, at - i));
  if (k === 0 || a === b) return a;
  const mix = (p: number, q: number): number => p + (q - p) * k;
  const at2 = new Map(b.players.map((p) => [p.id, p]));
  return {
    t: mix(a.t, b.t),
    players: a.players.map((p) => { const q = at2.get(p.id) ?? p; return { ...p, x: mix(p.x, q.x), y: mix(p.y, q.y) }; }),
    ball: { ...a.ball, x: mix(a.ball.x, b.ball.x), y: mix(a.ball.y, b.ball.y) },
    events: a.events,
  };
}

/** The stretch of field a film needs (yards downfield): everyone's path plus `pad`, at least `minBehind` and `minPast` around the line. */
export function filmSpan(film: PlayFilm, pad = 3, minBehind = 10, minPast = 20): { minY: number; maxY: number } {
  let minY = film.losY - minBehind, maxY = Math.max(film.losY + minPast, film.firstDownY + pad);
  for (const f of film.frames) {
    for (const p of f.players) { minY = Math.min(minY, p.y - pad); maxY = Math.max(maxY, p.y + pad); }
    minY = Math.min(minY, f.ball.y - pad); maxY = Math.max(maxY, f.ball.y + pad);
  }
  return { minY: Math.floor(minY), maxY: Math.ceil(maxY) };
}

/** One snap, called and snapped with no other input, as frames (deterministic: same config and setup, same film). */
export function snapFilm(config: ResolvedConfig, setup: PlaySetup, playId: string, defense = '', carrierId?: string, motions?: ReturnType<typeof motionsOf>): { film: PlayFilm; state: PlayState } {
  const frames: Frame[] = [];
  const r = runPlay({ config, setup, inputs: callInputs(playId, carrierId, motions), inputsAt: (s) => { frames.push(frameOf(s, config)); return []; }, log: false });
  frames.push(frameOf(r.state, config));
  const v0 = renderView(r.state, config), res = r.state.result;
  return { state: r.state, film: { playId, type: v0.playType, losY: v0.losY, firstDownY: v0.firstDownY, spotX: v0.spotX, tickMs: config.sim.tickMs, widthYds: config.sport.field.widthYds, frames, outcome: res?.outcome ?? 'none', yards: r2(res?.yards ?? 0), defense } };
}

/**
 * One snap of the play as frames (deterministic: same play, base and call, same film). `call`: the defensive call to
 * run it against (a play log call key's parts, `callOfKey`); absent, the engine's coordinator calls it for each seed.
 */
export function playFilm(play: PlayProgram | string, base: GameConfig = leagueBase(), call?: { packageId: string; coverage: string; blitzers: number }): PlayFilm {
  let film: PlayFilm | null = null;
  for (const seed of PLAY_VIEW.seeds) {
    const setup: PlaySetup = { ...PLAY_VIEW.situation, seed };
    const dcall: DefenseCall = call ? { ...call, coverage: call.coverage as CoverageType } : callDefense(setup, base, seed * 7);
    const { config, playId } = playConfig(play, base, [defenseLayer(dcall) as DeepPartial<GameConfig>]);
    const shot = snapFilm(config, setup, playId, `${dcall.coverage}+${dcall.blitzers}`, typeof play === 'string' ? undefined : carrierIdOf(play), typeof play === 'string' ? undefined : motionsOf(play));
    film = shot.film;
    const res = shot.state.result;
    const reason = (res as { reason?: string } | null)?.reason ?? '';
    if (res && !PLAY_VIEW.hides.includes(res.outcome) && !PLAY_VIEW.hides.includes(reason)) return film;
  }
  return film!;
}

/** One man the legend names: his engine id (= his play log slot, `o1`…), his role, and his route's label (null: no route). */
export interface PlayRead { id: string; role: string; route: string | null }

/**
 * Who the play is about, in slot order: a pass's eligible receivers and their routes; a run's ball carrier. Read off
 * the formation the play lines up in, called as the film and the diagram call it. Pure.
 */
export function playReads(play: PlayProgram | string, base: GameConfig = leagueBase()): { type: 'run' | 'pass'; reads: PlayRead[] } {
  const { config, playId } = playConfig(play, base);
  const fresh = createPlay(config, { ...PLAY_VIEW.situation, seed: PLAY_VIEW.seeds[0]! });
  const carrierId = typeof play === 'string' ? undefined : carrierIdOf(play);
  const s = applyPresnapInputs(fresh, [{ type: 'callPlay', playId, ...(carrierId !== undefined ? { carrierId } : {}) }], config).state;
  const slot = (id: string): number => Number(id.replace(/\D+/g, '')) || 0;
  if (s.call.type === 'run') {
    const back = (carrierId !== undefined ? s.disks.find((d) => d.id === carrierId) : undefined) ?? s.disks.find((d) => d.side === 'offense' && d.role === 'RB');
    return { type: 'run', reads: back ? [{ id: back.id, role: back.role, route: null }] : [] };
  }
  // A library route has its own label; a program's routes are named by id, so they're worded by their shape.
  // `routeType` reads + as toward his own sideline; a route drawn in the designer (`mirror: false`) is kept + to the right.
  const named = (def: PathDef | null, x: number): string | null => {
    if (!def || def.label !== def.id) return def ? def.label : null;
    const waypoints = def.mirror === false && x < 0 ? def.waypoints.map((w) => ({ ...w, dx: -w.dx })) : def.waypoints;
    return familyLabel(`pass:${routeType({ waypoints, end: def.end })}`);
  };
  const reads = s.disks.filter(isReceiver).map((d) => ({ id: d.id, role: d.role as string, route: named(findPath(config.routes.entries, d.routeId), d.home.x - s.spotX) }));
  return { type: 'pass', reads: reads.sort((a, b) => slot(a.id) - slot(b.id)) };
}
