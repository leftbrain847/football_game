/**
 * A house rule as one sentence, cut into the words a person can tap: "When there's a hurdle that caused a broken
 * tackle, the offense gets 3 points." Each token says what tapping it changes. Words only (no DOM); what a condition
 * or an outcome means is the engine's (`config/customRules.ts`), and its label is used for anything not named here.
 */
import { RULE_MOVES, RULE_MOVE_WORDS, conditionSpec, conditionWords, outcomeSpec, outcomeWords, type CustomRule, type RuleCondition } from '../../../../../engine/src';
import { PRACTICE, practiceCost } from '../../../../league/sandbox/practice';
import { ordinal } from '../../../../league/sandbox/tryit';
import { flipJoin, openRule, type OpenRule } from './joins';

/** What tapping a word changes: the rule's switch, a condition, its number, the word between two, the outcome, who it is for, its number. */
export type Tap =
  | { on: 'when' } | { on: 'part'; k: number } | { on: 'partN'; k: number } | { on: 'join'; k: number }
  | { on: 'then' } | { on: 'side' } | { on: 'thenN' };

export interface Word { text: string; tap: Tap | null; look: 'plain' | 'part' | 'join' | 'then' }

const an = (w: string): string => (/^[aeiou]/i.test(w) ? `an ${w}` : `a ${w}`);
/** Position short names said letter by letter: "an RB", "an OL", "a TE". */
const aRole = (r: string): string => (/^[AEFHILMNORSX]/.test(r) ? `an ${r}` : `a ${r}`);

const numOf = (c: RuleCondition): number => { const p = conditionSpec(c.id)?.param; return Math.round(c.n ?? (p?.kind === 'number' ? p.default : 0)); };
const roleOf = (c: RuleCondition): string => { const p = conditionSpec(c.id)?.param; return c.role ?? (p?.kind === 'role' ? p.default : ''); };
export const moveWord = (c: RuleCondition): string => RULE_MOVE_WORDS[RULE_MOVES[Math.max(0, Math.min(RULE_MOVES.length - 1, numOf(c)))]!] ?? 'move';

/** A condition's words: how it leads in after "when" or "and", what it is, and its number when that is tapped on its own. */
export function partWords(c: RuleCondition): { lead: string; text: string; num?: string } {
  const n = numOf(c);
  switch (c.id) {
    case 'groundBall': return { lead: '', text: 'the ball touches the ground' };
    case 'outOfBounds': return { lead: '', text: 'the carrier goes out of bounds' };
    case 'firstDownGained': return { lead: '', text: 'the play moves the chains' };
    case 'move': return { lead: 'there’s', text: an(moveWord(c)) };
    case 'gainAtLeast': return { lead: 'there’s', text: 'a gain of', num: `${n}+ yards` };
    case 'down': return { lead: 'it’s', text: `${ordinal(n)} down` };
    case 'distanceAtLeast': return { lead: 'there’s', text: `${n}+ yards to go` };
    case 'ownHalf': return { lead: 'it’s', text: 'in the offense’s own half' };
    case 'goalToGo': return { lead: 'it’s', text: 'goal to go' };
    case 'carrierIs': return { lead: '', text: 'the ball ends with', num: aRole(roleOf(c)) };
    case 'caughtBy': return { lead: '', text: 'the pass is caught by', num: aRole(roleOf(c)) };
    case 'tackledBy': return { lead: '', text: 'the tackle is made by', num: aRole(roleOf(c)) };
    // The engine's own words; a place ("inside the opponent 20") reads after "it's".
    default: { const text = conditionWords(c); return { lead: /^in(side)? /.test(text) ? 'it’s' : 'there’s', text }; }
  }
}

/** The outcome's words. `points`: whom they go to is a word of its own. */
export function thenWords(t: CustomRule['then']): { text: string; num?: string; points?: 'offense' | 'defense' } {
  const p = outcomeSpec(t.id)?.param, n = Math.round(t.n ?? (p?.kind === 'number' ? p.default : 0));
  switch (t.id) {
    case 'incomplete': return { text: 'it’s an incomplete pass' };
    case 'deadBall': return { text: 'the ball is dead where it is' };
    case 'turnover': return { text: 'the other team takes over at the spot' };
    case 'touchback': return { text: 'it’s a touchback for the defense' };
    case 'touchdown': return { text: 'it’s a touchdown' };
    case 'safety': return { text: 'it’s a safety' };
    case 'firstDown': return { text: 'it’s an automatic first down' };
    case 'replayDown': return { text: 'the down is replayed' };
    case 'penalty': return { text: 'the down is replayed from', num: `${n} yard${n === 1 ? '' : 's'} back` };
    case 'lossOfDown': return { text: 'the yards stand but the down is lost' };
    case 'offensePoints': return { points: 'offense', text: 'gets', num: `${n} point${n === 1 ? '' : 's'}` };
    case 'defensePoints': return { points: 'defense', text: 'gets', num: `${n} point${n === 1 ? '' : 's'}` };
    default: return { text: outcomeWords(t) };
  }
}

