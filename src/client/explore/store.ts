/** Saved explorer views on this device (localStorage). Every stored view is re-checked on load; bad ones are dropped. */
import { DEFAULT_EXPLORE_CONFIG, parseView, saveView, type View } from '../../franchise/explore';
import type { KeyValue } from '../teams/store';
import { EXPLORE_UI } from './layout';

export function loadViews(store: KeyValue | null): View[] {
  if (!store) return [];
  try {
    const raw: unknown = JSON.parse(store.getItem(EXPLORE_UI.storageKey) ?? '[]');
    if (!Array.isArray(raw)) return [];
    return raw.map((x) => parseView(x)).flatMap((r) => (r.ok ? [r.view] : []));
  } catch { return []; }
}

/** Save (or replace by name); newest first. Returns the new list; throws if storage is missing or full. */
export function storeView(store: KeyValue | null, v: View): View[] {
  if (!store) throw new Error('This browser has no storage for saved views.');
  const list = saveView(loadViews(store), v);
  store.setItem(EXPLORE_UI.storageKey, JSON.stringify(list));
  return list;
}

export function deleteView(store: KeyValue | null, name: string): View[] {
  return putViews(store, loadViews(store).filter((v) => v.name !== name));
}

/** Replace the whole list (after a rename or reorder). Throws if storage is missing or full. */
export function putViews(store: KeyValue | null, list: readonly View[]): View[] {
  if (!store) throw new Error('This browser has no storage for saved views.');
  const out = list.slice(0, DEFAULT_EXPLORE_CONFIG.savedViewsMax);
  store.setItem(EXPLORE_UI.storageKey, JSON.stringify(out));
  return out;
}
