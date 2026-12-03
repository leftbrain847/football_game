/**
 * The team schema: every setting a team has, as plain data. A team is saved as plain JSON (TeamSpec); this file
 * describes each field once (path, type, label, default, range or choices, help), and everything else reads it:
 * withDefaults, validate and clampToSchema in spec.ts, the random league in league.ts and the editor's form.
 * A new field shows up in the editor as soon as it is here. Same house style as 3d_engine's src/specs.js.
 *
 *   field: { path: 'uniforms.home.helmet.finish', type, label, default, min?, max?, step?, unit?, options?,
 *            option_labels?, max_length?, pattern?, pattern_hint?, min_items?, max_items?, refs?, section?, help? }
 *
 * Types: number, int, enum, bool, color, colors (a list of colours), text.
 * Colours are a hex code ('#0b2545') or the name of a palette colour ('primary'), so a uniform follows its palette.
 * Palette colours themselves are hex only (refs: false).
 *
 * No DOM, no clock, no randomness here: a server or the 3D gear can read a team with this module alone.
 */

export type FieldType = 'number' | 'int' | 'enum' | 'bool' | 'color' | 'colors' | 'text';

export interface Field {
  path: string;
  type: FieldType;
  label: string;
  default: unknown;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  options?: readonly string[];
  option_labels?: Readonly<Record<string, string>>;
  max_length?: number;
  pattern?: string;
  pattern_hint?: string;
  /** colors: how many colours the list holds. */
  min_items?: number;
  max_items?: number;
  /** color / colors: false = hex only (no palette names). Default true. */
  refs?: boolean;
  /** A sub-heading inside the group, for the editor. */
  section?: string;
  help?: string;
}

export interface Group {
  id: string;
  label: string;
  fields: Field[];
}

export interface ListInfo {
  default: unknown[];
  label: string;
  item: string;
}

export interface Schema {
  kind: 'team';
  label: string;
  version: number;
  groups: Group[];
  lists: Record<string, ListInfo>;
}

// --- choices (one source of truth; the 3D gear and the editor read these) -----------------------------------------
export const TEAM_OPTIONS = {
  /** Named palette colours a uniform colour can point at. */
  palette: ['primary', 'secondary', 'accent', 'dark', 'light'] as const,
  finishes: ['matte', 'gloss', 'metallic'] as const,
  helmetStripes: ['none', 'single', 'double', 'triple', 'tiger'] as const,
  facemasks: ['two_bar', 'three_bar', 'cage', 'open'] as const,
  decalKinds: ['logo', 'number', 'none'] as const,
  decalPlacements: ['sides', 'sides_and_back', 'front', 'back'] as const,
  numberFonts: ['block', 'collegiate', 'rounded', 'serif', 'stencil', 'modern'] as const,
  collars: ['v_neck', 'round', 'crew'] as const,
  pantsStripes: ['none', 'single', 'double', 'triple', 'tiger'] as const,
  sockStripes: ['none', 'single', 'double', 'triple', 'hoops'] as const,
  visors: ['none', 'clear', 'smoke', 'gold', 'mirror'] as const,
  logoShapes: ['none', 'circle', 'shield', 'diamond', 'square', 'hexagon', 'pennant', 'star'] as const,
  emblems: ['none', 'star', 'bolt', 'horn', 'wing', 'claw', 'arrow', 'wave', 'flame', 'crown', 'anchor', 'mountain', 'paw', 'feather'] as const,
  logoFonts: ['block', 'collegiate', 'rounded', 'serif', 'stencil', 'modern', 'script'] as const,
  logoTextStyles: ['straight', 'arch', 'slant'] as const,
  turfPatterns: ['solid', 'stripes', 'checker', 'wide_stripes'] as const,
  endZonePatterns: ['solid', 'diagonal', 'checker', 'border'] as const,
  midfield: ['logo', 'abbreviation', 'nickname', 'none'] as const,
  roofs: ['open', 'dome', 'retractable'] as const,
  uniformSets: ['home', 'away', 'alternate'] as const,
  uniformLabels: { home: 'Home', away: 'Away', alternate: 'Alternate' } as Readonly<Record<string, string>>,
  abbreviation: { min: 2, max: 4 },
  rosterMax: 90,
};