/** The sentence, word by tappable word. Joined by spaces, but none before a comma or a full stop. */
export function sentenceOf(rule: CustomRule, o: OpenRule = openRule(rule.when)): Word[] {
  const out: Word[] = [{ text: rule.off ? 'Off for now: when' : 'When', tap: { on: 'when' }, look: 'plain' }];
  let lead = '';
  o.parts.forEach((c, k) => {
    const caused = k > 0 && o.joins[k - 1] === 'caused', w = partWords(c);
    if (k) out.push({ text: caused ? 'that caused' : 'and', tap: { on: 'join', k: k - 1 }, look: 'join' });
    // "there's a hurdle and a broken tackle": the lead is said again only when it changes, never after "that caused".
    const say = !caused && w.lead && w.lead !== lead ? `${w.lead} ` : '';
    if (!caused) lead = w.lead;
    out.push({ text: say + w.text, tap: { on: 'part', k }, look: 'part' });
    if (w.num) out.push({ text: w.num, tap: { on: 'partN', k }, look: 'part' });
  });
  if (!o.parts.length) out.push({ text: '…', tap: null, look: 'plain' });
  out.push({ text: ',', tap: null, look: 'plain' });
  const t = thenWords(rule.then);
  if (t.points) out.push({ text: `the ${t.points}`, tap: { on: 'side' }, look: 'then' });
  out.push({ text: t.text, tap: { on: 'then' }, look: 'then' });
  if (t.num) out.push({ text: t.num, tap: { on: 'thenN' }, look: 'then' });
  out.push({ text: '.', tap: null, look: 'plain' });
  return out;
}

/** The sentence as plain text. */
export const plainSentence = (rule: CustomRule): string => sentenceOf(rule)
  .reduce((s, w) => s + (s && !/^[,.…]/.test(w.text) ? ' ' : '') + w.text, '');

const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** What the rule counts, under the sentence: the difference between "and" and "that caused" on this very rule, then what the outcome does. */
export function whatCounts(rule: CustomRule, o: OpenRule = openRule(rule.when)): string[] {
  const out: string[] = [];
  o.joins.forEach((j, k) => {
    if (j === 'caused') out.push(`${cap(moveCalled(o.parts[k]!))} has to beat the tackler it was aimed at. A tackle broken some other way doesn’t count.`);
    else if (flipJoin(o, k)) { const m = [o.parts[k]!, o.parts[k + 1]!].find((c) => c.id === 'move')!; out.push(`${cap(moveCalled(m))} and a broken tackle on the same snap, even if the one didn’t lead to the other. Tap “and” to make it “that caused”.`); }
  });
  if (!out.length && o.parts.length > 1) out.push('All of it on the same snap, in any order.');
  else if (o.parts.length > 2) out.push('The rest only has to be true of the same snap.');
  const help = outcomeSpec(rule.then.id)?.help;
  if (help) out.push(help);
  return out;
}
const moveCalled = (c: RuleCondition): string => `the ${moveWord(c)}`;

/** Why "that caused" can't stand here, in plain words. */
export const CAUSED_LIMIT = 'The game can trace one thing to what caused it so far: a move (a juke, spin, stiff-arm, hurdle or truck) that caused a broken tackle. Anything else goes together with “and”: both true of the same snap.';

const of100 = (v: number): string => `${Math.round(v * 100)}`;
/** The example the sizes are told by. */
export const PRACTICE_LEAD = `Fewer snaps, a shorter wait and a less certain answer. Say a rule really fires on ${of100(PRACTICE.exampleShare)} of every 100 snaps:`;
/** What a practice size costs in certainty; `teams`: a league's teams practice with it too. */
export function practiceWords(snaps: number, teams: boolean): string {
  const c = practiceCost(snaps), std = PRACTICE.standard.toLocaleString('en-US');
  const wait = c.wait === 1 ? 'the longest wait' : c.wait === 0.5 ? 'half the wait' : c.wait < 0.2 ? 'a tenth of the wait' : 'about a third of the wait';
  const luck = !teams ? '' : c.wait === 1 ? ' Teams learn the most from it.' : ` Teams need a payoff about ${+c.smallest.toFixed(1)} times as big to tell it from luck as they would with ${std}.`;
  return `You’d see ${of100(c.from)} to ${of100(c.to)}; ${wait}.${luck}`;
}
