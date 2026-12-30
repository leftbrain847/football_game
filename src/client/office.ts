/**
 * The title screen's backdrop (J, 2026-12-25: "flip out the background for some type of sleek, modern, corner window
 * office"): a corner office high over a city late in the day, two walls of glass meeting at a column. Drawn here as
 * SVG shapes and coloured in office.css (the glass is the top of the picture, where the menu leaves it open; the floor runs down behind the menu): no images, nothing from elsewhere, classes only (the CSP forbids inline
 * styles). Decorative. Everything that places a shape is in `OFFICE`.
 *
 * Since 2026-12-29 (J) this drawing is the still: 3d_engine's live office (office_live.ts) loads after the menu shows
 * and fades in over it, and it stays for good where the 3D can't run.
 */
import type { OfficeLive } from './office_live';
import { OFFICE_TV, deviceReels, drawnTv, runOfficeTv, type TvReel } from './office_tv';
import { h, mount, type Attrs, type SvgNode } from './teams/svg';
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
  /**
   * The stadium out the left window (J, 2026-12-25): a lit bowl low in the glass, in front of the skyline. Centre,
   * the bowl's radii, the field's share of them, and its light towers as [x offset, height].
   */
  stadium: { x: 82, y: 224, rx: 72, ry: 16, wall: 16, field: 0.62, towers: [[-62, 44], [-26, 54], [30, 54], [64, 44]] },
  /**
   * The desk in the right foreground with a stack of plays drawn up on it (J, 2026-12-25): the top's four corners,
   * its front edge's depth, and the sheets as [x, y, turn in degrees] of each one's centre, the last on top.
   */
  desk: { top: [[262, 222], [400, 212], [400, 300], [206, 300]], edge: 7 },
  sheets: { w: 78, h: 54, skew: -14, squash: 0.6, at: [[334, 246, -10], [344, 243, 7], [338, 239, -2]] },
  /** The low sun's glow on the horizon: centre and radii. */
  sun: [286, 246, 150, 40],
};

/** One shape: its class and attributes (a plain tree, mounted once by the teams' SVG helper; no namespace URL here: the Play bundle check refuses URL-shaped text). */
const s = (tag: string, cls: string, attrs: Attrs = {}, kids: SvgNode[] = []): SvgNode => h(tag, cls ? { class: cls, ...attrs } : attrs, kids);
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

