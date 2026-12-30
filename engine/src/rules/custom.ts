/**
 * The house-rule interpreter: a case table over `config/customRules.ts`'s catalogue. `playFacts` reads what a
 * finished play did (its events, its result, its situation) once; each condition is one `case` over those facts. No
 * user code runs: a rule is ids and numbers. Pure and deterministic.
 */
import type { ResolvedConfig } from '../config/game';
import { DISK_ROLES, type DiskRole } from '../config/disk';
import { conditionSpec, outcomeSpec, RULE_CONDITIONS, RULE_MOVES, type CustomRule, type RuleCondition } from '../config/customRules';
import { passerOf, type PlayState, type SimEvent } from '../sim/state';
import type { DriveState } from '../series/series';

/** What one finished play did, read once from its events and result. */
export interface PlayFacts {
  lateral: boolean;
  lateralCaught: boolean;
  droppedLateral: boolean;
  forwardPass: boolean;
  backwardPass: boolean;
  /** Receivers of non-lateral catches, by role, and whether any was behind the line. */
  caughtBy: DiskRole[];
  catchBehindLine: boolean;
  run: boolean;
  scramble: boolean;
  sack: boolean;
  brokenTackle: boolean;
  moves: string[];
  /** The moves that beat the man they were aimed at. */
  movesBeat: string[];
  incomplete: boolean;
  throwaway: boolean;
  fumble: boolean;
  fumbleLost: boolean;
  interception: boolean;
  touchdown: boolean;
  outOfBounds: boolean;
  /** Yards the series would count (0 for an incomplete pass or a turnover's return). */
  gained: number;
  /** Who held the ball last, and who made the tackle (by role). */
  carrier: DiskRole | null;
  tackler: DiskRole | null;
}

/** `events`: everything the play emitted (a finished `PlayState` keeps only its last tick's). */
export function playFacts(play: PlayState, config: ResolvedConfig, events: readonly SimEvent[] = play.events): PlayFacts {
  const r = play.result;
  const roleOf = (id: string | null | undefined): DiskRole | null => (id ? (play.disks.find((d) => d.id === id)?.role ?? null) : null);
  const f: PlayFacts = {
    lateral: false, lateralCaught: false, droppedLateral: r?.reason === 'lateralDropped', forwardPass: false, backwardPass: false,
    caughtBy: [], catchBehindLine: false, run: play.call.type === 'run', scramble: false, sack: r?.kind === 'sack' || (r?.kind === 'fumbleLost' && r.reason === 'sack'), brokenTackle: false,
    moves: [], movesBeat: [], incomplete: false, throwaway: r?.reason === 'throwaway' || r?.reason === 'spike', fumble: false, fumbleLost: r?.kind === 'fumbleLost',
    interception: r?.kind === 'defenderWins', touchdown: !!r && r.outcome === config.sport.outcomeMapping.receiverWinsInGoal,
    outOfBounds: r?.reason === 'outOfBounds', gained: 0, carrier: null, tackler: roleOf(r?.tacklerId),
  };
  let carrierId: string | null = null, lateralTo: string | null = null;
  // Where the pass left the passer's hand. A pass is forward when it goes toward the other goal from there, as in
  // football, so a screen or a swing caught behind the line is a forward pass; one aimed level or back is backward.
  // The throw event doesn't carry the spot, so it's the ball's own while it's still in the air, else the passer's spot
  // at the whistle: the engine's QB stands where he threw (measured: under 0.75 yd from the release on 1,033 throws of
  // the shipped plays, and never on the other side of a target).
  const passer = passerOf(play);
  const releaseY = play.ball.status === 'inFlight' && !play.ball.lateral ? play.ball.from.y : (passer?.pos.y ?? play.losY);
  for (const e of events) {
    switch (e.type) {
      case 'throw': if (e.target.y <= releaseY) f.backwardPass = true; else f.forwardPass = true; break;
      case 'lateral': f.lateral = true; lateralTo = e.toId; break;
      case 'catch':
        if (lateralTo && e.receiverId === lateralTo) { f.lateralCaught = true; lateralTo = null; } else {
          const role = roleOf(e.receiverId);
          if (role) f.caughtBy.push(role);
          if (e.yards < 0) f.catchBehindLine = true;
        }
        carrierId = e.receiverId;
        break;
      case 'handoff': carrierId = e.toId; break;
      case 'directSnap': carrierId = e.toId; break;
      case 'scramble': f.scramble = true; carrierId = e.qbId; break;
      case 'sack': carrierId = e.qbId; f.tackler = roleOf(e.rusherId); break;
      case 'brokenTackle': f.brokenTackle = true; break;
      case 'move': f.moves.push(e.move); if (e.outcome === 'beat') f.movesBeat.push(e.move); break;
      case 'incomplete': f.incomplete = true; break;
      case 'fumble': f.fumble = true; break;
      case 'interception': f.interception = true; break;
      case 'tackle': f.tackler = roleOf(e.tacklerId); break;
      default: break;
    }
  }
  if (!carrierId && play.ball.status === 'held') carrierId = play.ball.carrierId;
  // What the result alone says (when the play's earlier events weren't kept).
  if (r && (r.kind === 'noContest' || r.kind === 'tipped') && r.targetId && r.reason !== 'lateralDropped') f.incomplete = true;
  if (r?.reason === 'lateralDropped') f.lateral = true;
  if (r?.kind === 'defenderWins') f.forwardPass = f.forwardPass || !f.backwardPass;
  f.carrier = roleOf(carrierId);
  const dead = !r || r.kind === 'noContest' || r.kind === 'tipped' || r.kind === 'defenderWins' || r.kind === 'fumbleLost';
  f.gained = dead ? 0 : r.yards;
  return f;
}

