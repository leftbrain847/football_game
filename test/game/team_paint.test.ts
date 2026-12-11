import { describe, expect, it } from 'vitest';
import { generateLeague, clampTeam } from '../../src/teams';
import { FIELD_LOOK, lookMatchup, lookTurf } from '../../src/game/field_look';
import { contrast, DEFAULT_MATCHUP, DEFAULT_TEAM_PAINT, DEFAULT_TEAM_PALETTE, fromOklch, liftToContrast, luminance, matchupOfKits, matchupPaint, oklch, separation, shadeInto, teamKits, teamPaint, type TeamKits } from '../../src/game/team_paint';

const C = DEFAULT_TEAM_PAINT;
const darkTurfs = [...new Set(FIELD_LOOK.looks.filter((l) => l.paint === 'teams').map(lookTurf))];
const teams = [1, 2, 3, 7, 42, 2026].flatMap((seed) => generateLeague(seed).teams).map((t) => clampTeam(t).palette);
const FLIP = FIELD_LOOK.looks.find((l) => l.id === 'toyFlip')!;
const hueGap = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

describe('team paint (J, 2026-12-06: each team its own primary, bright beyond a threshold against the field)', () => {
  it('runs on both team-paint turfs and a real spread of league teams', () => {
    expect(darkTurfs).toEqual(['#0d0f12', '#2a2d33']);
    expect(teams.length).toBeGreaterThan(100);
  });

  it('WCAG contrast and OKLCH round trip', () => {
    expect(contrast('#ffffff', '#000000')).toBeCloseTo(21, 5);
    expect(contrast('#777777', '#777777')).toBe(1);
    for (const h of ['#0b2545', '#c8102e', '#f2a900', '#4f8fe8', '#14171c']) {
      const [L, Ch, hue] = oklch(h);
      expect(fromOklch(L, Ch, hue)).toBe(h);
    }
  });

  it('every league team\'s primary reaches the contrast threshold on every dark turf, its hue kept', () => {
    for (const turf of darkTurfs)
      for (const p of teams) {
        const out = liftToContrast(p.primary, turf);
        expect(contrast(out, turf), `${p.primary} on ${turf}`).toBeGreaterThanOrEqual(C.minContrast);
        const [, c0, h0] = oklch(p.primary);
        const [, c1, h1] = oklch(out);
        // hue is held wherever the color has one to hold (8-bit rounding moves near-grays a little)
        if (c0 > 0.04 && c1 > 0.02) expect(hueGap(h0, h1), `${p.primary} -> ${out}`).toBeLessThan(0.08);
        // a color already bright enough is left as it is
        if (contrast(p.primary, turf) >= C.minContrast) expect(out).toBe(p.primary.toLowerCase());
      }
  });

  it('lifts only as far as needed: one step darker would fall under the threshold', () => {
    for (const turf of darkTurfs)
      for (const c of ['#0b2545', '#14305e', '#3a0d12', '#123b1f']) {
        const out = liftToContrast(c, turf);
        const [L, Ch, h] = oklch(out);
        expect(oklch(out)[0]).toBeGreaterThan(oklch(c)[0]);
        expect(contrast(fromOklch(L - 0.02, Ch, h), turf)).toBeLessThan(C.minContrast);
      }
  });

  it('every pairing of league teams gives two sides at least the separation apart, both above the threshold', () => {
    const counts = { primary: 0, secondary: 0, fallback: 0 };
    for (const turf of darkTurfs)
      for (const home of teams.slice(0, 64))
        for (const away of teams.slice(0, 64)) {
          const p = teamPaint(home, away, turf);
          counts[p.awayFrom]++;
          expect(separation(p.home, p.away), `${home.primary} v ${away.primary}`).toBeGreaterThanOrEqual(C.minSeparation);
          expect(contrast(p.home, turf)).toBeGreaterThanOrEqual(C.minContrast);
          expect(contrast(p.away, turf)).toBeGreaterThanOrEqual(C.minContrast);
        }
    // the same team against itself always needs the secondary or a fallback
    expect(counts.secondary + counts.fallback).toBeGreaterThan(0);
    expect(counts.primary).toBeGreaterThan(counts.secondary + counts.fallback);
  });

  it('close colors: the away side takes its secondary, then a fallback', () => {
    const turf = '#0d0f12';
    const navy = { primary: '#0b2545', secondary: '#f2a900' };
    const navy2 = { primary: '#0e2a50', secondary: '#c8102e' };
    const p = teamPaint(navy, navy2, turf);
    expect(p.awayFrom).toBe('secondary');
    expect(p.away).toBe(liftToContrast('#c8102e', turf));
    const twin = teamPaint(navy, { primary: '#0b2545', secondary: '#0c2646' }, turf);
    expect(twin.awayFrom).toBe('fallback');
    expect(separation(twin.home, twin.away)).toBeGreaterThanOrEqual(C.minSeparation);
  });
});

