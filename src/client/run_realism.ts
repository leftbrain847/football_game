/**
 * Run realism (test) in the in-game gear sheet (J, 2026-12-06: temporary UAT sliders, "visible on screen in all
 * formats - they won't stay tunable"): five sliders, 0–2×, 1× the recommended strength (src/game/run_realism.ts).
 * Stored in localStorage as JSON; anything missing or unreadable is the default (1× each).
 */
import './difficulty.css';
import { el } from './ui';
import type { KeyValue } from './teams/store';
import { DEFAULT_RUN_REALISM, DEFAULT_RUN_REALISM_SETTINGS, RUN_REALISM_KNOBS, clampKnob, type RunRealismKnob, type RunRealismSettings } from '../game/run_realism';

export const RUN_REALISM_STORE = {
  key: 'football-game.run-realism.v1',
  heading: 'Run realism (test)',
  note: 'Test sliders for how defenders bring down a runner. 1× is the suggested strength, 0 turns one off. From the next snap.',
  rows: {
    breakdown: { heading: 'Break down', note: 'A defender closing in front slows and squares up before contact.' },
    leverage: { heading: 'Leverage pursuit', note: 'Pursuers keep the runner in front and don’t overrun his line.' },
    armTackle: { heading: 'Arm tackles slow him', note: 'A missed tackle from the side or behind still costs him speed.' },
    turnCost: { heading: 'Cuts cost speed', note: 'Sharp turns cost speed; agility keeps more of it.' },
    fatigue: { heading: 'Fatigue', note: 'A long run at full speed wears his top speed down.' },
  } satisfies Record<RunRealismKnob, { heading: string; note: string }>,
};

/** A stored value back as settings (missing or unreadable parts: 1×). */
export function parseRunRealism(raw: string | null): RunRealismSettings {
  const out = { ...DEFAULT_RUN_REALISM_SETTINGS };
  if (!raw) return out;
  try {
    const v = JSON.parse(raw) as Partial<Record<RunRealismKnob, unknown>> | null;
    for (const k of RUN_REALISM_KNOBS) if (typeof v?.[k] === 'number') out[k] = clampKnob(v[k]);
  } catch { /* unreadable: the default */ }
  return out;
}

export function loadRunRealism(store: KeyValue | null): RunRealismSettings {
  try { return parseRunRealism(store?.getItem(RUN_REALISM_STORE.key) ?? null); } catch { return { ...DEFAULT_RUN_REALISM_SETTINGS }; }
}

export function saveRunRealism(store: KeyValue | null, s: RunRealismSettings): void {
  try { store?.setItem(RUN_REALISM_STORE.key, JSON.stringify(s)); } catch { /* storage full or blocked: holds for this game */ }
}

const times = (v: number): string => `${v.toFixed(1)}×`;

/** The section: one slider a knob, its value beside it. */
export function runRealismPanel(initial: RunRealismSettings, onChange: (s: RunRealismSettings) => void): HTMLElement {
  let current = { ...initial };
  const C = DEFAULT_RUN_REALISM;
  const row = (k: RunRealismKnob): HTMLElement => {
    const range = el('input', { className: 'rr-range' });
    range.type = 'range';
    range.min = String(C.min);
    range.max = String(C.max);
    range.step = String(C.step);
    range.value = String(current[k]);
    range.id = `rr-${k}`;
    const value = el('span', { className: 'rr-value', text: times(current[k]) });
    range.addEventListener('input', () => {
      current = { ...current, [k]: clampKnob(Number(range.value)) };
      value.textContent = times(current[k]);
      onChange(current);
    });
    const label = el('label', { className: 'rr-name', text: RUN_REALISM_STORE.rows[k].heading });
    label.htmlFor = range.id;
    return el('div', { className: `rr-row rr-${k}` }, [
      el('div', { className: 'rr-head' }, [label, value]),
      range,
      el('p', { className: 'diff-blurb', text: RUN_REALISM_STORE.rows[k].note }),
    ]);
  };
  return el('div', { className: 'diff-panel diff-row rr-panel' }, [
    el('h3', { className: 'diff-label', text: RUN_REALISM_STORE.heading }),
    el('p', { className: 'diff-blurb', text: RUN_REALISM_STORE.note }),
    ...RUN_REALISM_KNOBS.map(row),
  ]);
}
