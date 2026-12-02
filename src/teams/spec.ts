/**
 * Team specs: defaults, migration, clamping, validation and colour resolution. Pure functions over plain JSON.
 *
 *   const team = newTeam({ city: 'Harbor Bay', nickname: 'Otters' });
 *   const { ok, errors } = validateTeam(team);      // errors: [{ path: 'abbreviation', message: 'plain words' }]
 *   const saved = migrateTeam(old);                 // bring an older save up to the current version
 *   const gear = resolveUniform(team, 'away');      // every colour as #hex: what the 3D gear draws
 */
import { BASE_KEYS, FIELD_INDEX, TEAM_FIELDS, TEAM_OPTIONS, TEAM_SCHEMA, type Field } from './schema';
import type { Palette, SpecError, TeamSpec, Uniform, UniformSet } from './types';

type Json = Record<string, unknown>;
const isObj = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

// --- paths ---------------------------------------------------------------------------------------------------------
export function getPath(obj: unknown, path: string): unknown {
  let o: unknown = obj;
  for (const k of path.split('.')) { if (!isObj(o)) return undefined; o = o[k]; }
  return o;
}
/** A copy of obj with path set to value (objects along the path are copied, the rest shared). */
export function setPath<T>(obj: T, path: string, value: unknown): T {
  const keys = path.split('.'), root: Json = { ...(obj as Json) };
  let o = root;
  for (let i = 0; i < keys.length - 1; i++) {
    const k = keys[i]!, next = o[k];
    o[k] = isObj(next) ? { ...next } : {};
    o = o[k] as Json;
  }
  o[keys[keys.length - 1]!] = value;
  return root as T;
}

// --- colours -------------------------------------------------------------------------------------------------------
export const isHex = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
export const isPaletteKey = (v: unknown): v is keyof Palette => typeof v === 'string' && (TEAM_OPTIONS.palette as readonly string[]).includes(v);
/** A colour value as #hex (lowercase): hex codes as they are, palette names through the team's palette. */
export function resolveColor(v: unknown, palette: Partial<Palette> = {}): string | null {
  if (isHex(v)) return v.toLowerCase();
  if (isPaletteKey(v)) { const p = palette[v]; return isHex(p) ? p.toLowerCase() : null; }
  return null;
}
const okColor = (f: Field, v: unknown): boolean => isHex(v) || (f.refs !== false && isPaletteKey(v));

// --- defaults, migration -------------------------------------------------------------------------------------------
/** A full team: every missing field filled from the schema. Fields that are there (even wrong ones) are kept. */
export function withDefaults(spec: unknown = {}): TeamSpec {
  let out: Json = { ...(isObj(spec) ? spec : {}), kind: 'team' };
  if (out['version'] === undefined) out['version'] = TEAM_SCHEMA.version;
  for (const f of TEAM_FIELDS) if (getPath(out, f.path) === undefined) out = setPath(out, f.path, clone(f.default));
  for (const [k, L] of Object.entries(TEAM_SCHEMA.lists)) if (out[k] === undefined) out[k] = clone(L.default);
  return out as unknown as TeamSpec;
}

/** A new team: defaults plus overrides ({ 'logo.shape': 'shield' } paths, or top-level keys). */
export function newTeam(overrides: Record<string, unknown> = {}): TeamSpec {
  let s: Json = withDefaults({}) as unknown as Json;
  for (const [k, v] of Object.entries(overrides)) s = k.includes('.') ? setPath(s, k, v) : { ...s, [k]: v };
  return withDefaults(s);
}

/**
 * Migrations: MIGRATIONS[v] turns a version v team into version v + 1. Version 0 is an unversioned draft.
 * To change the format: bump TEAM_SCHEMA.version and push a function here; never edit an old step.
 */
export const MIGRATIONS: ((s: Json) => Json)[] = [(s) => ({ ...s })];

