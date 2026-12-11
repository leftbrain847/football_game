/**
 * The Film Room's lineage and rule-era filters, as the plain season ranges and program sets the listing reads. Pure.
 *
 * - Lineage: a play and every copy or mutation of it. A copy is the same program run by another team (the same
 *   `p:<id>` in the index), so the set is the program and every program grown from it, down the books' `parent`
 *   links (the `books` chunks, kept forever, decoded with `booksOf`: any season's playbooks).
 * - Rule eras: the seasons played under one rulebook, from the rules each season's rollup records.
 */
import type { BookEntry } from '../adapt/staff';
import { ruleDiff, type SeasonRollup } from '../warehouse';

/** A season's playbooks as `booksOf` decodes a `books` chunk (or a live world's staffs' books): team → entries. */
export type SeasonBookEntries = Readonly<Record<string, readonly (Pick<BookEntry, 'parent'> & { program: Pick<BookEntry['program'], 'id'> })[]>>;

/** Child program id → the program it grew from, over every season's books. */
export function lineageTree(books: readonly SeasonBookEntries[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const b of books) for (const entries of Object.values(b)) for (const e of entries) {
    const id = e.program.id;
    if (e.parent && e.parent !== id && !out.has(id)) out.set(id, e.parent);
  }
  return out;
}

/** The program and every program grown from it (children, their children…), sorted. */
export function lineageOf(tree: ReadonlyMap<string, string>, root: string): string[] {
  const kids = new Map<string, string[]>();
  for (const [c, p] of tree) (kids.get(p) ?? kids.set(p, []).get(p)!).push(c);
  const out = new Set([root]), todo = [root];
  while (todo.length) for (const c of kids.get(todo.pop()!) ?? []) if (!out.has(c)) { out.add(c); todo.push(c); }
  return [...out].sort();
}

/** The index's name for a program id (`p:<id>`, as `programName` writes a league program). */
export const programIndexName = (id: string): string => `p:${id}`;

export interface RuleEra {
  from: number;
  to: number;
  /** The season its rules took effect (the era's first; null: the first era the rollups know). */
  change: number | null;
}

/** The seasons under each rulebook, in order: a new era starts in each season whose rules differ from the season before's. */
export function ruleEras(rollups: readonly Pick<SeasonRollup, 'season' | 'rules'>[]): RuleEra[] {
  const rs = [...rollups].sort((a, b) => a.season - b.season), out: RuleEra[] = [];
  rs.forEach((r, i) => {
    const cur = out[out.length - 1];
    if (cur && !ruleDiff(rs[i - 1]!.rules, r.rules).length) cur.to = r.season;
    else out.push({ from: r.season, to: r.season, change: i ? r.season : null });
  });
  return out;
}

/** The seasons just before a rule change (the era it ended) or from it (the era it began); null: no change that season. */
export function ruleEraSeasons(rollups: readonly Pick<SeasonRollup, 'season' | 'rules'>[], change: number, side: 'before' | 'after'): { from: number; to: number } | null {
  const eras = ruleEras(rollups), k = eras.findIndex((e) => e.change === change);
  if (k < 0) return null;
  const e = side === 'after' ? eras[k]! : eras[k - 1];
  return e ? { from: e.from, to: e.to } : null;
}
