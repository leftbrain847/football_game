/**
 * Kick returns played in a game (lane KI): which kicks are, the snap the screen runs, and the game after it. A punt is
 * the engine's own (same seed, same punts returned); only what happens after the catch is played
 * (engine/src/sim/next/ki_return.ts). In the log it is two rows: the punt, stopped where it was fielded, and the return,
 * a snap like any other, so both play again. Pure.
 */
import {
  afterPlay, applyReturn, clockEventOfKick, drawer, fieldPunt, kickoff, newDrive, punt, resolveConfig, kickoffRunBack, returnKick, returnSetup, tryOptions,
  type DeepPartial, type GameConfig, type KickResult, type LayeredConfig, type PlayState, type ReturnSpec, type SimEvent, type StruckPunt,
} from '../../../engine/src';
import { kickersOf, tallyKick } from '../../franchise';
import type { FlowConfig } from '../config';
import type { LiveLog } from '../live_log';
import { betweenSnaps, describePlay, nextPlay, playSeed, possession, type GameState, type Lineups, type NextPlay, type PlayRecord } from '../session';

type Layers = readonly DeepPartial<LayeredConfig>[];

/** A punt (or a kickoff) in the air whose return will be played. */
export interface KickToReturn {
  /** The game it was kicked from; nothing in it has moved yet. A kickoff: the receivers already have the ball, at the touchback's spot. */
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

/** The ids their snaps go by in the game's log. */
export const RETURN_PLAY_ID = { punt: 'puntReturn', kickoff: 'kickReturn' } as const;
export const ONSIDE_ID = 'onsideKick';
/** This record is a kick run back: no snap from scrimmage, though it was played as one. */
export const isReturnRecord = (r: Pick<PlayRecord, 'playId'>): boolean => r.playId === RETURN_PLAY_ID.punt || r.playId === RETURN_PLAY_ID.kickoff;

/** A return in a few words, the same played, watched or simmed. `safety`: he went down in his own end zone. */
export function returnHeadline(kind: 'punt' | 'kickoff', how: { td: boolean; safety: boolean; lost: boolean; yards: number }): string {
  const yds = Math.round(how.yards);
  return how.td ? `${kind === 'kickoff' ? 'Kick' : 'Punt'} return touchdown!` : how.safety ? 'Safety' : how.lost ? 'Fumbled the return' : yds > 0 ? `Returned ${yds}` : yds < 0 ? `Return loses ${-yds}` : 'No return';
}

/** Whether a kickoff has just given the team with the ball its drive: a half's start, or after a score. The game itself opens on the first call, as ever: straight to playing. */
export function kickoffDue(g: GameState): boolean {
  const last = g.log[g.log.length - 1];
  if (!last || g.over || g.try || g.series.drive.plays > 0 || g.series.drive.down !== 1) return false;
  // Before what the last play was: a return can run the half out, and the next half starts with a kickoff all the same.
  if (g.clockNote?.ended === 'half') return true;
  if (last.playId === ONSIDE_ID || (last.playId === RETURN_PLAY_ID.kickoff && last.outcome !== 'touchdown')) return false;
  if (last.playId === 'fieldGoal') return g.series.lastKick?.kind === 'kickoff' || last.headline === 'Field goal good';
  return last.playId === 'extraPoint' || last.outcome === 'touchdown' || last.headline.startsWith('Try ');
}

/** A kickoff's seed. A return leaves the play count alone, so the log's length tells one kickoff from the next. */
const kickoffSeed = (g: GameState): number => Math.imul(playSeed(g) ^ Math.imul(g.log.length + 1, 0x9e3779b1), 37) >>> 0;

/** This kickoff, when it is one that is run back (`kickoffs.returnChance`, seeded); null: a touchback, as today. */
export function kickoffToReturn(g: GameState, base: GameConfig, layers: Layers = []): KickToReturn | null {
  const cfg = resolveConfig(base, ...layers);
  if (!cfg.next.ki.enabled || !kickoffDue(g)) return null;
  const seed = kickoffSeed(g);
  if (!kickoffRunBack(cfg, drawer((seed ^ 0x5a17) >>> 0)())) return null;
  const { spec, kick } = returnKick(g.series, cfg, seed);
  return { from: g, seed, kick, spec, struck: { grossYds: spec.grossYds, landX: cfg.sport.field.widthYds - spec.catchX, outOfBounds: false, returnShare: 1 }, layers };
}

/** The punt the team with the ball kicks now, when it is one that is returned; null: blocked, dead or fair caught (`kickDown` it). */
export function puntToReturn(g: GameState, base: GameConfig, lineups: Lineups = null, layers: Layers = []): KickToReturn | null {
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
function atCatch(p: KickToReturn, base: GameConfig): GameState {
  const s = p.from.series, cfg = resolveConfig(base, ...p.layers), kick = p.spec.kind === 'kickoff';
  if (kick) return { ...p.from, series: { ...s, drive: newDrive(s.drive.offense, p.spec.catchYardsToGoal, cfg, p.spec.catchX) } };
  return { ...p.from, series: { ...s, plays: s.plays + 1, drive: newDrive(s.drive.offense === 0 ? 1 : 0, p.spec.catchYardsToGoal, cfg, p.spec.catchX) } };
}

/** The return as a snap: already live, the returner with the ball. Yours to run unless `watch`. */
export function returnPlay(p: KickToReturn, base: GameConfig, lineups: Lineups = null, extra: Layers = [], watch = false): NextPlay {
  const r = returnSetup(p.spec, resolveConfig(base, ...p.layers));
  if (!r) throw new Error('returnPlay needs next.ki on');
  // The press was the punt's; the return has none of it.
  const np = nextPlay(atCatch(p, base), base, null, lineups, [...p.layers, ...extra, r.layer, { next: { ki: { press: null } } }], watch);
  // No line to gain on a return.
  return { ...np, setup: { ...np.setup, distance: p.spec.catchYardsToGoal } };
}

/** The return is over: the game after it, both rows logged, and its words. */
export function finishReturn(p: KickToReturn, np: NextPlay, play: PlayState, events: readonly SimEvent[], base: GameConfig, flow: Pick<FlowConfig, 'drivesPerTeam' | 'theirDrives' | 'snapLimit'>, lineups: Lineups = null, log?: LiveLog): { game: GameState; record: PlayRecord; row: number | null } {
  const g = p.from, cfg = resolveConfig(base, ...p.layers), receiver = np.offense, kicking = receiver === 0 ? 1 : 0, off = p.spec.kind === 'kickoff';
  const { series, kick } = applyReturn(g.series, play, p.kick, cfg);
  // Either kick takes the time the league gives one that is run back (`clock.kickSeconds`), and the clock stops after it.
  const clock = g.clock ? afterPlay(g.series, series, g.clock, clockEventOfKick(kick, cfg), cfg) : g.clock;
  const lost = play.result?.kind === 'fumbleLost', against = kick.scoredBy === kicking, safety = against && !lost;
  const said = describePlay(play.result!, kick.returnTd ? 'touchdown' : 'continue', kick.returnYds, { onField: np.onField });
  const by = said.detail.replace(/^Run by /, '').replace(/^\d+-yard run( by )?/, '');
  const record: PlayRecord = {
    offense: receiver, playId: RETURN_PLAY_ID[p.spec.kind], outcome: kick.returnTd ? 'touchdown' : safety ? 'safety' : lost ? 'fumbleLost' : 'continue', yards: kick.returnYds,
    headline: returnHeadline(p.spec.kind, { td: kick.returnTd, safety, lost, yards: kick.returnYds }),
    detail: safety ? 'Two points the other way' : [against ? 'Touchdown the other way' : '', off ? 'Kickoff' : `${Math.round(kick.distanceYds)}-yard punt`, by].filter((x) => x && x !== 'Run').join(' · '),
  };
  let row: number | null = null;
  const slots = lineups?.[kicking].slots, punter = slots?.P[0] ?? slots?.K[0];
  if (log) {
    const at = atCatch(p, base), fielded: Layers = [...p.layers, { next: { ki: { returns: { fielded: true } } } }];
    const men = lineups ? kickersOf(lineups[kicking]).punter : {};
    // The inputs you gave are the return's: the log hands them to the next snap row, which it is.
    if (!off) log.kick(g, 'punt', p.seed, punter, punt(g.series, resolveConfig(base, ...fielded), p.seed, men), fielded);
    row = log.snap(at, np, RETURN_PLAY_ID[p.spec.kind], play, events, { ...at, series: { ...series, last: { outcome: record.outcome, yards: record.yards } } }, 'return');
  }
  // The punt is the punter's, run back or not (a kickoff names nobody).
  const done: GameState = { ...g, log: [...g.log, record], box: tallyKick(g.box, punter?.id, p.kick), ...(clock ? { clock, clockNote: null } : {}) };
  // A touchdown is followed by a try, as after any snap (`finishPlay`).
  const tries = cfg.specialTeams.tries.mode === 'xfl' ? tryOptions(cfg).length > 0 : !!g.kickTries;
  if (kick.returnTd && tries) return { game: { ...done, series, try: { team: receiver, after: series, option: null } }, record, row };
  // His ball where a kickoff's return ends: the drive goes on, nothing changed hands since.
  // It can be the last thing in a quarter, a half or the game (`betweenSnaps`; the clock is stopped, so no more comes off).
  if (off && series.drive.offense === receiver) {
    const on: GameState = { ...done, series, gap: null, over: clock?.phase === 'final' };
    return { game: clock ? betweenSnaps(on, cfg) : on, record, row };
  }
  return { game: possession(done, off ? receiver : kicking, series, flow, cfg), record, row };
}

/** Whether the kicking team's kickoff (`kickoffDue`) is one to go onside with: it trails, late. `person`: yours, offered all through the last quarter; else the engine's rule. */
export function onsideTime(g: GameState, base: GameConfig, person: boolean): boolean {
  if (!g.clock || !kickoffDue(g)) return false;
  const cfg = resolveConfig(base), O = cfg.next.ki.onsideKick, receiver = g.series.drive.offense, behind = g.series.score[receiver] - g.series.score[receiver === 0 ? 1 : 0];
  if (behind <= 0 || g.clock.quarter !== cfg.clock.quarters) return false;
  return person || (g.clock.secondsLeft <= O.aiSeconds && behind <= O.aiTrailingBy);
}

/** An onside kick, kicked: the engine's (`kickoff` under `next.ki.onside`), the game after it, its log row and its words. */
export function kickOnside(g: GameState, base: GameConfig, flow: Pick<FlowConfig, 'drivesPerTeam' | 'theirDrives' | 'snapLimit'>, log?: LiveLog, layers: Layers = []): { game: GameState; record: PlayRecord; kick: KickResult; seed: number; from: GameState['series'] } {
  const under: Layers = [...layers, { next: { ki: { enabled: true, onside: true } } }], cfg = resolveConfig(base, ...under), receiver = g.series.drive.offense;
  const seed = kickoffSeed(g), k = kickoff(g.series, cfg, seed);
  log?.kick(g, 'kickoff', seed, undefined, k, under);
  const record: PlayRecord = { offense: receiver === 0 ? 1 : 0, playId: ONSIDE_ID, outcome: 'continue', yards: 0, headline: k.kick.good ? 'Onside kick recovered!' : 'Onside kick', detail: k.kick.good ? '' : 'The receivers fall on it' };
  const clock = g.clock ? afterPlay(g.series, k.series, g.clock, { playSeconds: 0, stop: 'untimed' }, cfg) : g.clock;
  const done: GameState = { ...g, log: [...g.log, record], ...(clock ? { clock, clockNote: null } : {}) };
  const game = k.kick.good ? possession(done, receiver, k.series, flow, cfg) : { ...done, series: k.series, gap: null, over: clock?.phase === 'final' };
  return { game, record, kick: k.kick, seed, from: g.series };
}
