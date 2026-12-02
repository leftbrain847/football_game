/**
 * Random teams with coherent colours: a palette built round a classic sports primary, then uniforms, a logo and a
 * stadium that use it with readable contrast. Seeded: same rand, same team. Every setting is in TEAM_GEN.
 */
import { contrast, hueGap, luminance, mix } from './colors';
import { NICKNAMES } from './names';
import { between, choose, type Rand, weighted } from './rng';
import { TEAM_OPTIONS } from './schema';
import { clampTeam, newTeam, setPath } from './spec';
import type { Palette, PaletteKey, TeamSpec, UniformSet } from './types';

export const TEAM_GEN = {
  /** Classic sports primaries. */
  primaries: ['#0b2545', '#1d4fa8', '#c8102e', '#6d1a2a', '#1f5130', '#1e8a3a', '#e35205', '#bf5700', '#f2a900', '#4b2a84',
    '#007a78', '#6cace4', '#16181d', '#9e1b32', '#3a8fd9', '#5a3a22', '#a51c30', '#202a6b', '#6b2d5c', '#b0643a', '#00a3ad', '#4f7a28', '#7a8b99', '#d4432c'],
  /** Extra secondary and accent choices besides the primaries. */
  neutrals: ['#a5acaf', '#16181d', '#ffffff', '#c5b358', '#a0703c', '#efe7d6', '#d9d9d6'],
  lights: ['#ffffff', '#f7f7f2', '#f2efe6', '#eef1f4'],
  nearBlack: '#101215',
  darkMix: 0.68,               // dark = primary mixed this far toward nearBlack
  veryDarkLuminance: 0.035,    // a primary this dark gets plain near-black as its dark
  minSecondaryContrast: 1.8,
  minSecondaryHueGap: 40,
  minAccentContrast: 1.3,
  minAccentHueGap: 25,
  minNumberContrast: 2.2,      // jersey numbers vs body: the generator picks the most readable palette colour
  turfBase: '#3f7d3a',
  turfShift: 0.18,             // how far a turf green may drift lighter or darker
  capacity: { min: 45000, max: 80000, step: 500 },
  founded: { min: 1920, max: 2024 },
  textOnlyLogo: 0.2,           // share of logos that are letters only
  lettersUnderEmblem: 0.3,     // share with an emblem and small letters
};

const G = TEAM_GEN;
type Keys = PaletteKey[];
const KEYS: Keys = ['primary', 'secondary', 'accent', 'dark', 'light'];
const isNeutral = (c: string): boolean => G.neutrals.includes(c) || G.lights.includes(c);

export function randomPalette(rand: Rand, primary?: string): Palette {
  const p = primary ?? choose(rand, G.primaries);
  const pool = [...G.primaries, ...G.neutrals].filter((c) => c !== p);
  const secs = pool.filter((c) => contrast(c, p) >= G.minSecondaryContrast && (isNeutral(c) || hueGap(c, p) >= G.minSecondaryHueGap));
  const secondary = secs.length ? choose(rand, secs) : '#ffffff';
  const accs = pool.filter((c) => c !== secondary && contrast(c, p) >= G.minAccentContrast && (isNeutral(c) || (hueGap(c, p) >= G.minAccentHueGap && hueGap(c, secondary) >= G.minAccentHueGap)));
  const accent = accs.length ? choose(rand, accs) : mix(secondary, '#ffffff', 0.4);
  const dark = luminance(p) < G.veryDarkLuminance ? G.nearBlack : mix(p, G.nearBlack, G.darkMix);
  return { primary: p, secondary, accent, dark, light: choose(rand, G.lights) };
}

/** The palette key (from `from`) that reads best on `on`. */
export function mostReadable(pal: Palette, on: string, from: Keys = KEYS): PaletteKey {
  let best = from[0]!, bc = -1;
  for (const k of from) { const c = contrast(pal[k], on); if (c > bc) { bc = c; best = k; } }
  return best;
}
const others = (...not: PaletteKey[]): Keys => KEYS.filter((k) => !not.includes(k));

