/**
 * What a starter looks like, season by season: every team's starters at a position averaged, as the league's history
 * keeps them (`SeasonSummary.archetypes`, one short line a position a season, for as long as the league runs). Pure.
 */
import { POSITIONS, type Position } from '../../franchise/positions';
import type { SeasonSummary } from '../history';
import { INSIGHT_CONFIG } from './model';

/** The measures shown, in order. */
export const BODY_MEASURES = ['heightIn', 'weightLb', 'speed', 'strength'] as const;
export type BodyMeasure = (typeof BODY_MEASURES)[number];

type Line = Pick<SeasonSummary, 'year' | 'archetypes'>;

/** One position over the seasons (gaps where a season has no starter there): each measure's average, and how many starters. */
export interface BodyHistory { seasons: number[]; starters: (number | null)[]; by: Record<BodyMeasure, (number | null)[]> }

const sorted = (history: readonly Line[]): Line[] => [...history].sort((a, b) => a.year - b.year);

/** The positions the history has starters for, in the roster's order. */
export const bodyPositions = (history: readonly Line[]): Position[] => POSITIONS.filter((p) => history.some((h) => h.archetypes?.[p]));

export function bodyHistory(history: readonly Line[], pos: Position): BodyHistory {
  const hs = sorted(history), at = hs.map((h) => h.archetypes?.[pos] ?? null);
  return {
    seasons: hs.map((h) => h.year), starters: at.map((a) => a?.n ?? null),
    by: Object.fromEntries(BODY_MEASURES.map((m) => [m, at.map((a) => a?.[m] ?? null)])) as BodyHistory['by'],
  };
}

/** The first seasons against the last, averaged: null where an end has no starter. `span`: seasons in each end. */
export interface BodyEnds { pos: Position; span: number; then: Record<BodyMeasure, number | null>; now: Record<BodyMeasure, number | null> }

/** Every position's ends (the same seasons at each end as the Story's then and now). Empty under two seasons. */
export function bodyEnds(history: readonly Line[], ends = INSIGHT_CONFIG.endsSeasons): BodyEnds[] {
  const n = history.length;
  if (n < 2) return [];
  const span = Math.max(1, Math.min(ends, Math.floor(n / 2)));
  const mean = (vs: (number | null)[]): number | null => { const x = vs.filter((v): v is number => v !== null); return x.length ? x.reduce((a, b) => a + b, 0) / x.length : null; };
  return bodyPositions(history).map((pos) => {
    const b = bodyHistory(history, pos), of = (cut: (v: (number | null)[]) => (number | null)[]) => Object.fromEntries(BODY_MEASURES.map((m) => [m, mean(cut(b.by[m]))])) as BodyEnds['then'];
    return { pos, span, then: of((v) => v.slice(0, span)), now: of((v) => v.slice(-span)) };
  });
}