/** Bring a team up to the current version. Newer versions and non-teams come back unchanged. */
export function migrateTeam(spec: unknown): unknown {
  if (!isObj(spec) || spec['kind'] !== 'team') return spec;
  let s: Json = { ...spec }, v = Number.isInteger(s['version']) ? (s['version'] as number) : 0;
  while (v < TEAM_SCHEMA.version) {
    const step = MIGRATIONS[v];
    if (!step) throw new Error(`no migration for team from version ${v}`);
    s = step(s); v++; s['version'] = v;
  }
  return s;
}

/** One field's value forced into range: numbers clamped (and rounded to ints), bad choices back to the default. */
export function clampField(f: Field, v: unknown): unknown {
  switch (f.type) {
    case 'number': case 'int': {
      let c = typeof v === 'number' && Number.isFinite(v) ? v : (f.default as number);
      if (f.type === 'int') c = Math.round(c);
      return Math.min(f.max!, Math.max(f.min!, c));
    }
    case 'enum': return typeof v === 'string' && f.options!.includes(v) ? v : f.default;
    case 'bool': return typeof v === 'boolean' ? v : f.default;
    case 'color': return okColor(f, v) ? (isHex(v) ? v.toLowerCase() : v) : f.default;
    case 'colors': {
      const list = Array.isArray(v) ? v.filter((c) => okColor(f, c)).map((c) => (isHex(c) ? c.toLowerCase() : c)) : [];
      const def = f.default as string[];
      const out = list.slice(0, f.max_items);
      for (let i = out.length; i < (f.min_items ?? 0); i++) out.push(def[i % def.length]!);
      return out;
    }
    case 'text': {
      if (typeof v !== 'string') return f.default;
      const t = v.slice(0, f.max_length);
      return f.pattern && !new RegExp(f.pattern).test(t) ? f.default : t;
    }
  }
}

/** The team with every value in range and unknown settings dropped (what an import becomes). */
export function clampTeam(spec: unknown): TeamSpec {
  const src = withDefaults(migrateTeam(spec));
  let out: Json = { kind: 'team', version: TEAM_SCHEMA.version };
  for (const f of TEAM_FIELDS) out = setPath(out, f.path, clampField(f, getPath(src, f.path)));
  const roster = (src as unknown as Json)['roster'];
  out['roster'] = Array.isArray(roster) ? clone(roster.slice(0, TEAM_OPTIONS.rosterMax)) : [];
  if (isObj(src.extra)) out['extra'] = clone(src.extra);
  return out as unknown as TeamSpec;
}

// --- validation ----------------------------------------------------------------------------------------------------
const fmt = (n: number): string => (Number.isInteger(n) ? String(n) : String(+n.toFixed(2)));
const show = (v: unknown): string => (typeof v === 'string' ? `"${v}"` : JSON.stringify(v) ?? String(v));

function colorProblem(f: Field, L: string, v: unknown): string | null {
  if (okColor(f, v)) return null;
  return f.refs === false ? `${L} is ${show(v)}. Use a hex code like #a3322a.` : `${L} is ${show(v)}. Use a team colour (${TEAM_OPTIONS.palette.join(', ')}) or a hex code like #a3322a.`;
}

