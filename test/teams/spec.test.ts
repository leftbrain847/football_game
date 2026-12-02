import { describe, expect, it } from 'vitest';
import {
  clampTeam, fieldOf, migrateTeam, newTeam, resolveColor, resolveLogo, resolveStadium, resolveUniform, setPath,
  TEAM_FIELDS, TEAM_OPTIONS, TEAM_SCHEMA, teamDiff, validateTeam, withDefaults,
} from '../../src/teams';

describe('team schema', () => {
  it('every field has a label, a valid default and the settings its type needs', () => {
    const paths = new Set<string>();
    for (const f of TEAM_FIELDS) {
      expect(f.label.length).toBeGreaterThan(0);
      expect(paths.has(f.path)).toBe(false);
      paths.add(f.path);
      if (f.type === 'number' || f.type === 'int') expect(f.min! <= (f.default as number) && (f.default as number) <= f.max!).toBe(true);
      if (f.type === 'enum') { expect(f.options).toContain(f.default); for (const o of f.options!) expect(f.option_labels?.[o]).toBeTruthy(); }
      if (f.type === 'text') expect(typeof f.max_length).toBe('number');
      if (f.type === 'colors') expect((f.default as string[]).length).toBeGreaterThanOrEqual(f.min_items!);
    }
  });

  it('has the uniform shape the 3D gear reads, for home, away and alternate', () => {
    const t = newTeam();
    for (const set of TEAM_OPTIONS.uniformSets) {
      const u = t.uniforms[set];
      expect(Object.keys(u).sort()).toEqual(['cleats', 'gloves', 'helmet', 'jersey', 'pants', 'socks', 'undershirt', 'visor']);
      expect(Object.keys(u.helmet).sort()).toEqual(['decal', 'facemask', 'facemaskStyle', 'finish', 'shell', 'stripe']);
      expect(Object.keys(u.helmet.stripe).sort()).toEqual(['colors', 'style']);
      expect(Object.keys(u.helmet.decal).sort()).toEqual(['kind', 'placement', 'size']);
      expect(Object.keys(u.jersey).sort()).toEqual(['body', 'collar', 'collarStyle', 'nameplate', 'number', 'sleeve', 'sleeveStripes', 'yoke']);
      expect(Object.keys(u.jersey.number).sort()).toEqual(['fill', 'font', 'onHelmet', 'onSleeves', 'outline', 'outlineWidth']);
      expect(fieldOf(`uniforms.${set}.helmet.finish`)?.options).toEqual(['matte', 'gloss', 'metallic']);
      expect(fieldOf(`uniforms.${set}.helmet.stripe.style`)?.options).toEqual(['none', 'single', 'double', 'triple', 'tiger']);
      expect(fieldOf(`uniforms.${set}.helmet.decal.kind`)?.options).toEqual(['logo', 'number', 'none']);
    }
  });

  it('covers team, palette, logo, three uniforms and the stadium', () => {
    expect(TEAM_SCHEMA.groups.map((g) => g.id)).toEqual(['team', 'palette', 'logo', 'uniform_home', 'uniform_away', 'uniform_alternate', 'stadium']);
    for (const p of ['city', 'nickname', 'abbreviation', 'logo.shape', 'logo.emblem.kind', 'logo.text.value', 'stadium.name', 'stadium.turf.color', 'stadium.turf.pattern', 'stadium.endZones.text1', 'stadium.endZones.fill', 'stadium.midfield.kind']) expect(fieldOf(p)).not.toBeNull();
  });
});