export const PALETTE_LABELS: Readonly<Record<string, string>> = { primary: 'Primary', secondary: 'Secondary', accent: 'Accent', dark: 'Dark', light: 'Light' };
const label = (opts: readonly string[], named: Record<string, string> = {}): Record<string, string> =>
  Object.fromEntries(opts.map((o) => [o, named[o] ?? (o.charAt(0).toUpperCase() + o.slice(1)).replace(/_/g, ' ')]));

// --- field helpers -------------------------------------------------------------------------------------------------
type Extra = Partial<Field>;
const num = (path: string, lbl: string, min: number, max: number, step: number, def: number, unit = '', extra: Extra = {}): Field => ({ path, type: 'number', label: lbl, min, max, step, default: def, unit, ...extra });
const int = (path: string, lbl: string, min: number, max: number, def: number, extra: Extra = {}): Field => ({ path, type: 'int', label: lbl, min, max, step: 1, default: def, ...extra });
const pick = (path: string, lbl: string, options: readonly string[], def: string, extra: Extra = {}): Field => ({ path, type: 'enum', label: lbl, options, default: def, ...extra, option_labels: label(options, { ...(extra.option_labels ?? {}) }) });
const flag = (path: string, lbl: string, def: boolean, extra: Extra = {}): Field => ({ path, type: 'bool', label: lbl, default: def, ...extra });
const color = (path: string, lbl: string, def: string, extra: Extra = {}): Field => ({ path, type: 'color', label: lbl, default: def, ...extra });
const colors = (path: string, lbl: string, min: number, max: number, def: string[], extra: Extra = {}): Field => ({ path, type: 'colors', label: lbl, min_items: min, max_items: max, default: def, ...extra });
const text = (path: string, lbl: string, def: string, max_length: number, extra: Extra = {}): Field => ({ path, type: 'text', label: lbl, default: def, max_length, ...extra });
const inSection = (section: string, fields: Field[]): Field[] => fields.map((f) => ({ ...f, section }));

const ID = { pattern: '^[a-z0-9_]+$', pattern_hint: 'can only use lowercase letters, digits and underscores (like river_city).' };
const ABBR = { pattern: '^[A-Z0-9]{2,4}$', pattern_hint: 'must be 2 to 4 capital letters or digits (like RVC).' };
const O = TEAM_OPTIONS;

/**
 * One uniform set's fields under `uniforms.<set>.`, matching the shape the 3D gear reads (agreed with 3d_engine):
 * { helmet, jersey, pants, socks, cleats, gloves, undershirt, visor }. `d` holds the set's own defaults.
 */
export interface UniformDefaults { shell: string; facemask: string; body: string; sleeve: string; yoke: string; collar: string; numFill: string; numOutline: string; nameplate: string; pants: string; socks: string; cleats: string; gloves: string; undershirt: string; helmetStripe: string[]; sleeveStripes: string[]; pantsStripe: string[]; sockStripe: string[] }