/** "Harbor Bay" -> HB; "Omaha" -> OMA. Tries more forms until one isn't in `taken`. */
export function abbreviate(city: string, nickname: string, taken: ReadonlySet<string> = new Set()): string {
  const clean = (s: string): string => s.toUpperCase().replace(/[^A-Z ]/g, '');
  const words = clean(city).split(' ').filter(Boolean), c = words.join(''), n = clean(nickname).replace(/ /g, '');
  const forms = [
    words.length > 1 ? words.map((w) => w[0]).join('').slice(0, 3) : c.slice(0, 3),
    words.length > 1 ? `${words[0]![0]}${words[words.length - 1]!.slice(0, 2)}` : `${c[0]}${c.replace(/[AEIOU]/g, '').slice(1, 3)}`,
    `${c[0]}${n.slice(0, 2)}`,
    `${c.slice(0, 2)}${n[0]}`,
    `${c[0]}${n[0]}${n[n.length - 1]}`,
  ].filter((f) => /^[A-Z]{2,4}$/.test(f));
  for (const f of forms) if (!taken.has(f)) return f;
  for (let i = 2; i < 100; i++) { const f = `${(forms[0] ?? 'TM').slice(0, 2)}${i}`.slice(0, 4); if (!taken.has(f)) return f; }
  return 'TM';
}

export interface RandomTeamOptions {
  city: string;
  nickname: string;
  emblem?: string;
  primary?: string;
  abbreviation?: string;
  stadiumName?: string;
  id?: string;
  seed?: number;
}

export const slug = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 48) || 'team';

