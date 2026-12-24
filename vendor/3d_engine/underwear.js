// Underwear (J, 2026-12-21): what a figure strips to (fig.setOutfit(underwearOutfit())). Cotton: short
// drawers and a sleeveless undershirt, off-white. One garment each over gear.js's shell, like the casual set
// (src/casual_outfit.js); no shoes, no pieces. Every number is in UNDERWEAR.

const ARMS = ['Left', 'Right'].flatMap((s) => [`${s}Arm`, `${s}ForeArm`, `${s}Hand`, `${s === 'Left' ? 'L' : 'R'}Thumb`, `${s}FingerBase`, `${s}HandFinger1`]);

export const UNDERWEAR = {
  colors: { drawers: '#ece6d8', vest: '#f1ece0' },
  slots: { drawers: 0, vest: 1 },
  /** Drawers: the waist over the hip joint, the leg hem under it (m); the cloth's stand-off from the skin (m). */
  drawers: { waistAboveHip: 0.07, hemBelowHip: 0.3, thick: 0.004 },
  /** The undershirt: the hem under the hip joint, the neck under the Neck joint, the armholes clear of the arms (m). */
  vest: { hemBelowHip: -0.02, neckBelow: 0.07, thick: 0.003 },
  fabric: { roughness: 0.85, knit: 0.5, knitScale: 0.003 },
};

/** The garments: [drawers, undershirt]. */
export function underwearGarments(U = UNDERWEAR) {
  const D = U.drawers, V = U.vest, S = U.slots;
  const armW = (ctx, i) => ctx.w(i, ARMS);
  const drawers = {
    name: 'drawers', slot: S.drawers, cover: 0.02,
    field: (p, ctx, i) => Math.min(ctx.j('Hips').y + D.waistAboveHip - p.y, p.y - (ctx.j('Hips').y - D.hemBelowHip), 0.5 - armW(ctx, i)),
    offset: () => D.thick,
    pin: () => 1,
  };
  const vest = {
    name: 'vest', slot: S.vest, cover: 0.02,
    field: (p, ctx, i) => Math.min(ctx.j('Neck').y - V.neckBelow - p.y, p.y - (ctx.j('Hips').y - V.hemBelowHip), 0.4 - armW(ctx, i)),
    offset: () => V.thick,
    pin: () => 1,
  };
  return { key: 'underwear1', garments: [drawers, vest] };
}

/** An underwear outfit for makeFigure / fig.setOutfit: colours { drawers, vest } (hex). */
export function underwearOutfit(colors = {}, U = UNDERWEAR) {
  const g = underwearGarments(U), col = { ...U.colors, ...colors }, slots = [];
  slots[U.slots.drawers] = { color: col.drawers, ...U.fabric };
  slots[U.slots.vest] = { color: col.vest, ...U.fabric };
  return { key: `${g.key}|${col.drawers}|${col.vest}`, garments: g.garments, material: { slots, roughness: U.fabric.roughness }, headwear: 'none' };
}