export const UNIFORM_DEFAULTS: Readonly<Record<string, UniformDefaults>> = {
  home: { shell: 'primary', facemask: 'light', body: 'primary', sleeve: 'primary', yoke: 'primary', collar: 'secondary', numFill: 'light', numOutline: 'secondary', nameplate: 'light', pants: 'light', socks: 'primary', cleats: 'dark', gloves: 'primary', undershirt: 'primary', helmetStripe: ['light'], sleeveStripes: ['light', 'secondary'], pantsStripe: ['primary'], sockStripe: ['light'] },
  away: { shell: 'primary', facemask: 'light', body: 'light', sleeve: 'light', yoke: 'light', collar: 'primary', numFill: 'primary', numOutline: 'secondary', nameplate: 'primary', pants: 'primary', socks: 'primary', cleats: 'dark', gloves: 'light', undershirt: 'light', helmetStripe: ['light'], sleeveStripes: ['primary', 'secondary'], pantsStripe: ['light'], sockStripe: ['light'] },
  alternate: { shell: 'dark', facemask: 'secondary', body: 'dark', sleeve: 'dark', yoke: 'dark', collar: 'secondary', numFill: 'secondary', numOutline: 'light', nameplate: 'secondary', pants: 'dark', socks: 'dark', cleats: 'dark', gloves: 'dark', undershirt: 'dark', helmetStripe: ['secondary'], sleeveStripes: ['secondary'], pantsStripe: ['secondary'], sockStripe: ['secondary'] },
};

export function uniformFields(set: string): Field[] {
  const p = `uniforms.${set}.`, d = UNIFORM_DEFAULTS[set] ?? UNIFORM_DEFAULTS['home']!;
  return [
    ...inSection('Helmet', [
      color(`${p}helmet.shell`, 'Shell', d.shell),
      pick(`${p}helmet.finish`, 'Finish', O.finishes, set === 'alternate' ? 'matte' : 'gloss'),
      color(`${p}helmet.facemask`, 'Facemask colour', d.facemask),
      pick(`${p}helmet.facemaskStyle`, 'Facemask style', O.facemasks, 'two_bar', { option_labels: { two_bar: 'Two bar', three_bar: 'Three bar' } }),
      pick(`${p}helmet.stripe.style`, 'Stripe', O.helmetStripes, 'single'),
      colors(`${p}helmet.stripe.colors`, 'Stripe colours', 1, 3, d.helmetStripe, { help: 'Centre stripe first, then outer stripes.' }),
      pick(`${p}helmet.decal.kind`, 'Decal', O.decalKinds, 'logo'),
      pick(`${p}helmet.decal.placement`, 'Decal placement', O.decalPlacements, 'sides', { option_labels: { sides_and_back: 'Sides and back' } }),
      num(`${p}helmet.decal.size`, 'Decal size', 0.5, 1.5, 0.05, 1, '×'),
    ]),
    ...inSection('Jersey', [
      color(`${p}jersey.body`, 'Body', d.body),
      color(`${p}jersey.sleeve`, 'Sleeves', d.sleeve),
      color(`${p}jersey.yoke`, 'Yoke (shoulders)', d.yoke),
      color(`${p}jersey.collar`, 'Collar', d.collar),
      pick(`${p}jersey.collarStyle`, 'Collar style', O.collars, 'v_neck', { option_labels: { v_neck: 'V-neck' } }),
      int(`${p}jersey.sleeveStripes.count`, 'Sleeve stripes', 0, 4, 2),
      colors(`${p}jersey.sleeveStripes.colors`, 'Sleeve stripe colours', 1, 4, d.sleeveStripes, { help: 'Stripes take these colours in turn.' }),
    ]),
    ...inSection('Numbers and name', [
      color(`${p}jersey.number.fill`, 'Number fill', d.numFill),
      color(`${p}jersey.number.outline`, 'Number outline', d.numOutline),
      int(`${p}jersey.number.outlineWidth`, 'Outline width', 0, 3, 1, { help: '0 = no outline.' }),
      pick(`${p}jersey.number.font`, 'Number font', O.numberFonts, 'block'),
      flag(`${p}jersey.number.onSleeves`, 'Numbers on sleeves', true),
      flag(`${p}jersey.number.onHelmet`, 'Number on helmet back', false),
      flag(`${p}jersey.nameplate.show`, 'Name on back', true),
      color(`${p}jersey.nameplate.color`, 'Name colour', d.nameplate),
    ]),
    ...inSection('Pants', [
      color(`${p}pants.color`, 'Pants', d.pants),
      pick(`${p}pants.stripe.style`, 'Pants stripe', O.pantsStripes, 'double'),
      colors(`${p}pants.stripe.colors`, 'Pants stripe colours', 1, 3, d.pantsStripe),
    ]),
    ...inSection('Socks and the rest', [
      color(`${p}socks.color`, 'Socks', d.socks),
      pick(`${p}socks.stripe.style`, 'Sock stripe', O.sockStripes, 'none'),
      colors(`${p}socks.stripe.colors`, 'Sock stripe colours', 1, 3, d.sockStripe),
      color(`${p}cleats`, 'Cleats', d.cleats),
      color(`${p}gloves`, 'Gloves', d.gloves),
      color(`${p}undershirt`, 'Undershirt', d.undershirt),
      pick(`${p}visor`, 'Visor', O.visors, 'none'),
    ]),
  ];
}

