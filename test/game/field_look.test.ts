import { describe, expect, it } from 'vitest';
import proField from '3d_engine/kits/football/presets/pro_field.json';
import proStadium from '3d_engine/kits/football/presets/pro_bowl.json';
import { buildStadium, planField, useKit, VENUE_LIGHT } from '3d_engine/index.js';
import { gridiron } from '3d_engine/kits/football/field.js';
import { schema } from '3d_engine/kits/football/schema.js';
import { DEFAULT_FIELD_LOOK, FIELD_LOOK, litTint, lookFor, lookForRep, lookMatchup, lookColors, lookFieldSpec, lookHasLogo, lookMarks, lookPaint, lookTints, lookTurf, parseFieldLook } from '../../src/game/field_look';
import { DEFAULT_TOY_LOOK, TOY_LOOK, toyColour } from '../../src/game/toy';
import { loadFieldLook, saveFieldLook, swatchTree } from '../../src/client/field_look';
import { walk } from '../../src/client/teams/svg';
import { contrast, DEFAULT_MATCHUP, matchupPaint } from '../../src/game/team_paint';
import { clampTeam, generateLeague } from '../../src/teams';

const mem = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) }; };
const base = proField as Record<string, any>;
const MARKS: { ball: { color: string; lace: string }; losColor: string; gainColor: string; shadow: { radiusM: number; opacity: number; color?: string | null }; ballShadow: { radiusM: number; perM: number; opacity: number; color?: string | null } } = { ball: { color: '#6b3a1e', lace: '#f2f2ee' }, losColor: '#3f7cff', gainColor: '#ffd21f', shadow: { radiusM: 0.55, opacity: 0.35 }, ballShadow: { radiusM: 0.32, perM: 0.03, opacity: 0.55 } };
const HEX = /^#[0-9a-f]{6}$/;
const luma = (h: string) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255); return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!; };
const TEAMS: [{ primary: string; secondary: string }, { primary: string; secondary: string }] = [{ primary: '#0b2545', secondary: '#f2a900' }, { primary: '#8c1d24', secondary: '#ffffff' }];
const look = (id: string) => FIELD_LOOK.looks.find((l) => l.id === id)!;

