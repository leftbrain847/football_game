/**
 * The title screen's backdrop (J, 2026-12-25: "flip out the background for some type of sleek, modern, corner window
 * office"): a corner office high over a city late in the day, two walls of glass meeting at a column. Drawn here as
 * SVG shapes and coloured in office.css (the glass is the top of the picture, where the menu leaves it open; the floor runs down behind the menu): no images, nothing from elsewhere, classes only (the CSP forbids inline
 * styles). Decorative. Everything that places a shape is in `OFFICE`.
 */
import { el } from './ui';
import './office.css';

export const OFFICE = {
  /** The drawing's own size (a tall phone); the page scales it to cover the screen from the top. */
  w: 400, h: 860,
  /** The corner the two glass walls meet at, and where the glass starts and ends there and at the screen's edges. */
  corner: { x: 200, top: 62, sill: 262 },
  edge: { top: 20, sill: 302 },
  /** Upright frames in each wall, as shares of the way from the screen's edge to the corner. */
  mullions: [0, 0.36, 0.7],
  /** A rail across each wall this share of the way up from the sill. */
  rail: 0.16,
  column: { half: 13 },
  /** The far skyline (hazy) and the near one: [x, width, top y] per building; all stand down past the sill. */
  far: [[-6, 30, 208], [22, 20, 186], [44, 26, 214], [72, 16, 172], [90, 34, 204], [126, 22, 192], [150, 30, 218], [214, 26, 212], [242, 18, 180], [262, 32, 200], [296, 22, 190], [320, 28, 216], [350, 20, 178], [372, 34, 206]],
  near: [[-10, 44, 226], [30, 30, 192], [58, 40, 236], [102, 26, 150], [124, 46, 222], [222, 34, 218], [254, 30, 138], [288, 44, 230], [330, 28, 186], [356, 50, 220]],
  /** Lit windows on the near buildings: a grid this far apart, a window lit when its hash is under `lit`. */
  windows: { dx: 6, dy: 7, w: 2.4, h: 3, lit: 0.36, seed: 7 },
  clouds: [[76, 112, 56, 5], [168, 150, 36, 4], [306, 104, 62, 6], [352, 160, 34, 4]],
  /** The spire on the tallest near towers: [x, base y, height]. */
  spires: [[115, 150, 34], [269, 138, 40]],
  /** The low sun's glow on the horizon: centre and radii. */
  sun: [286, 246, 150, 40],
};

const NS = 'http://www.w3.org/2000/svg';
type Attrs = Record<string, string | number>;
const s = (tag: string, cls: string, attrs: Attrs = {}, kids: SVGElement[] = []): SVGElement => {
  const n = document.createElementNS(NS, tag);
  if (cls) n.setAttribute('class', cls);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
  for (const k of kids) n.appendChild(k);
  return n;
};
const pts = (p: readonly (readonly [number, number])[]): string => p.map(([x, y]) => `${x},${y}`).join(' ');

/** A wall's line (the glass's top or its sill) at x: straight from the screen's edge to the corner. */
export function wallY(x: number, at: 'top' | 'sill', o = OFFICE): number {
  const t = Math.abs(x - o.corner.x) / o.corner.x;
  return o.corner[at] + (o.edge[at] - o.corner[at]) * t;
}

/** A 0–1 hash of two whole numbers (which windows are lit: the same every time). */
export const litHash = (a: number, b: number, seed = OFFICE.windows.seed): number => {
  let h = (Math.imul(a + 131, 0x9e3779b1) ^ Math.imul(b + 17, 0x85ebca6b) ^ Math.imul(seed, 0xc2b2ae35)) >>> 0;
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d) >>> 0; h ^= h >>> 12;
  return (h >>> 0) / 4294967296;
};

