/**
 * How a house rule's conditions go together: "and" (all of it on the same snap) or "that caused" (one brought the
 * other about). The engine keeps a rule as a flat list where "a move that caused a broken tackle" is one condition of
 * its own (`moveBeat`), so a saved rule needs nothing new; here that list is opened into its parts with a join between
 * each two (`openRule`), changed, and closed again (`closeRule`). Only the pairs the engine can judge (`CAUSES`) may be
 * joined by "that caused". Pure.
 */
import type { CustomRule, RuleCondition } from '../../../../../engine/src';

export type Join = 'and' | 'caused';

/** Pairs the engine can judge: `cause` then `result`, kept as the one condition `as` (which takes the cause's number). */
export const CAUSES: readonly { cause: string; result: string; as: string }[] = [
  { cause: 'move', result: 'brokenTackle', as: 'moveBeat' },
];

/** A rule's conditions opened up: `joins[k]` stands between `parts[k]` and `parts[k + 1]`. */
export interface OpenRule { parts: RuleCondition[]; joins: Join[] }

const pairOf = (a: RuleCondition | undefined, b: RuleCondition | undefined) => (a && b ? CAUSES.find((p) => p.cause === a.id && p.result === b.id) : undefined);

/** Is `parts[k]` already on either side of a "that caused"? */
const bound = (o: OpenRule, k: number): boolean => o.joins[k] === 'caused' || o.joins[k - 1] === 'caused';

/** Moves a cause and its result that stand apart side by side, so the word between them is there to tap ("and" has no order). */
function together(o: OpenRule): OpenRule {
  for (const p of CAUSES) {
    const a = o.parts.findIndex((c, k) => c.id === p.cause && !bound(o, k)), b = o.parts.findIndex((c, k) => c.id === p.result && !bound(o, k));
    if (a < 0 || b < 0 || Math.abs(a - b) === 1) continue;
    const from = Math.max(a, b), to = Math.min(a, b);
    // The later one is lifted out (both its joins are "and") and set down beside the earlier one, on a side no pair is broken by.
    const parts = [...o.parts], joins = [...o.joins], [c] = parts.splice(from, 1);
    joins.splice(from - 1, 1);
    parts.splice(to + 1, 0, c!);
    joins.splice(to, 0, 'and');
    return { parts, joins };
  }
  return o;
}

export function openRule(when: readonly RuleCondition[]): OpenRule {
  const parts: RuleCondition[] = [], joins: Join[] = [];
  for (const c of when) {
    if (parts.length) joins.push('and');
    const p = CAUSES.find((x) => x.as === c.id);
    if (p) { parts.push({ ...c, id: p.cause }, { id: p.result }); joins.push('caused'); } else parts.push({ ...c });
  }
  return together({ parts, joins });
}

/** Back to the engine's list. A "that caused" the engine can't judge is an "and". */
export function closeRule(o: OpenRule): RuleCondition[] {
  const out: RuleCondition[] = [];
  for (let k = 0; k < o.parts.length; k++) {
    const p = o.joins[k] === 'caused' ? pairOf(o.parts[k], o.parts[k + 1]) : undefined;
    if (p) { out.push({ ...o.parts[k]!, id: p.as }); k++; } else out.push({ ...o.parts[k]! });
  }
  return out;
}

/** The rule with the word at join `k` turned over, or null when "that caused" can't be judged there. */
export function flipJoin(o: OpenRule, k: number): OpenRule | null {
  if (o.joins[k] === 'caused') return { parts: o.parts, joins: o.joins.map((j, i) => (i === k ? 'and' : j)) };
  if (o.joins[k] === undefined || bound(o, k) || bound(o, k + 1)) return null;
  const caused = o.joins.map((j, i) => (i === k ? 'caused' as const : j));
  if (pairOf(o.parts[k], o.parts[k + 1])) return { parts: o.parts, joins: caused };
  if (!pairOf(o.parts[k + 1], o.parts[k])) return null;
  const parts = [...o.parts];
  [parts[k], parts[k + 1]] = [parts[k + 1]!, parts[k]!];
  return { parts, joins: caused };
}

/** What `parts[k]` could be said to have caused (catalogue ids): empty when nothing the engine can judge, or it is taken. */
export const resultsFor = (o: OpenRule, k: number): string[] => (bound(o, k) ? [] : CAUSES.filter((p) => p.cause === o.parts[k]?.id).map((p) => p.result));

/** Joins the engine can't judge any more fall back to "and". */
const settled = (o: OpenRule): OpenRule => ({ parts: o.parts, joins: o.joins.map((j, k) => (j === 'caused' && !pairOf(o.parts[k], o.parts[k + 1]) ? 'and' : j)) });

export const replacePart = (o: OpenRule, k: number, c: RuleCondition): OpenRule => settled({ parts: o.parts.map((x, i) => (i === k ? c : x)), joins: o.joins });

export const removePart = (o: OpenRule, k: number): OpenRule => {
  const joins = [...o.joins];
  // Out of the middle, the two left side by side are joined by "and"; an end takes its own join with it.
  if (k > 0 && k < o.parts.length - 1) joins.splice(k - 1, 2, 'and'); else joins.splice(Math.max(0, k - 1), 1);
  return settled({ parts: o.parts.filter((_, i) => i !== k), joins });
};

/** One more condition at the end; "caused" only where it can be judged. */
export const addPart = (o: OpenRule, c: RuleCondition, join: Join = 'and'): OpenRule => together(settled({ parts: [...o.parts, c], joins: o.parts.length ? [...o.joins, join] : [] }));

export const withOpen = (r: CustomRule, o: OpenRule): void => { r.when = closeRule(o); };

/** `parts[k]` becomes a cause with its result ("a move that caused a broken tackle", picked whole as the condition `c`). */
export function causeResult(o: OpenRule, k: number, c: RuleCondition): OpenRule {
  const p = CAUSES.find((x) => x.as === c.id);
  if (!p) return replacePart(o, k, c);
  const parts = [...o.parts], joins = [...o.joins];
  parts[k] = { ...c, id: p.cause };
  if (joins[k] === 'caused' && parts[k + 1]?.id === p.result) return { parts, joins };
  parts.splice(k + 1, 0, { id: p.result });
  joins.splice(k, 0, 'caused');
  return settled({ parts, joins });
}