describe('field look', () => {
  it('offers the looks, Toy first and the default (J, 2026-12-11); a stored id reads back (Broadcast kept), anything else is Toy', () => {
    expect(FIELD_LOOK.looks.map((l) => l.id)).toEqual(['toy', 'toyFlip', 'broadcast', 'toyBlack', 'toyGray', 'blueRed', 'lightDark']);
    expect(DEFAULT_FIELD_LOOK.id).toBe('toy');
    expect(FIELD_LOOK.key).toBe('football-game.field-look.v1');
    for (const l of FIELD_LOOK.looks) expect(parseFieldLook(l.id)).toBe(l);
    for (const bad of ['', 'ToyBlack', null, 3, undefined]) expect(parseFieldLook(bad)).toBe(DEFAULT_FIELD_LOOK);
    const s = mem();
    expect(loadFieldLook(s as never).id).toBe('toy');
    saveFieldLook(s as never, look('toyGray'));
    expect(loadFieldLook(s as never).id).toBe('toyGray');
    // someone who picked Broadcast before Toy became the default keeps it
    saveFieldLook(s as never, look('broadcast'));
    expect(loadFieldLook(s as never).id).toBe('broadcast');
    const broken = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('full'); }, removeItem: () => {} };
    expect(loadFieldLook(broken as never)).toBe(DEFAULT_FIELD_LOOK);
    expect(() => saveFieldLook(broken as never, look('toyBlack'))).not.toThrow();
  });

  it('each swatch draws the look\'s own colors as attributes, no style', () => {
    for (const l of FIELD_LOOK.looks) {
      const nodes = walk(swatchTree(l));
      for (const n of nodes) for (const k of Object.keys(n.attrs)) expect(k).not.toMatch(/^(style|on)/i);
      const fills = new Set(nodes.map((n) => n.attrs['fill']).filter(Boolean));
      expect(fills).toEqual(new Set([l.swatch.field, l.swatch.line, l.swatch.offense, l.swatch.defense]));
    }
  });

  it('Broadcast changes nothing: the same field spec object, the same marks, the screen\'s tints, no paint', () => {
    const b = look('broadcast');
    expect(lookFor(b, TEAMS)).toBe(b);
    expect(lookFieldSpec(base, b)).toBe(base);
    expect(lookMarks(MARKS, b)).toBe(MARKS);
    expect(lookTints(['#ff8a5c', '#5cc8ff'], b)).toEqual(['#ff8a5c', '#5cc8ff']);
    expect(lookPaint(b, null)).toBeNull();
    expect(lookHasLogo(b)).toBe(true);
    expect(b.venue).toMatchObject({ light: 'venue', stands: true });
    expect(b.flat).toBe(false);
    expect(litTint('#ff8a5c', b, 1)).toBe('#ff8a5c');
  });

  it('every look resolves: every color is #rrggbb, its field spec validates and plans the same field as the pro preset', () => {
    useKit({ name: 'football', fields: { styles: { gridiron } }, schema });
    const plan = planField(base);
    for (const l of FIELD_LOOK.looks) {
      for (const c of lookColors(l)) expect(c, `${l.id} ${c}`).toMatch(HEX);
      const spec = lookFieldSpec(base, l);
      const p = planField(spec);
      expect({ goals: p.goals, turf: p.turf, play: p.play, unit: p.unit_m }, l.id).toEqual({ goals: plan.goals, turf: plan.turf, play: plan.play, unit: plan.unit_m });
      expect(base['turf'].color).toBe('#41603a'); // the preset itself is never touched
    }
  });

  it('the dark looks: flat dark turf, quiet lines, no end zone paint or logo, the studio with no stands', () => {
    for (const id of ['toy', 'toyBlack', 'toyGray', 'blueRed', 'lightDark']) {
      const l = look(id), spec = lookFieldSpec(base, l) as Record<string, any>;
      expect(l.flat).toBe(true);
      expect(l.venue).toMatchObject({ light: 'studio', stands: false });
      expect(luma(spec['turf'].color)).toBeLessThan(0.2);
      expect(luma(spec['lines'].color)).toBeGreaterThan(luma(spec['turf'].color));
      expect(luma(l.venue.background)).toBeLessThan(luma(spec['turf'].color) + 1e-9);
      expect(luma(spec['lines'].color)).toBeLessThan(0.35);
      expect(spec['turf']).toMatchObject({ pattern: 'none', wear: 0, kind: 'artificial' });
      expect(spec['end_zone']).toMatchObject({ fill: false, text_a: '', text_b: '' });
      expect(spec['team_area'].on).toBe(false);
      expect(lookHasLogo(l)).toBe(false);
      // other parts of each override keep the preset's (widths, hashes)
      expect(spec['lines'].width).toBe(base['lines'].width);
      expect(spec['hashes']).toBe(base['hashes']);
    }
    expect(look('toyBlack').field!.numbers!.on).toBe(false);
    expect(look('toyGray').field!.numbers).toEqual({ on: true, color: '#34373e' });
    expect(look('toyBlack').field!.turf!.color).toBe('#0d0f12');
    expect(look('toyBlack').venue.background).toBe('#07080a');
    expect(look('toyGray').field!.turf!.color).toBe('#2a2d33');
    expect(look('toyGray').venue.background).toBe('#1b1d21');
  });

  it('dark looks\' marks read on dark: a light ball, a light line of scrimmage, light pools for shadows, neutral tints, a gold lit color', () => {
    for (const id of ['toy', 'toyBlack', 'toyGray', 'blueRed', 'lightDark']) {
      const l = look(id), m = lookMarks(MARKS, l);
      const turf = l.field!.turf!.color!;
      expect(luma(m.ball.color) - luma(turf), id).toBeGreaterThan(0.6);
      expect(luma(m.losColor) - luma(turf)).toBeGreaterThan(0.6);
      // the line of scrimmage is neutral (not the offense's blue)
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(m.losColor.slice(i, i + 2), 16));
      expect(Math.max(r!, g!, b!) - Math.min(r!, g!, b!)).toBeLessThan(12);
      expect(m.shadow.color && luma(m.shadow.color)).toBeGreaterThan(0.5);
      expect(m.ballShadow.color && luma(m.ballShadow.color)).toBeGreaterThan(0.5);
      expect(m.shadow.radiusM).toBe(MARKS.shadow.radiusM);
      const tints = lookTints(['#ff8a5c'], l);
      expect(new Set(tints).size).toBe(1);
      expect(litTint(tints[0]!, l, 0)).toBe(tints[0]);
      expect(litTint(tints[0]!, l, 1)).toBe(l.marks!.lit);
      expect(litTint(tints[0]!, l, 9)).toBe(l.marks!.lit);
      const half = litTint(tints[0]!, l, 0.5);
      expect(half).not.toBe(tints[0]);
      expect(half).not.toBe(l.marks!.lit);
      expect(litTint(tints[0]!, l, Number.NaN)).toBe(tints[0]);
    }
  });

  it('paint: Black and Gray paint each team in its color, Blue v red stays a choice, Light on dark is light v soft red; a rep keeps its own toy choice', () => {
    expect(look('toyBlack').paint).toBe('teams');
    expect(look('toyGray').paint).toBe('teams');
    expect(look('blueRed').paint).toEqual(DEFAULT_TOY_LOOK.colours);
    const teams = [{ primary: '#0b2545', secondary: '#f2a900' }, { primary: '#8c1d24', secondary: '#ffffff' }] as [{ primary: string; secondary: string }, { primary: string; secondary: string }];
    const tp = lookPaint(look('toyBlack'), null, teams) as { team: [string, string] };
    expect(tp.team).toHaveLength(2);
    expect(lookPaint(look('toyBlack'), null)).toBeNull(); // no teams known: uniforms
    expect(lookPaint(look('blueRed'), null, teams)).toEqual(DEFAULT_TOY_LOOK.colours);
    expect(lookTurf(look('toyGray'))).toBe('#2a2d33');
    const ld = look('lightDark').paint as { offense: string; defense: string };
    expect(ld.offense).toBe('#ecebe6');
    expect(luma(ld.defense)).toBeGreaterThan(luma('#a8564d'));
    const army = TOY_LOOK.looks.find((t) => t.id === 'army')!;
    const rep = { offense: toyColour(army, 'offense'), defense: toyColour(army, 'defense') };
    for (const l of FIELD_LOOK.looks) expect(lookPaint(l, rep)).toBe(rep);
    const off = TOY_LOOK.looks.find((t) => t.id === 'off')!;
    expect(lookPaint(look('toyBlack'), { offense: toyColour(off, 'offense'), defense: toyColour(off, 'defense') })).toEqual({ offense: null, defense: null });
  });

  it('Toy paints each team in one of its kits on the board the matchup picks; Toy, light is the flipped board', () => {
    const toy = look('toy');
    const flip = look('toyFlip');
    expect(toy.paint).toBe('matchup');
    expect(lookPaint(toy, null)).toBeNull(); // no teams known: uniforms
    const m = matchupPaint(TEAMS[0], TEAMS[1]);
    expect(lookPaint(toy, null, TEAMS)).toEqual({ team: [m.home, m.away] });
    // the drawn board follows the matchup: dark (the look as it is) or light (the flipped look's field, venue and marks)
    const drawn = lookFor(toy, TEAMS);
    expect(drawn.field!.turf!.color).toBe(m.turf);
    // Toy, light: always both dark on the light board, its own light marks
    const f = matchupPaint(TEAMS[0], TEAMS[1], undefined, ['darkOnLight']);
    expect(lookPaint(flip, null, TEAMS)).toEqual({ team: [f.home, f.away] });
    expect(lookFor(flip, TEAMS)).toBe(flip);
    expect(lookTurf(flip)).toBe(DEFAULT_MATCHUP.boards.light);
    const fm = lookMarks(MARKS, flip);
    expect(luma(flip.field!.turf!.color!) - luma(fm.losColor)).toBeGreaterThan(0.6);
    expect(fm.shadow.color).toBeNull();
    expect(luma(flip.venue.background)).toBeGreaterThan(0.5);
    expect(new Set(lookTints(['#ff8a5c'], flip)).size).toBe(1);
    // a light board for an auto matchup takes the flipped look's field and marks, keeping its own id
    const forced = lookFor({ ...toy, modes: ['darkOnLight'] }, TEAMS);
    expect(forced.id).toBe('toy');
    expect(forced.field).toBe(flip.field);
    expect(forced.marks).toBe(flip.marks);
    expect(forced.venue).toBe(flip.venue);
  });

  it('Toy, light falls back to the auto pick (dark board) when two teams\' darks are too alike', () => {
    const flip = look('toyFlip');
    const league = generateLeague(2027).teams.map((t) => clampTeam(t).palette);
    let found: [typeof league[number], typeof league[number]] | null = null;
    for (const a of league) for (const b of league) if (!found && a !== b && !matchupPaint(a, b, undefined, ['darkOnLight']).ok) found = [a, b];
    // the Albany-style pairs: when none is in this league, build one (the same team on both sides, darks equal)
    const pair = found ?? [{ primary: '#808080', secondary: '#808080' }, { primary: '#808080', secondary: '#808080' }];
    const own = matchupPaint(pair[0], pair[1], undefined, ['darkOnLight']);
    expect(own.ok).toBe(false);
    const m = lookMatchup(flip, pair);
    expect(m.ok).toBe(true);
    expect(m.mode).not.toBe('darkOnLight');
    const drawn = lookFor(flip, pair);
    expect(drawn.id).toBe('toyFlip');
    expect(drawn.field).toBe(look('toy').field); // the dark board's field, venue and marks
    expect(drawn.marks).toBe(look('toy').marks);
    expect(lookPaint(flip, null, pair)).toEqual({ team: [m.home, m.away] });
  });

  it('Play rep\'s toy colors get a board both read on (3:1), else Broadcast; every TOY_LOOK preset', () => {
    const floor = DEFAULT_MATCHUP.boardMin;
    for (const start of ['toy', 'toyFlip', 'toyBlack', 'toyGray', 'lightDark'])
      for (const t of TOY_LOOK.looks) {
        const rep = { offense: toyColour(t, 'offense'), defense: toyColour(t, 'defense') };
        const drawn = lookFor(look(start), TEAMS);
        const out = lookForRep(drawn, rep);
        const at = `${t.id} on ${start}`;
        if (!rep.offense && !rep.defense) { expect(out, at).toBe(drawn); continue; } // Uniforms: the look as it is
        const turf = lookTurf(out);
        const cols = [rep.offense!, rep.defense!];
        const reads = cols.every((c) => contrast(c, turf) >= floor);
        if (out.venue.light === 'studio') expect(reads, `${at}: ${cols} on ${turf}`).toBe(true);
        else {
          // the stadium only when no board reads: neither dark nor light board meets the floor for both
          for (const b of [look('toy'), look('toyFlip')]) expect(cols.every((c) => contrast(c, lookTurf(b)) >= floor), at).toBe(false);
          expect(out.venue).toBe(look('broadcast').venue);
        }
        // a look whose own board reads is kept as it is
        if (cols.every((c) => contrast(c, lookTurf(drawn)) >= floor)) expect(out, at).toBe(drawn);
      }
    // Army men's tan and grey vanish on the light board: the dark board; Blue v red reads on both (kept); Black v white needs the stadium
    const pick = (id: string) => { const t = TOY_LOOK.looks.find((x) => x.id === id)!; return lookForRep(look('toyFlip'), { offense: toyColour(t, 'offense'), defense: toyColour(t, 'defense') }); };
    expect(lookTurf(pick('classic'))).toBe(DEFAULT_MATCHUP.boards.light);
    expect(lookTurf(pick('army'))).toBe(DEFAULT_MATCHUP.boards.dark);
    expect(pick('mono').venue.light).toBe('venue');
    // a stadium look the player chose is never swapped
    expect(lookForRep(look('broadcast'), { offense: '#2f6fde', defense: '#d8432f' })).toBe(look('broadcast'));
  });

  it('the studio venue: no stands but the same plan for the camera rig, and a flat background', () => {
    const field = planField(base);
    const full = buildStadium(proStadium as Record<string, unknown>, { field, device: 'phone' });
    const bare = buildStadium(proStadium as Record<string, unknown>, { field, device: 'phone', stands: false });
    expect(bare.plan).toEqual(full.plan);
    expect(bare.boards).toEqual([]);
    expect(() => { bare.cheer(1); bare.update(0.1); }).not.toThrow();
    expect(typeof VENUE_LIGHT.studio['background']).toBe('number');
  });

  it('is client only: nothing in the engine, league, franchise or teams can reach it', () => {
    const sources = {
      ...import.meta.glob<string>('../../src/{league,franchise,teams}/**/*.ts', { query: '?raw', import: 'default', eager: true }),
      ...import.meta.glob<string>('../../engine/src/**/*.ts', { query: '?raw', import: 'default', eager: true }),
    };
    expect(Object.keys(sources).length).toBeGreaterThan(50);
    for (const [f, text] of Object.entries(sources)) expect(text, f).not.toMatch(/field_look|team_paint|game\/highlight/);
  });
});
