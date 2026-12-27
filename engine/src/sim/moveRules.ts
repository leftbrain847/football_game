/**
 * What the league's house rules pay a carrier for each option he has on a tackler (`moves.ai.ev`, sim/aiMoves.ts): no
 * move, or one of the kinds. The rules are the same list the series scores with (`config.customRules`,
 * rules/custom.ts); this reads them before the play is over, so each condition is one of:
 *
 * - **his to decide**: `move` (the rule's kind is the one he sends, or one he already sent this carry) and
 *   `brokenTackle` (a move of his already beat a man, else the chance one is broken from here: certain when his move
 *   beats this man, `moves.ai.ev.brokeAnyway` otherwise, since tackles are also broken by contact alone);
 * - **settled already**: the down, the distance, the field position, a designed run, a scramble, a catch and who made
 *   it, who is carrying, yards already gained, and the things that can no longer happen once a man is running with
 *   the ball (a sack, an incompletion, an interception);
 * - **still open**: how the play ends (a touchdown, out of bounds, the final gain, a fumble, who makes the tackle, a
 *   lateral). He can't know these, so a rule that needs one is left out: he counts only what he can be sure of.
 *
 * Rules fire first-match, as in the series: an earlier rule that fires takes the play from the later ones. Only the
 * two outcomes that are points (`offensePoints`, `defensePoints`) are worth anything here; any other outcome counts as
 * 0 points (and still takes the play from later rules). Pure: no roll.
 *
 * An option is not one outcome: a move he plans beats the man, is sent and held, or is never sent (the man gets there
 * first, somebody else does, he is still recovering from his last move). `rulePay` weighs the rules over those three.
 */
import type { ResolvedConfig } from '../config/game';
import { DISK_ROLES, type DiskRole } from '../config/disk';
import { conditionSpec, outcomeSpec, RULE_MOVES, type CustomRule, type RuleCondition } from '../config/customRules';
import { AI_MOVE_KINDS, type AiMoveKind, type MoveKind } from '../config/moves';
import { passerOf, type PlayState, type Stone } from './state';

/** The carrier's options on a tackler: no move, or one kind (`DECISIONS.move` order). */
export type MoveOption = 'none' | AiMoveKind;
export const MOVE_OPTIONS: readonly MoveOption[] = ['none', ...AI_MOVE_KINDS];

/** What he knows of his own carry so far (`AiMoveMemory`). */
export interface CarrySoFar {
  sent: readonly MoveKind[];
  broke: boolean;
}

const numOf = (c: RuleCondition): number => {
  const spec = conditionSpec(c.id);
  return typeof c.n === 'number' && Number.isFinite(c.n) ? c.n : spec?.param.kind === 'number' ? spec.param.default : 0;
};
const roleOf = (c: RuleCondition, def: DiskRole): DiskRole => (c.role && (DISK_ROLES as readonly string[]).includes(c.role) ? c.role : def);

/**
 * The chance one condition holds at the whistle given what happens now: `sent` (the kind he gets off on this man, or
 * null: no move, or one never sent) and `broke` (the chance a tackle is broken from here). 1 or 0 when it is settled,
 * `null` when it is still open.
 */
export function conditionChance(c: RuleCondition, state: PlayState, carrier: Stone, sent: AiMoveKind | null, broke: number, soFar: CarrySoFar): number | null {
  const sit = state.situation;
  const pass = state.call.type === 'pass';
  const passer = passerOf(state);
  const caught = pass && carrier.id !== passer?.id;
  const yes = (b: boolean): number => (b ? 1 : 0);
  switch (c.id) {
    case 'move': {
      const kind = RULE_MOVES[Math.max(0, Math.min(RULE_MOVES.length - 1, Math.round(numOf(c))))]!;
      return yes(sent === kind || soFar.sent.includes(kind as MoveKind));
    }
    case 'brokenTackle': return soFar.broke ? 1 : broke;
    case 'run': return yes(state.call.type === 'run');
    case 'scramble': return yes(pass && carrier.id === passer?.id);
    case 'catch': return yes(caught);
    case 'caughtBy': return yes(caught && carrier.role === roleOf(c, 'TE'));
    case 'carrierIs': return yes(carrier.role === roleOf(c, 'OL'));
    case 'sack': case 'incomplete': case 'interception': return 0;
    case 'down': return yes(sit.down === Math.round(numOf(c)));
    case 'distanceAtLeast': return yes(sit.distance >= numOf(c));
    case 'redZone': return yes(sit.yardsToGoal <= 20);
    case 'ownHalf': return yes(sit.yardsToGoal > 50);
    case 'goalToGo': return yes(sit.distance >= sit.yardsToGoal);
    // Already past the mark: it holds unless he is driven back, which he doesn't plan for.
    case 'gainAtLeast': return carrier.pos.y - state.losY >= numOf(c) ? 1 : null;
    case 'firstDownGained': return carrier.pos.y - state.losY >= sit.distance ? 1 : null;
    default: return null;
  }
}

/** The points a rule's outcome is worth to the offense (`offensePoints` +, `defensePoints` −, as the series rounds them; anything else 0). */
export function rulePointsOf(rule: CustomRule): number {
  const id = rule.then.id, n = rule.then.n;
  if (id !== 'offensePoints' && id !== 'defensePoints') return 0;
  const pts = Math.max(0, Math.round(typeof n === 'number' && Number.isFinite(n) ? n : id === 'offensePoints' ? 1 : 2));
  return id === 'offensePoints' ? pts : -pts;
}

/** The points the house rules are expected to add for the offense at the whistle given what happens now (`conditionChance`). */
export function rulesWorth(state: PlayState, carrier: Stone, sent: AiMoveKind | null, broke: number, soFar: CarrySoFar, config: ResolvedConfig): number {
  let left = 1, pay = 0;
  for (const rule of config.customRules?.list ?? []) {
    if (rule.off || !rule.when.length || !outcomeSpec(rule.then.id)) continue;
    let p = 1;
    for (const c of rule.when) {
      const x = conditionChance(c, state, carrier, sent, broke, soFar);
      p = x === null ? 0 : p * x;
      if (p === 0) break;
    }
    pay += left * p * rulePointsOf(rule);
    left *= 1 - p;
  }
  return pay;
}

/** What can come of planning one kind on this man: he beats him, he sends it and is held, or it is never sent. They sum to 1. */
export interface MoveOdds {
  beat: number;
  held: number;
  unsent: number;
}

/**
 * The points the house rules are expected to add for the offense, by option: no move, or each kind weighed over its
 * three outcomes (`odds`). A tackle is broken for sure when he beats the man, and with chance `brokeAnyway` otherwise.
 * Zero for every option with no rules.
 */
export function rulePay(state: PlayState, carrier: Stone, odds: Readonly<Record<AiMoveKind, MoveOdds>>, soFar: CarrySoFar, config: ResolvedConfig): Record<MoveOption, number> {
  const anyway = config.moves.ai.ev.brokeAnyway;
  const none = rulesWorth(state, carrier, null, anyway, soFar, config);
  const out = { none } as Record<MoveOption, number>;
  for (const k of AI_MOVE_KINDS) {
    const o = odds[k];
    out[k] = o.beat * rulesWorth(state, carrier, k, 1, soFar, config) + o.held * rulesWorth(state, carrier, k, anyway, soFar, config) + o.unsent * none;
  }
  return out;
}
