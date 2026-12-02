// A football uniform as plain JSON, the shape agreed with the team editor. Pure: no three.js, no DOM, so an editor,
// a server or a test can check one. kits/football/outfit.js turns it into gear.
//
// uniform = {
//   helmet:  { shell, facemask, finish: 'matte' | 'gloss' | 'metallic', stripe: { style: 'none' | 'single' | 'double' |
//              'triple' | 'tiger', colors: [] }, decal: { kind: 'none' | 'letters' | 'star' | 'bolt' | 'stripe' | 'number',
//              text, color, placement: 'sides' | 'sides_back' }, mask: '2bar' | '3bar' | 'cage' }        (mask: extension)
//   jersey:  { body, sleeve, yoke, collar, sleeveStripes: { count, colors: [] }, number: { fill, outline, font: 'block' |
//              'sans' | 'serif', onSleeves, onHelmet }, nameplate: { show, color }, pattern: 'solid' | 'vstripes' }   (pattern: extension, officials)
//   pants:   { color, stripe: { style: 'none' | 'single' | 'double' | 'triple', colors: [] } }
//   socks:   { color, stripe: { style, colors: [] } }
//   cleats, gloves, undershirt: '#hex' | null (null: bare arms), visor: null | 'clear' | 'smoke' | 'mirror'
//   headwear: 'helmet' | 'cap' | 'none', cap: '#hex', pads: true | false (shoulder pads)                (extensions, officials)
// }
// Colours are '#rrggbb'. Per player (not in the uniform): number (0-99), name, body type and skin (kits/football/bodies.js).

export const UNIFORM_CHOICES = {
  finish: ['matte', 'gloss', 'metallic'],
  helmetStripe: ['none', 'single', 'double', 'triple', 'tiger'],
  decal: ['none', 'letters', 'star', 'bolt', 'stripe', 'number'],
  placement: ['sides', 'sides_back'],
  mask: ['2bar', '3bar', 'cage'],
  font: ['block', 'sans', 'serif'],
  pattern: ['solid', 'vstripes'],
  pantsStripe: ['none', 'single', 'double', 'triple'],
  visor: [null, 'clear', 'smoke', 'mirror'],
  headwear: ['helmet', 'cap', 'none'],
};

/** Plain-word limits the validator shares with the editor. */
export const UNIFORM_LIMITS = { sleeveStripes: [0, 4], stripeColors: 3, decalText: 3, name: 14, number: [0, 99] };

export const DEFAULT_UNIFORM = {
  helmet: { shell: '#1b2a4a', facemask: '#d9d9d9', finish: 'gloss', mask: '3bar', stripe: { style: 'single', colors: ['#ffffff'] }, decal: { kind: 'letters', text: 'H', color: '#ffffff', placement: 'sides' } },
  jersey: { body: '#1b2a4a', sleeve: '#1b2a4a', yoke: '#1b2a4a', collar: '#ffffff', sleeveStripes: { count: 2, colors: ['#ffffff', '#c8a24a'] },
            number: { fill: '#ffffff', outline: '#c8a24a', font: 'block', onSleeves: true, onHelmet: false }, nameplate: { show: true, color: '#ffffff' }, pattern: 'solid' },
  pants: { color: '#c8a24a', stripe: { style: 'double', colors: ['#1b2a4a', '#ffffff'] } },
  socks: { color: '#1b2a4a', stripe: { style: 'single', colors: ['#ffffff'] } },
  cleats: '#111111', gloves: '#1b2a4a', undershirt: null, visor: null, headwear: 'helmet', cap: '#111111', pads: true,
};

const isHex = (v) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
function merge(base, over) {
  if (!isObj(base) || !isObj(over)) return over === undefined ? structuredClone(base) : structuredClone(over);
  const out = structuredClone(base);
  for (const [k, v] of Object.entries(over)) out[k] = isObj(base[k]) && isObj(v) ? merge(base[k], v) : structuredClone(v);
  return out;
}

