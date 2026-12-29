/**
 * What the league's house rules pay a carrier for each option he has on a tackler (`moves.ai.ev`, sim/aiMoves.ts): no
 * move, or one of the kinds. The rules are the same list the series scores with (`config.customRules`,
 * rules/custom.ts); this reads them before the play is over, so each condition is one of:
 *
 * - **his to decide**: `move` (the rule's kind is the one he sends, or one already sent this play) and `brokenTackle`
 *   (a tackle already broken this play, by anyone's miss or move, else the chance one is broken from here: certain
 *   when his move beats this man, `moves.ai.ev.brokeHeld` when it is sent and held, `brokeAnyway` with no move);
 * - **settled already** (`PlaySoFar`, kept from the play's own events tick by tick: `noteSoFar`): a scramble, a forward or
 *   backward pass, a catch, who made it and whether behind the line, a lateral thrown and caught, the moves sent; and
 *   from the situation: the down, the distance, the field position, a designed run, who is carrying, yards
 *   already gained, and the things that can no longer happen once a man is running with the ball (a sack, an
 *   incompletion, an interception, a first pass or catch);
 * - **still open**: how the play ends (a touchdown, out of bounds, the final gain, a fumble, who makes the tackle) and,
 *   where engine carriers may lateral, a lateral that hasn't happened.
 *
 * Rules fire first-match, as in the series. A rule that cannot fire (a settled condition is false) is passed over. A
 * rule that still could, but hangs on an open condition, **stops the count there**: he can't know whether it will take
 * the play from the rules after it, so neither it nor any later rule pays him anything. Only the two outcomes that are
 * points (`offensePoints`, `defensePoints`) are worth anything; any other outcome counts as 0 points (and still takes
 * the play from later rules). Pure: no roll.
 *
 * An option is not one outcome: a move he plans beats the man, is sent and held, or is never sent (the man gets there
 * first, somebody else does, he is still recovering from his last move). `rulePay` weighs the rules over those three.
 */
import type { ResolvedConfig } from '../config/game';
import { DISK_ROLES, type DiskRole } from '../config/disk';
import { conditionSpec, outcomeSpec, RULE_MOVES, type CustomRule, type RuleCondition } from '../config/customRules';
import { AI_MOVE_KINDS, type AiMoveKind, type EvMeasured, type MoveKind } from '../config/moves';
import { passerOf, type PlaySoFar, type PlayState, type SimEvent, type Stone } from './state';

/** The measured table the chooser reads: `moves.ai.ev`'s own, or the one measured with `moves.contact` on while it is. */
export const evMeasured = (config: ResolvedConfig): EvMeasured => (config.moves.contact.enabled ? config.moves.ai.ev.contact : config.moves.ai.ev);

/** The carrier's options on a tackler: no move, or one kind (`DECISIONS.move` order). */
export type MoveOption = 'none' | AiMoveKind;
export const MOVE_OPTIONS: readonly MoveOption[] = ['none', ...AI_MOVE_KINDS];

/** Nothing has happened yet. */
export const NO_PLAY: PlaySoFar = { sent: [], broke: false, scramble: false, forwardPass: false, backwardPass: false, caughtBy: [], catchBehindLine: false, lateral: false, lateralCaught: false, lateralTo: null };

/**
 * The play so far with these events added (the same reading as rules/custom.ts `playFacts`). `state`: the play after
 * the tick that emitted them (the ball still in the air on the tick of a throw).
 */
export function soFarWith(soFar: PlaySoFar, events: readonly SimEvent[], state: PlayState, keepBeat = false): PlaySoFar {
  let f = soFar;
  const set = (x: Partial<PlaySoFar>): void => { f = { ...f, ...x }; };
  for (const e of events) {
    switch (e.type) {
      case 'throw': {
        const passer = passerOf(state);
        const releaseY = state.ball.status === 'inFlight' && !state.ball.lateral ? state.ball.from.y : (passer?.pos.y ?? state.losY);
        set(e.target.y <= releaseY ? { backwardPass: true } : { forwardPass: true });
        break;
      }
      case 'lateral': set({ lateral: true, lateralTo: e.toId }); break;
      case 'catch':
        if (f.lateralTo && e.receiverId === f.lateralTo) set({ lateralCaught: true, lateralTo: null });
        else {
          const role = state.disks.find((d) => d.id === e.receiverId)?.role;
          set({ ...(role ? { caughtBy: [...f.caughtBy, role] } : {}), ...(e.yards < 0 ? { catchBehindLine: true } : {}) });
        }
        break;
      case 'scramble': if (!f.scramble) set({ scramble: true }); break;
      case 'brokenTackle': if (!f.broke) set({ broke: true }); break;
      case 'move':
        if (!f.sent.includes(e.move)) set({ sent: [...f.sent, e.move] });
        if (keepBeat && e.outcome === 'beat' && !f.beat?.includes(e.move)) set({ beat: [...(f.beat ?? []), e.move] });
        break;
      default: break;
    }
  }
  return f;
}

