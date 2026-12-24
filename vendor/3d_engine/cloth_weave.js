// What cloth is made of, up close: one small tiling picture per material (its threads' relief, light and dark, and gloss), drawn
// here from the weave itself, all in one texture array, so every garment of every figure shares it. garments.js lays them
// along the pattern, so a twill's line and a shirt's threads run the way the piece was cut.
import * as THREE from 'three';

/**
 * Materials by name. weave: the tile's size on the cloth (m); relief: how strongly its threads show; rough, sheen (a soft light at
 * grazing angles: wool's nap, silk's gleam), metal; wear: how much edges and knees show use; draw: which picture below.
 */
export const CLOTHS = {
  cotton: { draw: 'plain', weave: 0.016, relief: 0.35, rough: 0.88, sheen: 0.12, wear: 0.45 },
  serge: { draw: 'twill', weave: 0.02, relief: 0.4, rough: 0.86, sheen: 0.45, wear: 0.25 },
  drill: { draw: 'twill', weave: 0.026, relief: 0.5, rough: 0.84, sheen: 0.12, wear: 0.5 },
  gabardine: { draw: 'twill', weave: 0.014, relief: 0.28, rough: 0.7, sheen: 0.3, wear: 0.2 },
  linen: { draw: 'slub', weave: 0.028, relief: 0.5, rough: 0.8, sheen: 0.15, wear: 0.35 },
  canvas: { draw: 'coarse', weave: 0.02, relief: 0.6, rough: 0.93, sheen: 0.06, wear: 0.6 },
  silk: { draw: 'satin', weave: 0.012, relief: 0.12, rough: 0.34, sheen: 0.7, wear: 0.05 },
  leather: { draw: 'grain', weave: 0.05, relief: 0.6, rough: 0.46, sheen: 0.08, wear: 0.55 },
  patent: { draw: 'smooth', weave: 0.05, relief: 0.1, rough: 0.16, sheen: 0.05, wear: 0.1 },
  suede: { draw: 'felt', weave: 0.03, relief: 0.4, rough: 0.96, sheen: 0.4, wear: 0.4 },
  felt: { draw: 'felt', weave: 0.03, relief: 0.35, rough: 0.95, sheen: 0.35, wear: 0.2 },
  knit: { draw: 'knit', weave: 0.022, relief: 0.6, rough: 0.92, sheen: 0.25, wear: 0.3 },
  braid: { draw: 'braid', weave: 0.012, relief: 0.9, rough: 0.38, sheen: 0.1, metal: 0.75, wear: 0.15 },
  brass: { draw: 'smooth', weave: 0.05, relief: 0.15, rough: 0.28, sheen: 0, metal: 0.95, wear: 0.3 },
  steel: { draw: 'smooth', weave: 0.05, relief: 0.15, rough: 0.36, sheen: 0, metal: 0.9, wear: 0.3 },
  horn: { draw: 'smooth', weave: 0.05, relief: 0.1, rough: 0.35, sheen: 0, wear: 0.1 },
  rope: { draw: 'braid', weave: 0.03, relief: 0.9, rough: 0.95, sheen: 0.1, wear: 0.3 },
};
export const WEAVE = { size: 128, draws: ['plain', 'twill', 'slub', 'coarse', 'satin', 'grain', 'smooth', 'felt', 'knit', 'braid'] };

/** The array layer a material's picture is in. */
export const clothLayer = (cloth) => WEAVE.draws.indexOf((CLOTHS[cloth] || CLOTHS.cotton).draw);

