/**
 * The see-through HIKEs as page elements: one hit target over each HIKE drawn on a control before the snap
 * (`hikeSpots`, src/game/flick_throw.ts). They draw nothing themselves (the overlay draws HIKE). A press on one goes
 * on to the screen's own pointer handling, so a tap snaps, a long press picks the control up and a slingshot pull
 * still pulls. They are what a keyboard, a screen reader or the homepage clip (`demo/clip.json`, `.hike-spot`) reach.
 */
import { el } from '../ui';
import './hike_spots.css';

export interface HikeSpotLook {
  /** Each target's accessible name. */
  label: string;
}

export const HIKE_SPOT_LOOK: HikeSpotLook = { label: 'Hike' };

export interface HikeSpots {
  root: HTMLElement;
  /** Put one target over each spot (none hides them all); cheap to call every frame. */
  sync(spots: readonly { id: string; centre: { x: number; y: number }; r: number }[]): void;
}

/** `onHike` runs on Enter on a focused target (a pointer tap goes through the screen's own handlers instead). */
export function hikeSpots(onHike: () => void, look: HikeSpotLook = HIKE_SPOT_LOOK): HikeSpots {
  const root = el('div', { className: 'hike-spots' });
  const byId = new Map<string, { node: HTMLElement; key: string }>();
  const make = (id: string): HTMLElement => {
    // Not a <button>: the screen's pointer handling skips buttons, and a press here has to reach it.
    const node = el('div', { className: `hike-spot hike-spot-${id}` });
    node.setAttribute('role', 'button');
    node.setAttribute('tabindex', '0');
    node.setAttribute('aria-label', look.label);
    node.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      onHike();
    });
    root.appendChild(node);
    return node;
  };
  return {
    root,
    sync(spots) {
      const seen = new Set<string>();
      for (const s of spots) {
        seen.add(s.id);
        const d = Math.round(s.r * 2);
        const key = `${Math.round(s.centre.x - s.r)}|${Math.round(s.centre.y - s.r)}|${d}`;
        let e = byId.get(s.id);
        if (!e) byId.set(s.id, (e = { node: make(s.id), key: '' }));
        if (e.key === key) continue;
        e.key = key;
        const [left, top] = key.split('|');
        e.node.style.setProperty('left', `${left}px`);
        e.node.style.setProperty('top', `${top}px`);
        e.node.style.setProperty('width', `${d}px`);
        e.node.style.setProperty('height', `${d}px`);
      }
      for (const [id, e] of byId) {
        if (seen.has(id)) continue;
        e.node.remove();
        byId.delete(id);
      }
    },
  };
}
