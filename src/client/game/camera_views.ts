/**
 * The player's two camera views (a run's and a pass's; src/game/user_view.ts), kept per device in localStorage. Read
 * back through `parseViews` (anything broken: that kind's default); storage full or blocked keeps them for this game.
 * Not wired yet: the screen's gestures will set the views (docs/areas/game_screen.md, Next).
 */
import { parseViews, type CameraViews } from '../../game/user_view';
import type { CameraConfig } from '../../game/config';

/** The storage the views are kept in (localStorage, or a stand-in in tests). */
export interface ViewStore { getItem(key: string): string | null; setItem(key: string, value: string): void }

export const CAMERA_VIEWS_KEY = 'football-game.camera-views.v1';

/**
 * This device's storage, or null: reaching localStorage itself can throw (storage blocked, a sandboxed frame, some
 * private modes), not just reading from it. `reach` stands in for the browser's in tests.
 */
export function deviceStore(reach: () => ViewStore | null | undefined = () => globalThis.localStorage): ViewStore | null {
  try {
    return reach() ?? null;
  } catch {
    return null;
  }
}

export function loadViews(store: ViewStore | null, cfg: CameraConfig): CameraViews {
  try {
    const raw = store?.getItem(CAMERA_VIEWS_KEY);
    return parseViews(raw ? JSON.parse(raw) : null, cfg);
  } catch {
    return parseViews(null, cfg);
  }
}

export function saveViews(store: ViewStore | null, views: CameraViews): void {
  try { store?.setItem(CAMERA_VIEWS_KEY, JSON.stringify(views)); } catch { /* storage full or blocked: the views hold for this game */ }
}