const TAU = Math.PI * 2, fract = (x) => x - Math.floor(x);
const hash = (a, b, s) => { let h = Math.imul(a, 374761393) + Math.imul(b, 668265263) + Math.imul(s, 2246822519); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };
/** Smooth noise that tiles every `n` cells (x, y in 0..1). */
function tile(x, y, n, s = 0) {
  const X = x * n, Y = y * n, i = Math.floor(X), j = Math.floor(Y), f = X - i, g = Y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g), w = (q) => ((q % n) + n) % n, h = (a, b) => hash(w(a), w(b), s);
  return (h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - v) + (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * v;
}
// threads over and under: over(i, j) says whether the warp thread i lies over the weft thread j. -> [height, which thread's id]
function woven(x, y, nx, ny, over, bulk = 1) {
  const X = x * nx, Y = y * ny, i = Math.floor(X), j = Math.floor(Y), a = X - i - 0.5, b = Y - j - 0.5, wp = over(i, j);
  const across = wp ? a : b, along = wp ? b : a, h = Math.sqrt(Math.max(0, 1 - (across * 2.1) ** 2)) * (0.72 + 0.28 * Math.cos(along * Math.PI)) * bulk; // a round thread, dipping where it goes under
  return [h, wp ? hash(i % nx, 7, 1) : hash(j % ny, 9, 2)];
}
/** height, light (0.5 even), gloss (0.5 even) of each picture at x, y in 0..1. */
const DRAW = {
  plain(x, y) { const [h, id] = woven(x, y, 24, 24, (i, j) => (i + j) % 2 === 0); return [h, 0.5 + (h - 0.6) * 0.28 + (id - 0.5) * 0.16, 0.5]; },
  twill(x, y) { const [h, id] = woven(x, y, 24, 24, (i, j) => (((i - j) % 4) + 4) % 4 < 2); return [h, 0.5 + (h - 0.6) * 0.32 + (id - 0.5) * 0.12, 0.5 - (h - 0.6) * 0.1]; },
  slub(x, y) { const d = 0.6 + 0.8 * tile(x * 1, y, 6, 5), [h, id] = woven(x, y, 20, 20, (i, j) => (i + j) % 2 === 0, d); return [h, 0.5 + (h - 0.55) * 0.25 + (id - 0.5) * 0.34, 0.5]; },
  coarse(x, y) { const wx = x + 0.002 * Math.sin(TAU * y * 3), [h, id] = woven(fract(wx), y, 14, 14, (i, j) => (i + j) % 2 === 0, 0.9 + 0.2 * tile(x, y, 14, 8)); return [h, 0.5 + (h - 0.6) * 0.4 + (id - 0.5) * 0.14 + (tile(x, y, 40, 2) - 0.5) * 0.12, 0.5]; },
  satin(x, y) { const [h, id] = woven(x, y, 32, 32, (i, j) => (((i * 3 - j) % 8) + 8) % 8 !== 0); return [h * 0.6, 0.5 + (id - 0.5) * 0.08, 0.5 + (id - 0.5) * 0.2]; },
  grain(x, y) { // leather: pebbles between fine creases (the nearest of scattered points, tiling)
    const n = 14, X = x * n, Y = y * n, i = Math.floor(X), j = Math.floor(Y); let a = 9, b = 9;
    for (let p = -1; p <= 1; p++) for (let q = -1; q <= 1; q++) { const u = i + p, v = j + q, w = (k) => ((k % n) + n) % n, d = Math.hypot(u + hash(w(u), w(v), 3) - X, v + hash(w(u), w(v), 4) - Y); if (d < a) { b = a; a = d; } else if (d < b) b = d; }
    const e = Math.min(1, (b - a) * 3.2), h = 0.45 + 0.5 * e + 0.1 * tile(x, y, 48, 6); return [h, 0.5 + (e - 0.8) * 0.18 + (tile(x, y, 5, 1) - 0.5) * 0.1, 0.5 - (e - 0.7) * 0.25];
  },
  smooth(x, y) { const s = tile(x, y, 6, 2) * 0.5 + tile(x, y, 64, 3) * 0.5; return [s * 0.5, 0.5 + (s - 0.5) * 0.08, 0.5 + (s - 0.5) * 0.5]; },
  felt(x, y) { const s = tile(x, y, 64, 1) * 0.4 + tile(x, y, 32, 2) * 0.35 + tile(x, y, 10, 3) * 0.25; return [s, 0.5 + (s - 0.5) * 0.35, 0.5]; },
  knit(x, y) { const n = 14, X = x * n, Y = y * n * 1, f = fract(X) - 0.5, v = Math.abs(f), k = fract(Y + v * 1.3) - 0.5, h = Math.max(0, 1 - (k * 2.1) ** 2) * Math.max(0, 1 - ((v - 0.24) * 3.6) ** 2); return [h, 0.5 + (h - 0.5) * 0.35, 0.5]; },
  braid(x, y) { const n = 8, X = x * n, Y = y * n, s = Math.floor(X) % 2 ? 1 : -1, k = fract(Y * 2 + s * fract(X)) - 0.5, e = fract(X) - 0.5, h = Math.max(0, 1 - (k * 2) ** 2) * Math.max(0, 1 - (e * 1.9) ** 2) ** 0.5; return [h, 0.5 + (h - 0.6) * 0.5, 0.5 - (h - 0.5) * 0.3]; },
};

/** One picture's pixels (RGBA: relief slope across and up, light, gloss). */
export function drawCloth(name, S = WEAVE.size) {
  const f = DRAW[name], H = new Float32Array(S * S), out = new Uint8Array(S * S * 4), b = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const [h, l, g] = f((x + 0.5) / S, (y + 0.5) / S), k = (y * S + x) * 4; H[y * S + x] = h; out[k + 2] = b(l); out[k + 3] = b(g); }
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const k = (y * S + x) * 4, at = (a, c) => H[((c + S) % S) * S + ((a + S) % S)], gx = (at(x + 1, y) - at(x - 1, y)) * 0.9, gy = (at(x, y + 1) - at(x, y - 1)) * 0.9, l = Math.hypot(gx, gy, 1);
    out[k] = b(0.5 - (gx / l) * 0.5); out[k + 1] = b(0.5 - (gy / l) * 0.5);
  }
  return out;
}
let shared = null;
/** The texture array of every picture (built once, about 0.9 MB on the GPU with its mips). */
export function clothTexture() {
  if (shared) return shared; const S = WEAVE.size, n = WEAVE.draws.length, data = new Uint8Array(S * S * 4 * n); WEAVE.draws.forEach((d, i) => data.set(drawCloth(d), S * S * 4 * i));
  const t = new THREE.DataArrayTexture(data, S, S, n); t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.colorSpace = THREE.NoColorSpace; t.needsUpdate = true; t.userData.keep = true;
  return (shared = t);
}
