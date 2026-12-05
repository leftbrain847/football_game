/**
 * Game speed: how fast plays run on the game screen, for watching a play develop or learning the reads. The sim,
 * the players' animation and the camera all slow together (the same snaps, ticks and results: only the wall clock
 * per tick changes), so nothing slides. Stored in localStorage; read when a game opens and changed live from the gear.
 */
import { el } from './ui';
import type { KeyValue } from './teams/store';

export const GAME_SPEED = {
  /** The choices, as multiples of real time. */
  options: [0.25, 0.5, 0.75, 1] as const,
  /** The speed when nothing is stored. */
  default: 1,
  key: 'football-game.speed.v1',
  heading: 'Game speed',
  note: 'Slows the whole play: players, ball and camera. The result is the same at any speed.',
};

export type GameSpeed = (typeof GAME_SPEED.options)[number];

/** A stored value back as one of the options (anything else: the default). */
export function parseSpeed(raw: unknown): GameSpeed {
  const n = typeof raw === 'string' ? Number(raw) : raw;
  return (GAME_SPEED.options as readonly unknown[]).includes(n) ? (n as GameSpeed) : (GAME_SPEED.default as GameSpeed);
}

export function loadSpeed(store: KeyValue | null): GameSpeed {
  try { return parseSpeed(store?.getItem(GAME_SPEED.key) ?? null); } catch { return GAME_SPEED.default as GameSpeed; }
}

/**
 * The speed a game screen opens at: `fixed` when the screen sets its own (the tutorial always opens at 0.5×, J
 * 2026-12-05), else the saved one. A screen with its own speed never saves a change (`saves`), so games keep theirs.
 */
export function openingSpeed(store: KeyValue | null, fixed: number | null): { speed: GameSpeed; saves: boolean } {
  return fixed === null ? { speed: loadSpeed(store), saves: true } : { speed: parseSpeed(fixed), saves: false };
}

export function saveSpeed(store: KeyValue | null, s: GameSpeed): void {
  try { store?.setItem(GAME_SPEED.key, String(s)); } catch { /* storage full or blocked: the speed holds for this game */ }
}

export const speedLabel = (s: GameSpeed): string => `${s}×`;

/** The choice as a row of buttons (the difficulty panel's look and keys). */
export function speedPanel(initial: GameSpeed, onChange: (s: GameSpeed) => void): HTMLElement {
  let current = initial;
  const buttons: HTMLButtonElement[] = [];
  const paint = () => {
    for (const b of buttons) {
      const on = Number(b.dataset['speed']) === current;
      b.className = on ? 'diff-opt on' : 'diff-opt';
      b.setAttribute('aria-checked', String(on));
      b.tabIndex = on ? 0 : -1;
    }
  };
  const choose = (s: GameSpeed) => { current = s; paint(); onChange(s); };
  for (const s of GAME_SPEED.options) {
    const b = el('button', { className: 'diff-opt', text: speedLabel(s), onClick: () => choose(s) });
    b.type = 'button';
    b.dataset['speed'] = String(s);
    b.setAttribute('role', 'radio');
    buttons.push(b);
  }
  const seg = el('div', { className: 'diff-seg' }, buttons);
  seg.setAttribute('role', 'radiogroup');
  seg.setAttribute('aria-labelledby', 'speed-label');
  seg.addEventListener('keydown', (e) => {
    const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    e.stopPropagation();
    const i = GAME_SPEED.options.indexOf(current);
    const next = GAME_SPEED.options[Math.min(GAME_SPEED.options.length - 1, Math.max(0, i + step))]!;
    if (next !== current) { choose(next); buttons.find((b) => Number(b.dataset['speed']) === next)?.focus(); }
  });
  const label = el('h3', { className: 'diff-label', text: GAME_SPEED.heading });
  label.id = 'speed-label';
  paint();
  return el('div', { className: 'diff-row diff-speed' }, [label, seg, el('p', { className: 'diff-blurb', text: GAME_SPEED.note })]);
}
