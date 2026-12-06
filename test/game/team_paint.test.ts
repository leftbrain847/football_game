import { describe, expect, it } from 'vitest';
import { generateLeague, clampTeam } from '../../src/teams';
import { FIELD_LOOK, lookTurf } from '../../src/game/field_look';
import { contrast, DEFAULT_TEAM_PAINT, fromOklch, liftToContrast, oklch, separation, teamPaint } from '../../src/game/team_paint';

const C = DEFAULT_TEAM_PAINT;
const darkTurfs = [...new Set(FIELD_LOOK.looks.filter((l) => l.paint === 'teams').map(lookTurf))];
const teams = [1, 2, 3, 7, 42, 2026].flatMap((seed) => generateLeague(seed).teams).map((t) => clampTeam(t).palette);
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
