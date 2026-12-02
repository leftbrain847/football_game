/**
 * 2D previews of a team, as SVG trees (svg.ts): the logo, a helmet side view, the kit front and back, and the field
 * with its end zones. Pure: same team, same drawing; no DOM here. The 3D gear will replace these in the game; the
 * editor keeps them because they draw instantly on any phone.
 */
import { resolveLogo, resolveStadium, resolveUniform, type TeamSpec, type Uniform, type UniformSet } from '../../teams';
import { h, t, type SvgNode } from './svg';

/** Drawing settings: the sample player on the kit, and the font stacks (system fonts only). */
export const DRAW = {
  sampleNumber: '12',
  sampleName: 'PLAYER',
  fonts: {
    block: { family: "'Arial Black', 'Helvetica Neue', Arial, system-ui, sans-serif", weight: 900, italic: false },
    collegiate: { family: "Rockwell, 'Roboto Slab', Georgia, serif", weight: 800, italic: false },
    rounded: { family: "'Arial Rounded MT Bold', 'Trebuchet MS', system-ui, sans-serif", weight: 700, italic: false },
    serif: { family: "Georgia, 'Times New Roman', serif", weight: 700, italic: false },
    stencil: { family: "Stencil, 'Courier New', monospace", weight: 700, italic: false },
    modern: { family: "Futura, 'Century Gothic', Avenir, 'Segoe UI', system-ui, sans-serif", weight: 600, italic: false },
    script: { family: "'Brush Script MT', 'Segoe Script', cursive", weight: 700, italic: true },
  } as Record<string, { family: string; weight: number; italic: boolean }>,
  visors: { clear: ['#dce8f0', 0.35], smoke: ['#1c1f24', 0.75], gold: ['#d4a017', 0.8], mirror: ['#8fc6ff', 0.85] } as Record<string, [string, number]>,
  fieldYards: 120,
  fieldWidthYards: 53.3,
};

const font = (name: string): Record<string, string | number> => {
  const f = DRAW.fonts[name] ?? DRAW.fonts['block']!;
  return { 'font-family': f.family, 'font-weight': f.weight, 'font-style': f.italic ? 'italic' : 'normal' };
};
const outlined = (fill: string, outline: string, width: number): Record<string, string | number> =>
  ({ fill, stroke: width > 0 ? outline : 'none', 'stroke-width': width, 'paint-order': 'stroke', 'stroke-linejoin': 'round' });
const r2 = (n: number): number => Math.round(n * 100) / 100;

// --- shapes ---------------------------------------------------------------------------------------------------------
const starPath = (outer: number, inner: number, points = 5): string => {
  const pts: string[] = [];
  for (let i = 0; i < points * 2; i++) {
    const a = (Math.PI * i) / points - Math.PI / 2, r = i % 2 ? inner : outer;
    pts.push(`${r2(Math.cos(a) * r)},${r2(Math.sin(a) * r)}`);
  }
  return `M${pts.join(' L')} Z`;
};
const circlePath = (cx: number, cy: number, r: number): string => `M${cx - r},${cy} a${r},${r} 0 1,0 ${2 * r},0 a${r},${r} 0 1,0 ${-2 * r},0 Z`;

/** Badge outlines in a 100 x 100 box centred on 0. */
export const BADGES: Record<string, string> = {
  circle: circlePath(0, 0, 44),
  shield: 'M-38,-42 H38 V0 C38,24 18,38 0,46 C-18,38 -38,24 -38,0 Z',
  diamond: 'M0,-46 L46,0 L0,46 L-46,0 Z',
  square: 'M-30,-40 H30 Q40,-40 40,-30 V30 Q40,40 30,40 H-30 Q-40,40 -40,30 V-30 Q-40,-40 -30,-40 Z',
  hexagon: 'M0,-46 L40,-23 L40,23 L0,46 L-40,23 L-40,-23 Z',
  pennant: 'M-44,-34 L46,0 L-44,34 Z',
  star: starPath(49, 24),
};

