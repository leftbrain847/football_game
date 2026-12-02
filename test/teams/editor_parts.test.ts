import { describe, expect, it } from 'vitest';
import { fieldOf, generateLeague, newTeam, setPath, TEAM_FIELDS, TEAM_OPTIONS, validateTeam, type TeamSpec } from '../../src/teams';
import { controlFor, setOf, viewFor, viewForTab, TABS } from '../../src/client/teams/controls';
import { BADGES, DRAW, drawField, drawHelmet, drawKit, drawLogo, EMBLEMS } from '../../src/client/teams/draw';
import { newHistory, record, redo, undo } from '../../src/client/teams/history';
import { applyPreset, PRESETS } from '../../src/client/teams/presets';
import { deleteTeam, exportTeam, importTeam, loadTeams, saveTeam, STORE, type KeyValue } from '../../src/client/teams/store';
import { walk, type SvgNode } from '../../src/client/teams/svg';

const drawings = (team: TeamSpec): SvgNode[] => [
  drawLogo(team), drawField(team),
  ...TEAM_OPTIONS.uniformSets.flatMap((s) => [drawHelmet(team, s), drawKit(team, s, 'front'), drawKit(team, s, 'back')]),
];
const COLOUR = /^(#[0-9a-f]{6}([0-9a-f]{2})?|none|url\(#[\w-]+\))$/;

describe('every setting is editable', () => {
  it('each schema field has a control and a preview', () => {
    for (const f of TEAM_FIELDS) {
      expect(controlFor(f), f.path).toBeTruthy();
      expect(viewFor(f.path), f.path).toBeTruthy();
    }
    expect(TABS.map((t) => t.id)).toContain('stadium');
    expect(controlFor(fieldOf('palette.primary')!)).toBe('hex');
    expect(controlFor(fieldOf('uniforms.home.jersey.body')!)).toBe('color');
    expect(controlFor(fieldOf('seed')!)).toBe('number');
    expect(controlFor(fieldOf('stadium.capacity')!)).toBe('slider');
    expect(controlFor(fieldOf('logo.emblem.size')!)).toBe('slider');
  });

  it('points the preview at what a field changes', () => {
    expect(viewFor('uniforms.away.helmet.stripe.style')).toBe('helmet');
    expect(viewFor('uniforms.away.visor')).toBe('helmet');
    expect(viewFor('uniforms.home.jersey.nameplate.color')).toBe('back');
    expect(viewFor('uniforms.home.pants.color')).toBe('front');
    expect(viewFor('stadium.endZones.text1')).toBe('field');
    expect(viewFor('logo.text.value')).toBe('logo');
    expect(setOf('uniforms.alternate.cleats')).toBe('alternate');
    expect(setOf('uniform_away')).toBe('away');
    expect(viewForTab('uniform_home')).toBe('front');
  });
});

describe('previews', () => {
  it('draw every badge, emblem, font, visor and facemask choice', () => {
    for (const s of TEAM_OPTIONS.logoShapes) if (s !== 'none') expect(BADGES[s], s).toBeTruthy();
    for (const e of TEAM_OPTIONS.emblems) if (e !== 'none') expect(EMBLEMS[e], e).toBeTruthy();
    for (const f of [...TEAM_OPTIONS.logoFonts, ...TEAM_OPTIONS.numberFonts]) expect(DRAW.fonts[f], f).toBeTruthy();
    for (const v of TEAM_OPTIONS.visors) if (v !== 'none') expect(DRAW.visors[v], v).toBeTruthy();
  });

  it('use only presentation attributes and plain colours (no style, no handlers)', () => {
    for (const t of generateLeague(3).teams.slice(0, 12)) for (const tree of drawings(t)) for (const n of walk(tree)) {
      for (const k of Object.keys(n.attrs)) expect(k, `${n.tag}.${k}`).not.toMatch(/^(style|on)/i);
      for (const k of ['fill', 'stroke', 'stop-color']) if (n.attrs[k] !== undefined) expect(String(n.attrs[k]), `${t.id} ${n.tag}.${k}`).toMatch(COLOUR);
    }
  });

  it('every choice of every option draws', () => {
    let t = newTeam();
    for (const f of TEAM_FIELDS) if (f.type === 'enum') for (const o of f.options!) { t = setPath(t, f.path, o); expect(() => drawings(t)).not.toThrow(); }
  });

  it('player text goes in as text, never as markup', () => {
    let t = setPath(newTeam(), 'nickname', '<img src=x onerror=alert(1)>');
    t = setPath(t, 'stadium.midfield.kind', 'nickname');
    t = setPath(t, 'logo.text.value', '<b>');
    const nodes = [...walk(drawField(t)), ...walk(drawLogo(t))];
    expect(nodes.some((n) => n.text === '<IMG SRC=X ONERROR=ALERT(1)>')).toBe(true);
    expect(nodes.some((n) => n.text === '<b>')).toBe(true);
    expect(nodes.every((n) => /^[a-zA-Z]+$/.test(n.tag))).toBe(true);
  });

  it('colours in the drawing follow the palette', () => {
    const t = setPath(newTeam(), 'palette.primary', '#123456');
    const kit = walk(drawKit(t, 'home'));
    expect(kit.some((n) => n.attrs['fill'] === '#123456')).toBe(true);
  });
});

describe('undo and redo', () => {
  it('walks back and forward, and a new change clears redo', () => {
    const h = newHistory(3);
    let s = { n: 0 };
    for (let i = 1; i <= 5; i++) { record(h, s); s = { n: i }; }
    expect(h.past).toHaveLength(3);
    s = undo(h, s)!; expect(s.n).toBe(4);
    s = undo(h, s)!; expect(s.n).toBe(3);
    s = redo(h, s)!; expect(s.n).toBe(4);
    record(h, s); s = { n: 9 };
    expect(redo(h, s)).toBeNull();
    expect(undo(newHistory(5), s)).toBeNull();
  });
});

describe('presets', () => {
  it('only touch real fields and keep the team valid', () => {
    for (const p of PRESETS) {
      for (const k of Object.keys(p.set)) expect(fieldOf(`uniforms.home.${k}`), `${p.id}: ${k}`).not.toBeNull();
      const t = applyPreset(newTeam(), p);
      expect(validateTeam(t).errors, p.id).toEqual([]);
    }
  });

  it('can dress one uniform alone', () => {
    const base = newTeam(), t = applyPreset(base, PRESETS.find((p) => p.id === 'blackout')!, 'away');
    expect(t.uniforms.away.jersey.body).toBe('dark');
    expect(t.uniforms.home).toEqual(base.uniforms.home);
  });
});

describe('saving and files', () => {
  const memory = (): KeyValue & { data: Map<string, string> } => {
    const data = new Map<string, string>();
    return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
  };

  it('saves, replaces by id, lists newest first and deletes', () => {
    const m = memory(), L = generateLeague(1).teams;
    saveTeam(m, L[0]!); saveTeam(m, L[1]!);
    expect(loadTeams(m).map((t) => t.id)).toEqual([L[1]!.id, L[0]!.id]);
    saveTeam(m, setPath(L[0]!, 'city', 'Fargo'));
    expect(loadTeams(m)).toHaveLength(2);
    expect(loadTeams(m)[0]!.city).toBe('Fargo');
    deleteTeam(m, L[1]!.id);
    expect(loadTeams(m).map((t) => t.id)).toEqual([L[0]!.id]);
  });

  it('survives a broken or hostile saved list', () => {
    const m = memory();
    m.data.set(STORE.key, 'not json'); expect(loadTeams(m)).toEqual([]);
    m.data.set(STORE.key, JSON.stringify([{ kind: 'team', city: 7 }, { kind: 'other' }, null]));
    const got = loadTeams(m);
    expect(got).toHaveLength(1);
    expect(validateTeam(got[0]).ok).toBe(true);
    expect(loadTeams(null)).toEqual([]);
  });

  it('exports and imports a team unchanged', () => {
    const t = generateLeague(4).teams[5]!;
    const r = importTeam(exportTeam(t));
    expect(r.ok && r.team).toEqual(t);
    expect(r.ok && r.notes).toEqual([]);
  });

  it('fixes what it can on import and explains what it cannot', () => {
    const r = importTeam(JSON.stringify({ kind: 'team', city: 'Boise', nickname: 'Yetis', uniforms: { home: { helmet: { finish: 'chrome' } } } }));
    expect(r.ok).toBe(true);
    if (r.ok) { expect(r.team.uniforms.home.helmet.finish).toBe('gloss'); expect(r.notes.join(' ')).toMatch(/Finish/); }
    expect(importTeam('{nope').ok).toBe(false);
    expect(importTeam('[]').ok).toBe(false);
    expect(importTeam(JSON.stringify({ kind: 'building' })).ok).toBe(false);
    expect(importTeam('x'.repeat(STORE.maxImportBytes + 1)).ok).toBe(false);
  });
});
