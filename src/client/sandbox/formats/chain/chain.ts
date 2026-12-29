/**
 * A house rule as a chain: what happens, what it caused or what else happened, and what the rule then does. Pure.
 * The engine's rule stays the truth and the save (`CustomRule`): the chain is only read from it and written back, so a
 * rule saved before opens as it is. A pair the engine can judge as cause and result is one engine condition
 * (`moveBeat`); every other pair is two conditions that both held on the snap ("and").
 */
import {
  RULE_CONDITIONS, RULE_MOVES, RULE_MOVE_WORDS, conditionSpec, conditionWords, outcomeSpec, outcomeWords,
  type CustomRule, type RuleCondition,
} from '../../../../../engine/src';

export type Join = 'and' | 'caused';
/** One card of the chain; `join` is how it hangs on the card before it (the first card's is never read). */
export interface Link { c: RuleCondition; join: Join }

/** The pairs the engine can judge as cause and result, and the one condition it judges each with. */
export const JUDGED_PAIRS: readonly { cause: string; result: string; as: string }[] = [
  { cause: 'move', result: 'brokenTackle', as: 'moveBeat' },
];

export const judged = (cause: RuleCondition, result: RuleCondition) => JUDGED_PAIRS.find((p) => p.cause === cause.id && p.result === result.id);

/** The engine's conditions as cards. */
export function chainOf(when: readonly RuleCondition[]): Link[] {
  return when.flatMap((c): Link[] => {
    const p = JUDGED_PAIRS.find((x) => x.as === c.id);
    return p ? [{ c: { ...c, id: p.cause }, join: 'and' }, { c: { id: p.result }, join: 'caused' }] : [{ c: { ...c }, join: 'and' }];
  });
}

/** Cards back to the engine's conditions. "That caused" on a pair the engine can't judge is kept as "and". */
export function whenOf(links: readonly Link[]): RuleCondition[] {
  const out: RuleCondition[] = [];
  for (let i = 0; i < links.length; i++) {
    const a = links[i]!, b = links[i + 1], p = b?.join === 'caused' ? judged(a.c, b.c) : undefined;
    if (p) { out.push({ ...a.c, id: p.as }); i++; } else out.push({ ...a.c });
  }
  return out;
}

/** Can the card at `i` be joined to the one before it with "that caused"? (Never when that one is itself a result.) */
export const canCause = (links: readonly Link[], i: number): boolean => i > 0 && links[i - 1]!.join !== 'caused' && !!judged(links[i - 1]!.c, links[i]!.c);
/** Would it be possible the other way round? */
export const canSwap = (links: readonly Link[], i: number): boolean => i > 0 && links[i - 1]!.join !== 'caused' && links[i + 1]?.join !== 'caused' && !!judged(links[i]!.c, links[i - 1]!.c);

/** The card in words, "an OL" not "a OL". */
export const partWords = (c: RuleCondition): string => conditionWords(c).replace(/\ba (?=(?:OL|RB|LB|S)\b)/g, 'an ');
export const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** Every pair "that caused" works for, in words. */
export const judgedWords = (): string => `a move (${RULE_MOVES.map((m) => RULE_MOVE_WORDS[m] ?? m).join(', ')}) that caused a broken tackle`;

/** Why "that caused" isn't offered between two cards. */
export const whyNotCaused = (cause: RuleCondition, result: RuleCondition): string =>
  `The game can’t tell yet whether “${partWords(cause)}” caused “${partWords(result)}”. It can judge ${judgedWords()}. Joined with “and”, both have to happen on the same snap.`;

const ORD = ['', '1st', '2nd', '3rd'];
/** Conditions that read as a clause of their own; every other one is a thing ("there is a catch"). */
const CLAUSES: Record<string, (c: RuleCondition) => string> = {
  groundBall: () => 'the ball touches the ground',
  outOfBounds: () => 'the carrier goes out of bounds',
  firstDownGained: () => 'the play moves the chains',
  down: (c) => { const n = Math.round(c.n ?? defaultOf('down')); return `it is ${ORD[n] ?? `${n}th`} down`; },
  distanceAtLeast: (c) => `there are ${Math.round(c.n ?? defaultOf('distanceAtLeast'))} or more yards to go`,
  goalToGo: () => 'it is goal to go',
  carrierIs: (c) => partWords(c),
  caughtBy: (c) => `the pass is ${partWords(c)}`,
  tackledBy: (c) => `the carrier is ${partWords(c)}`,
};
/** A condition as a clause, or null where it is a thing. A label that starts with "in" or "inside" says where the snap was. */
const clauseOf = (c: RuleCondition): string | null => CLAUSES[c.id]?.(c) ?? (/^in(side)? /.test(partWords(c)) ? `the snap is ${partWords(c)}` : null);
const defaultOf = (id: string): number => { const p = conditionSpec(id)?.param; return p?.kind === 'number' ? p.default : 0; };