/** Emblems in a 2 x 2 box centred on 0. */
export const EMBLEMS: Record<string, string> = {
  star: starPath(1, 0.42),
  bolt: 'M0.2,-1 L-0.55,0.1 L-0.05,0.1 L-0.25,1 L0.55,-0.15 L0.05,-0.15 Z',
  horn: 'M-0.8,0.9 C-0.9,0 -0.5,-0.7 0.1,-0.95 C-0.2,-0.5 -0.3,0 -0.1,0.4 C0.2,0.1 0.6,-0.1 0.95,-0.1 C0.6,0.2 0.2,0.6 -0.2,0.95 Z',
  wing: 'M-0.9,0.5 C-0.6,-0.4 0.1,-0.9 0.95,-0.9 C0.6,-0.6 0.7,-0.5 0.4,-0.35 C0.7,-0.3 0.6,-0.1 0.3,0 C0.5,0.1 0.4,0.25 0.1,0.3 C0.2,0.45 0,0.55 -0.3,0.55 Z',
  claw: 'M-0.85,-0.9 L-0.6,-0.9 L-0.25,0.9 L-0.5,0.9 Z M-0.3,-0.9 L-0.05,-0.9 L0.3,0.9 L0.05,0.9 Z M0.25,-0.9 L0.5,-0.9 L0.85,0.9 L0.6,0.9 Z',
  arrow: 'M0,-1 L0.6,-0.3 L0.22,-0.3 L0.22,1 L-0.22,1 L-0.22,-0.3 L-0.6,-0.3 Z',
  wave: 'M-1,0.2 C-0.6,-0.6 0.1,-0.7 0.5,-0.3 C0.2,-0.35 0,-0.1 0.1,0.15 C0.3,0.4 0.7,0.3 1,0.1 C0.7,0.8 -0.4,0.9 -1,0.6 Z',
  flame: 'M0,-1 C0.5,-0.4 0.8,0 0.6,0.5 C0.45,0.85 0.2,1 0,1 C-0.2,1 -0.5,0.85 -0.6,0.5 C-0.75,0 -0.4,-0.2 -0.3,-0.6 C-0.15,-0.3 -0.05,-0.25 0,-0.3 C0.1,-0.5 0.05,-0.8 0,-1 Z',
  crown: 'M-0.9,0.6 L-0.9,-0.5 L-0.45,0 L0,-0.8 L0.45,0 L0.9,-0.5 L0.9,0.6 Z',
  anchor: 'M-0.12,-0.75 A0.2,0.2 0 1 1 0.12,-0.75 L0.12,0.65 C0.4,0.6 0.6,0.4 0.7,0.15 L0.55,0.1 L0.85,-0.1 L0.9,0.3 L0.8,0.22 C0.7,0.65 0.35,0.95 0,0.95 C-0.35,0.95 -0.7,0.65 -0.8,0.22 L-0.9,0.3 L-0.85,-0.1 L-0.55,0.1 L-0.7,0.15 C-0.6,0.4 -0.4,0.6 -0.12,0.65 Z M-0.45,-0.45 H0.45 V-0.3 H-0.45 Z',
  mountain: 'M-1,0.8 L-0.35,-0.5 L-0.1,-0.1 L0.25,-0.85 L1,0.8 Z',
  paw: `M-0.45,0.45 C-0.45,0 0.45,0 0.45,0.45 C0.45,0.85 -0.45,0.85 -0.45,0.45 Z ${circlePath(-0.62, -0.05, 0.18)} ${circlePath(-0.25, -0.45, 0.2)} ${circlePath(0.25, -0.45, 0.2)} ${circlePath(0.62, -0.05, 0.18)}`,
  feather: 'M0.7,-0.95 C-0.2,-0.7 -0.6,0 -0.55,0.55 L-0.85,0.95 L-0.75,1 L-0.45,0.65 C0.1,0.65 0.7,0.1 0.7,-0.95 Z',
};