/** The team schema. version: the current format version; bump it with a MIGRATIONS entry in spec.ts. */
export const TEAM_SCHEMA: Schema = {
  kind: 'team', label: 'Team', version: 1,
  groups: [
    {
      id: 'team', label: 'Team',
      fields: [
        text('id', 'Team ID', 'new_team', 48, { ...ID, help: 'Names the save. Lowercase letters, digits and underscores.' }),
        text('city', 'City', 'River City', 24, { help: 'Any place name, real or made up.' }),
        text('nickname', 'Nickname', 'Lamplighters', 20, { help: 'Make one up: no real team names.' }),
        text('abbreviation', 'Abbreviation', 'RVC', 4, ABBR),
        int('founded', 'Founded', 1900, 2100, 1960),
        int('seed', 'Random seed', 0, 999999, 1, { help: 'Change it for new random details.' }),
        text('notes', 'Notes', '', 400),
      ],
    },
    {
      id: 'palette', label: 'Colours',
      fields: [
        color('palette.primary', 'Primary', '#0b3d91', { refs: false }),
        color('palette.secondary', 'Secondary', '#f2a900', { refs: false }),
        color('palette.accent', 'Accent', '#c8102e', { refs: false }),
        color('palette.dark', 'Dark', '#14171c', { refs: false }),
        color('palette.light', 'Light', '#f7f7f2', { refs: false }),
      ],
    },
    {
      id: 'logo', label: 'Logo',
      fields: [
        ...inSection('Badge', [
          pick('logo.shape', 'Shape', O.logoShapes, 'circle'),
          color('logo.fill', 'Fill', 'primary'),
          color('logo.outline', 'Outline', 'secondary'),
          num('logo.outlineWidth', 'Outline width', 0, 12, 1, 6, 'px'),
        ]),
        ...inSection('Emblem', [
          pick('logo.emblem.kind', 'Emblem', O.emblems, 'star'),
          color('logo.emblem.fill', 'Emblem fill', 'secondary'),
          color('logo.emblem.outline', 'Emblem outline', 'dark'),
          num('logo.emblem.outlineWidth', 'Emblem outline width', 0, 8, 0.5, 2, 'px'),
          num('logo.emblem.size', 'Emblem size', 0.2, 1.2, 0.05, 0.7, '×'),
          num('logo.emblem.x', 'Emblem across', -0.5, 0.5, 0.01, 0),
          num('logo.emblem.y', 'Emblem up/down', -0.5, 0.5, 0.01, 0, '', { help: 'Negative moves it up.' }),
          int('logo.emblem.rotation', 'Emblem turn', -180, 180, 0, { unit: '°' }),
          flag('logo.emblem.flip', 'Mirror emblem', false),
        ]),
        ...inSection('Lettering', [
          text('logo.text.value', 'Letters', 'RC', 8, { help: 'Empty = no letters.' }),
          pick('logo.text.font', 'Font', O.logoFonts, 'collegiate'),
          pick('logo.text.style', 'Style', O.logoTextStyles, 'straight'),
          color('logo.text.fill', 'Letter fill', 'light'),
          color('logo.text.outline', 'Letter outline', 'dark'),
          num('logo.text.outlineWidth', 'Letter outline width', 0, 8, 0.5, 2, 'px'),
          num('logo.text.size', 'Letter size', 0.1, 1, 0.05, 0.4, '×'),
          num('logo.text.y', 'Letters up/down', -0.5, 0.5, 0.01, 0.1),
        ]),
      ],
    },
    ...O.uniformSets.map((set) => ({ id: `uniform_${set}`, label: O.uniformLabels[set] ?? set, fields: uniformFields(set) })),
    {
      id: 'stadium', label: 'Stadium',
      fields: [
        ...inSection('Stadium', [
          text('stadium.name', 'Stadium name', 'River City Stadium', 40),
          int('stadium.capacity', 'Capacity', 5000, 120000, 65000, { step: 500, unit: 'seats' }),
          pick('stadium.roof', 'Roof', O.roofs, 'open'),
          color('stadium.seats', 'Seat colour', 'primary'),
          color('stadium.wall', 'Wall colour', 'dark', { help: 'The wall round the field.' }),
        ]),
        ...inSection('Turf', [
          color('stadium.turf.color', 'Turf colour', '#3f7d3a', { refs: false }),
          pick('stadium.turf.pattern', 'Mowing pattern', O.turfPatterns, 'stripes', { option_labels: { wide_stripes: 'Wide stripes' } }),
          color('stadium.turf.patternColor', 'Pattern colour', '#468a40', { refs: false }),
          int('stadium.turf.stripeYards', 'Stripe width', 2, 10, 5, { unit: 'yd' }),
          color('stadium.turf.lines', 'Line colour', '#ffffff', { refs: false }),
        ]),
        ...inSection('End zones', [
          color('stadium.endZones.fill', 'End zone colour', 'primary'),
          pick('stadium.endZones.pattern', 'End zone pattern', O.endZonePatterns, 'solid'),
          color('stadium.endZones.patternColor', 'Pattern colour', 'dark'),
          text('stadium.endZones.text1', 'Text, home end', 'RIVER CITY', 16),
          text('stadium.endZones.text2', 'Text, far end', 'COMETS', 16),
          pick('stadium.endZones.font', 'End zone font', O.logoFonts, 'block'),
          color('stadium.endZones.textColor', 'Text colour', 'light'),
          color('stadium.endZones.textOutline', 'Text outline', 'secondary'),
          flag('stadium.endZones.logos', 'Logos in the end zones', false),
        ]),
        ...inSection('Midfield', [
          pick('stadium.midfield.kind', 'At midfield', O.midfield, 'logo'),
          num('stadium.midfield.size', 'Midfield size', 0.5, 2, 0.05, 1, '×'),
        ]),
      ],
    },
  ],
  // Lists the form doesn't edit field by field yet. The roster is reserved for scouting and franchise play.
  lists: {
    roster: { default: [], label: 'Roster', item: '{ id, name, position, number, ratings: { ... } } (players; filled in by franchise play later)' },
  },
};

/** Top-level keys every team may have besides its fields. `extra` is free-form, for a game's own data. */
export const BASE_KEYS = ['kind', 'version', 'extra'] as const;

/** Every field, flattened, with its group id. */
export const TEAM_FIELDS: (Field & { group: string })[] = TEAM_SCHEMA.groups.flatMap((g) => g.fields.map((f) => ({ ...f, group: g.id })));
export const FIELD_INDEX: Readonly<Record<string, Field & { group: string }>> = Object.fromEntries(TEAM_FIELDS.map((f) => [f.path, f]));
export const fieldOf = (path: string): (Field & { group: string }) | null => FIELD_INDEX[path] ?? null;