const roleOr = (c: RuleCondition, def: DiskRole): DiskRole => (c.role && (DISK_ROLES as readonly string[]).includes(c.role) ? c.role : def);
const numOr = (c: RuleCondition): number => {
  const spec = conditionSpec(c.id);
  return typeof c.n === 'number' && Number.isFinite(c.n) ? c.n : spec?.param.kind === 'number' ? spec.param.default : 0;
};

/** One condition against the play's facts and its situation (the case table). */
export function conditionHolds(c: RuleCondition, f: PlayFacts, drive: DriveState): boolean {
  switch (c.id) {
    case 'lateral': return f.lateral;
    case 'lateralCaught': return f.lateralCaught;
    case 'forwardPass': return f.forwardPass;
    case 'backwardPass': return f.backwardPass;
    case 'catch': return f.caughtBy.length > 0;
    case 'catchBehindLine': return f.catchBehindLine;
    case 'run': return f.run;
    case 'scramble': return f.scramble;
    case 'sack': return f.sack;
    case 'brokenTackle': return f.brokenTackle;
    case 'move': return f.moves.includes(RULE_MOVES[Math.max(0, Math.min(RULE_MOVES.length - 1, Math.round(numOr(c))))]!);
    case 'moveBeat': return f.movesBeat.includes(RULE_MOVES[Math.max(0, Math.min(RULE_MOVES.length - 1, Math.round(numOr(c))))]!);
    case 'groundBall': return f.incomplete || f.throwaway || f.droppedLateral || f.fumble;
    case 'incomplete': return f.incomplete;
    case 'droppedLateral': return f.droppedLateral;
    case 'fumble': return f.fumble;
    case 'fumbleLost': return f.fumbleLost;
    case 'interception': return f.interception;
    case 'touchdown': return f.touchdown;
    case 'outOfBounds': return f.outOfBounds;
    case 'lossOfYards': return !f.incomplete && !f.interception && !f.fumbleLost && f.gained < 0;
    case 'gainAtLeast': return f.gained >= numOr(c);
    case 'firstDownGained': return f.gained >= drive.distance;
    case 'down': return drive.down === Math.round(numOr(c));
    case 'distanceAtLeast': return drive.distance >= numOr(c);
    case 'redZone': return drive.yardsToGoal <= 20;
    case 'ownHalf': return drive.yardsToGoal > 50;
    case 'goalToGo': return drive.distance >= drive.yardsToGoal;
    case 'carrierIs': return f.carrier === roleOr(c, 'OL');
    case 'caughtBy': return f.caughtBy.includes(roleOr(c, 'TE'));
    case 'tackledBy': return f.tackler === roleOr(c, 'CB');
    default: return false;
  }
}

/** The conditions the situation at the snap settles, whatever the play then does. */
const SITUATION: ReadonlySet<string> = new Set(['down', 'distanceAtLeast', 'redZone', 'ownHalf', 'goalToGo']);

