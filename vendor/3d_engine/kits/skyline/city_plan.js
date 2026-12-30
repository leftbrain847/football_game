// A made-up city as a list of boxes: blocks on a turned street grid, low streets, downtowns that rise, towers with podiums, setbacks and
// crowns, and what stands on roofs. Pure and seeded: the same config gives the same city.
//   const plan = planCity();   // { boxes: [{ x, y, z, w, h, d, style, color, glass, seed, lit }], beacons: [{ x, y, z }], parks, inBlock(x, z) }
// Boxes are in the grid's own frame (turn the group by plan.turn); x, z is the middle, y the bottom.
import { SKYLINE } from './config.js';
import { linear } from './daylight.js';

export const rng = (seed) => { let s = (seed * 2654435761) >>> 0 || 1; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const STYLES = Object.keys(SKYLINE.facades);
export const styleIndex = (name) => STYLES.indexOf(name);

export function planCity(S = SKYLINE, seed = S.seed) {
  const C = S.city, R = rng(seed), a = C.turn * Math.PI / 180, cos = Math.cos(a), sin = Math.sin(a), boxes = [], beacons = [], parks = [];
  const toWorld = (x, z) => [x * cos + z * sin, -x * sin + z * cos], toGrid = (x, z) => [x * cos - z * sin, x * sin + z * cos];
  const pick = (list) => list[Math.floor(R() * list.length) % list.length], between = (p, q) => p + R() * (q - p);
  const box = (x, y, z, w, h, d, style, o = {}) => { const F = S.facades[style]; const b = { x, y, z, w, h, d, style, color: o.color ?? linear(pick(F.walls)), glass: o.glass ?? linear(pick(F.glass)), seed: o.seed ?? Math.floor(R() * 4096), lit: o.lit ?? between(0.55, 1.35) }; boxes.push(b); return b; };
  const plant = (x, y, z, w, d, n) => { for (let i = 0; i < n; i++) { const pw = between(0.12, 0.34) * w, pd = between(0.12, 0.34) * d; box(x + between(-0.3, 0.3) * w, y, z + between(-0.3, 0.3) * d, pw, between(1.6, 4.2), pd, 'plant'); } };

  /** A tower: podium, a shaft that steps in, a crown. */
  const tower = (x, z, w, d, h, style, crown) => {
    const like = box(x, 0, z, w * 1.35, between(12, 24), d * 1.3, R() < 0.5 ? 'ribbon' : style), F = S.facades[style], look = { color: linear(pick(F.walls)), glass: linear(pick(F.glass)), seed: like.seed, lit: between(0.6, 1.4) };
    if (crown === 'flat' || crown === 'slant') { box(x, 0, z, w, h, d, style, look); if (crown === 'slant') for (let i = 0; i < 6; i++) box(x - w / 2 + (w * (6 - i)) / 14, h + i * 3.2, z, (w * (6 - i)) / 7, 3.2, d, style, look); }
    else { const s1 = between(0.55, 0.72), s2 = between(0.8, 0.9); box(x, 0, z, w, h * s1, d, style, look); box(x, h * s1, z, w * 0.84, h * (s2 - s1), d * 0.84, style, look); box(x, h * s2, z, w * 0.62, h * (1 - s2), d * 0.62, style, look); }
    const top = crown === 'slant' ? h + 19 : h, cw = crown === 'flat' ? w : w * 0.5;
    if (crown !== 'slant') box(x, top, z, cw * 0.62, 5.5, cw * 0.56, 'plant');
    if (crown === 'spire') { const m = h * 0.2; box(x, top + 5, z, 2.6, m * 0.45, 2.6, 'plant'); box(x, top + 5 + m * 0.45, z, 1.1, m * 0.55, 1.1, 'plant'); beacons.push({ x, y: top + 5 + m, z }); } else if (h > 150) beacons.push({ x: x + cw * 0.3, y: top + 6, z: z + cw * 0.28 });
    if (crown === 'flat') plant(x, top, z, w, d, 3);
  };

  const heroes = C.heroes.map((h) => { const [x, z] = toGrid(h[0], h[1]); return { x, z, w: h[2], d: h[3], h: h[4], style: h[5], crown: h[6] }; });
  for (const h of heroes) tower(h.x, h.z, h.w, h.d, h.h, h.style, h.crown);
  const taken = (x, z, w, d) => heroes.some((h) => Math.abs(h.x - x) < (h.w * 1.35 + w) / 2 + 4 && Math.abs(h.z - z) < (h.d * 1.3 + d) / 2 + 4);
  const rise = (x, z) => C.rises.reduce((s, [rx, rz, up, wide]) => s + up * Math.exp(-((x - rx) ** 2 + (z - rz) ** 2) / (2 * wide * wide)), 0);
  const [sx, sz] = S.stadium.at, open = Math.tan(C.spread * Math.PI / 180), n = Math.ceil(C.reach / Math.min(...C.block)) + 1;
  for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) {
    const bx = (i + 0.5) * C.block[0], bz = (j + 0.5) * C.block[1], [wx, wz] = toWorld(bx, bz), far = Math.hypot(wx, wz);
    if (wz > -30 || far > C.reach || far < C.clear || Math.abs(wx) > -wz * open + 120 || Math.hypot(wx - sx, wz - sz) < S.stadium.clear) continue;
    if (R() < C.parks) { parks.push([i, j]); continue; }
    const bw = C.block[0] - C.street, bd = C.block[1] - C.street, up = rise(wx, wz), cols = up > 60 ? 1 + (R() < 0.75) : 2 + Math.floor(R() * 3), rows = up > 60 ? 1 + (R() < 0.35) : 2;
    for (let p = 0; p < cols; p++) for (let q = 0; q < rows; q++) {
      const lw = bw / cols, ld = bd / rows, x = bx - bw / 2 + (p + 0.5) * lw, z = bz - bd / 2 + (q + 0.5) * ld; if (taken(x, z, lw, ld)) continue;
      const h = between(...C.low) * (0.7 + R() * 0.6) + up * R() ** 1.35 * 1.15;
      if (h > C.tall) { const w = Math.min(lw * 0.72, between(26, 46)), d = Math.min(ld * 0.74, between(24, 42)); tower(x, z, w, d, h, pick(['glass', 'glass', 'pier', 'ribbon', 'punched']), h > 120 ? pick(['step', 'flat', 'slant', 'spire', 'flat']) : pick(['flat', 'flat', 'step'])); continue; }
      const w = lw * between(0.8, 0.97), d = ld * between(0.74, 0.95), b = box(x, 0, z, w, h, d, h > 32 ? pick(['ribbon', 'pier', 'punched']) : pick(['punched', 'punched', 'ribbon', 'pier']));
      if (h > 16 && R() < 0.4) box(x + between(-0.1, 0.1) * w, h, z, w * between(0.4, 0.7), between(3.4, 8), d * between(0.4, 0.75), b.style, { color: b.color, glass: b.glass, seed: b.seed, lit: b.lit });
      if (far < 950) plant(x, h, z, w, d, 1 + Math.floor(R() * 3));
    }
  }
  return { boxes, beacons: beacons.map((b) => { const [x, z] = toWorld(b.x, b.z); return { x, y: b.y, z }; }), parks, turn: a, toWorld, toGrid };
}
