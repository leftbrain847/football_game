/**
 * Uniform styles: one tap re-dresses all three uniforms in a look while keeping the team's palette. Each preset is
 * a list of { path suffix: value } applied to home, away and alternate (values per set where they differ).
 */
import { setPath, TEAM_OPTIONS, type TeamSpec, type UniformSet } from '../../teams';

type PerSet = Partial<Record<UniformSet, unknown>>;
export interface Preset { id: string; name: string; note: string; set: Record<string, unknown | PerSet> }

const per = (home: unknown, away: unknown, alternate: unknown): PerSet => ({ home, away, alternate });
const isPerSet = (v: unknown): v is PerSet => !!v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).every((k) => (TEAM_OPTIONS.uniformSets as readonly string[]).includes(k));

export const PRESETS: Preset[] = [
  { id: 'classic', name: 'Classic', note: 'Gloss shell, one stripe, block numbers', set: {
    'helmet.finish': 'gloss', 'helmet.stripe.style': 'single', 'helmet.stripe.colors': ['light'], 'helmet.decal.kind': 'logo', 'helmet.decal.placement': 'sides',
    'jersey.body': per('primary', 'light', 'dark'), 'jersey.sleeve': per('primary', 'light', 'dark'), 'jersey.yoke': per('primary', 'light', 'dark'),
    'jersey.sleeveStripes.count': 2, 'jersey.sleeveStripes.colors': per(['light'], ['primary'], ['secondary']),
    'jersey.number.font': 'block', 'jersey.number.fill': per('light', 'primary', 'secondary'), 'jersey.number.outline': per('secondary', 'secondary', 'light'),
    'pants.color': per('light', 'primary', 'dark'), 'pants.stripe.style': 'double', 'socks.stripe.style': 'none' } },
  { id: 'throwback', name: 'Throwback', note: 'Matte shell, triple stripes, collegiate numbers', set: {
    'helmet.finish': 'matte', 'helmet.stripe.style': 'triple', 'helmet.stripe.colors': ['light', 'secondary', 'light'], 'helmet.decal.kind': 'number', 'helmet.facemaskStyle': 'two_bar', 'helmet.facemask': 'light',
    'jersey.collarStyle': 'round', 'jersey.sleeveStripes.count': 3, 'jersey.number.font': 'collegiate', 'jersey.number.onHelmet': false, 'jersey.nameplate.show': false,
    'pants.stripe.style': 'triple', 'socks.stripe.style': 'hoops', 'socks.stripe.colors': ['light', 'secondary'], 'cleats': 'dark', 'visor': 'none' } },
  { id: 'modern', name: 'Modern', note: 'Metallic shell, clean sleeves, sharp numbers', set: {
    'helmet.finish': 'metallic', 'helmet.stripe.style': 'none', 'helmet.facemaskStyle': 'cage', 'helmet.facemask': 'dark',
    'jersey.yoke': per('dark', 'primary', 'secondary'), 'jersey.sleeveStripes.count': 0, 'jersey.number.font': 'modern', 'jersey.number.outlineWidth': 0, 'jersey.number.onSleeves': true,
    'pants.stripe.style': 'single', 'socks.stripe.style': 'none', 'visor': 'smoke' } },
  { id: 'mono', name: 'Colour rush', note: 'One colour head to toe', set: {
    'helmet.shell': per('primary', 'light', 'secondary'), 'helmet.stripe.style': 'none',
    'jersey.body': per('primary', 'light', 'secondary'), 'jersey.sleeve': per('primary', 'light', 'secondary'), 'jersey.yoke': per('primary', 'light', 'secondary'), 'jersey.collar': per('primary', 'light', 'secondary'),
    'jersey.sleeveStripes.count': 0, 'pants.color': per('primary', 'light', 'secondary'), 'pants.stripe.style': 'none',
    'socks.color': per('primary', 'light', 'secondary'), 'gloves': per('primary', 'light', 'secondary'), 'cleats': per('primary', 'light', 'secondary'), 'undershirt': per('primary', 'light', 'secondary') } },
  { id: 'blackout', name: 'Blackout', note: 'Dark everything, team colour trim', set: {
    'helmet.shell': 'dark', 'helmet.finish': 'matte', 'helmet.stripe.style': 'single', 'helmet.stripe.colors': ['primary'], 'helmet.facemask': 'dark',
    'jersey.body': 'dark', 'jersey.sleeve': 'dark', 'jersey.yoke': 'dark', 'jersey.collar': 'primary', 'jersey.number.fill': 'primary', 'jersey.number.outline': 'light',
    'jersey.sleeveStripes.colors': ['primary'], 'pants.color': 'dark', 'pants.stripe.colors': ['primary'], 'socks.color': 'dark', 'gloves': 'dark', 'cleats': 'dark', 'undershirt': 'dark', 'visor': 'smoke' } },
];

/** The team re-dressed in a preset, on every uniform set (or only `only`). */
export function applyPreset(team: TeamSpec, preset: Preset, only?: UniformSet): TeamSpec {
  let t = team;
  for (const set of TEAM_OPTIONS.uniformSets) {
    if (only && set !== only) continue;
    for (const [k, v] of Object.entries(preset.set)) {
      const val = isPerSet(v) ? v[set] : v;
      if (val !== undefined) t = setPath(t, `uniforms.${set}.${k}`, JSON.parse(JSON.stringify(val)));
    }
  }
  return t;
}
