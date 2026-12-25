/**
 * "Every attribute as a column": the column list the roster, the draft room and a list card share, and how an
 * estimated cell reads ("62–74", one number once known, blank when nothing is known). Pure.
 */
import type { RatingKey } from '../../../engine/src';
import { PERSONALITY_KEYS } from '../config';
import type { Table } from './table';

/** Ratings in the order a scout reads them: the body's tools, the head, then the skills by side of the ball. */
export const RATING_ORDER: readonly RatingKey[] = [
  'speed', 'acceleration', 'agility', 'jumping', 'strength', 'awareness',
  'throwPower', 'throwAccuracy', 'ballSecurity', 'elusiveness', 'hands', 'routeRunning', 'passBlock', 'runBlock',
  'passRush', 'blockShedding', 'tackling', 'coverage', 'kickPower', 'kickAccuracy',
];

export interface AttributeColumnOptions {
  /** Show the team column (the explorer's whole league; a single team's roster leaves it out). */
  team?: boolean;
  /** Columns put right after the name (e.g. the draft room's pick or depth). */
  lead?: readonly string[];
  /** Columns added at the end (e.g. contract). */
  tail?: readonly string[];
}

/**
 * Every attribute the table has, in a fixed order: who he is (position, team, age), the summary (overall, potential),
 * the body, every rating, personality when any of it is known, then where he fits best. Ids the table lacks are left
 * out, so the same call serves prospects (no contracts) and veterans.
 */
export function attributeColumns(t: Pick<Table, 'col'>, o: AttributeColumnOptions = {}): string[] {
  const ids = [
    ...(o.lead ?? []), 'pos', ...(o.team ? ['team'] : []), 'age', 'ovr', 'pot', 'height', 'weight',
    ...RATING_ORDER, ...PERSONALITY_KEYS, 'bestPos', 'bestFit', ...(o.tail ?? []),
  ];
  const seen = new Set<string>();
  return ids.filter((id) => t.col.has(id) && !seen.has(id) && (seen.add(id), true));
}

/**
 * An estimate as text: "62–74" for a range, one number when the ends round to the same value, "" when nothing is
 * known (NaN). `fmt` formats each end (default: rounded).
 */
export function rangeText(lo: number, hi: number, fmt: (v: number) => string = (v) => String(Math.round(v))): string {
  if (Number.isNaN(lo) || Number.isNaN(hi)) return '';
  const a = fmt(Math.min(lo, hi)), b = fmt(Math.max(lo, hi));
  return a === b ? a : `${a}–${b}`;
}
