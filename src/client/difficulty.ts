/**
 * Difficulty settings on screen and in storage: the Settings screen from the title, and the same two rows in a sheet
 * during a game. The rules live in src/game/difficulty.ts; only the game screen turns the choice into a config layer.
 */
import { DEFAULT_DIFFICULTY, DIFFICULTY_AXES, parseDifficulty, type DifficultyAxis, type DifficultyConfig, type DifficultyId, type DifficultySettings } from '../game/difficulty';
import type { KeyValue } from './teams/store';
import { loadTries, saveTries, TRIES, triesPanel } from './tries';
import { GAME_SPEED, loadSpeed, saveSpeed, speedPanel } from './game_speed';
import { el, render } from './ui';
import './difficulty.css';

export const DIFFICULTY_STORE = { key: 'football-game.difficulty.v1' };

export const DIFFICULTY_COPY = {
  settings: 'Settings',
  back: '‹ Menu',
  heading: 'Difficulty',
  note: 'Set them apart to even out how hard each feels.',
  rows: { run: 'Running game', pass: 'Passing game' } satisfies Record<DifficultyAxis, string>,
  scope: 'Only in games you play against the AI. Simmed drives and league games are never affected.',
  inGame: 'Changes apply from the next snap.',
  done: 'Done',
};

export const storage = (): KeyValue | null => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};

export function loadDifficulty(store: KeyValue | null, d: DifficultyConfig = DEFAULT_DIFFICULTY): DifficultySettings {
  if (!store) return { ...d.defaults };
  try {
    return parseDifficulty(JSON.parse(store.getItem(DIFFICULTY_STORE.key) ?? '{}'), d);
  } catch {
    return { ...d.defaults };
  }
}

export function saveDifficulty(store: KeyValue | null, s: DifficultySettings): void {
  try {
    store?.setItem(DIFFICULTY_STORE.key, JSON.stringify(s));
  } catch {
    // Storage full or blocked: the choice still holds for this session.
  }
}

/** The two rows (Running game, Passing game), each a segmented choice with the chosen level's line under it. */
export function difficultyPanel(initial: DifficultySettings, onChange: (s: DifficultySettings) => void, d: DifficultyConfig = DEFAULT_DIFFICULTY): HTMLElement {
  let current: DifficultySettings = { ...initial };
  const row = (axis: DifficultyAxis): HTMLElement => {
    const labelId = `diff-${axis}-label`;
    const blurb = el('p', { className: 'diff-blurb' });
    const buttons: HTMLButtonElement[] = [];
    const paint = () => {
      for (const b of buttons) {
        const on = b.dataset['level'] === current[axis];
        b.className = on ? 'diff-opt on' : 'diff-opt';
        b.setAttribute('aria-checked', String(on));
        b.tabIndex = on ? 0 : -1;
      }
      blurb.textContent = d.levels.find((l) => l.id === current[axis])?.blurb ?? '';
    };
    const choose = (id: DifficultyId) => {
      current = { ...current, [axis]: id };
      paint();
      onChange(current);
    };
    for (const l of d.levels) {
      const b = el('button', { className: 'diff-opt', text: l.label, onClick: () => choose(l.id) });
      b.type = 'button';
      b.dataset['level'] = l.id;
      b.setAttribute('role', 'radio');
      buttons.push(b);
    }
    const seg = el('div', { className: 'diff-seg' }, buttons);
    seg.setAttribute('role', 'radiogroup');
    seg.setAttribute('aria-labelledby', labelId);
    // Arrow keys move along the choice, as a radio group does.
    seg.addEventListener('keydown', (e) => {
      const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
      if (!step) return;
      e.preventDefault();
      e.stopPropagation();
      const i = d.levels.findIndex((l) => l.id === current[axis]);
      const next = d.levels[Math.min(d.levels.length - 1, Math.max(0, i + step))];
      if (next && next.id !== current[axis]) {
        choose(next.id);
        buttons.find((b) => b.dataset['level'] === next.id)?.focus();
      }
    });
    const label = el('h3', { className: 'diff-label', text: DIFFICULTY_COPY.rows[axis] });
    label.id = labelId;
    paint();
    return el('div', { className: `diff-row diff-${axis}` }, [label, seg, blurb]);
  };
  return el('div', { className: 'diff-panel' }, [el('p', { className: 'diff-note', text: DIFFICULTY_COPY.note }), ...DIFFICULTY_AXES.map(row)]);
}

/** The Settings screen (from the title). */
export function showSettings(onBack: () => void): void {
  const store = storage();
  render(
    el('main', { className: 'menu settings' }, [
      el('div', { className: 'row' }, [el('button', { text: DIFFICULTY_COPY.back, className: 'ghost', onClick: onBack })]),
      el('h1', { text: DIFFICULTY_COPY.settings }),
      el('section', { className: 'settings-section' }, [
        el('h2', { text: DIFFICULTY_COPY.heading }),
        difficultyPanel(loadDifficulty(store), (s) => saveDifficulty(store, s)),
        el('p', { className: 'muted diff-scope', text: DIFFICULTY_COPY.scope }),
      ]),
      el('section', { className: 'settings-section' }, [
        el('h2', { text: TRIES.heading }),
        triesPanel(loadTries(store), (t) => saveTries(store, t)),
      ]),
      el('section', { className: 'settings-section' }, [
        el('h2', { text: GAME_SPEED.heading }),
        speedPanel(loadSpeed(store), (s) => saveSpeed(store, s)),
      ]),
    ]),
  );
  window.scrollTo(0, 0);
}
