// One shared skin-tone range for a crowd (J's UAT #13, 2026-12-21): every person draws a tan shade from the same range,
// varied by a seed and by nothing else, so no tone belongs to a side, rank or role. A shade is the base tone texture
// (FIGURES' body skins) times a tint, so it costs one material per shade, no new textures.
//
//   const s = crowdSkin(person.seed)                  // -> { skin: 'medium', tint: '#rrggbb', t }
//   makeFigure(assets, { spec, outfit, skin: s.skin, skinTint: s.tint })
//   crowdFace(person.seed)                           // a face spec (src/faces.js) from the same nation's profile, for close-ups
//
// Colours are sRGB hex; the tint is worked out in linear light: tint = shade / the texture's own median colour.
import { faceSpec } from './faces.js';

export const CROWD_SKIN = {
  /** The base tone texture every shade is drawn over, and its median colour (sRGB, measured from skin_medium.webp). */
  base: 'medium', baseColor: '#d0a88c',
  /** The range: from its lightest to its deepest tan (sRGB). A Latin-American-influenced fictional nation (J). */
  light: '#d0a382', deep: '#6e4930',
  /** Where in the range a person falls: a bell (mean, spread as a standard deviation) clamped to 0..1. */
  mean: 0.45, spread: 0.28,
  /** The faces' ancestry profile (src/faces.js FACES.profiles) for crowdFace. */
  profile: 'latino',
};

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const toLin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toSrgb = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
const toHex = (rgb) => `#${rgb.map((c) => Math.round(Math.min(1, Math.max(0, c)) * 255).toString(16).padStart(2, '0')).join('')}`;

/** A deterministic 0..1 stream from a seed (number or string): mulberry32 over a string hash. */
export function seedRandom(seed) {
  let h = 2166136261; for (const ch of String(seed)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  let a = h >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** The shade at t (0 lightest .. 1 deepest of the range), sRGB hex: mixed in linear light. */
export function crowdShade(t, C = CROWD_SKIN) {
  const a = hex(C.light).map(toLin), b = hex(C.deep).map(toLin), k = Math.min(1, Math.max(0, t));
  return toHex(a.map((x, i) => toSrgb(x + (b[i] - x) * k)));
}

/** A person's skin: { skin (tone key), tint (sRGB hex over that texture), t (where in the range), shade }. Seed only. */
export function crowdSkin(seed, C = CROWD_SKIN) {
  const r = seedRandom(`skin|${seed}`), n = Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r()); // a normal draw
  const t = Math.min(1, Math.max(0, C.mean + C.spread * n)), shade = crowdShade(t, C);
  const s = hex(shade).map(toLin), base = hex(C.baseColor).map(toLin);
  return { skin: C.base, tint: toHex(s.map((x, i) => toSrgb(x / base[i]))), t, shade };
}

/** A face spec for a close-up (src/faces.js faceSpec) from the crowd's profile: varied by the seed, the same nation for all. */
export function crowdFace(seed, o = {}, C = CROWD_SKIN) {
  return faceSpec(`crowd|${seed}`, { profile: C.profile, ...o });
}