function skyline(o = OFFICE): SVGElement[] {
  const out: SVGElement[] = [];
  for (const [x, y, rx, ry] of o.clouds) out.push(s('ellipse', 'of-cloud', { cx: x!, cy: y!, rx: rx!, ry: ry! }));
  for (const [x, w, top] of o.far) out.push(s('rect', 'of-far', { x: x!, y: top!, width: w!, height: o.edge.sill - top! }));
  for (const [x, , h] of o.spires) out.push(s('rect', 'of-near', { x: x! - 1, y: o.spires.find((p) => p[0] === x)![1]! - h!, width: 2, height: h! }));
  const W = o.windows;
  o.near.forEach(([x, w, top], i) => {
    out.push(s('rect', 'of-near', { x: x!, y: top!, width: w!, height: o.edge.sill - top! }));
    for (let c = 0; x! + 3 + c * W.dx + W.w <= x! + w! - 2; c++) for (let r = 0; top! + 5 + r * W.dy + W.h < o.edge.sill; r++) {
      if (litHash(i * 97 + c, r) < W.lit) out.push(s('rect', 'of-lit', { x: x! + 3 + c * W.dx, y: top! + 5 + r * W.dy, width: W.w, height: W.h }));
    }
  });
  return out;
}

function room(o = OFFICE): SVGElement[] {
  const C = o.corner, E = o.edge, out: SVGElement[] = [];
  // the ceiling and the floor, each one shape from edge to corner to edge
  out.push(s('polygon', 'of-ceiling', { points: pts([[0, 0], [o.w, 0], [o.w, E.top], [C.x, C.top], [0, E.top]]) }));
  out.push(s('polygon', 'of-floor', { points: pts([[0, E.sill], [C.x, C.sill], [o.w, E.sill], [o.w, o.h], [0, o.h]]) }));
  // boards running to the corner
  for (const x of [-520, -280, -120, 40, 360, 520, 680, 920]) out.push(s('line', 'of-board', { x1: C.x + (x - C.x) * 0.06, y1: wallY(C.x + (x - C.x) * 0.06, 'sill') + 4, x2: x, y2: o.h }));
  // the frames: uprights, the head and the sill, and a low rail, on each wall
  for (const side of [-1, 1]) {
    const edgeX = side < 0 ? 0 : o.w;
    for (const m of o.mullions) { const x = edgeX + (C.x - edgeX) * m; out.push(s('line', 'of-frame', { x1: x, y1: wallY(x, 'top'), x2: x, y2: wallY(x, 'sill') })); }
    out.push(s('line', 'of-frame of-head', { x1: edgeX, y1: E.top, x2: C.x, y2: C.top }));
    out.push(s('line', 'of-frame of-sill', { x1: edgeX, y1: E.sill, x2: C.x, y2: C.sill }));
    const up = (x: number): number => wallY(x, 'sill') - (wallY(x, 'sill') - wallY(x, 'top')) * o.rail;
    out.push(s('line', 'of-frame of-rail', { x1: edgeX, y1: up(edgeX), x2: C.x, y2: up(C.x) }));
  }
  // the column in the corner
  out.push(s('rect', 'of-column', { x: C.x - o.column.half, y: C.top - 10, width: 2 * o.column.half, height: C.sill - C.top + 22 }));
  out.push(s('rect', 'of-column-shade', { x: C.x + 3, y: C.top - 10, width: o.column.half - 3, height: C.sill - C.top + 22 }));
  return out;
}

export function officeBackdrop(): HTMLElement {
  const o = OFFICE;
  const scene = s('svg', 'office-scene', { viewBox: `0 0 ${o.w} ${o.h}`, preserveAspectRatio: 'none', focusable: 'false' }, [
    s('rect', 'of-sky', { x: 0, y: 0, width: o.w, height: o.h }),
    s('ellipse', 'of-sun', { cx: o.sun[0]!, cy: o.sun[1]!, rx: o.sun[2]!, ry: o.sun[3]! }),
    ...skyline(o),
    s('rect', 'of-haze', { x: 0, y: o.corner.sill - 70, width: o.w, height: o.edge.sill - o.corner.sill + 70 }),
    s('polygon', 'of-glass', { points: pts([[0, o.edge.top], [o.corner.x, o.corner.top], [o.corner.x, o.corner.sill], [0, o.edge.sill]]) }),
    ...room(o),
  ]);
  const b = el('div', { className: 'title-backdrop office' }, [el('div', { className: 'office-frame' }, [scene as unknown as HTMLElement]), el('div', { className: 'title-shade office-shade' })]);
  b.setAttribute('aria-hidden', 'true');
  return b;
}
