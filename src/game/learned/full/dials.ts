/**
 * The full-play test's two dials (J, 2027-01-02; docs/decisions/learned_matchups.md, "The two dials"), for each of the 22
 * men on his own: how much he has learned, and how strongly he follows his assignment. Pure: no DOM, no storage.
 */
import { CORE_MEN, type CoreMan } from '../core_plays';
import { ASSIGNMENTS, type Assignment } from '../drill';

/** Today's AI, or a mind as it was after this many practice reps (0: empty, every option worth exactly 0). */
export type Learning = 'ai' | 0 | 100 | 1000 | 5000 | 20_000;
export const LEARNINGS: readonly Learning[] = ['ai', 0, 100, 1000, 5000, 20_000];

export interface ManDials {
  learning: Learning;
  /** How strongly he follows his assignment (`drill.ts`): `none`, `epa`, then 25, 50, 75% and all of his pay for his job. */
  strength: Assignment;
  /** He goes on learning from the snaps you watch. */
  keeps: boolean;
}
export const AI_MAN: ManDials = { learning: 'ai', strength: 'line', keeps: false };

export type Dials = Record<string, ManDials>;
export const dialsOf = (d: Dials, id: string): ManDials => d[id] ?? AI_MAN;

/** Every man in `ids` (places) set to `to`, the others as they were (a new object: nothing is changed in place). */
export function setDials(d: Dials, ids: readonly string[], to: Partial<ManDials>): Dials {
  const out = { ...d };
  for (const id of ids) out[id] = { ...dialsOf(d, id), ...to };
  return out;
}

/** What the men picked share on a dial, or undefined when they differ. */
export function shared<K extends keyof ManDials>(d: Dials, ids: readonly string[], key: K): ManDials[K] | undefined {
  const first = ids[0] === undefined ? undefined : dialsOf(d, ids[0])[key];
  return ids.every((id) => dialsOf(d, id)[key] === first) ? first : undefined;
}

/** Dials someone stored: a man whose setting isn't whole is today's AI. */
export function readDials(v: unknown): Dials {
  const out: Dials = {};
  if (!v || typeof v !== 'object') return out;
  for (const [id, m] of Object.entries(v as Record<string, Partial<ManDials> | null>)) {
    if (!(CORE_MEN as readonly string[]).includes(id) || !m || !LEARNINGS.includes(m.learning!) || !ASSIGNMENTS.includes(m.strength!) || typeof m.keeps !== 'boolean') continue;
    out[id] = { learning: m.learning!, strength: m.strength!, keeps: m.keeps };
  }
  return out;
}

/** A man on the field: his place in the look (the same in every part of a play, and what the dials are kept by), his engine id, and where he lines up. */
export interface Spot { place: CoreMan; id: string; side: 'offense' | 'defense'; role: string; x: number; y: number }

/** The men you can set at once. */
export type GroupId = 'everyone' | 'offense' | 'defense' | 'qb' | 'back' | 'receivers' | 'line' | 'front' | 'backers' | 'secondary';
const GROUPS: Record<GroupId, readonly CoreMan[]> = {
  everyone: CORE_MEN,
  offense: ['QB', 'RB', 'X', 'H', 'Y', 'Z', 'LT', 'LG', 'C', 'RG', 'RT'],
  defense: ['DE_L', 'DT_L', 'DT_R', 'DE_R', 'LB_L', 'LB_M', 'LB_R', 'CB_L', 'NB', 'NB_L', 'NB_R', 'CB_R', 'S_L', 'S_R'],
  qb: ['QB'],
  back: ['RB'],
  receivers: ['X', 'H', 'Y', 'Z'],
  line: ['LT', 'LG', 'C', 'RG', 'RT'],
  front: ['DE_L', 'DT_L', 'DT_R', 'DE_R'],
  backers: ['LB_L', 'LB_M', 'LB_R'],
  secondary: ['CB_L', 'NB', 'NB_L', 'NB_R', 'CB_R', 'S_L', 'S_R'],
};
export const GROUP_IDS = Object.keys(GROUPS) as GroupId[];
/** A group's places, on the field or not: a man this part of the play leaves out is set too, and is ready when all 22 are on. */
export const groupOf = (g: GroupId): readonly CoreMan[] => GROUPS[g];

/** What the map calls him: LT, X, DE. */
export const shortName = (place: string): string => place.replace(/_[LMR]$/, '').replace('NB', 'N');

/** Where each man goes on a small map: rows by where he lines up, men in a row pushed apart to `gap` (shares of the width, 0 to 1). */
export function mapOf(spots: readonly Spot[], widthYds: number, gap = 0.108): Record<string, { x: number; row: number }> {
  const rowOf = (s: Spot): number => (s.side === 'defense' ? (s.role === 'S' ? 0 : s.role === 'DL' ? 2 : 1) : s.role === 'QB' || s.role === 'RB' || s.role === 'FB' ? 4 : 3);
  const out: Record<string, { x: number; row: number }> = {};
  for (let row = 0; row < 5; row++) {
    const men = spots.filter((s) => rowOf(s) === row).sort((a, b) => a.x - b.x || a.place.localeCompare(b.place)), n = men.length;
    const step = n > 1 ? Math.min(gap, (1 - gap) / (n - 1)) : gap, lo = step / 2, hi = 1 - step / 2;
    const xs = men.map((s) => Math.min(hi, Math.max(lo, s.x / widthYds)));
    // Two sweeps: right of the man before, then left of the man after, so nobody overlaps or leaves the map.
    for (let i = 1; i < n; i++) xs[i] = Math.max(xs[i]!, xs[i - 1]! + step);
    if (n) xs[n - 1] = Math.min(xs[n - 1]!, hi);
    for (let i = n - 2; i >= 0; i--) xs[i] = Math.min(xs[i]!, xs[i + 1]! - step);
    men.forEach((s, i) => { out[s.place] = { x: xs[i]!, row }; });
  }
  return out;
}
