// Ten stock looks for the close-up lab: five men and five women across ages, ancestries, hair and beard styles. Each is
// a seeded face (src/faces.js faceSpec) with a few choices pinned, so it is procedural (nobody's likeness) and stable.
// body: the lab's body type (tools/lab_state.js LAB.bodies) it is shown on. norm: the published head norm
// (tools/head_measure.js HEAD_NORMS) tools/fit_looks.mjs fits its proportions to, into designs/looks/<id>.json. A pinned
// brow_height lowers a brow its seed left high over the eye (~25 mm from the brow's apex to the eyeball's centre against
// ~19-21 on the others: a surprised look at rest). A pinned `skin` ({ red, yellow }: faces.js FACES.skin.vary, sd units)
// replaces the seed's drawn skin redness and yellowness so the look's cheek sits between its ISSA group's p50 and p75
// in a* and b* (tests/skin_measured.test.mjs; the latina look against iraqi, a stand-in): a stock look is a typical
// face, a little warmer than the median, not a tail one (tail draws read grey or olive on a single portrait).
// There are norms for white, African American, Kenyan and (eyes only) Hong Kong Chinese faces; the South Asian, Latina,
// Mediterranean and East Asian men use the white norm for now (a stand-in, not their population's measurements).
import { faceSpec } from './faces.js';

export const LOOKS = [
  { id: 'm_office_34', norm: 'naw_m', body: 'qb', label: 'Man, 34, side part, short beard', seed: 101, profile: 'european', sex: 'male', age: 34, skin: { red: 0.5, yellow: 0 }, choices: { hair: 'side_part', beard: 'short' }, colors: { hair_color: '#4a3324' } },
  { id: 'f_long_28', norm: 'hk_f', body: 'kicker', label: 'Woman, 28, long straight hair', seed: 202, profile: 'east_asian', sex: 'female', age: 28, skin: { red: 0, yellow: 0 }, choices: { hair: 'long' } },
  { id: 'm_fade_45', norm: 'aa_m', body: 'big', label: 'Man, 45, fade, goatee', seed: 303, profile: 'west_african', sex: 'male', age: 45, skin: { red: 0.5, yellow: 1.75 }, choices: { hair: 'fade', beard: 'goatee' } },
  { id: 'f_bun_61', norm: 'naw_f', body: 'kicker', label: 'Woman, 61, greying bun', seed: 404, profile: 'european', sex: 'female', age: 61, skin: { red: 0.5, yellow: 0.75 }, choices: { hair: 'bun' }, colors: { hair_color: '#8a7058' } },
  { id: 'm_textured_29', norm: 'naw_m', body: 'skill', label: 'Man, 29, textured crop, stubble', seed: 505, profile: 'south_asian', sex: 'male', age: 29, skin: { red: -0.25, yellow: -0.25 }, choices: { hair: 'textured', beard: 'stubble' }, values: { brow_height: -0.25 } },
  { id: 'f_wavy_38', norm: 'naw_f', body: 'kicker', label: 'Woman, 38, long wavy hair', seed: 606, profile: 'latino', sex: 'female', age: 38, skin: { red: 0.25, yellow: 0 }, choices: { hair: 'long' }, values: { hair_wave: 0.7, brow_height: -0.55 } },
  { id: 'm_crew_55', norm: 'naw_m', body: 'back', label: 'Man, 55, crew cut, clean-shaven', seed: 707, profile: 'east_asian', sex: 'male', age: 55, skin: { red: 0.5, yellow: 0.5 }, choices: { hair: 'crew', beard: 'clean' } },
  { id: 'f_afro_24', norm: 'aa_f', body: 'kicker', label: 'Woman, 24, afro', seed: 808, profile: 'west_african', sex: 'female', age: 24, skin: { red: 0, yellow: 0.25 }, choices: { hair: 'afro' } },
  { id: 'm_mustache_70', norm: 'naw_m', body: 'official', label: 'Man, 70, receding, moustache', seed: 909, profile: 'mediterranean', sex: 'male', age: 70, skin: { red: 1.25, yellow: 1 }, choices: { hair: 'crew', beard: 'mustache' }, values: { hairline: 0.55 } },
  { id: 'f_bun_47', norm: 'naw_f', body: 'kicker', label: 'Woman, 47, low bun', seed: 1010, profile: 'south_asian', sex: 'female', age: 47, skin: { red: 0.25, yellow: 0.25 }, choices: { hair: 'bun' } },
];

export const LOOKS_DIR = '../designs/looks/';

/** A look's character spec (unfitted; the lab loads the fitted one from LOOKS_DIR): its seeded face with the pinned choices, colours and values laid over it. */
export function lookSpec(look, o = {}) {
  const L = typeof look === 'string' ? LOOKS.find((l) => l.id === look) : look;
  if (!L) throw new Error(`no look ${look}`);
  const f = faceSpec(L.seed, { profile: L.profile, sex: L.sex, age: L.age, ...(L.skin ? { skin: L.skin } : {}), ...o });
  return { ...f, id: `look-${L.id}`, values: { ...f.values, ...(L.values || {}) }, colors: { ...f.colors, ...(L.colors || {}) }, choices: { ...f.choices, ...(L.choices || {}) } };
}
