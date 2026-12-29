/**
 * A house rule's conditions as a person joins them: each one linked to the one before by "and" (both happened on the
 * play) or "that caused" (the first made the second happen; J, 2026-12-28). The engine judges a cause only where it has
 * a condition for the pair (`CAUSES`: today a carrier's move that caused a broken tackle, `moveBeat`), so that is the
 * only pair offered; every other pair stays "and", and the screen says so. Nothing new is saved: a joined pair is the
 * engine's own condition, and every rule saved before opens as it was. Also the rule as one plain sentence. Pure.
 */
import {
  RULE_MOVES, RULE_MOVE_WORDS, conditionSpec, conditionWords, outcomeSpec, type CustomRule, type DiskRole, type RuleCondition,
} from '../../../../../engine/src';

export type Link = 'and' | 'caused';
export interface RulePart {
  cond: RuleCondition;
  /** How it is joined to the part before it (the first part's is not read). */
  link: Link;
}

/** The pairs the engine can judge cause for: a play with `cause` and `result` is `as` when the first made the second happen. */
export const CAUSES: readonly { cause: string; result: string; as: string }[] = [{ cause: 'move', result: 'brokenTackle', as: 'moveBeat' }];

/** Conditions that hold a cause inside them: shown as two joined parts, so never offered as one in a list. */
export const JOINED_IDS: readonly string[] = CAUSES.map((c) => c.as);

const same = (c: RuleCondition, id: string): RuleCondition => ({ ...c, id });

export const partsOf = (when: readonly RuleCondition[]): RulePart[] => when.flatMap((c): RulePart[] => {
  const p = CAUSES.find((x) => x.as === c.id);
  return p ? [{ cond: same(c, p.cause), link: 'and' }, { cond: { id: p.result }, link: 'caused' }] : [{ cond: { ...c }, link: 'and' }];
});

/** Could `b` be judged as caused by `a`? */
export const canCause = (a: RuleCondition, b: RuleCondition): boolean => CAUSES.some((x) => x.cause === a.id && x.result === b.id);

/** The engine's conditions for these parts. A "that caused" the engine can't judge is read as "and". */
export function whenOf(parts: readonly RulePart[]): RuleCondition[] {
  const out: RuleCondition[] = [];
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i]!, next = parts[i + 1];
    const pair = next?.link === 'caused' ? CAUSES.find((x) => x.cause === p.cond.id && x.result === next.cond.id) : undefined;
    if (pair) { out.push(same(p.cond, pair.as)); i++; } else out.push({ ...p.cond });
  }
  return out;
}

/** Every "that caused" the engine can't judge (any more: a part was changed or taken away) set back to "and". */
export const settled = (parts: readonly RulePart[]): RulePart[] => parts.map((p, i) => (p.link === 'caused' && !(i > 0 && canCause(parts[i - 1]!.cond, p.cond)) ? { ...p, link: 'and' } : p));

/**
 * Tap the word between part `i - 1` and part `i`. "that caused" goes back to "and"; "and" becomes "that caused" where
 * the engine can judge it, the two swapped first when they stand the wrong way round (a broken tackle and a hurdle).
 * null: it can't judge this pair, so it stays "and".
 */
export function flipLink(parts: readonly RulePart[], i: number): RulePart[] | null {
  const a = parts[i - 1], b = parts[i];
  if (!a || !b) return null;
  const out = parts.map((p) => ({ ...p }));
  if (b.link === 'caused') { out[i]!.link = 'and'; return out; }
  if (canCause(a.cond, b.cond)) { out[i]!.link = 'caused'; return settled(out); }
  // The wrong way round, and the first of them not itself the end of another pair.
  if (canCause(b.cond, a.cond) && a.link !== 'caused') { out[i - 1] = { cond: b.cond, link: a.link }; out[i] = { cond: a.cond, link: 'caused' }; return settled(out); }
  return null;
}

export const ROLE_WORDS: Record<DiskRole, string> = {
  QB: 'a quarterback', WR: 'a wide receiver', RB: 'a running back', TE: 'a tight end', OL: 'an offensive lineman',
  DEF: 'a defender', DL: 'a defensive lineman', LB: 'a linebacker', CB: 'a cornerback', S: 'a safety',
};