// --- logo -----------------------------------------------------------------------------------------------------------
/** The logo's parts in a 100 x 100 box centred on 0. `id` makes its internal ids unique on the page. */
export function logoNodes(logo: TeamSpec['logo'], id: string): SvgNode[] {
  const out: SvgNode[] = [];
  const badge = BADGES[logo.shape];
  if (badge) out.push(h('path', { d: badge, ...outlined(logo.fill, logo.outline, logo.outlineWidth) }));
  const em = logo.emblem, path = EMBLEMS[em.kind];
  if (path) {
    const s = r2(em.size * 40);
    out.push(h('g', { transform: `translate(${r2(em.x * 80)} ${r2(em.y * 80)}) rotate(${em.rotation}) scale(${em.flip ? -s : s} ${s})` }, [
      h('path', { d: path, ...outlined(em.fill, em.outline, em.outlineWidth), 'vector-effect': 'non-scaling-stroke' }),
    ]));
  }
  const tx = logo.text;
  if (tx.value) {
    const size = r2(Math.min(tx.size * 100, 170 / Math.max(1, tx.value.length)));
    const y = r2(tx.y * 80);
    const common = { ...font(tx.font), 'font-size': size, 'text-anchor': 'middle', ...outlined(tx.fill, tx.outline, tx.outlineWidth) };
    if (tx.style === 'arch') {
      const arcId = `${id}-arc`;
      out.push(h('path', { id: arcId, d: `M-40,${y + size * 0.35} A44,44 0 0 1 40,${y + size * 0.35}`, fill: 'none' }));
      out.push(h('text', common, [t('textPath', { href: `#${arcId}`, startOffset: '50%' }, tx.value)]));
    } else {
      out.push(t('text', { ...common, x: 0, y: r2(y + size * 0.35), ...(tx.style === 'slant' ? { transform: 'skewX(-12)' } : {}) }, tx.value));
    }
  }
  return out;
}

export function drawLogo(team: TeamSpec, id = 'logo'): SvgNode {
  return h('svg', { viewBox: '-50 -50 100 100', role: 'img', 'aria-label': `${team.city} ${team.nickname} logo` }, logoNodes(resolveLogo(team), id));
}

// --- helmet ---------------------------------------------------------------------------------------------------------
const SHELL = 'M30,120 C20,70 50,22 110,18 C165,15 200,55 198,96 L172,98 C160,99 152,106 151,118 L150,128 C149,138 140,142 128,142 L60,142 C45,142 33,134 30,120 Z';
const CROWN = 'M190,68 C174,30 112,10 62,38 C46,50 40,72 44,100';
const TIGER = ['M70,30 L82,52 L88,26 Z', 'M100,19 L106,46 L116,19 Z', 'M132,21 L132,50 L146,26 Z', 'M160,34 L152,58 L172,44 Z', 'M48,48 L64,62 L60,38 Z', 'M36,70 L54,78 L42,58 Z'];
const MASKS: Record<string, string[]> = {
  open: ['M152,112 C176,112 198,116 208,124'],
  two_bar: ['M152,104 C182,104 202,110 208,120', 'M150,128 C178,132 198,134 206,140', 'M200,108 L204,142'],
  three_bar: ['M152,102 C182,102 202,108 208,116', 'M151,118 C180,120 200,124 207,128', 'M150,132 C178,136 198,138 205,142', 'M201,104 L204,144'],
  cage: ['M152,102 C182,102 202,108 208,116', 'M151,118 C180,120 200,124 207,128', 'M150,132 C178,136 198,138 205,142', 'M170,103 L170,136', 'M188,105 L188,139', 'M203,108 L204,144'],
};

