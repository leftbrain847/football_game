/**
 * House rules: WHEN <condition> [AND <condition>…] THEN <outcome>, each part picked from a fixed catalogue (no user
 * code). The engine reads a finished play and its situation (`rules/custom.ts`) and, when every condition of a rule
 * holds, replaces what the play did to the series with the rule's outcome. The first rule that matches wins. An empty
 * list (the default) changes nothing.
 */
import type { DiskRole } from './disk';
import type { MoveKind } from './moves';

/** What a condition may ask for besides its id: a number (yards, a down) or a player role. */
export type RuleParam = { kind: 'none' } | { kind: 'number'; label: string; min: number; max: number; default: number; unit?: string } | { kind: 'role'; label: string; default: DiskRole };

/** The lists a condition is picked from, in order. */
export const RULE_GROUPS = ['Passing', 'Running', 'Ball', 'Field', 'Down & distance', 'Who'] as const;
export type RuleGroup = (typeof RULE_GROUPS)[number];

export interface ConditionSpec {
  id: string;
  /** Words on the chip (a `{n}` or `{role}` is filled with the parameter). */
  label: string;
  group: RuleGroup;
  help: string;
  param: RuleParam;
}

export interface OutcomeSpec {
  id: string;
  label: string;
  help: string;
  param: RuleParam;
}

const NONE: RuleParam = { kind: 'none' };
const yds = (label: string, def: number, min = 0, max = 100): RuleParam => ({ kind: 'number', label, min, max, default: def, unit: 'yds' });
const role = (def: DiskRole): RuleParam => ({ kind: 'role', label: 'Position', default: def });

/** Carrier moves a condition can ask about (the engine's own move kinds). */
export const RULE_MOVES: readonly MoveKind[] = ['juke', 'spin', 'stiffArm', 'hurdle', 'truck'];

export const RULE_CONDITIONS: readonly ConditionSpec[] = [
  { id: 'lateral', label: 'a lateral', group: 'Ball', help: 'Someone tosses it to a teammate after the catch or the handoff.', param: NONE },
  { id: 'lateralCaught', label: 'a caught lateral', group: 'Ball', help: 'A lateral that a teammate came down with.', param: NONE },
  { id: 'forwardPass', label: 'a forward pass', group: 'Passing', help: 'Thrown toward the other goal from where the passer let it go, as in football: screens and swing passes caught behind the line count.', param: NONE },
  { id: 'backwardPass', label: 'a backward pass', group: 'Passing', help: 'A throw aimed level with or behind where the passer let it go (a lateral after a catch is its own condition; for screens, use a catch behind the line).', param: NONE },
  { id: 'catch', label: 'a catch', group: 'Passing', help: 'A pass was caught by the offense.', param: NONE },
  { id: 'catchBehindLine', label: 'a catch behind the line', group: 'Passing', help: 'Caught behind the line of scrimmage.', param: NONE },
  { id: 'run', label: 'a designed run', group: 'Running', help: 'A handoff or a direct snap: the play was called as a run.', param: NONE },
  { id: 'scramble', label: 'a QB scramble', group: 'Running', help: 'The quarterback tucked it and ran.', param: NONE },
  { id: 'sack', label: 'a sack', group: 'Passing', help: 'The quarterback was brought down behind the line.', param: NONE },
  { id: 'brokenTackle', label: 'a broken tackle', group: 'Running', help: 'A defender got to the carrier and missed.', param: NONE },
  { id: 'move', label: 'a {move}', group: 'Running', help: 'The carrier made this move at least once.', param: { kind: 'number', label: 'Move', min: 0, max: RULE_MOVES.length - 1, default: 0 } },
  { id: 'moveBeat', label: 'a {move} that caused a broken tackle', group: 'Running', help: 'The carrier made this move and it beat the tackler it was aimed at (a tackle broken some other way does not count).', param: { kind: 'number', label: 'Move', min: 0, max: RULE_MOVES.length - 1, default: 0 } },
  { id: 'groundBall', label: 'the ball touches the ground', group: 'Ball', help: 'The ball hit the turf: an incomplete pass, a throwaway, a dropped lateral or a fumble.', param: NONE },
  { id: 'incomplete', label: 'an incomplete pass', group: 'Passing', help: 'A pass nobody caught.', param: NONE },
  { id: 'droppedLateral', label: 'a dropped lateral', group: 'Ball', help: 'A lateral that hit the ground.', param: NONE },
  { id: 'fumble', label: 'a fumble', group: 'Ball', help: 'The ball came loose on a tackle (either side recovered).', param: NONE },
  { id: 'fumbleLost', label: 'a lost fumble', group: 'Ball', help: 'The defense recovered a fumble.', param: NONE },
  { id: 'interception', label: 'an interception', group: 'Passing', help: 'The defense caught a pass.', param: NONE },
  { id: 'touchdown', label: 'a touchdown', group: 'Field', help: 'The offense scored on the play.', param: NONE },
  { id: 'outOfBounds', label: 'the carrier goes out of bounds', group: 'Field', help: 'The play ended at the sideline.', param: NONE },
  { id: 'lossOfYards', label: 'a loss of yards', group: 'Down & distance', help: 'The play ended behind the line of scrimmage.', param: NONE },
  { id: 'gainAtLeast', label: 'a gain of {n}+ yards', group: 'Down & distance', help: 'The play gained at least this many yards.', param: yds('Yards', 20) },
  { id: 'firstDownGained', label: 'it moves the chains', group: 'Down & distance', help: 'The play reached the line to gain.', param: NONE },
  { id: 'down', label: 'on down {n}', group: 'Down & distance', help: 'The play was run on this down.', param: { kind: 'number', label: 'Down', min: 1, max: 6, default: 4 } },
  { id: 'distanceAtLeast', label: '{n}+ yards to go', group: 'Down & distance', help: 'At least this far from the line to gain.', param: yds('Yards', 10, 1, 99) },
  { id: 'redZone', label: 'inside the opponent 20', group: 'Field', help: 'The snap was 20 yards or fewer from the goal line.', param: NONE },
  { id: 'ownHalf', label: 'in its own half', group: 'Field', help: 'The snap was in the offense’s own half of the field.', param: NONE },
  { id: 'goalToGo', label: 'goal to go', group: 'Down & distance', help: 'The line to gain was the goal line.', param: NONE },
  { id: 'carrierIs', label: 'the ball ends with a {role}', group: 'Who', help: 'The last man holding the ball plays this position.', param: role('OL') },
  { id: 'caughtBy', label: 'caught by a {role}', group: 'Who', help: 'A pass was caught by a player at this position.', param: role('TE') },
  { id: 'tackledBy', label: 'tackled by a {role}', group: 'Who', help: 'The tackle was made by a player at this position.', param: role('CB') },
];