describe('light and dark kits (J, 2026-12-11: "Every team has light and dark colors. They should have two of each")', () => {
  const P = DEFAULT_TEAM_PALETTE;
  const kits = teams.map((t) => teamKits(t));

  it('every league team gets two lights and two darks, all #rrggbb, lights light and darks dark by the config\'s thresholds', () => {
    teams.forEach((t, i) => {
      const k = kits[i]!;
      for (const c of [...k.lights, ...k.darks]) expect(c, t.primary).toMatch(/^#[0-9a-f]{6}$/);
      for (const c of k.lights) expect(luminance(c), `${t.primary} light ${c}`).toBeGreaterThanOrEqual(P.lightMin);
      for (const c of k.darks) {
        expect(luminance(c), `${t.primary} dark ${c}`).toBeGreaterThanOrEqual(P.darkBand[0]);
        expect(luminance(c), `${t.primary} dark ${c}`).toBeLessThanOrEqual(P.darkBand[1]);
      }
      // every light is plainly brighter than every dark (the thresholds alone give ~2:1)
      for (const l of k.lights) for (const d of k.darks) expect(contrast(l, d)).toBeGreaterThanOrEqual((P.lightMin + 0.05) / (P.darkBand[1] + 0.05) - 1e-9);
      expect(k.lights[0]).not.toBe(k.lights[1]);
      expect(k.darks[0]).not.toBe(k.darks[1]);
    });
  });

  it('is derived from the palette by one rule: stable, the main kit from the primary (hue held), a color already in range kept', () => {
    teams.forEach((t, i) => {
      expect(teamKits(t)).toEqual(kits[i]);
      expect(teamKits({ ...t })).toEqual(kits[i]);
      const [, c0, h0] = oklch(t.primary);
      for (const c of [kits[i]!.lights[0], kits[i]!.darks[0]]) {
        const [, c1, h1] = oklch(c);
        if (c0 > 0.04 && c1 > 0.02) expect(hueGap(h0, h1), `${t.primary} -> ${c}`).toBeLessThan(0.08);
      }
    });
    expect(shadeInto('#ffffff', P.lightMin, 1)).toBe('#ffffff');
    expect(teamKits({ primary: '#ffffff', secondary: '#000000' }).lights[0]).toBe('#ffffff');
  });
});

describe('kits from odd palettes: grey, black, white, primary = secondary, bad hex', () => {
  const P = DEFAULT_TEAM_PALETTE;
  const valid = (k: TeamKits, at: string) => {
    for (const c of [...k.lights, ...k.darks]) expect(c, at).toMatch(/^#[0-9a-f]{6}$/);
    for (const c of k.lights) expect(luminance(c), `${at} light ${c}`).toBeGreaterThanOrEqual(P.lightMin);
    for (const c of k.darks) {
      expect(luminance(c), `${at} dark ${c}`).toBeGreaterThanOrEqual(P.darkBand[0]);
      expect(luminance(c), `${at} dark ${c}`).toBeLessThanOrEqual(P.darkBand[1]);
    }
    expect(k.lights[0], at).not.toBe(k.lights[1]);
    expect(k.darks[0], at).not.toBe(k.darks[1]);
  };
  const odd: Record<string, Parameters<typeof teamKits>[0]> = {
    grey: { primary: '#808080', secondary: '#9a9a9a' },
    black: { primary: '#000000', secondary: '#000000' },
    white: { primary: '#ffffff', secondary: '#ffffff' },
    blackWhite: { primary: '#000000', secondary: '#ffffff' },
    sameColor: { primary: '#c8102e', secondary: '#c8102e', accent: '#c8102e', light: '#c8102e', dark: '#c8102e' },
    badHex: { primary: 'navy', secondary: '#12', accent: '#zzzzzz', light: '', dark: '#0b2545' },
    allBad: { primary: 'red', secondary: 'blue' },
  };

  it('each still gets two lights and two darks in range, distinct (the fallbacks fill in), stable', () => {
    for (const [name, pal] of Object.entries(odd)) {
      const k = teamKits(pal);
      valid(k, name);
      expect(teamKits(pal)).toEqual(k);
    }
    // a bad hex is skipped, not read: the one good color (dark #0b2545) is the main kit
    const [, , h0] = oklch('#0b2545');
    expect(hueGap(oklch(teamKits(odd['badHex']!).darks[0])[2], h0)).toBeLessThan(0.08);
  });

  it('every pairing of the odd palettes (and with league teams) meets the matchup floors', () => {
    const all = [...Object.values(odd), ...teams.slice(0, 12)];
    for (const a of all) for (const b of all) expect(matchupPaint(a, b).ok, `${a.primary} v ${b.primary}`).toBe(true);
  });
});

describe('matchup paint (both light on the dark board, light v dark, or flipped: both dark on the light board)', () => {
  const M = DEFAULT_MATCHUP;
  const kits = teams.map((t) => teamKits(t));

  it('the boards are dark and light, and each kit reaches the board floor on the board it is allowed on', () => {
    expect(luminance(M.boards.dark)).toBeLessThan(0.01);
    expect(luminance(M.boards.light)).toBeGreaterThan(0.6);
    for (const k of kits) {
      for (const l of k.lights) expect(contrast(l, M.boards.dark)).toBeGreaterThanOrEqual(M.boardMin);
      for (const d of k.darks) {
        expect(contrast(d, M.boards.dark)).toBeGreaterThanOrEqual(M.boardMin);
        expect(contrast(d, M.boards.light)).toBeGreaterThanOrEqual(M.boardMin);
      }
    }
  });

  it('every pairing of league teams (home and away) meets both floors: each side v the board, and the two sides apart', () => {
    const modes: Record<string, number> = {};
    let n = 0;
    for (let i = 0; i < teams.length; i++)
      for (let j = 0; j < teams.length; j++) {
        if (i === j) continue;
        const m = matchupOfKits(kits[i]!, kits[j]!);
        n++;
        modes[m.mode] = (modes[m.mode] ?? 0) + 1;
        const at = `${teams[i]!.primary} v ${teams[j]!.primary}`;
        expect(m.ok, at).toBe(true);
        expect(contrast(m.home, m.turf), at).toBeGreaterThanOrEqual(M.boardMin);
        expect(contrast(m.away, m.turf), at).toBeGreaterThanOrEqual(M.boardMin);
        expect(separation(m.home, m.away), at).toBeGreaterThanOrEqual(M.apart);
        expect(m.turf).toBe(M.boards[m.board]);
        // each side wears one of its own kit colors, the kit the mode says
        const own = (k: TeamKits, kit: 'light' | 'dark') => (kit === 'light' ? k.lights : k.darks);
        expect(own(kits[i]!, m.kits.home), at).toContain(m.home);
        expect(own(kits[j]!, m.kits.away), at).toContain(m.away);
        if (m.mode === 'lightOnDark') expect(m.kits).toEqual({ home: 'light', away: 'light' });
        if (m.mode === 'darkOnLight') expect(m.kits).toEqual({ home: 'dark', away: 'dark' });
        if (m.mode === 'lightVsDark') expect(m.kits.home).not.toBe(m.kits.away);
      }
    expect(n).toBeGreaterThan(30000);
    // light on dark is the usual (J's lead), light v dark where two teams' lights are too alike
    expect(modes['lightOnDark']! / n).toBeGreaterThan(0.9);
    expect(modes['lightVsDark']).toBeGreaterThan(0);
  });

  it('light v dark alone meets both floors for every pairing (the fallback that always reads); Toy, light falls back to it or better', () => {
    let flipped = 0, n = 0;
    for (let i = 0; i < teams.length; i++)
      for (let j = 0; j < teams.length; j++) {
        if (i === j) continue;
        const m = matchupOfKits(kits[i]!, kits[j]!, M, ['lightVsDark']);
        expect(m.ok, `${teams[i]!.primary} v ${teams[j]!.primary}`).toBe(true);
        // Toy, light (lookMatchup: its own modes, else all of them), on kits made once
        const own = matchupOfKits(kits[i]!, kits[j]!, M, FLIP.modes);
        const f = own.ok ? own : matchupOfKits(kits[i]!, kits[j]!);
        expect(f.ok).toBe(true);
        if (i % 17 === 0 && j % 13 === 0) expect(lookMatchup(FLIP, [teams[i]!, teams[j]!])).toEqual(f);
        n++;
        if (f.mode === 'darkOnLight') flipped++;
      }
    // Toy, light is flipped for nearly every pairing (two teams whose darks are too alike fall back)
    expect(flipped / n).toBeGreaterThan(0.98);
  });

  it('is pure and stable, and matchupPaint is matchupOfKits on the teams\' kits', () => {
    const a = teams[0]!, b = teams[5]!;
    expect(matchupPaint(a, b)).toEqual(matchupPaint(a, b));
    expect(matchupPaint(a, b)).toEqual(matchupOfKits(teamKits(a), teamKits(b)));
    // the same team on both sides still reads apart (one side in its second color, or light v dark)
    const same = matchupPaint(a, a);
    expect(same.ok).toBe(true);
    expect(same.home).not.toBe(same.away);
  });
});