function skyline(o = OFFICE): SvgNode[] {
  const out: SvgNode[] = [];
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

function room(o = OFFICE): SvgNode[] {
  const C = o.corner, E = o.edge, out: SvgNode[] = [];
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

/** The stadium: the bowl's outside wall, the stands' lit rim, the field, the towers and their lamps. */
function stadium(o = OFFICE): SvgNode[] {
  const S = o.stadium, out: SvgNode[] = [];
  out.push(s('ellipse', 'of-st-glow', { cx: S.x, cy: S.y - 6, rx: S.rx * 1.25, ry: S.ry * 2.6 }));
  for (const [dx, h] of S.towers) {
    const x = S.x + dx!, top = S.y - h!;
    out.push(s('line', 'of-st-mast', { x1: x, y1: S.y, x2: x, y2: top }));
    out.push(s('rect', 'of-st-lamp', { x: x - 6, y: top - 4, width: 12, height: 5, rx: 1 }));
    out.push(s('ellipse', 'of-st-flare', { cx: x, cy: top - 1, rx: 13, ry: 7 }));
  }
  out.push(s('path', 'of-st-wall', { d: `M${S.x - S.rx} ${S.y} v${S.wall} a${S.rx} ${S.ry} 0 0 0 ${2 * S.rx} 0 v${-S.wall} Z` }));
  out.push(s('ellipse', 'of-st-bowl', { cx: S.x, cy: S.y, rx: S.rx, ry: S.ry }));
  out.push(s('ellipse', 'of-st-stands', { cx: S.x, cy: S.y + 1, rx: S.rx * 0.86, ry: S.ry * 0.8 }));
  const fx = S.rx * S.field, fy = S.ry * S.field * 0.72;
  out.push(s('rect', 'of-st-field', { x: S.x - fx, y: S.y + 2 - fy, width: 2 * fx, height: 2 * fy, rx: 2 }));
  for (let i = 1; i < 8; i++) { const x = S.x - fx + (2 * fx * i) / 8; out.push(s('line', 'of-st-line', { x1: x, y1: S.y + 2 - fy, x2: x, y2: S.y + 2 + fy })); }
  return out;
}

/** One play on a sheet, drawn about (0, 0): the line and backfield as Os, the defence as Xs, three routes. */
export function playSheet(w: number, h: number): SvgNode[] {
  const out: SvgNode[] = [s('rect', 'of-sheet', { x: -w / 2, y: -h / 2, width: w, height: h, rx: 1.5 })];
  const los = h * 0.08, r = w * 0.028;
  const o = (x: number, y: number): SvgNode => s('circle', 'of-o', { cx: x, cy: y, r });
  const x = (cx: number, cy: number): SvgNode => s('path', 'of-x', { d: `M${cx - r} ${cy - r} l${2 * r} ${2 * r} M${cx + r} ${cy - r} l${-2 * r} ${2 * r}` });
  for (const dx of [-0.16, -0.08, 0, 0.08, 0.16]) out.push(o(w * dx, los));
  out.push(o(-w * 0.38, los), o(w * 0.38, los), o(w * 0.26, los + r * 2.4), o(0, los + h * 0.16), o(0, los + h * 0.3));
  for (const dx of [-0.12, -0.04, 0.04, 0.12]) out.push(x(w * dx, los - h * 0.1));
  for (const dx of [-0.2, 0, 0.2]) out.push(x(w * dx, los - h * 0.24));
  out.push(x(-w * 0.38, los - h * 0.16), x(w * 0.38, los - h * 0.16), x(-w * 0.14, los - h * 0.42), x(w * 0.14, los - h * 0.42));
  // routes: a post from the left, an out from the right, the back's swing
  out.push(s('path', 'of-route', { d: `M${-w * 0.38} ${los - r} v${-h * 0.26} l${w * 0.14} ${-h * 0.16}` }));
  out.push(s('path', 'of-route', { d: `M${w * 0.38} ${los - r} v${-h * 0.2} h${-w * 0.14}` }));
  out.push(s('path', 'of-route of-run', { d: `M0 ${los + h * 0.3} q${w * 0.16} ${-h * 0.02} ${w * 0.22} ${-h * 0.3}` }));
  return out;
}

/** The desk and its stack of plays, each sheet turned a little, lying on the top. */
function desk(o = OFFICE): SvgNode[] {
  const D = o.desk, P = o.sheets, t = D.top;
  const front = pts([t[3]! as [number, number], t[2]! as [number, number], [t[2]![0]!, t[2]![1]! + D.edge], [t[3]![0]!, t[3]![1]! + D.edge]]);
  return [
    s('polygon', 'of-desk-shadow', { points: pts([[t[3]![0]! - 14, t[3]![1]! + D.edge], [o.w, t[2]![1]! + D.edge], [o.w, t[2]![1]! + D.edge + 60], [t[3]![0]! - 50, t[3]![1]! + D.edge + 60]]) }),
    s('polygon', 'of-desk-top', { points: pts(t as unknown as [number, number][]) }),
    s('polygon', 'of-desk-edge', { points: front }),
    ...P.at.map(([x, y, turn]) => s('g', 'of-sheet-g', { transform: `translate(${x} ${y}) rotate(${turn}) skewX(${P.skew}) scale(1 ${P.squash})` }, playSheet(P.w, P.h))),
  ];
}

/** Where the backdrop gets what it doesn't draw itself (dev/office.ts swaps these). */
export const OFFICE_SOURCES = {
  /** The live office's code waits this long after the menu shows (ms): the menu never waits for it. */
  startMs: 80,
  live: () => import('./office_live'),
  /** The reels the TV counts and plays. */
  reels: deviceReels as () => Promise<TvReel[]>,
  /** The player's clock, which lights the room. */
  now: () => new Date(),
};

const lessMotion = (): boolean => { try { return !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };
const after = (ms: number): Promise<void> => new Promise((r) => { window.setTimeout(r, ms); });

/** The live office in `box`, or null when it can't run (or the title screen was left first): the drawing stays. */
async function goLive(box: HTMLElement, still: boolean, from: typeof OFFICE_SOURCES): Promise<OfficeLive | null> {
  await after(from.startMs);
  try {
    if (!box.isConnected) return null;
    const { startOfficeLive } = await from.live();
    return box.isConnected ? await startOfficeLive(box, { still, now: from.now }) : null;
  } catch (e) {
    if (box.isConnected) console.warn('the office stays drawn', e);
    return null;
  }
}

export function officeBackdrop(from = OFFICE_SOURCES): HTMLElement {
  const o = OFFICE;
  const scene = s('svg', 'office-scene', { viewBox: `0 0 ${o.w} ${o.h}`, preserveAspectRatio: 'none', focusable: 'false' }, [
    s('rect', 'of-sky', { x: 0, y: 0, width: o.w, height: o.h }),
    s('ellipse', 'of-sun', { cx: o.sun[0]!, cy: o.sun[1]!, rx: o.sun[2]!, ry: o.sun[3]! }),
    ...skyline(o),
    ...stadium(o),
    s('rect', 'of-haze', { x: 0, y: o.corner.sill - 70, width: o.w, height: o.edge.sill - o.corner.sill + 70 }),
    s('polygon', 'of-glass', { points: pts([[0, o.edge.top], [o.corner.x, o.corner.top], [o.corner.x, o.corner.sill], [0, o.edge.sill]]) }),
    ...room(o),
    ...desk(o),
  ]);
  // Back to front: the TV's field (out of sight), the drawing with its own TV, the live office over it, the shade.
  const feed = el('div', { className: 'office-tv-feed' }), box = el('div', { className: 'office-live' }), drawn = drawnTv();
  const b = el('div', { className: 'title-backdrop office' }, [feed, el('div', { className: 'office-frame' }, [mount(scene) as unknown as HTMLElement, drawn.tv]), box, el('div', { className: 'title-shade office-shade' })]);
  b.setAttribute('aria-hidden', 'true');
  const still = lessMotion(), live = goLive(box, still, from);
  void after(OFFICE_TV.startMs).then(() => (b.isConnected ? runOfficeTv({ live, feed, drawn: drawn.set, reels: from.reels, still }) : undefined))
    .catch((e: unknown) => console.warn('the office TV stayed off', e));
  return b;
}
