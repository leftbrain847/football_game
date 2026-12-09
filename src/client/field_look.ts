/**
 * The field look's stored choice and its panel (rules in src/game/field_look.ts): Settings and the in-game gear sheet.
 * Each choice shows a small swatch (field, a yard line, one player of each side) drawn as SVG attributes, never inline
 * styles (CSP 'self').
 */
import { FIELD_LOOK, parseFieldLook, type FieldLook } from '../game/field_look';
import type { KeyValue } from './teams/store';
import { el } from './ui';
import { h, mount, type SvgNode } from './teams/svg';

export function loadFieldLook(store: KeyValue | null): FieldLook {
  try { return parseFieldLook(store?.getItem(FIELD_LOOK.key) ?? null); } catch { return parseFieldLook(null); }
}

/** The look to play with: the player's saved pick, else the mode's default (by id), else the standard one. */
export function lookFor(store: KeyValue | null, fallbackId?: string): FieldLook {
  let saved: string | null = null;
  try { saved = store?.getItem(FIELD_LOOK.key) ?? null; } catch { /* blocked storage: nothing saved */ }
  return parseFieldLook(saved ?? fallbackId ?? null);
}

export function saveFieldLook(store: KeyValue | null, look: FieldLook): void {
  try { store?.setItem(FIELD_LOOK.key, look.id); } catch { /* storage full or blocked: the look holds for this session */ }
}

/** The look in miniature as an SVG tree: its field, two yard lines, three of the offense facing three of the defense. */
export function swatchTree(look: FieldLook): SvgNode {
  const s = look.swatch;
  return h('svg', { viewBox: '0 0 48 28', class: 'fl-swatch', 'aria-hidden': 'true' }, [
    h('rect', { x: 0, y: 0, width: 48, height: 28, rx: 4, fill: s.field }),
    ...[16, 32].map((x) => h('rect', { x: x - 0.5, y: 0, width: 1, height: 28, fill: s.line })),
    ...[7, 14, 21].flatMap((y) => [h('circle', { cx: 12, cy: y, r: 2.6, fill: s.offense }), h('circle', { cx: 36, cy: y, r: 2.6, fill: s.defense })]),
  ]);
}

export const lookSwatch = (look: FieldLook): SVGElement => mount(swatchTree(look));

/** The choice as a row of swatch buttons (the camera choice's look and keys). */
export function fieldLookPanel(initial: FieldLook, onChange: (l: FieldLook) => void): HTMLElement {
  let current = initial;
  const looks = FIELD_LOOK.looks;
  const blurb = el('p', { className: 'diff-blurb', text: `${current.note} ${FIELD_LOOK.blurb}` });
  const buttons = looks.map((l) => {
    const b = el('button', { className: 'diff-opt fl-opt', onClick: () => choose(l) }, [lookSwatch(l), el('span', { className: 'fl-name', text: l.label })]);
    b.type = 'button';
    b.dataset['look'] = l.id;
    b.setAttribute('role', 'radio');
    return b;
  });
  const paint = (): void => {
    for (const b of buttons) {
      const on = b.dataset['look'] === current.id;
      b.className = on ? 'diff-opt fl-opt on' : 'diff-opt fl-opt';
      b.setAttribute('aria-checked', String(on));
      b.tabIndex = on ? 0 : -1;
    }
    blurb.textContent = `${current.note} ${FIELD_LOOK.blurb}`;
  };
  const choose = (l: FieldLook): void => { current = l; paint(); onChange(l); };
  const seg = el('div', { className: 'diff-seg fl-seg' }, buttons);
  seg.setAttribute('role', 'radiogroup');
  seg.setAttribute('aria-labelledby', 'field-look-label');
  seg.addEventListener('keydown', (e) => {
    const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    e.stopPropagation();
    const i = looks.findIndex((l) => l.id === current.id);
    const next = looks[Math.min(looks.length - 1, Math.max(0, i + step))]!;
    if (next.id !== current.id) { choose(next); buttons.find((b) => b.dataset['look'] === next.id)?.focus(); }
  });
  const label = el('h3', { className: 'diff-label', text: FIELD_LOOK.heading });
  label.id = 'field-look-label';
  paint();
  return el('div', { className: 'diff-row diff-field-look' }, [label, seg, blurb]);
}