export function drawHelmet(team: TeamSpec, set: UniformSet, id = 'helmet'): SvgNode {
  const u = resolveUniform(team, set), H = u.helmet, logo = resolveLogo(team);
  const c = H.stripe.colors, c0 = c[0] ?? H.shell, c1 = c[1] ?? c0, c2 = c[2] ?? c0;
  const clip = `${id}-clip`, grad = `${id}-metal`;
  const stripe: SvgNode[] = [];
  const crown = (stroke: string, w: number): SvgNode => h('path', { d: CROWN, fill: 'none', stroke, 'stroke-width': w, 'stroke-linecap': 'butt' });
  if (H.stripe.style === 'single') stripe.push(crown(c0, 11));
  if (H.stripe.style === 'double') stripe.push(crown(c0, 22), crown(H.shell, 10), crown(c1, 3));
  if (H.stripe.style === 'triple') stripe.push(crown(c1, 26), crown(H.shell, 18), crown(c0, 9), crown(c2, 2));
  if (H.stripe.style === 'tiger') stripe.push(...TIGER.map((d, i) => h('path', { d, fill: c[i % c.length] ?? c0 })));
  const decal = (x: number, y: number, k: number, key: string): SvgNode =>
    H.decal.kind === 'number'
      ? t('text', { x, y: y + 12 * k, 'text-anchor': 'middle', 'font-size': 34 * k, ...font(u.jersey.number.font), ...outlined(u.jersey.number.fill, u.jersey.number.outline, u.jersey.number.outlineWidth) }, DRAW.sampleNumber)
      : h('g', { transform: `translate(${x} ${y}) scale(${r2(0.5 * k)})` }, logoNodes(logo, `${id}-${key}`));
  const p = H.decal.placement, k = H.decal.size;
  const decals: SvgNode[] = H.decal.kind === 'none' ? [] : [
    ...(p === 'sides' || p === 'sides_and_back' ? [decal(98, 78, k, 'side')] : []),
    ...(p === 'front' ? [decal(170, 56, 0.45 * k, 'front')] : []),
    ...(p === 'back' || p === 'sides_and_back' ? [decal(44, 92, 0.4 * k, 'back')] : []),
  ];
  const visor = DRAW.visors[u.visor];
  return h('svg', { viewBox: '0 0 220 160', role: 'img', 'aria-label': `${set} helmet` }, [
    h('defs', {}, [
      h('clipPath', { id: clip }, [h('path', { d: SHELL })]),
      h('linearGradient', { id: grad, x1: 0, y1: 0, x2: 0, y2: 1 }, [
        h('stop', { offset: '0', 'stop-color': '#ffffff', 'stop-opacity': 0.55 }),
        h('stop', { offset: '0.45', 'stop-color': '#ffffff', 'stop-opacity': 0.05 }),
        h('stop', { offset: '1', 'stop-color': '#000000', 'stop-opacity': 0.35 }),
      ]),
    ]),
    h('path', { d: SHELL, fill: H.shell, stroke: '#00000040', 'stroke-width': 1.5 }),
    h('g', { 'clip-path': `url(#${clip})` }, [
      ...stripe,
      ...decals,
      u.jersey.number.onHelmet ? t('text', { x: 50, y: 128, 'text-anchor': 'middle', 'font-size': 16, ...font(u.jersey.number.font), ...outlined(u.jersey.number.fill, u.jersey.number.outline, 1) }, DRAW.sampleNumber) : null,
      h('circle', { cx: 112, cy: 112, r: 7, fill: '#00000055' }),
      H.finish === 'gloss' ? h('ellipse', { cx: 96, cy: 42, rx: 46, ry: 13, transform: 'rotate(-14 96 42)', fill: '#ffffff', 'fill-opacity': 0.32 }) : null,
      H.finish === 'metallic' ? h('path', { d: SHELL, fill: `url(#${grad})` }) : null,
      H.finish === 'matte' ? h('path', { d: SHELL, fill: '#000000', 'fill-opacity': 0.06 }) : null,
    ]),
    visor ? h('path', { d: 'M152,96 C170,94 188,98 197,104 L194,118 C182,114 166,112 151,114 Z', fill: visor[0], 'fill-opacity': visor[1] }) : null,
    h('g', { fill: 'none', stroke: '#00000045', 'stroke-width': 7, 'stroke-linecap': 'round' }, (MASKS[H.facemaskStyle] ?? MASKS['two_bar']!).map((d) => h('path', { d }))),
    h('g', { fill: 'none', stroke: H.facemask, 'stroke-width': 5, 'stroke-linecap': 'round' }, (MASKS[H.facemaskStyle] ?? MASKS['two_bar']!).map((d) => h('path', { d }))),
    h('path', { d: 'M150,106 L158,104 M150,130 L157,130', stroke: H.facemask, 'stroke-width': 6, 'stroke-linecap': 'round' }),
  ]);
}

// --- kit ------------------------------------------------------------------------------------------------------------
const mirror = (pts: [number, number][]): [number, number][] => pts.map(([x, y]) => [200 - x, y]);
const poly = (pts: [number, number][]): string => `M${pts.map(([x, y]) => `${x},${y}`).join(' L')} Z`;
const SLEEVE: [number, number][] = [[62, 36], [30, 54], [38, 82], [60, 72]];
const ARM: [number, number][] = [[34, 70], [20, 128], [32, 132], [50, 80]];