/**
 * Whether no rule on the list can match a snap, known before it is played: each asks for another situation, or, on a
 * play `calledPass` (a pass with no run built into it), for a designed run. False: one might.
 */
export function noRuleCanMatch(drive: DriveState, calledPass: boolean, config: Pick<ResolvedConfig, 'customRules'>): boolean {
  return config.customRules.list.every((r) => r.off || !r.when.length || r.when.some((c) => (SITUATION.has(c.id) ? !situationHolds(c, drive) : calledPass && c.id === 'run')));
}
const situationHolds = (c: RuleCondition, drive: DriveState): boolean => conditionHolds(c, NOTHING_YET, drive);
const NOTHING_YET: PlayFacts = {
  lateral: false, lateralCaught: false, droppedLateral: false, forwardPass: false, backwardPass: false, caughtBy: [], catchBehindLine: false, run: false, scramble: false, sack: false,
  brokenTackle: false, moves: [], movesBeat: [], incomplete: false, throwaway: false, fumble: false, fumbleLost: false, interception: false, touchdown: false, outOfBounds: false, gained: 0, carrier: null, tackler: null,
};

/** The first rule (on, with every condition holding) that matches this play, or null. */
export function matchCustomRule(drive: DriveState, play: PlayState, config: ResolvedConfig, events: readonly SimEvent[] = play.events): CustomRule | null {
  const list = config.customRules?.list ?? [];
  if (!list.length || !play.result) return null;
  const f = playFacts(play, config, events);
  for (const rule of list) {
    if (rule.off || !rule.when.length || !outcomeSpec(rule.then.id)) continue;
    if (rule.when.every((c) => conditionHolds(c, f, drive))) return rule;
  }
  return null;
}

/**
 * What a house rule that fired did to the play's own events, for everyone counting them (box scores, play logs, the
 * tape): `incomplete` when the rule took the play's result away (an incomplete pass, the down replayed, a penalty and
 * the down replayed): the throw stands as an attempt, nothing after it counts (no catch, interception or carry).
 * `null`: no rule fired, or the rule left what happened standing (a dead ball, a turnover, points, ...). `last` is the
 * series' `last` after `applyPlay`.
 */
export type HouseRuling = 'incomplete';
export const RULINGS_THAT_VOID: readonly string[] = ['incomplete', 'replayDown', 'penalty'];
export function houseRuling(last: { houseRule?: number } | null | undefined, config: Pick<ResolvedConfig, 'customRules'>): HouseRuling | null {
  const i = last?.houseRule;
  if (i === undefined) return null;
  const id = config.customRules?.list[i]?.then.id;
  return id !== undefined && RULINGS_THAT_VOID.includes(id) ? 'incomplete' : null;
}

/**
 * The events that count after a ruling (`houseRuling`): all of them with none; up to and including the first throw
 * when the pass was ruled incomplete (a play with no throw keeps them all: a run ruled "incomplete" is a carry for the
 * series' yards, none).
 */
export function ruledEvents(events: readonly SimEvent[], ruling: HouseRuling | null): readonly SimEvent[] {
  if (!ruling) return events;
  const t = events.findIndex((e) => e.type === 'throw');
  return t < 0 ? events : events.slice(0, t + 1);
}

/** Pairs that can't both happen on one snap (in the engine as it is), with the reason in words. */
const EXCLUSIVE: readonly (readonly [string, string, string])[] = [
  ['sack', 'catch', 'a sacked quarterback never got the pass off'],
  ['sack', 'forwardPass', 'a sack ends the play before any throw'],
  ['sack', 'backwardPass', 'a sack ends the play before any throw'],
  ['sack', 'lateral', 'a sack ends the play on the spot'],
  ['sack', 'interception', 'a sack ends the play before any throw'],
  ['sack', 'incomplete', 'a sack ends the play before any throw'],
  ['sack', 'touchdown', 'a sack is behind the line'],
  ['sack', 'run', 'designed runs have no quarterback drop to sack'],
  ['run', 'forwardPass', 'a designed run has no throws'],
  ['run', 'backwardPass', 'a designed run has no throws'],
  ['run', 'catch', 'a designed run has no throws'],
  ['run', 'incomplete', 'a designed run has no throws'],
  ['run', 'interception', 'a designed run has no throws'],
  ['run', 'scramble', 'a scramble is a pass play the quarterback ran'],
  ['incomplete', 'catch', 'a pass is either caught or it isn’t'],
  ['incomplete', 'touchdown', 'an incomplete pass ends the play'],
  ['incomplete', 'interception', 'a pass is either picked off or it falls'],
  ['interception', 'touchdown', 'an interception ends the play where it is caught'],
  ['interception', 'fumbleLost', 'the play ends at the interception'],
  ['touchdown', 'lossOfYards', 'a touchdown is a gain'],
  ['touchdown', 'fumbleLost', 'a lost fumble ends the drive short of the goal'],
  ['touchdown', 'outOfBounds', 'the play ends at the goal line, not the sideline'],
  ['touchdown', 'droppedLateral', 'a dropped lateral is dead where it lands'],
  ['redZone', 'ownHalf', 'the ball can’t be in both places'],
];

