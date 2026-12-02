/**
 * Which control edits each schema field, and where the preview looks while it's edited. Pure, so a test can check
 * that every field in the team schema has a control (every setting is editable).
 */
import { type Field, TEAM_SCHEMA, type UniformSet } from '../../teams';

export type Control = 'text' | 'slider' | 'number' | 'chips' | 'toggle' | 'color' | 'hex' | 'colors';
export type View = 'team' | 'logo' | 'helmet' | 'front' | 'back' | 'field';

export const CONTROLS = {
  /** A number field with more steps than this gets a number box instead of a slider. */
  maxSliderSteps: 400,
};

export function controlFor(f: Field): Control {
  switch (f.type) {
    case 'text': return 'text';
    case 'bool': return 'toggle';
    case 'enum': return 'chips';
    case 'color': return f.refs === false ? 'hex' : 'color';
    case 'colors': return 'colors';
    case 'number': case 'int': return (f.max! - f.min!) / (f.step ?? 1) > CONTROLS.maxSliderSteps ? 'number' : 'slider';
  }
}

/** The uniform set a tab or field path is about, if any. */
export const setOf = (pathOrTab: string): UniformSet | null => {
  const m = /^(?:uniforms\.|uniform_)(home|away|alternate)/.exec(pathOrTab);
  return m ? (m[1] as UniformSet) : null;
};

/** The preview that shows a field best. */
export function viewFor(path: string): View {
  if (path.startsWith('logo.')) return 'logo';
  if (path.startsWith('stadium.')) return 'field';
  if (/\.helmet\.|\.visor$|\.number\.onHelmet$/.test(path)) return 'helmet';
  if (/\.nameplate\./.test(path)) return 'back';
  if (path.startsWith('uniforms.')) return 'front';
  if (path.startsWith('palette.')) return 'front';
  return 'team';
}

/** The preview a tab opens on. */
export function viewForTab(tab: string): View {
  return tab === 'logo' ? 'logo' : tab === 'stadium' ? 'field' : tab.startsWith('uniform_') ? 'front' : tab === 'palette' ? 'front' : 'team';
}

export const TABS = TEAM_SCHEMA.groups.map((g) => ({ id: g.id, label: g.label }));