export const RULE_OUTCOMES: readonly OutcomeSpec[] = [
  { id: 'incomplete', label: 'incomplete pass', help: 'No gain: the ball goes back to where it was snapped and the down counts.', param: NONE },
  { id: 'deadBall', label: 'dead ball where it is', help: 'The offense keeps it where the play ended: no turnover, no score.', param: NONE },
  { id: 'turnover', label: 'turnover at the spot', help: 'The other team takes over where the play ended.', param: NONE },
  { id: 'touchback', label: 'touchback to the defense', help: 'The other team takes over at its touchback spot.', param: NONE },
  { id: 'touchdown', label: 'touchdown', help: 'The offense scores a touchdown.', param: NONE },
  { id: 'safety', label: 'safety', help: 'The defense scores a safety and gets the ball back.', param: NONE },
  { id: 'firstDown', label: 'automatic first down', help: 'A new set of downs where the play ended.', param: NONE },
  { id: 'replayDown', label: 'replay the down', help: 'As if the play never happened: same down, same spot.', param: NONE },
  { id: 'penalty', label: 'back {n} yards, replay the down', help: 'A penalty on the offense: back this many yards, same down.', param: yds('Yards', 10, 1, 50) },
  { id: 'lossOfDown', label: 'loss of down at the spot', help: 'The yards stand but the down is used, even past the line to gain.', param: NONE },
  { id: 'offensePoints', label: '+{n} points to the offense', help: 'The offense gets these points on top of whatever the play did.', param: { kind: 'number', label: 'Points', min: 1, max: 12, default: 1 } },
  { id: 'defensePoints', label: '+{n} points to the defense', help: 'The defense gets these points on top of whatever the play did.', param: { kind: 'number', label: 'Points', min: 1, max: 12, default: 2 } },
];

/** One condition of a rule: its catalogue id and, where it takes one, its parameter. */
export interface RuleCondition {
  id: string;
  n?: number;
  role?: DiskRole;
}

export interface CustomRule {
  /** Plain words a person gave it (shown as text). */
  name?: string;
  when: RuleCondition[];
  then: { id: string; n?: number };
  /** Off: kept in the list but never fires. */
  off?: boolean;
}

export interface CustomRulesConfig {
  list: CustomRule[];
}

export const DEFAULT_CUSTOM_RULES: CustomRulesConfig = { list: [] };

export const conditionSpec = (id: string): ConditionSpec | undefined => RULE_CONDITIONS.find((c) => c.id === id);
export const outcomeSpec = (id: string): OutcomeSpec | undefined => RULE_OUTCOMES.find((o) => o.id === id);