/** Why a rule can't fire, in plain words (none: it's fine). Nothing is refused for balance. */
export function ruleProblems(rule: CustomRule, config: Pick<ResolvedConfig, 'sport'>): string[] {
  const out: string[] = [];
  if (!rule.when.length) out.push('Pick at least one condition.');
  for (const c of rule.when) if (!conditionSpec(c.id)) out.push(`Unknown condition "${c.id}".`);
  if (!outcomeSpec(rule.then.id)) out.push(`Unknown outcome "${rule.then.id}".`);
  const ids = new Set(rule.when.map((c) => c.id));
  for (const [a, b, why] of EXCLUSIVE) {
    if (ids.has(a) && ids.has(b)) out.push(`${labelOf(a)} and ${labelOf(b)} never happen on the same snap: ${why}.`);
  }
  const downs = config.sport.series.downsPerSeries;
  for (const c of rule.when) {
    if (c.id === 'down' && Math.round(numOr(c)) > downs) out.push(`There is no down ${Math.round(numOr(c))} with ${downs} downs: change the downs rule, or this never fires.`);
    const spec = conditionSpec(c.id);
    if (spec?.param.kind === 'number' && typeof c.n === 'number' && (c.n < spec.param.min || c.n > spec.param.max)) out.push(`${spec.param.label} for "${labelOf(c.id)}" must be ${spec.param.min}–${spec.param.max}.`);
  }
  const seen = new Set<string>();
  for (const c of rule.when) {
    const key = `${c.id}:${c.n ?? ''}:${c.role ?? ''}`;
    if (seen.has(key)) out.push(`"${labelOf(c.id)}" is in the rule twice.`);
    seen.add(key);
  }
  return out;
}

const labelOf = (id: string): string => (conditionSpec(id)?.label ?? id).replace('{n}', 'N').replace('{role}', 'player').replace('{move}', 'move');

/** Words for each carrier move (the `move` condition). */
export const RULE_MOVE_WORDS: Record<string, string> = { juke: 'juke', spin: 'spin move', stiffArm: 'stiff-arm', hurdle: 'hurdle', truck: 'truck' };

/** A condition in words: "a gain of 20+ yards", "caught by a TE". */
export function conditionWords(c: RuleCondition): string {
  const spec = conditionSpec(c.id);
  if (!spec) return c.id;
  const n = numOr(c);
  return spec.label
    .replace('{n}', String(Math.round(n)))
    .replace('{role}', roleOr(c, spec.param.kind === 'role' ? spec.param.default : 'OL'))
    .replace('{move}', RULE_MOVE_WORDS[RULE_MOVES[Math.max(0, Math.min(RULE_MOVES.length - 1, Math.round(n)))]!] ?? 'move');
}

/** An outcome in words. */
export function outcomeWords(o: CustomRule['then']): string {
  const spec = outcomeSpec(o.id);
  if (!spec) return o.id;
  const n = typeof o.n === 'number' ? o.n : spec.param.kind === 'number' ? spec.param.default : 0;
  return spec.label.replace('{n}', String(Math.round(n)));
}

/** The whole rule as a sentence: "When a lateral and the ball touches the ground: incomplete pass." */
export const customRuleWords = (rule: CustomRule): string =>
  `When ${rule.when.map(conditionWords).join(' and ') || '…'}: ${outcomeWords(rule.then)}.`;

/** Every condition id (for tests and the builder). */
export const CONDITION_IDS: readonly string[] = RULE_CONDITIONS.map((c) => c.id);