/** A full random team for a city and nickname: palette, three uniforms, logo, stadium. */
export function randomTeam(rand: Rand, o: RandomTeamOptions): TeamSpec {
  const pal = randomPalette(rand, o.primary);
  const emblem = o.emblem ?? NICKNAMES.find(([n]) => n === o.nickname)?.[1] ?? choose(rand, TEAM_OPTIONS.emblems.slice(1));
  const abbr = o.abbreviation ?? abbreviate(o.city, o.nickname);
  let t: Record<string, unknown> = newTeam({
    id: o.id ?? slug(`${o.city}_${o.nickname}`), city: o.city, nickname: o.nickname, abbreviation: abbr,
    founded: between(rand, G.founded.min, G.founded.max), seed: o.seed ?? between(rand, 0, 999999), notes: '',
    palette: pal,
  }) as unknown as Record<string, unknown>;
  const put = (path: string, v: unknown): void => { t = setPath(t, path, v); };

  // --- uniforms ---
  const homeBody = weighted<PaletteKey>(rand, [['primary', 8], ['dark', 1], ['secondary', 1]]);
  const altBody = choose(rand, others(homeBody, 'light'));
  const bodies: Record<UniformSet, PaletteKey> = { home: homeBody, away: 'light', alternate: altBody };
  const shell = weighted<PaletteKey>(rand, [['primary', 5], ['dark', 2], ['light', 2], ['secondary', 2]]);
  const finish = weighted(rand, [['gloss', 6], ['matte', 3], ['metallic', 1]] as const);
  const stripeStyle = weighted(rand, [['single', 4], ['double', 2], ['triple', 2], ['none', 2], ['tiger', 1]] as const);
  const sleeveCount = weighted(rand, [[0, 2], [1, 2], [2, 3], [3, 2], [4, 1]] as const);
  const pantsStripe = weighted(rand, [['single', 3], ['double', 3], ['triple', 2], ['none', 2]] as const);
  const font = weighted(rand, [['block', 5], ['collegiate', 3], ['rounded', 1], ['serif', 1], ['modern', 1], ['stencil', 1]] as const);
  const mask = weighted(rand, [['two_bar', 4], ['three_bar', 2], ['cage', 2], ['open', 1]] as const);
  for (const set of TEAM_OPTIONS.uniformSets) {
    const P = `uniforms.${set}.`, body = bodies[set], bodyHex = pal[body];
    const sh = set === 'alternate' ? weighted<PaletteKey>(rand, [[shell, 1], [altBody, 1]]) : shell;
    const trim = others(body);
    const num = mostReadable(pal, bodyHex, trim);
    const outline = mostReadable(pal, pal[num], others(num));
    const stripeOn = mostReadable(pal, pal[sh], others(sh));
    const pants = set === 'home' ? choose(rand, others(body, 'dark').filter((k) => k !== 'accent')) : set === 'away' ? homeBody : choose(rand, [body, 'light', 'secondary'] as Keys);
    const pantsTrim = mostReadable(pal, pal[pants], others(pants));
    put(`${P}helmet.shell`, sh);
    put(`${P}helmet.finish`, set === 'alternate' ? choose(rand, ['matte', 'metallic', finish]) : finish);
    put(`${P}helmet.facemask`, choose(rand, [stripeOn, 'dark', 'light'].filter((k) => k !== sh) as Keys));
    put(`${P}helmet.facemaskStyle`, mask);
    put(`${P}helmet.stripe.style`, stripeStyle);
    put(`${P}helmet.stripe.colors`, stripeStyle === 'triple' ? [stripeOn, choose(rand, others(sh, stripeOn)), stripeOn] : stripeStyle === 'double' ? [stripeOn, choose(rand, others(sh, stripeOn))] : [stripeOn]);
    put(`${P}helmet.decal.kind`, weighted(rand, [['logo', 8], ['number', 1], ['none', 1]] as const));
    put(`${P}helmet.decal.placement`, weighted(rand, [['sides', 8], ['sides_and_back', 2]] as const));
    put(`${P}jersey.body`, body);
    put(`${P}jersey.sleeve`, rand() < 0.2 ? choose(rand, trim) : body);
    put(`${P}jersey.yoke`, rand() < 0.15 ? choose(rand, trim) : body);
    put(`${P}jersey.collar`, choose(rand, trim));
    put(`${P}jersey.collarStyle`, choose(rand, TEAM_OPTIONS.collars));
    put(`${P}jersey.sleeveStripes.count`, sleeveCount);
    put(`${P}jersey.sleeveStripes.colors`, rand() < 0.5 ? [num] : [num, outline === body ? num : outline]);
    put(`${P}jersey.number.fill`, num);
    put(`${P}jersey.number.outline`, outline);
    put(`${P}jersey.number.outlineWidth`, weighted(rand, [[0, 2], [1, 4], [2, 2], [3, 1]] as const));
    put(`${P}jersey.number.font`, font);
    put(`${P}jersey.number.onSleeves`, rand() < 0.7);
    put(`${P}jersey.number.onHelmet`, rand() < 0.15);
    put(`${P}jersey.nameplate.show`, true);
    put(`${P}jersey.nameplate.color`, num);
    put(`${P}pants.color`, pants);
    put(`${P}pants.stripe.style`, pantsStripe);
    put(`${P}pants.stripe.colors`, pantsStripe === 'triple' ? [pantsTrim, choose(rand, others(pants, pantsTrim)), pantsTrim] : pantsStripe === 'double' ? [pantsTrim, pantsTrim] : [pantsTrim]);
    put(`${P}socks.color`, rand() < 0.6 ? body : pants);
    put(`${P}socks.stripe.style`, weighted(rand, [['none', 4], ['single', 2], ['double', 1], ['hoops', 1]] as const));
    put(`${P}socks.stripe.colors`, [mostReadable(pal, pal[body], others(body))]);
    put(`${P}cleats`, weighted<PaletteKey>(rand, [['dark', 4], ['light', 2], [body, 1]]));
    put(`${P}gloves`, choose(rand, [body, 'dark', 'light'] as Keys));
    put(`${P}undershirt`, body);
    put(`${P}visor`, weighted(rand, [['none', 6], ['clear', 2], ['smoke', 2], ['gold', 1], ['mirror', 1]] as const));
  }

  // --- logo ---
  const logoFill = weighted<PaletteKey>(rand, [['primary', 5], ['dark', 2], ['light', 1], ['secondary', 1]]);
  const logoOutline = mostReadable(pal, pal[logoFill], others(logoFill));
  const emFill = mostReadable(pal, pal[logoFill], others(logoFill));
  const kindRoll = rand();
  const textOnly = kindRoll < G.textOnlyLogo, under = !textOnly && kindRoll < G.textOnlyLogo + G.lettersUnderEmblem;
  put('logo.shape', weighted(rand, [['circle', 4], ['shield', 4], ['diamond', 1], ['square', 1], ['hexagon', 2], ['pennant', 1], ['star', 1], ['none', 1]] as const));
  put('logo.fill', logoFill);
  put('logo.outline', logoOutline);
  put('logo.outlineWidth', between(rand, 3, 9));
  put('logo.emblem.kind', textOnly ? 'none' : emblem);
  put('logo.emblem.fill', emFill);
  put('logo.emblem.outline', mostReadable(pal, pal[emFill], others(emFill)));
  put('logo.emblem.outlineWidth', between(rand, 0, 4));
  put('logo.emblem.size', under ? 0.55 : 0.75);
  put('logo.emblem.x', 0);
  put('logo.emblem.y', under ? -0.1 : 0);
  put('logo.emblem.rotation', choose(rand, [0, 0, 0, -12, 12]));
  put('logo.emblem.flip', rand() < 0.3);
  put('logo.text.value', textOnly ? abbr.slice(0, rand() < 0.5 ? 1 : 3) : under ? abbr : '');
  put('logo.text.font', weighted(rand, [['collegiate', 3], ['block', 3], ['serif', 1], ['script', 1], ['modern', 1], ['rounded', 1]] as const));
  put('logo.text.style', textOnly ? weighted(rand, [['straight', 3], ['slant', 1]] as const) : weighted(rand, [['straight', 2], ['arch', 1]] as const));
  put('logo.text.fill', emFill);
  put('logo.text.outline', mostReadable(pal, pal[emFill], others(emFill)));
  put('logo.text.outlineWidth', between(rand, 1, 4));
  put('logo.text.size', textOnly ? 0.6 : 0.24);
  put('logo.text.y', textOnly ? 0 : 0.3);

  // --- stadium ---
  const turf = mix(G.turfBase, rand() < 0.5 ? '#ffffff' : '#000000', rand() * G.turfShift);
  const ez = weighted<PaletteKey>(rand, [['primary', 6], ['dark', 2], ['secondary', 1]]);
  const ezText = mostReadable(pal, pal[ez], others(ez));
  put('stadium.name', (o.stadiumName ?? `${o.city} Stadium`).slice(0, 40));
  put('stadium.capacity', G.capacity.min + G.capacity.step * between(rand, 0, (G.capacity.max - G.capacity.min) / G.capacity.step));
  put('stadium.roof', weighted(rand, [['open', 6], ['dome', 2], ['retractable', 2]] as const));
  put('stadium.seats', choose(rand, ['primary', 'secondary', 'dark'] as Keys));
  put('stadium.wall', weighted<PaletteKey>(rand, [['dark', 3], ['primary', 2]]));
  put('stadium.turf.color', turf);
  put('stadium.turf.pattern', weighted(rand, [['stripes', 5], ['wide_stripes', 2], ['checker', 1], ['solid', 2]] as const));
  put('stadium.turf.patternColor', mix(turf, '#ffffff', 0.07));
  put('stadium.turf.stripeYards', choose(rand, [5, 5, 5, 10, 3]));
  put('stadium.turf.lines', '#ffffff');
  put('stadium.endZones.fill', ez);
  put('stadium.endZones.pattern', weighted(rand, [['solid', 5], ['diagonal', 2], ['checker', 1], ['border', 2]] as const));
  put('stadium.endZones.patternColor', mostReadable(pal, pal[ez], others(ez, ezText)));
  put('stadium.endZones.text1', o.city.toUpperCase().slice(0, 16));
  put('stadium.endZones.text2', o.nickname.toUpperCase().slice(0, 16));
  put('stadium.endZones.font', choose(rand, ['block', 'collegiate', 'serif', 'modern'] as const));
  put('stadium.endZones.textColor', ezText);
  put('stadium.endZones.textOutline', mostReadable(pal, pal[ezText], others(ezText, ez)));
  put('stadium.endZones.logos', rand() < 0.3);
  put('stadium.midfield.kind', weighted(rand, [['logo', 7], ['abbreviation', 1], ['nickname', 1], ['none', 1]] as const));
  put('stadium.midfield.size', 1);
  return clampTeam(t);
}