/** The uniform with every missing field filled from DEFAULT_UNIFORM (or `base`). Unknown keys are kept. */
export function withUniformDefaults(u = {}, base = DEFAULT_UNIFORM) { return merge(base, u || {}); }

/**
 * Check a uniform. -> { ok, errors: [{ path, message }] } in plain words. Missing fields are fine (defaults fill
 * them); wrong types, unknown choices, bad colours and too many stripes are not.
 */
export function validateUniform(u) {
  const errors = []; const err = (path, message) => errors.push({ path, message });
  if (!isObj(u)) return { ok: false, errors: [{ path: '', message: 'A uniform is an object of helmet, jersey, pants, socks and colours.' }] };
  const color = (path, v, nullable = false) => { if (v === undefined || (nullable && v === null)) return; if (!isHex(v)) err(path, `${path} must be a colour as a hex code like "#1b2a4a"${nullable ? ', or null for none' : ''}.`); };
  const choice = (path, v, list) => { if (v === undefined) return; if (!list.includes(v)) err(path, `${path} must be one of ${list.map((x) => (x === null ? 'null' : `"${x}"`)).join(', ')}.`); };
  const stripes = (path, s, styles) => {
    if (s === undefined) return; if (!isObj(s)) { err(path, `${path} must be { style, colors }.`); return; }
    choice(`${path}.style`, s.style, styles);
    if (s.colors !== undefined) {
      if (!Array.isArray(s.colors)) err(`${path}.colors`, `${path}.colors must be a list of colours.`);
      else { if (s.colors.length > UNIFORM_LIMITS.stripeColors) err(`${path}.colors`, `${path}.colors takes at most ${UNIFORM_LIMITS.stripeColors} colours.`); s.colors.forEach((c, i) => color(`${path}.colors.${i}`, c)); }
    }
  };
  const known = ['helmet', 'jersey', 'pants', 'socks', 'cleats', 'gloves', 'undershirt', 'visor', 'headwear', 'cap', 'pads'];
  for (const k of Object.keys(u)) if (!known.includes(k) && !k.startsWith('$') && k !== 'extra') err(k, `"${k}" is not part of a uniform (${known.join(', ')}).`);
  const h = u.helmet;
  if (h !== undefined) {
    if (!isObj(h)) err('helmet', 'helmet must be an object.');
    else {
      color('helmet.shell', h.shell); color('helmet.facemask', h.facemask); choice('helmet.finish', h.finish, UNIFORM_CHOICES.finish); choice('helmet.mask', h.mask, UNIFORM_CHOICES.mask);
      stripes('helmet.stripe', h.stripe, UNIFORM_CHOICES.helmetStripe);
      if (h.decal !== undefined) {
        if (!isObj(h.decal)) err('helmet.decal', 'helmet.decal must be { kind, placement }.');
        else {
          choice('helmet.decal.kind', h.decal.kind, UNIFORM_CHOICES.decal); choice('helmet.decal.placement', h.decal.placement, UNIFORM_CHOICES.placement); color('helmet.decal.color', h.decal.color);
          if (h.decal.text !== undefined && (typeof h.decal.text !== 'string' || h.decal.text.length > UNIFORM_LIMITS.decalText)) err('helmet.decal.text', `helmet.decal.text is up to ${UNIFORM_LIMITS.decalText} letters.`);
        }
      }
    }
  }
  const j = u.jersey;
  if (j !== undefined) {
    if (!isObj(j)) err('jersey', 'jersey must be an object.');
    else {
      for (const k of ['body', 'sleeve', 'yoke', 'collar']) color(`jersey.${k}`, j[k]);
      choice('jersey.pattern', j.pattern, UNIFORM_CHOICES.pattern);
      const ss = j.sleeveStripes;
      if (ss !== undefined) {
        if (!isObj(ss)) err('jersey.sleeveStripes', 'jersey.sleeveStripes must be { count, colors }.');
        else {
          const [lo, hi] = UNIFORM_LIMITS.sleeveStripes;
          if (ss.count !== undefined && (!Number.isInteger(ss.count) || ss.count < lo || ss.count > hi)) err('jersey.sleeveStripes.count', `jersey.sleeveStripes.count must be a whole number from ${lo} to ${hi}.`);
          if (ss.colors !== undefined) { if (!Array.isArray(ss.colors)) err('jersey.sleeveStripes.colors', 'jersey.sleeveStripes.colors must be a list of colours.'); else ss.colors.forEach((c, i) => color(`jersey.sleeveStripes.colors.${i}`, c)); }
        }
      }
      if (j.number !== undefined) {
        if (!isObj(j.number)) err('jersey.number', 'jersey.number must be { fill, outline, font, onSleeves, onHelmet }.');
        else {
          color('jersey.number.fill', j.number.fill); color('jersey.number.outline', j.number.outline, true); choice('jersey.number.font', j.number.font, UNIFORM_CHOICES.font);
          for (const k of ['onSleeves', 'onHelmet']) if (j.number[k] !== undefined && typeof j.number[k] !== 'boolean') err(`jersey.number.${k}`, `jersey.number.${k} must be true or false.`);
        }
      }
      if (j.nameplate !== undefined) {
        if (!isObj(j.nameplate)) err('jersey.nameplate', 'jersey.nameplate must be { show, color }.');
        else { if (j.nameplate.show !== undefined && typeof j.nameplate.show !== 'boolean') err('jersey.nameplate.show', 'jersey.nameplate.show must be true or false.'); color('jersey.nameplate.color', j.nameplate.color); }
      }
    }
  }
  if (u.pants !== undefined) { if (!isObj(u.pants)) err('pants', 'pants must be { color, stripe }.'); else { color('pants.color', u.pants.color); stripes('pants.stripe', u.pants.stripe, UNIFORM_CHOICES.pantsStripe); } }
  if (u.socks !== undefined) { if (!isObj(u.socks)) err('socks', 'socks must be { color, stripe }.'); else { color('socks.color', u.socks.color); stripes('socks.stripe', u.socks.stripe, UNIFORM_CHOICES.pantsStripe); } }
  color('cleats', u.cleats); color('gloves', u.gloves, true); color('undershirt', u.undershirt, true); color('cap', u.cap);
  choice('visor', u.visor, UNIFORM_CHOICES.visor); choice('headwear', u.headwear, UNIFORM_CHOICES.headwear);
  if (u.pads !== undefined && typeof u.pads !== 'boolean') err('pads', 'pads must be true or false.');
  return { ok: errors.length === 0, errors };
}