function stripesDown(style: string, colors: string[], x0: number, y0: number, x1: number, y1: number, side: 1 | -1): SvgNode[] {
  if (style === 'none' || !colors.length) return [];
  if (style === 'tiger') {
    const pts: string[] = [];
    for (let i = 0; i <= 8; i++) { const f = i / 8; pts.push(`${r2(x0 + (x1 - x0) * f + (i % 2 ? 4 * side : 0))},${r2(y0 + (y1 - y0) * f)}`); }
    return [h('polyline', { points: pts.join(' '), fill: 'none', stroke: colors[0]!, 'stroke-width': 4 })];
  }
  const n = style === 'single' ? 1 : style === 'double' ? 2 : 3, w = n === 1 ? 5 : 3;
  return Array.from({ length: n }, (_, i) => {
    const off = (i - (n - 1) / 2) * 4.5 * side + 4 * side;
    return h('line', { x1: x0 + off, y1: y0, x2: x1 + off, y2: y1, stroke: colors[i % colors.length]!, 'stroke-width': w });
  });
}

function sockBands(style: string, colors: string[], x: number, w: number): SvgNode[] {
  if (style === 'none' || !colors.length) return [];
  const ys = style === 'single' ? [206] : style === 'double' ? [202, 210] : style === 'triple' ? [198, 205, 212] : [196, 204, 212, 220];
  return ys.map((y, i) => h('rect', { x, y, width: w, height: style === 'hoops' ? 5 : 4, fill: colors[i % colors.length]! }));
}

/** The kit, flat: jersey, arms, gloves, pants, socks and cleats. side: 'front' or 'back' (name and big number). */
export function drawKit(team: TeamSpec, set: UniformSet, side: 'front' | 'back' = 'front'): SvgNode {
  const u: Uniform = resolveUniform(team, set), J = u.jersey, N = J.number;
  const num = (x: number, y: number, size: number, ow: number): SvgNode =>
    t('text', { x, y, 'text-anchor': 'middle', 'font-size': size, ...font(N.font), ...outlined(N.fill, N.outline, ow) }, DRAW.sampleNumber);
  const sleeveStripes = (pts: [number, number][], m: 1 | -1): SvgNode[] => {
    const [, a, b] = pts as [[number, number], [number, number], [number, number]];
    return Array.from({ length: J.sleeveStripes.count }, (_, i) => {
      const d = 6 + i * 5;
      return h('line', { x1: a[0] + d * 0.94 * m, y1: a[1] - d * 0.33, x2: b[0] + d * 0.94 * m, y2: b[1] - d * 0.33, stroke: J.sleeveStripes.colors[i % J.sleeveStripes.colors.length]!, 'stroke-width': 3 });
    });
  };
  const collar = side === 'back' ? 'M80,30 C90,36 110,36 120,30 L118,35 C110,40 90,40 82,35 Z'
    : J.collarStyle === 'v_neck' ? 'M80,30 L100,52 L120,30 L113,30 L100,44 L87,30 Z'
      : J.collarStyle === 'round' ? 'M80,30 C86,46 114,46 120,30 L113,30 C108,39 92,39 87,30 Z'
        : 'M80,30 C88,40 112,40 120,30 L117,29 C110,35 90,35 83,29 Z';
  return h('svg', { viewBox: '0 0 200 256', role: 'img', 'aria-label': `${set} uniform, ${side}` }, [
    // arms and gloves (undershirt sleeves)
    h('path', { d: poly(ARM), fill: u.undershirt, stroke: '#00000030' }), h('path', { d: poly(mirror(ARM)), fill: u.undershirt, stroke: '#00000030' }),
    h('ellipse', { cx: 26, cy: 134, rx: 8, ry: 10, fill: u.gloves, stroke: '#00000030' }), h('ellipse', { cx: 174, cy: 134, rx: 8, ry: 10, fill: u.gloves, stroke: '#00000030' }),
    // pants, stripes, socks, cleats
    h('path', { d: 'M52,120 L148,120 L150,192 L108,194 L100,152 L92,194 L50,192 Z', fill: u.pants.color, stroke: '#00000030' }),
    ...stripesDown(u.pants.stripe.style, u.pants.stripe.colors, 53, 122, 51, 190, 1),
    ...stripesDown(u.pants.stripe.style, u.pants.stripe.colors, 147, 122, 149, 190, -1),
    h('rect', { x: 54, y: 192, width: 34, height: 46, fill: u.socks.color, stroke: '#00000030' }), h('rect', { x: 112, y: 192, width: 34, height: 46, fill: u.socks.color, stroke: '#00000030' }),
    ...sockBands(u.socks.stripe.style, u.socks.stripe.colors, 54, 34), ...sockBands(u.socks.stripe.style, u.socks.stripe.colors, 112, 34),
    h('path', { d: 'M50,238 L90,238 L92,250 L46,250 Z', fill: u.cleats, stroke: '#00000030' }), h('path', { d: 'M110,238 L150,238 L154,250 L108,250 Z', fill: u.cleats, stroke: '#00000030' }),
    // jersey: sleeves, body, yoke, collar
    h('path', { d: poly(SLEEVE), fill: J.sleeve, stroke: '#00000030' }), h('path', { d: poly(mirror(SLEEVE)), fill: J.sleeve, stroke: '#00000030' }),
    ...sleeveStripes(SLEEVE, 1), ...sleeveStripes(mirror(SLEEVE), -1),
    h('path', { d: 'M60,38 L80,30 C90,38 110,38 120,30 L140,38 L148,124 L52,124 Z', fill: J.body }),
    h('path', { d: 'M60,38 L80,30 C90,38 110,38 120,30 L140,38 L142,56 L58,56 Z', fill: J.yoke }),
    h('path', { d: collar, fill: J.collar }),
    N.onSleeves ? num(46, 70, 13, 0.8) : null,
    N.onSleeves ? num(154, 70, 13, 0.8) : null,
    side === 'front' ? num(100, 104, 40, N.outlineWidth * 1.5) : num(100, 112, 50, N.outlineWidth * 1.8),
    side === 'back' && J.nameplate.show ? t('text', { x: 100, y: 64, 'text-anchor': 'middle', 'font-size': 11, 'letter-spacing': 1.5, ...font('block'), fill: J.nameplate.color }, DRAW.sampleName) : null,
    h('path', { d: 'M60,38 L80,30 C90,38 110,38 120,30 L140,38 L148,124 L52,124 Z', fill: 'none', stroke: '#00000030' }),
  ]);
}

