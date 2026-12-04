import { describe, expect, it } from 'vitest';
import { teamBand } from '../../src/client/kit';
import { walk } from '../../src/client/teams/svg';

// Every stylesheet in the client, as text. Vitest turns CSS imports into empty modules, so the files are read from
// disk with Node's fs (typed here: the project carries no Node types).
interface Fs {
  readFileSync(p: URL, enc: 'utf8'): string;
  readdirSync(p: URL, o: { withFileTypes: true }): { name: string; isDirectory(): boolean }[];
}
const fsName = 'node:fs';
const fs = (await import(/* @vite-ignore */ fsName)) as Fs;
const walkCss = (dir: URL): [string, string][] =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((d): [string, string][] =>
    d.isDirectory() ? walkCss(new URL(`${d.name}/`, dir)) : d.name.endsWith('.css') ? [[d.name, fs.readFileSync(new URL(d.name, dir), 'utf8')]] : [],
  );
const CSS = Object.fromEntries(walkCss(new URL('../../src/client/', import.meta.url)));
// The tokens live in ds/tokens.css, imported at the top of styles.css: read as one sheet.
const styles = `${CSS['tokens.css']!}\n${CSS['styles.css']!}`;
const tokens = (css: string): Set<string> => new Set([...css.matchAll(/(--[a-z0-9-]+)\s*:/g)].map((m) => m[1]!));

describe('design tokens', () => {
  it('defines every token family: colour, type, space, radius, elevation, motion, touch, safe areas', () => {
    const t = tokens(styles);
    for (const name of ['--c-bg', '--c-surface-1', '--c-ink', '--c-accent', '--c-good', '--c-bad', '--font-sans', '--fs-md', '--fs-display', '--sp-4', '--r-lg', '--e-2', '--dur', '--ease-out', '--tap', '--safe-b'])
      expect(t, name).toContain(name);
  });

  it('keeps the older token names as aliases, so every screen follows the tokens', () => {
    for (const name of ['--bg', '--fg', '--muted', '--accent', '--accent-ink', '--radius', '--font']) expect(styles).toMatch(new RegExp(`\\s${name}: var\\(--`));
  });

  it('every var() used in the client CSS is defined somewhere', () => {
    const all = Object.values(CSS).join('\n');
    const defined = tokens(all);
    const used = new Set([...all.matchAll(/var\((--[a-z0-9-]+)\s*[,)]/g)].map((m) => m[1]!));
    expect([...used].filter((u) => !defined.has(u))).toEqual([]);
  });

  it('touch targets: buttons are at least 44 px tall by default', () => {
    expect(styles).toMatch(/--tap: 44px/);
    expect(styles).toMatch(/\nbutton \{[^}]*min-height: var\(--tap\)/);
  });

  it('respects prefers-reduced-motion', () => {
    expect(styles).toMatch(/@media \(prefers-reduced-motion: reduce\)[\s\S]*animation-duration: 0\.01ms[\s\S]*transition-duration: 0\.01ms/);
  });

  it('loads nothing from other origins: imports and web fonts only from files beside it, no remote urls', () => {
    expect(Object.keys(CSS).length).toBeGreaterThan(5);
    for (const [f, css] of Object.entries(CSS)) {
      expect(css, f).not.toMatch(/url\(\s*['"]?(https?:)?\/\//i);
      for (const m of css.matchAll(/@import\s+['"]([^'"]+)['"]/g)) expect(m[1], f).toMatch(/^\.\.?\//);
      for (const m of css.matchAll(/url\(\s*['"]?([^'")]+)/g)) expect(m[1], f).toMatch(/^(\.\.?\/|#|data:)/);
    }
    // The one typeface: Inter, self-hosted beside the app (ds/fonts.css).
    expect(Object.keys(CSS).filter((f) => /@font-face/.test(CSS[f]!))).toEqual(['fonts.css']);
  });
});

describe('team band', () => {
  const team = { palette: { primary: '#0b3d91', secondary: '#f2a900', accent: '#c8102e', dark: '#14171c', light: '#f7f7f2' } };

  it('paints the team primary and secondary as SVG attributes, never style', () => {
    const nodes = walk(teamBand(team, 'hub'));
    expect(nodes.some((n) => n.attrs['stop-color'] === '#0b3d91')).toBe(true);
    expect(nodes.some((n) => n.attrs['fill'] === '#f2a900')).toBe(true);
    expect(nodes.every((n) => Object.keys(n.attrs).every((k) => !/^(style|on)/i.test(k)))).toBe(true);
  });

  it('falls back to neutral colours for a bad palette, and keeps gradient ids safe', () => {
    const nodes = walk(teamBand({ palette: { primary: 'red', secondary: '' } as never }, 'x y"<z>'));
    expect(nodes.find((n) => n.tag === 'linearGradient')?.attrs['id']).toBe('tb-xyz');
    expect(nodes.some((n) => n.attrs['stop-color'] === '#33415a')).toBe(true);
  });
});
