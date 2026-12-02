/**
 * Saved explorer views kept in the franchise save (`extra.explore.views`, added by save version 2), so a franchise's
 * views travel with it through export and import. Every stored view is re-checked on read; bad ones are dropped.
 */
import type { FranchiseState } from '../types';
import { parseView, saveView, type View } from './view';

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** The franchise's saved views, newest first. */
export function savedViewsOf(state: FranchiseState): View[] {
  const x = state.extra?.['explore'], raw = isObj(x) && Array.isArray(x['views']) ? (x['views'] as unknown[]) : [];
  return raw.map((v) => parseView(v)).flatMap((r) => (r.ok ? [r.view] : []));
}

const withViews = (state: FranchiseState, views: View[]): FranchiseState => {
  const x = state.extra?.['explore'];
  return { ...state, extra: { ...state.extra, explore: { ...(isObj(x) ? x : {}), views } } };
};

/** Save a view (replacing one with the same name). */
export const storeSavedView = (state: FranchiseState, v: View): FranchiseState => withViews(state, saveView(savedViewsOf(state), v));

/** Delete a saved view by name. */
export const deleteSavedView = (state: FranchiseState, name: string): FranchiseState => withViews(state, savedViewsOf(state).filter((v) => v.name !== name));