/** Hook for the tick (`sim/step.ts`), with `moves.ai.ev` on only: the tick's own events (from `from` on) added to `state.soFar`. */
export function noteSoFar(state: PlayState, from: number, config: ResolvedConfig): PlayState {
  if (!config.moves.ai.ev.enabled || state.events.length <= from) return state;
  const before = state.soFar ?? NO_PLAY;
  const after = soFarWith(before, state.events.slice(from), state, (config.customRules?.list ?? []).some((r) => !r.off && r.when.some((c) => c.id === 'moveBeat')));
  return after === before ? state : { ...state, soFar: after };
}

const numOf = (c: RuleCondition): number => {
  const spec = conditionSpec(c.id);
  return typeof c.n === 'number' && Number.isFinite(c.n) ? c.n : spec?.param.kind === 'number' ? spec.param.default : 0;
};
const roleOf = (c: RuleCondition, def: DiskRole): DiskRole => (c.role && (DISK_ROLES as readonly string[]).includes(c.role) ? c.role : def);

/**
 * The chance one condition holds at the whistle given what happens now: `sent` (the kind he gets off on this man, or
 * null: no move, or one never sent) and `broke` (the chance a tackle is broken from here). 1 or 0 when it is settled,
 * `null` when it is still open. `beats`: the move he sends beats this man.
 */
export function conditionChance(c: RuleCondition, state: PlayState, carrier: Stone, sent: AiMoveKind | null, broke: number, soFar: PlaySoFar, config?: ResolvedConfig, beats = false): number | null {
  const sit = state.situation;
  const yes = (b: boolean): number => (b ? 1 : 0);
  // A lateral that hasn't happened: open where engine carriers may toss one, else it won't.
  const mayLateral = !!config && config.yac.lateral.enabled && config.yac.lateral.aiChancePerTick > 0;
  switch (c.id) {
    case 'move': {
      const kind = RULE_MOVES[Math.max(0, Math.min(RULE_MOVES.length - 1, Math.round(numOf(c))))]!;
      return yes(sent === kind || soFar.sent.includes(kind as MoveKind));
    }
    case 'moveBeat': {
      const kind = RULE_MOVES[Math.max(0, Math.min(RULE_MOVES.length - 1, Math.round(numOf(c))))]!;
      return yes((beats && sent === kind) || !!soFar.beat?.includes(kind as MoveKind));
    }
    case 'brokenTackle': return soFar.broke ? 1 : broke;
    case 'run': return yes(state.call.type === 'run');
    case 'scramble': return yes(soFar.scramble);
    case 'forwardPass': return yes(soFar.forwardPass);
    case 'backwardPass': return yes(soFar.backwardPass);
    case 'catch': return yes(soFar.caughtBy.length > 0);
    case 'caughtBy': return yes(soFar.caughtBy.includes(roleOf(c, 'TE')));
    case 'catchBehindLine': return yes(soFar.catchBehindLine);
    case 'lateral': return soFar.lateral ? 1 : mayLateral ? null : 0;
    case 'lateralCaught': return soFar.lateralCaught ? 1 : mayLateral ? null : 0;
    // Who holds it last: him, unless he may toss it on.
    case 'carrierIs': return mayLateral ? null : yes(carrier.role === roleOf(c, 'OL'));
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

/**
 * The points the house rules are expected to add for the offense at the whistle given what happens now
 * (`conditionChance`). First match; a rule that could still fire but hangs on an open condition stops the count.
 */
export function rulesWorth(state: PlayState, carrier: Stone, sent: AiMoveKind | null, broke: number, soFar: PlaySoFar, config: ResolvedConfig, beats = false): number {
  let left = 1, pay = 0;
  for (const rule of config.customRules?.list ?? []) {
    if (rule.off || !rule.when.length || !outcomeSpec(rule.then.id)) continue;
    let p = 1, open = false;
    for (const c of rule.when) {
      const x = conditionChance(c, state, carrier, sent, broke, soFar, config, beats);
      if (x === null) open = true;
      else p *= x;
      if (p === 0) break;
    }
    if (p === 0) continue;
    if (open) break;
    pay += left * p * rulePointsOf(rule);
    left *= 1 - p;
    if (left <= 0) break;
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
 * three outcomes (`odds`). A tackle is broken for sure when he beats the man, with chance `brokeHeld` when he is held
 * and `brokeAnyway` when no move is sent. Zero for every option with no rules.
 */
export function rulePay(state: PlayState, carrier: Stone, odds: Readonly<Record<AiMoveKind, MoveOdds>>, soFar: PlaySoFar, config: ResolvedConfig): Record<MoveOption, number> {
  const E = evMeasured(config);
  const none = rulesWorth(state, carrier, null, E.brokeAnyway, soFar, config);
  const out = { none } as Record<MoveOption, number>;
  for (const k of AI_MOVE_KINDS) {
    const o = odds[k];
    out[k] = o.beat * rulesWorth(state, carrier, k, 1, soFar, config, true) + o.held * rulesWorth(state, carrier, k, E.brokeHeld, soFar, config) + o.unsent * none;
  }
  return out;
}
