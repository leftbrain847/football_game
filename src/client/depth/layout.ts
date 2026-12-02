/**
 * The depth chart's field diagram, as pure SVG data (teams/svg.ts): where each slot stands and how a slot is drawn.
 * The viewBox is `FIELD.width × FIELD.height` units; a slot is a disc with his fit inside and the slot's letters
 * above. No style attributes (the CSP forbids them): colours come from classes in depth.css.
 */
import { CHART_SLOTS, PACKAGES, type ChartSlot, type PackageId } from '../../franchise';
import { h, t, type SvgNode } from '../teams/svg';

export interface FieldLayout {
  width: number;
  height: number;
  /** Disc radius (a 36 px target on a 390 px phone). */
  r: number;
  /** Line of scrimmage, per side (offense below it, defense above it). */
  los: { offense: number; defense: number; special: number };
  spots: Record<ChartSlot, { x: number; y: number }>;
}

export const FIELD: FieldLayout = {
  width: 100,
  height: 56,
  r: 4.6,
  los: { offense: 12, defense: 46, special: 12 },
  spots: {
    X: { x: 6, y: 16 }, Y2: { x: 20.5, y: 16 }, LT: { x: 31, y: 16 }, LG: { x: 40.5, y: 16 }, C: { x: 50, y: 16 }, RG: { x: 59.5, y: 16 },
    RT: { x: 69, y: 16 }, Y: { x: 79.5, y: 16 }, H: { x: 84, y: 27 }, Z: { x: 94, y: 21 }, QB: { x: 50, y: 28 }, RB2: { x: 50, y: 38 },
    RB: { x: 50, y: 48 },
    LE: { x: 31, y: 42 }, LDT: { x: 44, y: 42 }, RDT: { x: 56, y: 42 }, RE: { x: 69, y: 42 }, WLB: { x: 35, y: 28.5 }, MLB: { x: 50, y: 27.5 },
    SLB: { x: 65, y: 28.5 }, CB1: { x: 7, y: 36 }, CB2: { x: 93, y: 36 }, NB: { x: 80, y: 28.5 }, DB: { x: 20, y: 28.5 }, FS: { x: 38, y: 13 },
    SS: { x: 62, y: 15 },
    LS: { x: 50, y: 16 }, HLD: { x: 50, y: 29 }, K: { x: 59, y: 40 }, P: { x: 50, y: 44 }, KR: { x: 38, y: 40 }, KR2: { x: 62, y: 40 }, PR: { x: 50, y: 40 },
  },
};

export interface SlotView {
  slot: ChartSlot;
  /** Fit of the starter (null: nobody). */
  fit: number | null;
  /** New at the spot (out of position). */
  warn: boolean;
  locked: boolean;
  selected: boolean;
  /** Being dragged over / armed for a swap. */
  target: boolean;
}

/** One package on the field. */
export function drawField(pkg: PackageId, slots: readonly SlotView[], L: FieldLayout = FIELD): SvgNode {
  const side = PACKAGES[pkg].side, los = L.los[side];
  const yards = [8, 20, 32, 44].map((y) => h('line', { x1: 0, x2: L.width, y1: y, y2: y, class: 'dc-yd' }));
  const nodes = slots.map((v) => {
    const p = L.spots[v.slot], cls = ['dc-slot', v.fit === null ? 'empty' : '', v.warn ? 'warn' : '', v.selected ? 'sel' : '', v.target ? 'tgt' : ''].filter(Boolean).join(' ');
    return h('g', { class: cls, 'data-slot': v.slot, transform: `translate(${p.x} ${p.y})`, role: 'button', tabindex: 0, 'aria-label': `${CHART_SLOTS[v.slot].label}${v.fit === null ? ', empty' : `, fit ${v.fit}`}` }, [
      h('circle', { r: L.r, class: 'dc-disc' }),
      t('text', { y: 1.5, 'text-anchor': 'middle', class: 'dc-fit' }, v.fit === null ? '–' : String(v.fit)),
      t('text', { y: -L.r - 1, 'text-anchor': 'middle', class: 'dc-lbl' }, `${CHART_SLOTS[v.slot].short}${v.locked ? ' •' : ''}`),
    ]);
  });
  return h('svg', { viewBox: `0 0 ${L.width} ${L.height}`, class: 'dc-svg', role: 'group', 'aria-label': `${PACKAGES[pkg].label} on the field` }, [
    h('rect', { x: 0, y: 0, width: L.width, height: L.height, class: 'dc-turf' }),
    ...yards,
    h('line', { x1: 0, x2: L.width, y1: los, y2: los, class: 'dc-los' }),
    ...nodes,
  ]);
}

/** Undo and redo over immutable states, kept by reference (a franchise is megabytes of JSON; nothing mutates it). */
export interface RefHistory<T> { past: T[]; future: T[]; limit: number }
export const refHistory = <T>(limit: number): RefHistory<T> => ({ past: [], future: [], limit });
export function push<T>(h0: RefHistory<T>, before: T): void {
  h0.past.push(before);
  if (h0.past.length > h0.limit) h0.past.shift();
  h0.future.length = 0;
}
export function back<T>(h0: RefHistory<T>, current: T): T | null {
  const prev = h0.past.pop();
  if (prev === undefined) return null;
  h0.future.push(current);
  return prev;
}
export function forward<T>(h0: RefHistory<T>, current: T): T | null {
  const next = h0.future.pop();
  if (next === undefined) return null;
  h0.past.push(current);
  return next;
}
