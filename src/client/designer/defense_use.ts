/**
 * When your staff plays a defense in your book, in the designer: the chips (downs, yards to go, how often) and the words
 * for what they come to. The numbers are the ones the games use (`designsUsed`, src/league/adapt/defense_book.ts). Pure.
 */
import { DEFAULT_DEFENSE_USE, type DefenseBookEntry, type DefenseUse, type DefenseUseConfig, type DesignUsed } from '../../league/adapt/defense_book';

const ordinal = (n: number): string => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')}`;
const listed = (xs: readonly string[], and = 'and'): string => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} ${and} ${xs.at(-1)!}` : xs[0] ?? '');
const pct = (v: number): string => `${Math.round(v * 100)}%`;

/** A chip toggled in a list where none, or all, means any. */
export function toggled<T>(now: readonly T[] | undefined, x: T, all: readonly T[]): T[] | undefined {
  const next = all.filter((a) => (a === x) !== !!now?.includes(a));
  return next.length && next.length < all.length ? next : undefined;
}

/** A use with one of its choices changed (a choice of any is left out of the save). */
export function useWith(u: DefenseUse, change: { downs?: number[] | undefined; toGo?: string[] | undefined; often?: number }): DefenseUse {
  const next = { ...u, ...change };
  return { ...(next.downs ? { downs: next.downs } : {}), ...(next.toGo ? { toGo: next.toGo } : {}), often: next.often };
}

export const downLabel = (n: number): string => ordinal(n);

/** "on 3rd and 4th down with 7 or more to go" (empty: any). */
function whenWords(u: DefenseUse, cfg: DefenseUseConfig): string {
  const go = cfg.toGo.filter((g) => u.toGo?.includes(g.id)).map((g) => g.words);
  return `${u.downs ? ` on ${listed(u.downs.map(ordinal))} down` : ''}${go.length ? ` with ${listed(go, 'or')}` : ''}`;
}

/** Your staff's own or copied design, left to it: its coach weighs it against the plain call each snap (`pickDesign`), so there is no share to say. */
export const coachs = (e: Pick<DefenseBookEntry, 'use' | 'origin'>, learns: boolean): boolean => learns && e.origin !== 'user' && !e.use;
const LAST = 'Another defense comes first for your staff, so this one is played only when you call it. Set how often to change that';
/** `left`: whether your own designs leave any call it fits. */
export const coachsWords = (left: boolean): string => (left ? COACHS_WORDS : LAST);
const COACHS_WORDS = 'Left to your staff: it plays it when practice and film say it helps. Set how often to decide yourself';

/** How often a defense in your book is played, as it comes out beside the others: one line, for the list and its page. */
export function usedWords(e: Pick<DefenseBookEntry, 'use'>, used: DesignUsed, packs: readonly { id: string; label: string }[], cfg: DefenseUseConfig = DEFAULT_DEFENSE_USE): string {
  const some = used.on.length < packs.length ? `${listed(used.on.map((id) => packs.find((p) => p.id === id)?.label ?? id))} ` : '';
  if (e.use) {
    if (e.use.often <= 0) return 'Played only when you call it';
    if (!used.on.length) return 'Played only when you call it: this league has no down or package it fits';
    const share = used.max >= 1 ? `every ${some}call` : `${pct(used.max)} of its ${some}calls`;
    const less = used.max - used.min > 0.005 ? `, ${pct(used.min)} where your other defenses want the same snaps` : used.max < e.use.often - 0.005 ? `, not ${pct(e.use.often)}: your other defenses want the same snaps` : '';
    return `Your staff plays it on ${share}${whenWords(e.use, cfg)}${less}`;
  }
  if (!used.on.length) return LAST;
  return used.min >= 1 ? `Your staff plays it on every ${some}call` : `Your staff plays it on the ${some}calls your other defenses leave`;
}