/** Check one player's own fields: number 0-99, a name of up to 14 letters. -> { ok, errors }. */
export function validatePlayer(p = {}) {
  const errors = [];
  const [lo, hi] = UNIFORM_LIMITS.number;
  if (p.number !== undefined && (!Number.isInteger(p.number) || p.number < lo || p.number > hi)) errors.push({ path: 'number', message: `number must be a whole number from ${lo} to ${hi}.` });
  if (p.name !== undefined && (typeof p.name !== 'string' || p.name.length > UNIFORM_LIMITS.name)) errors.push({ path: 'name', message: `name is up to ${UNIFORM_LIMITS.name} letters.` });
  return { ok: errors.length === 0, errors };
}

/** The bands a stripe style draws, centred on 0, as [from, to, colour index] in units of one stripe's width. */
export function stripeBands(style, ncolors = 1) {
  const c = (i) => Math.min(i, Math.max(0, ncolors - 1));
  switch (style) {
    case 'single': return [[-0.5, 0.5, c(0)]];
    case 'double': return [[-1.5, -0.5, c(0)], [0.5, 1.5, c(0)], ...(ncolors > 1 ? [[-0.5, 0.5, c(1)]] : [])];
    case 'triple': return [[-2.5, -1.5, c(0)], [-0.5, 0.5, c(0)], [1.5, 2.5, c(0)], ...(ncolors > 1 ? [[-1.5, -0.5, c(1)], [0.5, 1.5, c(1)]] : [])];
    case 'tiger': return [[-0.5, 0.5, c(0)]];
    default: return [];
  }
}