describe('team specs', () => {
  it('a new team is valid and plain JSON', () => {
    const t = newTeam({ city: 'Harbor Bay', nickname: 'Otters', abbreviation: 'HBO' });
    expect(validateTeam(t)).toEqual({ ok: true, errors: [] });
    expect(JSON.parse(JSON.stringify(t))).toEqual(t);
    expect(t.roster).toEqual([]);
  });

  it('withDefaults fills what is missing and keeps what is there', () => {
    const t = withDefaults({ kind: 'team', city: 'Fargo', logo: { shape: 'shield' } });
    expect(t.city).toBe('Fargo');
    expect(t.logo.shape).toBe('shield');
    expect(t.logo.emblem.kind).toBe(fieldOf('logo.emblem.kind')!.default);
    expect(t.uniforms.away.jersey.body).toBe('light');
  });

  it('validate explains wrong values in plain words', () => {
    const bad = (path: string, v: unknown): string[] => validateTeam(setPath(newTeam(), path, v)).errors.map((e) => e.path);
    expect(bad('abbreviation', 'toolong')).toContain('abbreviation');
    expect(bad('abbreviation', 'ab')).toContain('abbreviation');
    expect(bad('id', 'Has Spaces')).toContain('id');
    expect(bad('uniforms.home.helmet.finish', 'chrome')).toContain('uniforms.home.helmet.finish');
    expect(bad('uniforms.home.jersey.body', 'purple')).toContain('uniforms.home.jersey.body');
    expect(bad('palette.primary', 'secondary')).toContain('palette.primary'); // palette colours are hex only
    expect(bad('uniforms.away.helmet.stripe.colors', [])).toContain('uniforms.away.helmet.stripe.colors');
    expect(bad('uniforms.away.helmet.stripe.colors', ['primary', 'nope'])).toContain('uniforms.away.helmet.stripe.colors');
    expect(bad('stadium.capacity', 1)).toContain('stadium.capacity');
    expect(bad('logo.emblem.rotation', 1.5)).toContain('logo.emblem.rotation');
    expect(bad('city', '   ')).toContain('city');
    expect(bad('jersey', {})).toContain('jersey');
    expect(bad('logo.emblem', 'star')).toContain('logo.emblem');
    const msg = validateTeam(setPath(newTeam(), 'stadium.capacity', 1)).errors[0]!.message;
    expect(msg).toMatch(/Capacity is 1 seats, but it must be between 5000 and 120000 seats/);
  });

  it('accepts hex codes and palette names for uniform colours', () => {
    const t = setPath(setPath(newTeam(), 'uniforms.home.jersey.body', '#123ABC'), 'uniforms.home.pants.color', 'accent');
    expect(validateTeam(t).ok).toBe(true);
  });

  it('rejects non-teams and newer formats', () => {
    expect(validateTeam(null).ok).toBe(false);
    expect(validateTeam({ kind: 'building' }).ok).toBe(false);
    expect(validateTeam({ kind: 'team', version: 99 }).errors[0]!.path).toBe('version');
  });

  it('migrate brings an unversioned draft to the current version', () => {
    const m = migrateTeam({ kind: 'team', city: 'Boise' }) as { version: number };
    expect(m.version).toBe(TEAM_SCHEMA.version);
    expect(validateTeam(m).ok).toBe(true);
    expect(migrateTeam({ kind: 'league' })).toEqual({ kind: 'league' });
  });

  it('clampTeam forces any import into a valid team', () => {
    const junk = { kind: 'team', city: 42, abbreviation: 'lower', founded: 5000, palette: { primary: 'red' }, uniforms: { home: { helmet: { finish: 'chrome', stripe: { colors: ['#FFFFFF', 'x', 'primary', 'dark', 'light'] } } } }, oops: true, roster: 'x' };
    const t = clampTeam(junk);
    expect(validateTeam(t)).toEqual({ ok: true, errors: [] });
    expect(t.founded).toBe(2100);
    expect(t.uniforms.home.helmet.finish).toBe('gloss');
    expect(t.uniforms.home.helmet.stripe.colors).toEqual(['#ffffff', 'primary', 'dark']);
    expect(t.roster).toEqual([]);
    expect('oops' in t).toBe(false);
  });

  it('teamDiff keeps only changes, and withDefaults restores the rest', () => {
    const t = setPath(newTeam(), 'logo.shape', 'hexagon');
    const d = teamDiff(t);
    expect(d).toEqual({ kind: 'team', version: TEAM_SCHEMA.version, logo: { shape: 'hexagon' } });
    expect(withDefaults(d)).toEqual(t);
  });
});

describe('colours resolve through the palette', () => {
  it('resolveColor reads hex and palette names', () => {
    expect(resolveColor('#ABCDEF')).toBe('#abcdef');
    expect(resolveColor('primary', { primary: '#112233' })).toBe('#112233');
    expect(resolveColor('nope', { primary: '#112233' })).toBeNull();
  });

  it('resolved uniforms, logos and stadiums have only hex colours and keep text as text', () => {
    let t = newTeam();
    t = setPath(t, 'logo.text.value', 'dark');           // letters that happen to spell a palette name stay letters
    t = setPath(t, 'stadium.endZones.text1', 'light');
    const u = resolveUniform(t, 'home');
    expect(u.jersey.body).toBe(t.palette.primary);
    expect(u.helmet.stripe.colors.every((c) => /^#[0-9a-f]{6}$/.test(c))).toBe(true);
    expect(u.helmet.finish).toBe('gloss');
    const logo = resolveLogo(t);
    expect(logo.text.value).toBe('dark');
    expect(logo.fill).toBe(t.palette.primary);
    const st = resolveStadium(t);
    expect(st.endZones.text1).toBe('light');
    expect(st.endZones.fill).toBe(t.palette.primary);
  });
});