// --- field ----------------------------------------------------------------------------------------------------------
export function drawField(team: TeamSpec, id = 'field'): SvgNode {
  const S = resolveStadium(team), logo = resolveLogo(team), T = S.turf, E = S.endZones;
  const x0 = 14, y0 = 14, L = 312, W = r2((L * DRAW.fieldWidthYards) / DRAW.fieldYards), yd = L / DRAW.fieldYards, ez = 10 * yd;
  const turf: SvgNode[] = [h('rect', { x: x0, y: y0, width: L, height: W, fill: T.color })];
  if (T.pattern !== 'solid') {
    const step = T.stripeYards * (T.pattern === 'wide_stripes' ? 2 : 1) * yd;
    for (let i = 0, x = x0 + ez; x < x0 + L - ez - 0.01; i++, x += step) {
      const w = Math.min(step, x0 + L - ez - x);
      if (T.pattern === 'checker') {
        const rows = 6, rh = W / rows;
        for (let r = 0; r < rows; r++) if ((i + r) % 2) turf.push(h('rect', { x: r2(x), y: r2(y0 + r * rh), width: r2(w), height: r2(rh), fill: T.patternColor }));
      } else if (i % 2) turf.push(h('rect', { x: r2(x), y: y0, width: r2(w), height: W, fill: T.patternColor }));
    }
  }
  const lines: SvgNode[] = [];
  for (let y = 0; y <= 100; y += 5) {
    const x = r2(x0 + ez + y * yd);
    lines.push(h('line', { x1: x, y1: y0, x2: x, y2: y0 + W, stroke: T.lines, 'stroke-width': y % 50 === 0 ? 1.6 : y % 10 === 0 ? 0.9 : 0.5 }));
    if (y % 10 === 0 && y > 0 && y < 100) {
      const label = String(y <= 50 ? y : 100 - y);
      lines.push(t('text', { x, y: y0 + W - 8, 'text-anchor': 'middle', 'font-size': 7, ...font('block'), fill: T.lines }, label));
      lines.push(t('text', { x, y: y0 + 13, 'text-anchor': 'middle', 'font-size': 7, ...font('block'), fill: T.lines, transform: `rotate(180 ${x} ${y0 + 10.5})` }, label));
    }
  }
  const endZone = (x: number, text: string, rot: number, key: string): SvgNode[] => {
    const cx = r2(x + ez / 2), cy = r2(y0 + W / 2), out: SvgNode[] = [h('rect', { x: r2(x), y: y0, width: r2(ez), height: W, fill: E.fill })];
    if (E.pattern === 'diagonal') for (let k = -W; k < ez; k += 7) out.push(h('line', { x1: r2(x + k), y1: y0 + W, x2: r2(x + k + W), y2: y0, stroke: E.patternColor, 'stroke-width': 2, 'clip-path': `url(#${id}-${key})` }));
    if (E.pattern === 'checker') for (let i = 0; i < 4; i++) for (let j = 0; j < 14; j++) if ((i + j) % 2) out.push(h('rect', { x: r2(x + (i * ez) / 4), y: r2(y0 + (j * W) / 14), width: r2(ez / 4), height: r2(W / 14), fill: E.patternColor }));
    if (E.pattern === 'border') out.push(h('rect', { x: r2(x + 3), y: y0 + 3, width: r2(ez - 6), height: W - 6, fill: 'none', stroke: E.patternColor, 'stroke-width': 2 }));
    const size = r2(Math.min(20, (W - (E.logos ? 40 : 12)) / Math.max(1, text.length * 0.68)));
    if (text) out.push(t('text', { x: cx, y: r2(cy + size * 0.35), transform: `rotate(${rot} ${cx} ${cy})`, 'text-anchor': 'middle', 'font-size': size, ...font(E.font), ...outlined(E.textColor, E.textOutline, 1.2) }, text));
    if (E.logos) for (const dy of [-W / 2 + 14, W / 2 - 14]) out.push(h('g', { transform: `translate(${cx} ${r2(cy + dy)}) rotate(${rot}) scale(0.2)` }, logoNodes(logo, `${id}-${key}-${dy > 0 ? 'b' : 'a'}`)));
    return out;
  };
  const mid = S.midfield, mx = x0 + L / 2, my = y0 + W / 2, ms = mid.size;
  const midNode = mid.kind === 'logo' ? h('g', { transform: `translate(${mx} ${my}) scale(${r2(0.42 * ms)})` }, logoNodes(logo, `${id}-mid`))
    : mid.kind === 'none' ? null
      : t('text', { x: mx, y: r2(my + 6 * ms), 'text-anchor': 'middle', 'font-size': r2((mid.kind === 'abbreviation' ? 22 : 13) * ms), ...font(E.font), ...outlined(E.fill, E.textOutline, 1) }, mid.kind === 'abbreviation' ? team.abbreviation : team.nickname.toUpperCase());
  return h('svg', { viewBox: `0 0 ${L + 2 * x0} ${r2(W + 2 * y0)}`, role: 'img', 'aria-label': `${S.name} field` }, [
    h('defs', {}, [h('clipPath', { id: `${id}-l` }, [h('rect', { x: x0, y: y0, width: r2(ez), height: W })]), h('clipPath', { id: `${id}-r` }, [h('rect', { x: r2(x0 + L - ez), y: y0, width: r2(ez), height: W })])]),
    h('rect', { x: 0, y: 0, width: L + 2 * x0, height: r2(W + 2 * y0), rx: 10, fill: S.seats }),
    h('rect', { x: 8, y: 8, width: L + 12, height: r2(W + 12), rx: 4, fill: S.wall }),
    ...turf,
    ...endZone(x0, E.text1, -90, 'l'),
    ...endZone(x0 + L - ez, E.text2, 90, 'r'),
    ...lines,
    midNode,
    h('rect', { x: x0, y: y0, width: L, height: W, fill: 'none', stroke: T.lines, 'stroke-width': 1.6 }),
    S.roof !== 'open' ? h('rect', { x: 2, y: 2, width: L + 2 * x0 - 4, height: r2(W + 2 * y0 - 4), rx: 9, fill: 'none', stroke: '#ffffff', 'stroke-opacity': 0.5, 'stroke-width': 2, 'stroke-dasharray': S.roof === 'retractable' ? '8 5' : 'none' }) : null,
  ]);
}
