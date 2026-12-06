/**
 * The pace choices (src/game/pace.ts): the two-speed stick and auto patience, each On / Off, in Settings and the
 * in-game gear sheet. Stored in localStorage as JSON; anything unreadable is the default (`DEFAULT_PACE_CHOICE`).
 */
import { el } from './ui';
import type { KeyValue } from './teams/store';
import { DEFAULT_PACE_CHOICE, type PaceChoice } from '../game/pace';

export const PACE_CHOICE = {
  key: 'football-game.pace.v1',
  heading: 'Running pace',
  labels: { off: 'Off', on: 'On' },
  rows: {
    stick: { heading: 'Two-speed stick', note: 'Inside the inner ring he jogs to let blocks set up; push past it to sprint.' },
    auto: { heading: 'Auto patience', note: 'He waits behind his blockers by himself.' },
  } satisfies Record<keyof PaceChoice, { heading: string; note: string }>,
};

/** A stored value back as a choice (missing or unreadable parts: the default). */
export function parsePace(raw: string | null): PaceChoice {
  if (!raw) return { ...DEFAULT_PACE_CHOICE };
  try {
    const v = JSON.parse(raw) as Partial<Record<keyof PaceChoice, unknown>>;
    return {
      stick: typeof v?.stick === 'boolean' ? v.stick : DEFAULT_PACE_CHOICE.stick,
      auto: typeof v?.auto === 'boolean' ? v.auto : DEFAULT_PACE_CHOICE.auto,
    };
  } catch {
    return { ...DEFAULT_PACE_CHOICE };
  }
}

export function loadPace(store: KeyValue | null): PaceChoice {
  try { return parsePace(store?.getItem(PACE_CHOICE.key) ?? null); } catch { return { ...DEFAULT_PACE_CHOICE }; }
}

export function savePace(store: KeyValue | null, p: PaceChoice): void {
  try { store?.setItem(PACE_CHOICE.key, JSON.stringify(p)); } catch { /* storage full or blocked: the choice holds for this game */ }
}

/** The two toggles (the radar's Off / On look), one row each. */
export function pacePanel(initial: PaceChoice, onChange: (p: PaceChoice) => void): HTMLElement {
  let current = { ...initial };
  const row = (k: keyof PaceChoice): HTMLElement => {
    const buttons: HTMLButtonElement[] = [];
    const paint = () => {
      for (const b of buttons) {
        const on = (b.dataset['on'] === '1') === current[k];
        b.className = on ? 'diff-opt on' : 'diff-opt';
        b.setAttribute('aria-checked', String(on));
        b.tabIndex = on ? 0 : -1;
      }
    };
    for (const v of [false, true]) {
      const b = el('button', { className: 'diff-opt', text: v ? PACE_CHOICE.labels.on : PACE_CHOICE.labels.off, onClick: () => { current = { ...current, [k]: v }; paint(); onChange(current); } });
      b.type = 'button';
      b.dataset['on'] = v ? '1' : '0';
      b.setAttribute('role', 'radio');
      buttons.push(b);
    }
    const seg = el('div', { className: 'diff-seg' }, buttons);
    seg.setAttribute('role', 'radiogroup');
    seg.setAttribute('aria-labelledby', `pace-${k}-label`);
    const label = el('h3', { className: 'diff-label', text: PACE_CHOICE.rows[k].heading });
    label.id = `pace-${k}-label`;
    paint();
    return el('div', { className: `diff-row diff-pace-${k}` }, [label, seg, el('p', { className: 'diff-blurb', text: PACE_CHOICE.rows[k].note })]);
  };
  return el('div', { className: 'diff-panel pace-panel' }, [row('stick'), row('auto')]);
}
