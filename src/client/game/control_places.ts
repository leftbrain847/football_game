/**
 * The controls' places, stored on this device (src/game/control_places.ts; J, 2026-12-11 and 2026-12-12): the moves
 * pad, the run stick, the throw stick and the camera dial, each where the player put it, per orientation, as fractions
 * of the screen, a run's layout and a pass's apart (a run's under the first key, as before the pass layout). The keys are
 * v2 (J, 2026-12-21, new thumb sides): places saved under v1 stay stored, unread. Placed in a
 * game (⚙ › Place controls, or a long press on a control before the snap); Settings has the note and Reset.
 */
import { el } from '../ui';
import type { KeyValue } from '../teams/store';
import { NO_PLACES, parsePlaces, type LayoutKind, type SavedPlaces } from '../../game/control_places';
import { throwStickOn } from '../../game/throw_method';

export const CONTROL_PLACES = {
  key: 'football-game.control-places.v2',
  passKey: 'football-game.control-places.pass.v2',
  heading: 'Controls layout',
  note: `Move the d-pad, the run stick${throwStickOn() ? ', the throw stick' : ''} and the camera dial anywhere: in a game, ⚙ › Place controls, or press and hold a control (not the dial) before the snap and drag it. Passes have their own layout: line up a pass, then Place controls.`,
  place: 'Place controls',
  placing: 'Drag a control to move it',
  done: 'Done',
  reset: 'Reset to defaults',
  resetDone: 'Back to the defaults',
  before: 'Place controls before your snap',
  noRoom: 'No room there: try another spot',
};

export function loadPlaces(store: KeyValue | null): SavedPlaces {
  try { return parsePlaces(store?.getItem(CONTROL_PLACES.key) ?? null); } catch { return { portrait: {}, landscape: {} }; }
}

export function savePlaces(store: KeyValue | null, p: SavedPlaces): void {
  try { store?.setItem(CONTROL_PLACES.key, JSON.stringify(p)); } catch { /* storage full or blocked: holds for this game */ }
}

/** Both layouts: a run's and a pass's. */
export type SavedLayouts = Record<LayoutKind, SavedPlaces>;

const keyOf = (kind: LayoutKind) => (kind === 'pass' ? CONTROL_PLACES.passKey : CONTROL_PLACES.key);

export function loadLayouts(store: KeyValue | null): SavedLayouts {
  const pass = (() => { try { return parsePlaces(store?.getItem(CONTROL_PLACES.passKey) ?? null); } catch { return { portrait: {}, landscape: {} }; } })();
  return { run: loadPlaces(store), pass };
}

export function saveLayout(store: KeyValue | null, kind: LayoutKind, p: SavedPlaces): void {
  try { store?.setItem(keyOf(kind), JSON.stringify(p)); } catch { /* storage full or blocked: holds for this game */ }
}

/** Every control back at its default (both orientations, a run's layout; `resetLayouts` for both). */
export function resetPlaces(store: KeyValue | null): SavedPlaces {
  savePlaces(store, NO_PLACES);
  saveLayout(store, 'pass', NO_PLACES);
  return { portrait: {}, landscape: {} };
}

/** Both layouts back at their defaults. */
export function resetLayouts(store: KeyValue | null): SavedLayouts {
  resetPlaces(store);
  return { run: { portrait: {}, landscape: {} }, pass: { portrait: {}, landscape: {} } };
}

/** Settings: how to place them, and Reset. */
export function controlPlacesPanel(store: KeyValue | null, onReset: () => void = () => {}): HTMLElement {
  const said = el('p', { className: 'diff-blurb', text: '' });
  const reset = el('button', { className: 'ghost small', text: CONTROL_PLACES.reset, onClick: () => { resetPlaces(store); said.textContent = CONTROL_PLACES.resetDone; onReset(); } });
  reset.type = 'button';
  return el('div', { className: 'diff-panel control-places-panel' }, [el('p', { className: 'diff-blurb', text: CONTROL_PLACES.note }), reset, said]);
}
