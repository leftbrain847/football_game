/** The title screen's corner office (src/client/office.ts): the numbers that place it, and that it is the same every time. */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { OFFICE, litHash, wallY } from '../../src/client/office';

describe('the corner office', () => {
  it('two walls of glass run from the screen\'s edges in to the corner, the corner further away', () => {
    const o = OFFICE;
    expect(wallY(0, 'top')).toBe(o.edge.top);
    expect(wallY(o.w, 'top')).toBe(o.edge.top);
    expect(wallY(o.corner.x, 'top')).toBe(o.corner.top);
    expect(wallY(o.corner.x, 'sill')).toBe(o.corner.sill);
    // further away: the glass is shorter at the corner than at the edges, on both walls alike
    expect(o.corner.sill - o.corner.top).toBeLessThan(o.edge.sill - o.edge.top);
    expect(wallY(60, 'sill')).toBeCloseTo(wallY(o.w - 60, 'sill'), 9);
  });

  it('the city stands inside the glass: every building tops out below the frame\'s head and above the sill', () => {
    for (const [x, w, top] of [...OFFICE.far, ...OFFICE.near]) {
      const mid = Math.max(0, Math.min(OFFICE.w, x! + w! / 2));
      expect(top!).toBeGreaterThan(wallY(mid, 'top'));
      expect(top!).toBeLessThan(wallY(mid, 'sill'));
    }
    for (const [x, base, h] of OFFICE.spires) expect(base! - h!).toBeGreaterThan(wallY(x!, 'top'));
  });

  it('the glass is the open top of a phone screen: the sill is above where the menu starts', () => {
    // On a 390 × 664 screen the picture is 838 tall; the Play button starts near 40% of the screen.
    expect((OFFICE.edge.sill / OFFICE.h) * 838).toBeLessThan(0.48 * 664);
  });

  it('the stadium sits in the left window, lit towers and all, and the plays lie on the desk in the right foreground', () => {
    const S = OFFICE.stadium;
    expect(S.x + S.rx).toBeLessThan(OFFICE.corner.x - OFFICE.column.half);
    for (const [dx, h] of S.towers) expect(S.y - h! - 6).toBeGreaterThan(wallY(S.x + dx!, 'top'));
    const xs = OFFICE.desk.top.map((p) => p[0]!), ys = OFFICE.desk.top.map((p) => p[1]!);
    expect(Math.min(...xs)).toBeGreaterThan(OFFICE.corner.x);
    expect(OFFICE.sheets.at.length).toBeGreaterThanOrEqual(3);
    for (const [x, y] of OFFICE.sheets.at) {
      expect(x!).toBeGreaterThan(Math.min(...xs) + OFFICE.sheets.w / 2);
      expect(y!).toBeGreaterThan(Math.min(...ys));
      expect(y!).toBeLessThan(Math.max(...ys));
    }
  });

  it('which windows are lit never changes, and about the set share are', () => {
    expect(litHash(3, 9)).toBe(litHash(3, 9));
    let lit = 0;
    for (let a = 0; a < 60; a++) for (let b = 0; b < 60; b++) { const v = litHash(a, b); expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThan(1); if (v < OFFICE.windows.lit) lit++; }
    expect(lit / 3600).toBeGreaterThan(OFFICE.windows.lit - 0.06);
    expect(lit / 3600).toBeLessThan(OFFICE.windows.lit + 0.06);
  });

  it('is drawn with classes only and loads nothing from elsewhere (the host\'s CSP)', () => {
    const ts = readFileSync('src/client/office.ts', 'utf8'), css = readFileSync('src/client/office.css', 'utf8');
    expect(ts).not.toMatch(/setAttribute\('style'|\.style\.|innerHTML/);
    expect(css).not.toMatch(/url\(\s*['"]?(https?:|\/\/|data:)/);
  });
});