export function checkField(f: Field, v: unknown): string | null {
  const L = f.label, u = f.unit && f.unit !== '°' && f.unit !== '×' ? ` ${f.unit}` : f.unit ?? '';
  switch (f.type) {
    case 'number': case 'int':
      if (typeof v !== 'number' || !Number.isFinite(v)) return `${L} should be a number, but it's ${show(v)}.`;
      if (f.type === 'int' && !Number.isInteger(v)) return `${L} must be a whole number (it's ${fmt(v)}).`;
      if (v < f.min! || v > f.max!) return `${L} is ${fmt(v)}${u}, but it must be between ${fmt(f.min!)} and ${fmt(f.max!)}${u}.`;
      return null;
    case 'enum': return typeof v === 'string' && f.options!.includes(v) ? null : `${L} is ${show(v)}, which isn't one of the choices: ${f.options!.join(', ')}.`;
    case 'bool': return typeof v === 'boolean' ? null : `${L} should be true or false, but it's ${show(v)}.`;
    case 'color': return colorProblem(f, L, v);
    case 'colors': {
      if (!Array.isArray(v)) return `${L} should be a list of colours, like ["primary", "#ffffff"].`;
      if (v.length < (f.min_items ?? 0) || v.length > (f.max_items ?? Infinity)) return `${L} has ${v.length} colour${v.length === 1 ? '' : 's'}; it needs ${f.min_items} to ${f.max_items}.`;
      for (let i = 0; i < v.length; i++) { const m = colorProblem(f, `${L} ${i + 1}`, v[i]); if (m) return m; }
      return null;
    }
    case 'text':
      if (typeof v !== 'string') return `${L} should be text, but it's ${show(v)}.`;
      if (v.length > f.max_length!) return `${L} is ${v.length} characters long; keep it to ${f.max_length}.`;
      if (f.pattern && !new RegExp(f.pattern).test(v)) return `${L} ${show(v)} ${f.pattern_hint ?? `doesn't match ${f.pattern}.`}`;
      return null;
  }
}

const PREFIXES = new Set(TEAM_FIELDS.flatMap((f) => f.path.split('.').slice(0, -1).map((_, i, a) => a.slice(0, i + 1).join('.'))));
function unknownKeys(spec: Json): SpecError[] {
  const out: SpecError[] = [];
  const walk = (o: Json, pre: string): void => {
    for (const k of Object.keys(o)) {
      if (!pre && ((BASE_KEYS as readonly string[]).includes(k) || TEAM_SCHEMA.lists[k])) continue;
      if (k.startsWith('$')) continue; // "$comment" and friends
      const p = pre ? `${pre}.${k}` : k;
      if (FIELD_INDEX[p]) continue;
      const val = o[k];
      if (PREFIXES.has(p)) {
        if (isObj(val)) walk(val, p);
        else out.push({ path: p, message: `${p} should be a group of settings ({ ... }), but it's ${show(val)}.` });
        continue;
      }
      out.push({ path: p, message: `There's no setting called "${p}" in a team.` });
    }
  };
  walk(spec, '');
  return out;
}

/** Checks across fields, on a full team whose fields are already in range. */
export function teamChecks(s: TeamSpec): SpecError[] {
  const out: SpecError[] = [];
  if (!s.city.trim()) out.push({ path: 'city', message: 'The team needs a city (or any place name).' });
  if (!s.nickname.trim()) out.push({ path: 'nickname', message: 'The team needs a nickname.' });
  for (const set of TEAM_OPTIONS.uniformSets) {
    const u = s.uniforms[set];
    if (u.jersey.sleeveStripes.count > 0 && u.jersey.sleeveStripes.colors.length === 0) out.push({ path: `uniforms.${set}.jersey.sleeveStripes.colors`, message: 'Sleeve stripes need at least one colour.' });
  }
  if (!Array.isArray(s.roster)) out.push({ path: 'roster', message: 'The roster should be a list of players.' });
  else if (s.roster.length > TEAM_OPTIONS.rosterMax) out.push({ path: 'roster', message: `A roster holds at most ${TEAM_OPTIONS.rosterMax} players; this one has ${s.roster.length}.` });
  return out;
}

/**
 * Check a team. Returns { ok, errors: [{ path, message }] }, messages in plain words. Missing fields are fine (the
 * defaults fill them); wrong types, out-of-range values and unknown settings are not.
 */
