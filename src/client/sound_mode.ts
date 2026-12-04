/**
 * Whether the game's sound plays with the phone's silent switch on. iPhone browsers silence Web Audio under the
 * switch unless the page asks for the "playback" audio session (navigator.audioSession, Safari only); playback also
 * pauses other audio (music, podcasts), so it's a choice. Stored in localStorage; read when sound starts.
 */
import { el } from './ui';
import type { KeyValue } from './teams/store';

export const SOUND_MODE = {
  options: ['always', 'switch'] as const,
  /** J (2026-12-04): sound on even with the switch set to silent. */
  default: 'always',
  key: 'football-game.sound-mode.v1',
  heading: 'Silent switch',
  labels: { always: 'Play sound anyway', switch: 'Follow the switch' },
  note: 'On iPhone, "Play sound anyway" keeps game sound on with the switch set to silent, and pauses other audio such as music while a game plays.',
  /** The audio session type each choice asks for. */
  session: { always: 'playback', switch: 'auto' },
} as const;

export type SoundMode = (typeof SOUND_MODE.options)[number];

export function parseSoundMode(raw: unknown): SoundMode {
  return (SOUND_MODE.options as readonly unknown[]).includes(raw) ? (raw as SoundMode) : SOUND_MODE.default;
}

export function loadSoundMode(store: KeyValue | null): SoundMode {
  try { return parseSoundMode(store?.getItem(SOUND_MODE.key) ?? null); } catch { return SOUND_MODE.default; }
}

export function saveSoundMode(store: KeyValue | null, m: SoundMode): void {
  try { store?.setItem(SOUND_MODE.key, m); } catch { /* storage blocked: the choice holds for now */ }
}

interface AudioSessionLike { type: string }

/** Ask the browser for the session this choice needs. No-op where navigator.audioSession doesn't exist. */
export function applySoundMode(nav: { audioSession?: AudioSessionLike } | undefined, m: SoundMode): boolean {
  const s = nav?.audioSession;
  if (!s) return false;
  try { s.type = SOUND_MODE.session[m]; return true; } catch { return false; }
}

/** The choice as a row of buttons (the settings rows' look). */
export function soundModePanel(initial: SoundMode, onChange: (m: SoundMode) => void): HTMLElement {
  let current = initial;
  const buttons: HTMLButtonElement[] = [];
  const paint = () => {
    for (const b of buttons) {
      const on = b.dataset['mode'] === current;
      b.className = on ? 'diff-opt on' : 'diff-opt';
      b.setAttribute('aria-checked', String(on));
    }
  };
  for (const m of SOUND_MODE.options) {
    const b = el('button', { className: 'diff-opt', text: SOUND_MODE.labels[m], onClick: () => { current = m; paint(); onChange(m); } });
    b.type = 'button';
    b.dataset['mode'] = m;
    b.setAttribute('role', 'radio');
    buttons.push(b);
  }
  const seg = el('div', { className: 'diff-seg' }, buttons);
  seg.setAttribute('role', 'radiogroup');
  seg.setAttribute('aria-label', SOUND_MODE.heading);
  paint();
  return el('div', { className: 'diff-row' }, [seg, el('p', { className: 'diff-blurb', text: SOUND_MODE.note })]);
}
