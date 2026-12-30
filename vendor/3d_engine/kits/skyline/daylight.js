// What the light is at an hour of the day. Pure: no three, no Date of its own.
//   const L = daylightAt(18.9);          // { sun: { dir, el, az }, zenith: [r, g, b], ..., lit, lamps, flood, room }
//   const L = daylightAt(hourOf(new Date()));
//   const L = daylightAt('dusk');        // the middle of a named light
import { DAYLIGHT, CLOCK } from './config.js';

const lin = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
/** '#rrggbb' to linear light. */
export const linear = (hex) => [1, 3, 5].map((i) => lin(parseInt(hex.slice(i, i + 2), 16) / 255));
const value = (v) => (typeof v === 'string' ? linear(v) : v);
const blend = (a, b, t) => (Array.isArray(a) ? a.map((v, i) => v + (b[i] - v) * t) : a + (b - a) * t);

/** Local hours, 0 to 24. */
export const hourOf = (date) => date.getHours() + date.getMinutes() / 60 + date.getSeconds() / 3600;

/** Where the sun is: height and bearing in degrees, and a unit vector towards it (the view looks along -z). */
export function sunAt(hour, C = CLOCK.sun) {
  const el = C.top * Math.sin(Math.PI * (hour - C.rise) / (C.set - C.rise)), low = hour < C.rise - 6 ? -C.top : el, az = C.noonAt + (hour - 12) * C.perHour, e = low * Math.PI / 180, a = az * Math.PI / 180;
  return { el: low, az, dir: [Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)] };
}

/** The hour a named light is at its fullest. */
export function hourFor(name, C = CLOCK) {
  const at = C.keys.filter((k) => k[1] === name).map((k) => k[0]); if (!at.length) throw new Error(`no light called ${name}: ${Object.keys(DAYLIGHT).join(', ')}`);
  return name === 'night' ? 22 : (at[0] + at[at.length - 1]) / 2;
}

export function daylightAt(when, C = CLOCK, D = DAYLIGHT) {
  const hour = typeof when === 'string' ? hourFor(when, C) : ((when % 24) + 24) % 24; if (!Number.isFinite(hour)) throw new Error('daylightAt wants an hour or a name');
  let i = 0; while (i < C.keys.length - 2 && C.keys[i + 1][0] <= hour) i++;
  const [h0, a] = C.keys[i], [h1, b] = C.keys[i + 1], u = Math.min(1, Math.max(0, (hour - h0) / (h1 - h0))), t = u * u * (3 - 2 * u), out = { hour, name: t < 0.5 ? a : b, sun: sunAt(hour, C.sun) };
  for (const k of Object.keys(D[a])) if (k !== 'sun') out[k] = blend(value(D[a][k]), value(D[b][k]), t);
  out.sunColor = blend(value(D[a].sun), value(D[b].sun), t);
  out.sunS *= Math.min(1, Math.max(0, (out.sun.el + 1) / 5)); // nothing from under the horizon
  if (out.name === 'night' && out.sun.el < -4) { out.sunS = blend(D[a].sunS, D[b].sunS, t); out.sun = { ...out.sun, moon: true, dir: [-0.62, 0.66, -0.42] }; }
  return out;
}