const points = (n: number): string => `${n} extra point${n === 1 ? '' : 's'}`;
const OUTCOMES: Record<string, (n: number) => string> = {
  incomplete: () => 'the play counts as an incomplete pass',
  deadBall: () => 'the ball is dead where the play ended and the offense keeps it',
  turnover: () => 'the other team takes over where the play ended',
  touchback: () => 'the other team takes over at its touchback spot',
  touchdown: () => 'the offense scores a touchdown',
  safety: () => 'the defense scores a safety',
  firstDown: () => 'the offense gets a first down',
  replayDown: () => 'the down is played again',
  penalty: (n) => `the offense goes back ${n} yard${n === 1 ? '' : 's'} and plays the down again`,
  lossOfDown: () => 'the yards stand but the down is used up',
  offensePoints: (n) => `the offense gets ${points(n)}`,
  defensePoints: (n) => `the defense gets ${points(n)}`,
};

/** The whole rule as one plain sentence. */
export function ruleSentence(r: Pick<CustomRule, 'when' | 'then'>): string {
  const links = chainOf(r.when);
  if (!links.length) return 'Pick what has to happen, and the rule reads out here.';
  // Each cause with its result is one part; things in a row share one "there is".
  const parts: string[] = [];
  let thing = false;
  for (const l of links) {
    if (l.join === 'caused' && parts.length) { parts[parts.length - 1] += ` that caused ${partWords(l.c)}`; continue; }
    const clause = clauseOf(l.c);
    parts.push(clause ?? `${thing ? '' : 'there is '}${partWords(l.c)}`);
    thing = clause === null;
  }
  const last = parts.pop()!, comma = parts.length > 1 || parts.some((x) => x.includes(' that caused '));
  const s = `When ${parts.length ? `${parts.join(', ')}${comma ? ',' : ''} and ` : ''}${last}`;
  const spec = outcomeSpec(r.then.id), n = Math.round(r.then.n ?? (spec?.param.kind === 'number' ? spec.param.default : 0));
  return `${s}, ${OUTCOMES[r.then.id]?.(n) ?? outcomeWords(r.then)}.`;
}

/** Ids with sentence words of their own (tests hold these to the engine's catalogue). */
export const SENTENCE_IDS = { clauses: Object.keys(CLAUSES), outcomes: Object.keys(OUTCOMES) };

/** The picker's id for a card: each move is an entry of its own, so "hurdle" can be searched and picked in one tap. */
export const pickId = (c: RuleCondition): string => (c.id === 'move' ? `move:${Math.max(0, Math.min(RULE_MOVES.length - 1, Math.round(c.n ?? 0)))}` : c.id);
/** The card a picker id stands for, its number at the catalogue's default. */
export function condOf(id: string): RuleCondition {
  if (id.startsWith('move:')) return { id: 'move', n: Number(id.slice(5)) };
  const p = conditionSpec(id)?.param;
  return p?.kind === 'number' ? { id, n: p.default } : { id };
}

export const MOVE_GROUP = 'The carrier’s moves';
export interface ChainItem { id: string; label: string; help: string; group: string }
/**
 * What a card can be. `after`: the card before it; what that one can be judged to have caused comes first, under a
 * heading that says so. The engine's own cause-and-result conditions are not listed: they are made by joining two cards.
 */
export function chainItems(label: (l: string) => string, groups: readonly string[], after?: RuleCondition): ChainItem[] {
  const made = new Set(JUDGED_PAIRS.map((p) => p.as));
  const moves = RULE_MOVES.map((m, k) => ({ id: `move:${k}`, label: `a ${RULE_MOVE_WORDS[m] ?? m}`, help: 'The carrier made this move at least once.', group: MOVE_GROUP }));
  const rest = groups.flatMap((g) => RULE_CONDITIONS.filter((c) => c.group === g && c.id !== 'move' && !made.has(c.id)).map((c) => ({ id: c.id, label: label(c.label), help: c.help, group: g })));
  const all = [...moves, ...rest];
  if (!after) return all;
  const can = all.filter((x) => judged(after, condOf(x.id))), others = all.filter((x) => !can.includes(x));
  return [...can.map((x) => ({ ...x, group: `${capital(partWords(after))} can have caused` })), ...others];
}
