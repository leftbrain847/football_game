/**
 * Lane KI: the series around a played return. `fieldPunt` reads the engine's own `punt` (same seed, same numbers) to
 * say whether this punt is one to play; `returnKick` places a kickoff; `applyReturn` turns the finished play into the
 * series.
 */
import type { ResolvedConfig } from '../../config/game';
import { drawer } from '../../math/rng';
import { newDrive, type SeriesState, type Team } from '../../series/series';
import { punt, returnTouchdown, type KickResult, type Kicker } from '../../series/specialTeams';
import { goalLineY } from '../field';
import type { PlayState } from '../state';
import type { ReturnSpec } from './ki_return';

const other = (t: Team): Team => (t === 0 ? 1 : 0);
/** Keeps the catch spot's draws apart from the kick's own. */
const CATCH_SALT = 0x6b69;

/** A catch a couple of yards inside the sidelines at the least. */
const inBounds = (x: number, config: ResolvedConfig): number => Math.max(2, Math.min(config.sport.field.widthYds - 2, x));

/** Where a punt comes down across the field, from the spot it was snapped. */
function catchXOf(fromX: number, seed: number, config: ResolvedConfig): number {
  const rand = drawer((seed ^ CATCH_SALT) >>> 0);
  const half = config.next.ki.returns.catchSpreadXYds;
  return inBounds(fromX + half * (2 * rand() - 1), config);
}

export type PuntFielded =
  | { outcome: 'blocked' | 'touchback' | 'outOfBounds' | 'fairCatch'; series: SeriesState; kick: KickResult }
  /** `series` and `kick`: what `punt` would have made of it; `spec`: the return to play instead. */
  | { outcome: 'return'; series: SeriesState; kick: KickResult; spec: ReturnSpec };

/**
 * `punt`, sorted: exactly the punts it returns come back as `return`, with the play to run. A punt struck by hand
 * (`next.ki.press`) is fielded where it came down (`struck.landX`); one that went out is never returned.
 */
export function fieldPunt(series: SeriesState, config: ResolvedConfig, seed: number, punter: Kicker = {}): PuntFielded {
  const { series: after, kick, struck } = punt(series, config, seed, punter);
  const made = { series: after, kick };
  if (kick.blocked) return { outcome: 'blocked', ...made };
  if (kick.touchback) return { outcome: 'touchback', ...made };
  if (struck?.outOfBounds) return { outcome: 'outOfBounds', ...made };
  if (!kick.returnTd && kick.returnYds <= 0) return { outcome: 'fairCatch', ...made };
  // His yards to the goal where he fields it: the field less where it came down from the punting side's goal.
  const catchYardsToGoal = config.sport.field.lengthYds - (series.drive.yardsToGoal - kick.distanceYds);
  return { outcome: 'return', ...made, spec: { kind: 'punt', catchYardsToGoal, catchX: struck ? inBounds(struck.landX, config) : catchXOf(series.drive.spotX, seed, config), grossYds: kick.distanceYds, seed } };
}

/** Whether a kickoff is run back as a snap, by the kickoff rule (`specialTeams.kickoff.mode`): never when every one is a touchback. `draw`: its own roll, 0 to 1. */
export const kickoffRunBack = (config: ResolvedConfig, draw: number): boolean =>
  config.next.ki.enabled && config.specialTeams.kickoff.mode !== 'touchback' && draw < config.next.ki.kickoffs.returnChance;

/** A kickoff to play (`series.drive.offense` receives, as `kickoff` has it): the return to run and the kick so far. */
export function returnKick(series: SeriesState, config: ResolvedConfig, seed: number): { spec: ReturnSpec; kick: KickResult } {
  const R = config.next.ki.returns;
  const K = R.kickoff;
  const rand = drawer(seed);
  const catchYardsToGoal = K.catchYardsToGoal + K.catchJitterYds * (2 * rand() - 1);
  const kick: KickResult = { kind: 'kickoff', team: other(series.drive.offense), good: true, blocked: false, distanceYds: K.grossYds, returnYds: 0, touchback: false, returnTd: false, points: 0, scoredBy: null };
  return { spec: { kind: 'kickoff', catchYardsToGoal, catchX: catchXOf(config.sport.field.widthYds / 2, seed, config), grossYds: K.grossYds, seed }, kick };
}

/** Whether there is a return to play: a punt `punt` would run back (`fieldPunt`). */
export const returnable = (series: SeriesState, config: ResolvedConfig, seed: number, punter: Kicker = {}): boolean =>
  config.next.ki.enabled && fieldPunt(series, config, seed, punter).outcome === 'return';

/**
 * The finished return as the series: the receiving team (`other(kick.team)`, the play's offense) takes over where he
 * went down; a touchdown scores and they kick off; a lost fumble gives the kicking team the ball there (a touchdown if
 * it was recovered in the returner's end zone); down in his own end zone is a touchback if he fielded it there, else
 * a safety. `series` is the one the kick was made from.
 */
export function applyReturn(series: SeriesState, play: PlayState, kick: KickResult, config: ResolvedConfig): { series: SeriesState; kick: KickResult } {
  const result = play.result;
  if (!result) throw new Error('applyReturn needs a finished play');
  const kicking = kick.team;
  const receiver = other(kicking);
  const len = config.sport.field.lengthYds;
  const goal = goalLineY(config.sport);
  const spot = play.ball.status === 'dead' ? play.ball.pos : { x: series.drive.spotX, y: play.losY };
  const touchdown = config.sport.scoring[config.sport.outcomeMapping.receiverWinsInGoal] ?? 0;
  // A kickoff doesn't count as a play (`kickoff`); a punt does (and `changeOfPossession` / `returnTouchdown` add it).
  const base: SeriesState = kick.kind === 'kickoff' ? { ...series, plays: series.plays - 1 } : series;
  const taken = (team: Team, yardsToGoal: number, made: KickResult, score = series.score, spotX = spot.x): { series: SeriesState; kick: KickResult } => ({
    series: { ...base, score, plays: base.plays + 1, drive: newDrive(team, yardsToGoal, config, spotX), lastKick: made },
    kick: made,
  });
  const scored = (team: Team, points: number): [number, number] => {
    const s: [number, number] = [...series.score];
    s[team] += points;
    return s;
  };

  if (result.outcome === config.sport.outcomeMapping.receiverWinsInGoal) {
    const made = { ...kick, returnYds: result.yards, returnTd: true, points: touchdown, scoredBy: receiver };
    return { series: returnTouchdown(base, receiver, made, config), kick: made };
  }
  // The kicking team attacks the other way: its yards to goal from the spot.
  const theirs = spot.y - config.sport.field.endZoneYds;
  if (result.kind === 'fumbleLost') {
    if (theirs <= 0) {
      const made = { ...kick, points: touchdown, scoredBy: kicking };
      return { series: returnTouchdown(base, kicking, made, config), kick: made };
    }
    return taken(kicking, theirs, { ...kick, returnYds: result.yards });
  }
  const yardsToGoal = goal - spot.y;
  const made = { ...kick, returnYds: result.yards };
  if (yardsToGoal < len) return taken(receiver, yardsToGoal, made);
  if (goal - play.losY > len) {
    const back = kick.kind === 'kickoff' ? config.specialTeams.kickoff.touchbackYardsToGoal : config.sport.series.touchbackYardsToGoal;
    return taken(receiver, back, { ...kick, touchback: true }, series.score, series.drive.spotX);
  }
  const points = config.sport.series.safetyPoints;
  return taken(kicking, config.sport.series.kickoffYardsToGoal, { ...made, points, scoredBy: kicking }, scored(kicking, points), series.drive.spotX);
}