const numberOf = (c: { id: string; n?: number }, spec = conditionSpec(c.id)): number => Math.round(c.n ?? (spec?.param.kind === 'number' ? spec.param.default : 0));
const moveOf = (c: RuleCondition): string => `a ${RULE_MOVE_WORDS[RULE_MOVES[Math.max(0, Math.min(RULE_MOVES.length - 1, numberOf(c)))]!] ?? 'move'}`;
const nth = (n: number): string => `${n}${['th', 'st', 'nd', 'rd'][n] ?? 'th'}`;

/** Each condition as a clause that reads after "When"; one with none here is a place on the field, read off its label. */
const CLAUSES: Record<string, (c: RuleCondition) => string> = {
  lateral: () => 'someone tosses a lateral', lateralCaught: () => 'a lateral is caught', droppedLateral: () => 'a lateral is dropped',
  forwardPass: () => 'a forward pass is thrown', backwardPass: () => 'a backward pass is thrown', catch: () => 'a pass is caught',
  catchBehindLine: () => 'a pass is caught behind the line', run: () => 'the play is a designed run', scramble: () => 'the quarterback scrambles',
  sack: () => 'the quarterback is sacked', brokenTackle: () => 'a tackle is broken', move: (c) => `the ball carrier tries ${moveOf(c)}`,
  moveBeat: (c) => `${moveOf(c)} causes a broken tackle`, groundBall: () => 'the ball touches the ground', incomplete: () => 'a pass falls incomplete',
  fumble: () => 'the ball is fumbled', fumbleLost: () => 'a fumble is lost', interception: () => 'a pass is intercepted', touchdown: () => 'the offense scores a touchdown',
  outOfBounds: () => 'the carrier goes out of bounds', lossOfYards: () => 'the play loses yards', gainAtLeast: (c) => `the play gains ${numberOf(c)}+ yards`,
  firstDownGained: () => 'the play moves the chains', down: (c) => `it’s ${nth(numberOf(c))} down`, distanceAtLeast: (c) => `there are ${numberOf(c)}+ yards to go`,
  ownHalf: () => 'the snap is in the offense’s own half', goalToGo: () => 'it’s goal to go',
  carrierIs: (c) => `the ball ends with ${ROLE_WORDS[c.role ?? 'OL']}`, caughtBy: (c) => `${ROLE_WORDS[c.role ?? 'TE']} catches a pass`, tackledBy: (c) => `${ROLE_WORDS[c.role ?? 'CB']} makes the tackle`,
};

const points = (n: number): string => `${n}\u00a0extra point${n === 1 ? '' : 's'}`;
const RESULTS: Record<string, (n: number) => string> = {
  incomplete: () => 'the play counts as an incomplete pass', deadBall: () => 'the offense keeps the ball where the play ended, with no score or turnover',
  turnover: () => 'the other team takes over on the spot', touchback: () => 'the other team takes over at its touchback spot',
  touchdown: () => 'it counts as a touchdown', safety: () => 'it counts as a safety', firstDown: () => 'it’s an automatic first down', replayDown: () => 'the down is replayed',
  penalty: (n) => `the offense goes back ${n} yard${n === 1 ? '' : 's'} and replays the down`, lossOfDown: () => 'the yards stand but the down is used up',
  offensePoints: (n) => `the offense gets ${points(n)}`, defensePoints: (n) => `the defense gets ${points(n)}`,
};

export const clauseOf = (c: RuleCondition): string => CLAUSES[c.id]?.(c) ?? (conditionSpec(c.id) ? `the snap is ${conditionWords(c)}` : c.id);
export function resultOf(o: CustomRule['then']): string {
  const spec = outcomeSpec(o.id);
  return RESULTS[o.id]?.(Math.round(o.n ?? (spec?.param.kind === 'number' ? spec.param.default : 0))) ?? o.id;
}

/** "a", "a and b", "a, b and c". */
export const listed = (xs: readonly string[]): string => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]!}`);

/** The rule as one plain sentence: "When a hurdle causes a broken tackle, the offense gets 3 extra points." */
export const plainRule = (r: Pick<CustomRule, 'when' | 'then'>): string => `When ${listed(r.when.map(clauseOf)) || '…'}, ${resultOf(r.then)}.`;