export function validateTeam(spec: unknown): { ok: boolean; errors: SpecError[] } {
  if (!isObj(spec)) return { ok: false, errors: [{ path: '', message: 'A team must be a JSON object, like { "kind": "team", "city": "Harbor Bay" }.' }] };
  if (spec['kind'] !== 'team') return { ok: false, errors: [{ path: 'kind', message: spec['kind'] == null ? 'This file has no kind. A team has "kind": "team".' : `Kind ${show(spec['kind'])} isn't a team.` }] };
  const errors: SpecError[] = [];
  const ver = spec['version'];
  if (ver !== undefined) {
    if (!Number.isInteger(ver) || (ver as number) < 0) errors.push({ path: 'version', message: `Version should be a whole number like ${TEAM_SCHEMA.version}, but it's ${show(ver)}.` });
    else if ((ver as number) > TEAM_SCHEMA.version) errors.push({ path: 'version', message: `This team was saved by a newer version of the game (format ${show(ver)}); this one reads up to ${TEAM_SCHEMA.version}.` });
    else if ((ver as number) < TEAM_SCHEMA.version) errors.push({ path: 'version', message: `This team is format ${show(ver)}; run migrateTeam() to bring it up to ${TEAM_SCHEMA.version}.` });
  }
  if (spec['extra'] !== undefined && !isObj(spec['extra'])) errors.push({ path: 'extra', message: "Extra should be a group of settings ({ ... }) for the game's own data." });
  errors.push(...unknownKeys(spec));
  for (const f of TEAM_FIELDS) {
    const v = getPath(spec, f.path);
    if (v === undefined) continue;
    const m = checkField(f, v);
    if (m) errors.push({ path: f.path, message: m });
  }
  if (!errors.length) errors.push(...teamChecks(withDefaults(spec)));
  return { ok: errors.length === 0, errors };
}

// --- what the renderers read ---------------------------------------------------------------------------------------
/** The part of a team under `prefix` with every colour field as #hex (only colour fields: text stays text). */
function resolvePart<T>(t: TeamSpec, prefix: string): T {
  let out: Json = t as unknown as Json;
  for (const f of TEAM_FIELDS) {
    if (!f.path.startsWith(prefix) || (f.type !== 'color' && f.type !== 'colors')) continue;
    const v = getPath(out, f.path), one = (c: unknown): string => resolveColor(c, t.palette) ?? t.palette.primary;
    out = setPath(out, f.path, Array.isArray(v) ? v.map(one) : one(v));
  }
  return clone(getPath(out, prefix.slice(0, -1))) as T;
}

/** One uniform set with every colour as #hex (palette names looked up): the plain JSON the 3D gear draws. */
export function resolveUniform(team: TeamSpec, set: UniformSet): Uniform {
  return resolvePart<Uniform>(clampTeam(team), `uniforms.${set}.`);
}

/** The logo with every colour as #hex. */
export function resolveLogo(team: TeamSpec): TeamSpec['logo'] {
  return resolvePart<TeamSpec['logo']>(clampTeam(team), 'logo.');
}

/** The stadium with every colour as #hex. */
export function resolveStadium(team: TeamSpec): TeamSpec['stadium'] {
  return resolvePart<TeamSpec['stadium']>(clampTeam(team), 'stadium.');
}

/** "Harbor Bay Otters". */
export const teamName = (t: Pick<TeamSpec, 'city' | 'nickname'>): string => `${t.city} ${t.nickname}`.trim();

/** Only the fields that differ from the defaults (a small save; withDefaults brings the rest back). */
export function teamDiff(spec: TeamSpec): Json {
  let out: Json = { kind: 'team', version: spec.version };
  for (const f of TEAM_FIELDS) {
    const v = getPath(spec, f.path);
    if (v !== undefined && JSON.stringify(v) !== JSON.stringify(f.default)) out = setPath(out, f.path, clone(v));
  }
  if (Array.isArray(spec.roster) && spec.roster.length) out['roster'] = clone(spec.roster);
  if (spec.extra) out['extra'] = clone(spec.extra);
  return out;
}
