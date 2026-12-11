/**
 * The toy-soldier look on the field (rules in src/game/toy.ts): a figure painted in one solid colour. Every mesh under
 * the figure (body, gear, helmet, hair) takes one plastic material of its own, made per figure so disposing it never
 * touches a kit's shared materials; works on any kit (the real players and the stand-ins). Plus the choice's storage
 * and its row in the gear sheet.
 */
import * as THREE from 'three';
import { parseToyLook, TOY_LOOK, type ToyLook } from '../../game/toy';
import type { KeyValue } from '../teams/store';
import { el } from '../ui';

/** Paint everything under `root` in `hex`; returns the material (the caller disposes it with the figure; its emissive is the highlight glow). */
export function paintSolid(root: { traverse: (f: (o: any) => void) => void }, hex: string, finish = TOY_LOOK.finish): { dispose(): void; color: any; emissive: any } {
  const mat = new THREE.MeshStandardMaterial({ color: new THREE.Color(hex), roughness: finish.roughness, metalness: finish.metalness });
  root.traverse((o: any) => {
    if (o.isMesh) o.material = mat;
  });
  return mat;
}

export function loadToyLook(store: KeyValue | null): ToyLook {
  try { return parseToyLook(store?.getItem(TOY_LOOK.key) ?? null); } catch { return parseToyLook(null); }
}

export function saveToyLook(store: KeyValue | null, look: ToyLook): void {
  try { store?.setItem(TOY_LOOK.key, look.id); } catch { /* storage full or blocked: the look holds for this session */ }
}

/** The choice as a row of buttons in the gear sheet (the speed row's look). */
export function toyLookPanel(initial: ToyLook, onChange: (l: ToyLook) => void): HTMLElement {
  let current = initial;
  const buttons = TOY_LOOK.looks.map((l) => {
    const b = el('button', { className: 'diff-opt', text: l.label, onClick: () => { current = l; paint(); onChange(l); } });
    b.type = 'button';
    b.dataset['look'] = l.id;
    b.setAttribute('role', 'radio');
    return b;
  });
  const paint = (): void => {
    for (const b of buttons) {
      const on = b.dataset['look'] === current.id;
      b.className = on ? 'diff-opt on' : 'diff-opt';
      b.setAttribute('aria-checked', String(on));
    }
  };
  const seg = el('div', { className: 'diff-seg toy-seg' }, buttons);
  seg.setAttribute('role', 'radiogroup');
  seg.setAttribute('aria-labelledby', 'toy-label');
  const label = el('h3', { className: 'diff-label', text: TOY_LOOK.heading });
  label.id = 'toy-label';
  paint();
  return el('div', { className: 'diff-row diff-toy' }, [label, seg, el('p', { className: 'diff-blurb', text: TOY_LOOK.note })]);
}
