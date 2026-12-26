/** The gear sheet's "Next gameplay" rows and their storage (src/game/next/). From the next snap. */
import '../../difficulty.css';
import { el } from '../../ui';
import type { KeyValue } from '../../teams/store';
import { NEXT_DRAWING } from '../../../game/next/drawing';
import { DEFAULT_NEXT_SETTINGS, NEXT_FEATURES, type NextFeature, type NextSettings } from '../../../game/next';

export const NEXT_STORE = {
  key: 'football-game.next-gameplay.v1',
  heading: 'Next gameplay',
  note: 'New on-field football, on in every game. Switch off any part you don\u2019t like in the games you play. From the next snap.',
  all: 'Next gameplay',
};

/** Stored text back as settings; anything unreadable is the default. */
export function parseNext(raw: string | null): NextSettings {
  if (!raw) return { ...DEFAULT_NEXT_SETTINGS, off: [] };
  try {
    const v = JSON.parse(raw) as { on?: unknown; off?: unknown } | null;
    const off = Array.isArray(v?.off) ? v.off.filter((x): x is string => typeof x === 'string') : [];
    return { on: v?.on === true, off };
  } catch { return { ...DEFAULT_NEXT_SETTINGS, off: [] }; }
}

export function loadNext(store: KeyValue | null): NextSettings {
  try { return parseNext(store?.getItem(NEXT_STORE.key) ?? null); } catch { return { ...DEFAULT_NEXT_SETTINGS, off: [] }; }
}

export function saveNext(store: KeyValue | null, s: NextSettings): void {
  try { store?.setItem(NEXT_STORE.key, JSON.stringify(s)); } catch { /* storage full or blocked: holds for this game */ }
}

/** The section: the master switch, then a switch for each feature that is ready and each one that only draws. */
export function nextPanel(initial: NextSettings, onChange: (s: NextSettings) => void, features: readonly NextFeature[] = NEXT_FEATURES): HTMLElement {
  let now: NextSettings = { on: initial.on, off: [...initial.off] };
  const row = (id: string, title: string, note: string, checked: boolean, set: (on: boolean) => void): HTMLElement => {
    const box = el('input', {});
    box.type = 'checkbox';
    box.id = `next-${id}`;
    box.checked = checked;
    box.addEventListener('change', () => { set(box.checked); onChange(now); });
    const label = el('label', { className: 'rr-name', text: title });
    label.htmlFor = box.id;
    return el('div', { className: 'rr-row' }, [el('div', { className: 'rr-head' }, [label, box]), el('p', { className: 'diff-blurb', text: note })]);
  };
  return el('div', { className: 'diff-panel diff-row next-panel' }, [
    el('h3', { className: 'diff-label', text: NEXT_STORE.heading }),
    row('all', NEXT_STORE.all, NEXT_STORE.note, now.on, (on) => { now = { ...now, on }; }),
    ...[...features.filter((f) => f.ready), ...NEXT_DRAWING].map((f) => row(f.id, f.title, f.note, !now.off.includes(f.id), (on) => {
      now = { ...now, off: on ? now.off.filter((x) => x !== f.id) : [...now.off, f.id] };
    })),
  ]);
}
