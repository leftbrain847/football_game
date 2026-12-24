/**
 * A punt return played in a game (lane KI): which punts are played, the snap the screen runs, and the game after it. The
 * punt is the engine's own (same seed, same punts returned); only what happens after the catch is played
 * (engine/src/sim/next/ki_return.ts). In the log it is two rows: the punt, stopped where it was fielded, and the return,
 * a snap like any other, so both play again. Pure.
 */
import {
  afterPlay, applyReturn, clockEventOfKick, fieldPunt, newDrive, punt, resolveConfig, returnSetup, tryOptions,
  type DeepPartial, type GameConfig, type KickResult, type LayeredConfig, type PlayState, type ReturnSpec, type SimEvent, type StruckPunt,
} from '../../../engine/src';
import { kickersOf } from '../../franchise';
import type { FlowConfig } from '../config';
import type { LiveLog } from '../live_log';
import { describePlay, nextPlay, playSeed, possession, type GameState, type Lineups, type NextPlay, type PlayRecord } from '../session';

type Layers = readonly DeepPartial<LayeredConfig>[];

/** A punt in the air whose return will be played. */
export interface PuntToReturn {
  /** The game the punt was kicked from; nothing in it has moved yet. */
  from: GameState;
  seed: number;
  kick: KickResult;
  /** The catch, in the returning team's frame. */
  spec: ReturnSpec;
  /** Where it comes down, in the punting team's frame (for drawing it). */
  struck: StruckPunt;
  /** What it was punted under (your press, the features in force). */
  layers: Layers;
}

/** The id its snap goes by in the game's log. */
export const RETURN_PLAY_ID = 'puntReturn';

/** The punt the team with the ball kicks now, when it is one that is returned; null: blocked, dead or fair caught (`kickDown` it). */
export function puntToReturn(g: GameState, base: GameConfig, lineups: Lineups = null, layers: Layers = []): PuntToReturn | null {
  const cfg = resolveConfig(base, ...layers);
  if (!cfg.next.ki.enabled) return null;
  const offense = g.series.drive.offense, seed = Math.imul(playSeed(g), 17) >>> 0;
  const punter = lineups ? kickersOf(lineups[offense]).punter : {};
  const f = fieldPunt(g.series, cfg, seed, punter);
  if (f.outcome !== 'return') return null;
  // The two teams look opposite ways: his left sideline is their right.
  const width = cfg.sport.field.widthYds, struck = punt(g.series, cfg, seed, punter).struck;
  const landX = struck ? Math.max(1, Math.min(width - 1, struck.landX)) : width - f.spec.catchX;
  return {
    from: g, seed, kick: { ...f.kick, returnYds: 0, returnTd: false, points: 0, scoredBy: null }, spec: { ...f.spec, catchX: width - landX },
    struck: struck ?? { grossYds: f.kick.distanceYds, landX, outOfBounds: false, returnShare: 1 }, layers,
  };
}

/** The game as the returner fields it: his ball, there, first down. */
function atCatch(p: PuntToReturn, base: GameConfig): GameState {
  const s = p.from.series, cfg = resolveConfig(base, ...p.layers);
  return { ...p.from, series: { ...s, plays: s.plays + 1, drive: newDrive(s.drive.offense === 0 ? 1 : 0, p.spec.catchYardsToGoal, cfg, p.spec.catchX) } };
}

/** The return as a snap: already live, the returner with the ball. Yours to run unless `watch`. */
export function returnPlay(p: PuntToReturn, base: GameConfig, lineups: Lineups = null, extra: Layers = [], watch = false): NextPlay {
  const r = returnSetup(p.spec, resolveConfig(base, ...p.layers));
  if (!r) throw new Error('returnPlay needs next.ki on');
  // The press was the punt's; the return has none of it.
  return nextPlay(atCatch(p, base), base, null, lineups, [...p.layers, ...extra, r.layer, { next: { ki: { press: null } } }], watch);
}

/** The return is over: the game after it, both rows logged, and its words. */
export function finishReturn(p: PuntToReturn, np: NextPlay, play: PlayState, events: readonly SimEvent[], base: GameConfig, flow: Pick<FlowConfig, 'drivesPerTeam' | 'theirDrives' | 'snapLimit'>, lineups: Lineups = null, log?: LiveLog): { game: GameState; record: PlayRecord; row: number | null } {
  const g = p.from, cfg = resolveConfig(base, ...p.layers), kicking = g.series.drive.offense, receiver = np.offense;
  const { series, kick } = applyReturn(g.series, play, p.kick, cfg);
  const clock = g.clock ? afterPlay(g.series, series, g.clock, clockEventOfKick(kick, cfg), cfg) : g.clock;
  const yds = Math.round(kick.returnYds), lost = play.result?.kind === 'fumbleLost';
  const said = describePlay(play.result!, kick.returnTd ? 'touchdown' : 'continue', kick.returnYds, { onField: np.onField });
  const by = said.detail.replace(/^Run by /, '').replace(/^\d+-yard run( by )?/, '');
  const record: PlayRecord = {
    offense: receiver, playId: RETURN_PLAY_ID, outcome: kick.returnTd ? 'touchdown' : lost ? 'fumbleLost' : 'continue', yards: kick.returnYds,
    headline: kick.returnTd ? 'Punt return touchdown!' : lost ? 'Fumbled the return' : yds > 0 ? `Returned ${yds}` : yds < 0 ? `Return loses ${-yds}` : 'No return',
    detail: [`${Math.round(kick.distanceYds)}-yard punt`, by].filter((x) => x && x !== 'Run').join(' · '),
  };
  let row: number | null = null;
  if (log) {
    const at = atCatch(p, base), slots = lineups?.[kicking].slots, fielded: Layers = [...p.layers, { next: { ki: { returns: { fielded: true } } } }];
    const men = lineups ? kickersOf(lineups[kicking]).punter : {};
    // The inputs you gave are the return's: the log hands them to the next snap row, which it is.
    log.kick(g, 'punt', p.seed, slots?.P[0] ?? slots?.K[0], punt(g.series, resolveConfig(base, ...fielded), p.seed, men), fielded);
    row = log.snap(at, np, RETURN_PLAY_ID, play, events, { ...at, series: { ...series, last: { outcome: record.outcome, yards: record.yards } } });
  }
  const done: GameState = { ...g, log: [...g.log, record], ...(clock ? { clock, clockNote: null } : {}) };
  // A touchdown is followed by a try, as after any snap (`finishPlay`).
  const tries = cfg.specialTeams.tries.mode === 'xfl' ? tryOptions(cfg).length > 0 : !!g.kickTries;
  if (kick.returnTd && tries) return { game: { ...done, series, try: { team: receiver, after: series, option: null } }, record, row };
  return { game: possession(done, kicking, series, flow, cfg), record, row };
}
