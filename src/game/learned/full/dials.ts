/**
 * The full-play test's two dials (J, 2027-01-02; docs/decisions/learned_matchups.md, "The two dials"), for each of the 22
 * men on his own: how much he has learned, and how strongly he follows his assignment. Pure: no DOM, no storage.
 */

/** Today's AI, or a mind as it was after this many practice reps (0: empty, every option worth exactly 0). */
export type Learning = 'ai' | 0 | 100 | 1000 | 5000 | 20_000;
export const LEARNINGS: readonly Learning[] = ['ai', 0, 100, 1000, 5000, 20_000];

/**
 * How strongly he follows his assignment. `off`: nothing is asked and nothing paid. A number is the share of his pay that
 * is for doing his job, the rest is EPA: 0 is EPA only, 1 is the job alone.
 */
export type Strength = 'off' | 0 | 0.25 | 0.5 | 0.75 | 1;
export const STRENGTHS: readonly Strength[] = ['off', 0, 0.25, 0.5, 0.75, 1];

export interface ManDials {
  learning: Learning;
  strength: Strength;
  /** He goes on learning from the snaps you watch. */
  keeps: boolean;
}
export const AI_MAN: ManDials = { learning: 'ai', strength: 1, keeps: false };

export type Dials = Record<string, ManDials>;
export const dialsOf = (d: Dials, id: string): ManDials => d[id] ?? AI_MAN;

/** Every man in `ids` set to `to`, the others as they were (a new object: nothing is changed in place). */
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
    if (!/^[od]\d{1,2}$/.test(id) || !m || !LEARNINGS.includes(m.learning!) || !STRENGTHS.includes(m.strength!) || typeof m.keeps !== 'boolean') continue;
    out[id] = { learning: m.learning!, strength: m.strength!, keeps: m.keeps };
  }
  return out;
}

/** A man as the dials need him: where he lines up and what he plays. */
export interface Spot { id: string; side: 'offense' | 'defense'; role: string; x: number; y: number }

/** The men you can set at once. */
export type GroupId = 'everyone' | 'offense' | 'defense' | 'qb' | 'back' | 'receivers' | 'line' | 'front' | 'backers' | 'secondary';
const GROUPS: Record<GroupId, (s: Spot) => boolean> = {
  everyone: () => true,
  offense: (s) => s.side === 'offense',
  defense: (s) => s.side === 'defense',
  qb: (s) => s.role === 'QB',
  back: (s) => s.role === 'RB' || s.role === 'FB',
  receivers: (s) => s.role === 'WR' || s.role === 'TE',
  line: (s) => s.role === 'OL',
  front: (s) => s.role === 'DL',
  backers: (s) => s.role === 'LB',
  secondary: (s) => s.role === 'CB' || s.role === 'S',
};
export const GROUP_IDS = Object.keys(GROUPS) as GroupId[];
export const groupOf = (g: GroupId, spots: readonly Spot[]): string[] => spots.filter(GROUPS[g]).map((s) => s.id);

/** Short names by where they line up: LT to RT, X, H and Z, DE and DT, the nickel back (N). */
export function namesOf(spots: readonly Spot[]): Record<string, string> {
  const out: Record<string, string> = {}, of = (role: string): Spot[] => spots.filter((s) => s.role === role).sort((a, b) => a.x - b.x);
  for (const s of spots) out[s.id] = s.role;
  const line = of('OL');
  if (line.length === 5) line.forEach((s, i) => { out[s.id] = ['LT', 'LG', 'C', 'RG', 'RT'][i]!; });
  const wide = of('WR');
  wide.forEach((s, i) => { out[s.id] = i === 0 ? 'X' : i === wide.length - 1 ? 'Z' : wide.length === 3 ? 'H' : `H${i}`; });
  const ends = of('TE');
  ends.forEach((s, i) => { out[s.id] = ends.length === 1 ? 'Y' : `Y${i + 1}`; });
  const front = of('DL');
  front.forEach((s, i) => { out[s.id] = i === 0 || i === front.length - 1 ? 'DE' : 'DT'; });
  const corners = of('CB');
  corners.forEach((s, i) => { if (i > 0 && i < corners.length - 1) out[s.id] = 'N'; });
  return out;
}

/** Where each man goes on a small map: rows by where he lines up, men in a row pushed apart to `gap` (shares of the width, 0 to 1). */
export function mapOf(spots: readonly Spot[], widthYds: number, gap = 0.108): Record<string, { x: number; row: number }> {
  const rowOf = (s: Spot): number => (s.side === 'defense' ? (s.role === 'S' ? 0 : s.role === 'DL' ? 2 : 1) : s.role === 'QB' || s.role === 'RB' || s.role === 'FB' ? 4 : 3);
  const out: Record<string, { x: number; row: number }> = {};
  for (let row = 0; row < 5; row++) {
    const men = spots.filter((s) => rowOf(s) === row).sort((a, b) => a.x - b.x || a.id.localeCompare(b.id)), n = men.length;
    const step = n > 1 ? Math.min(gap, (1 - gap) / (n - 1)) : gap, lo = step / 2, hi = 1 - step / 2;
    const xs = men.map((s) => Math.min(hi, Math.max(lo, s.x / widthYds)));
    // Two sweeps: right of the man before, then left of the man after, so nobody overlaps or leaves the map.
    for (let i = 1; i < n; i++) xs[i] = Math.max(xs[i]!, xs[i - 1]! + step);
    if (n) xs[n - 1] = Math.min(xs[n - 1]!, hi);
    for (let i = n - 2; i >= 0; i--) xs[i] = Math.min(xs[i]!, xs[i + 1]! - step);
    men.forEach((s, i) => { out[s.id] = { x: xs[i]!, row }; });
  }
  return out;
}
