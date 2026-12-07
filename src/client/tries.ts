/**
 * The try after a touchdown in games you play on the game screen: XFL (no kick: go for 1 from the 2, 2 from the 5 or
 * 3 from the 10, the engine's `sport.conversion.tiered`) or none (a touchdown is six; the screen has no kicking game).
 * Stored in localStorage; read when a quick game opens. A league game (Exhibition, a season game, the play test) plays
 * its league's rule instead (the commissioner's `tries`; `runGame`'s `leagueRules`).
 */
import { el } from './ui';
import type { KeyValue } from './teams/store';

export const TRIES = {
  key: 'football-game.tries.v1',
  options: [{ id: 'xfl', label: 'XFL: 1, 2 or 3' }, { id: 'none', label: 'None' }] as const,
  default: 'xfl' as const,
  heading: 'Try after a touchdown',
  note: 'XFL: no kick. Go for 1 from the 2, 2 from the 5 or 3 from the 10. None: a touchdown is six. Franchise games play their league’s rule.',
};

export type TriesSetting = (typeof TRIES.options)[number]['id'];

export const parseTries = (raw: unknown): TriesSetting => (raw === 'none' || raw === 'xfl' ? raw : TRIES.default);

export function loadTries(store: KeyValue | null): TriesSetting {
  try { return parseTries(store?.getItem(TRIES.key) ?? null); } catch { return TRIES.default; }
}

export function saveTries(store: KeyValue | null, t: TriesSetting): void {
  try { store?.setItem(TRIES.key, t); } catch { /* storage blocked: holds until the page closes */ }
}

/** The engine layer for a game on the screen: XFL tries on, or the standard (which the screen plays as no try). */
export const triesLayer = (t: TriesSetting): { specialTeams: { tries: { mode: 'xfl' | 'kick' } } } => ({ specialTeams: { tries: { mode: t === 'xfl' ? 'xfl' : 'kick' } } });

/** The choice as a row of buttons (the difficulty panel's look). */
export function triesPanel(initial: TriesSetting, onChange: (t: TriesSetting) => void): HTMLElement {
  let current = initial;
  const buttons = TRIES.options.map((o) => {
    const b = el('button', { className: 'diff-opt', text: o.label, onClick: () => { current = o.id; paint(); onChange(o.id); } });
    b.type = 'button';
    b.dataset['tries'] = o.id;
    b.setAttribute('role', 'radio');
    return b;
  });
  function paint(): void {
    for (const b of buttons) {
      const on = b.dataset['tries'] === current;
      b.className = on ? 'diff-opt on' : 'diff-opt';
      b.setAttribute('aria-checked', String(on));
    }
  }
  const seg = el('div', { className: 'diff-seg' }, buttons);
  seg.setAttribute('role', 'radiogroup');
  seg.setAttribute('aria-label', TRIES.heading);
  paint();
  return el('div', { className: 'diff-row diff-tries' }, [seg, el('p', { className: 'diff-blurb', text: TRIES.note })]);
}
