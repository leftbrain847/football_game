import { describe, expect, it } from 'vitest';
import { deltaTone, fmtDelta, fmtInt, fmtNum, fmtPct, nextSort, sortOrder, sparkPoints, sparkline } from '../../src/client/ds/data';
import { INTER_OFL } from '../../src/client/fonts/inter_licence';
import { FRANCHISE_ROUTES, HOME_ROUTES, routesOf, routeTarget, type ShellState } from '../../src/client/shell/routes';
import { NAV_ICONS } from '../../src/client/shell/icons';
import { walk } from '../../src/client/teams/svg';

// Files read with Node's fs, typed here (the project carries no Node types).
interface Fs { readFileSync(p: URL, enc: 'utf8'): string; existsSync(p: URL): boolean }
const fsName = 'node:fs';
const fs = (await import(/* @vite-ignore */ fsName)) as Fs;
const ROOT = new URL('../../', import.meta.url);
const read = (p: string): string => fs.readFileSync(new URL(p, ROOT), 'utf8');

describe('design system: numbers', () => {
  it('formats counts, decimals, changes and shares the same way everywhere', () => {
    expect(fmtInt(36721)).toBe('36,721');
    expect(fmtNum(-0.04, 1)).toBe('0.0');
    expect(fmtNum(-1.25, 1)).toBe('−1.3');
    expect(fmtNum(Number.NaN)).toBe('–');
    expect(fmtDelta(0.12, 2)).toBe('+0.12');
    expect(fmtDelta(-3, 0)).toBe('−3');
    expect(fmtDelta(0.001, 1)).toBe('±0.0');
    expect(fmtPct(0.237)).toBe('23.7%');
    expect(deltaTone(2)).toBe('good');
    expect(deltaTone(2, 'down')).toBe('bad');
    expect(deltaTone(0)).toBe('flat');
  });
});

describe('design system: sparkline', () => {
  it('spaces points evenly, scales y to the range (up is up), and sits a flat series mid-height', () => {
    const p = sparkPoints([0, 5, 10], { width: 100, height: 20, pad: 0 });
    expect(p).toEqual([[0, 20], [50, 10], [100, 0]]);
    expect(sparkPoints([3, 3], { width: 10, height: 20, pad: 0 }).map(([, y]) => y)).toEqual([10, 10]);
    expect(sparkPoints([])).toEqual([]);
  });

  it('draws with classes only (no style attributes) and labels itself when asked', () => {
    const s = sparkline([1, 3, 2], { area: true, label: 'Run share' });
    const nodes = walk(s);
    expect(nodes.some((n) => n.attrs['class'] === 'ds-spark-line')).toBe(true);
    expect(nodes.some((n) => n.attrs['class'] === 'ds-spark-area')).toBe(true);
    expect(nodes.every((n) => !('style' in n.attrs))).toBe(true);
    expect(s.attrs['aria-label']).toBe('Run share');
  });
});

describe('design system: table sorting', () => {
  const rows = [['B', 3], ['a', null], ['C', 10], ['d', 3]] as const;
  it('sorts numbers numerically and text by name, empties last both ways, ties in their order', () => {
    expect(sortOrder(rows, { col: 1, dir: 'desc' })).toEqual([2, 0, 3, 1]);
    expect(sortOrder(rows, { col: 1, dir: 'asc' })).toEqual([0, 3, 2, 1]);
    expect(sortOrder(rows, { col: 0, dir: 'asc' })).toEqual([1, 0, 2, 3]);
    expect(sortOrder(rows, null)).toEqual([0, 1, 2, 3]);
  });
  it('a new column starts high-first for numbers, A-first for text; the same column flips', () => {
    expect(nextSort(null, 1, true)).toEqual({ col: 1, dir: 'desc' });
    expect(nextSort(null, 0, false)).toEqual({ col: 0, dir: 'asc' });
    expect(nextSort({ col: 1, dir: 'desc' }, 1, true)).toEqual({ col: 1, dir: 'asc' });
  });
});

describe('the shell', () => {
  const calls: string[] = [];
  const f = (n: string) => () => { calls.push(n); };
  const home = { play: f('play'), league: f('franchises'), design: f('library'), film: f('reels') };
  const franchise = { label: 'HAR', team: f('team'), roster: f('roster'), league: f('league'), film: f('film'), design: f('design') };
  it('without a franchise: Play, League (your franchises), Design and Film, each its own place', () => {
    const s: ShellState = { home, franchise: null };
    expect(routesOf(s).map((r) => r.label)).toEqual(['Play', 'League', 'Design', 'Film']);
    for (const r of routesOf(s)) routeTarget(s, r.id)!();
    expect(calls.splice(0)).toEqual(['play', 'franchises', 'library', 'reels']);
  });
  it("with one open: Team, Roster, League, Film and Design, all that franchise's", () => {
    const s: ShellState = { home, franchise };
    expect(routesOf(s).map((r) => r.label)).toEqual(['Team', 'Roster', 'League', 'Film', 'Design']);
    for (const r of routesOf(s)) routeTarget(s, r.id)!();
    expect(calls.splice(0)).toEqual(['team', 'roster', 'league', 'film', 'design']);
  });
  it('a place the bar on show doesn\'t have leads nowhere (Team and Roster wait for a franchise; Play for leaving it)', () => {
    expect(routeTarget({ home, franchise: null }, 'team')).toBeNull();
    expect(routeTarget({ home, franchise: null }, 'roster')).toBeNull();
    expect(routeTarget({ home, franchise }, 'play')).toBeNull();
    expect(routeTarget({ home: null, franchise: null }, 'play')).toBeNull();
  });
  it('every tab has an icon drawn with currentColor and no style attribute', () => {
    for (const r of [...HOME_ROUTES, ...FRANCHISE_ROUTES]) {
      const nodes = walk(NAV_ICONS[r.id]);
      expect(nodes[0]!.attrs['stroke']).toBe('currentColor');
      expect(nodes.every((n) => !('style' in n.attrs))).toBe(true);
    }
  });
});

describe('contrast (WCAG 2.x)', () => {
  const tokens = read('src/client/ds/tokens.css');
  const hex = (name: string): string => {
    const m = tokens.match(new RegExp(`^\\s*--${name}:\\s*(#[0-9a-fA-F]{6})\\s*;`, 'm'));
    if (!m) throw new Error(`no hex token --${name}`);
    return m[1]!;
  };
  const lum = (h: string): number => {
    const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
    return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
  };
  const ratio = (a: string, b: string): number => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x! + 0.05) / (y! + 0.05); };
  it('every text ink and status colour reads at 4.5:1 or better on the page and every card surface', () => {
    const grounds = ['c-bg', 'c-surface-1', 'c-surface-2', 'c-surface-3'];
    const low: string[] = [];
    for (const ink of ['c-ink', 'c-ink-2', 'c-ink-3', 'c-accent', 'c-good', 'c-bad', 'c-warn', 'c-info']) {
      for (const g of grounds) { const r = ratio(hex(ink), hex(g)); if (r < 4.5) low.push(`${ink} on ${g}: ${r.toFixed(2)}`); }
    }
    expect(low).toEqual([]);
    expect(ratio(hex('c-accent-ink'), hex('c-accent'))).toBeGreaterThanOrEqual(4.5);
    expect(ratio(hex('c-select-ink'), hex('c-select'))).toBeGreaterThanOrEqual(4.5);
  });
  it('the focus ring stands out from every surface (3:1, non-text)', () => {
    for (const g of ['c-bg', 'c-surface-1', 'c-surface-2', 'c-surface-3', 'c-surface-4']) expect(ratio(hex('c-focus'), hex(g))).toBeGreaterThanOrEqual(3);
  });
});

describe('reduced motion', () => {
  it('turns every animation and transition off for those who ask', () => {
    const css = read('src/client/styles.css');
    const block = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
    expect(block).toMatch(/animation-duration:\s*0\.01ms !important/);
    expect(block).toMatch(/transition-duration:\s*0\.01ms !important/);
  });
});

describe('the typeface', () => {
  it('ships its font files and licence beside the app (no other origin)', () => {
    const css = read('src/client/ds/fonts.css');
    const urls = [...css.matchAll(/url\('([^']+)'\)/g)].map((m) => m[1]!);
    expect(urls.length).toBeGreaterThan(0);
    for (const u of urls) {
      expect(u.startsWith('../fonts/')).toBe(true);
      expect(fs.existsSync(new URL(u, new URL('src/client/ds/', ROOT)))).toBe(true);
    }
    expect(read('src/client/fonts/Inter-OFL.txt')).toMatch(/SIL Open Font License/);
  });
  it("the Licences screen shows Inter's licence exactly as its file has it", () => {
    expect(INTER_OFL).toBe(read('src/client/fonts/Inter-OFL.txt').replace(/\r\n?/g, '\n').trim());
  });
  it('every old token name the screens use still resolves', () => {
    const tokens = read('src/client/ds/tokens.css');
    const used = new Set<string>();
    for (const f of ['src/client/styles.css', 'src/client/title.css', 'src/client/franchise/franchise.css', 'src/client/league/league.css', 'src/client/game/game.css', 'src/client/explore/explore.css', 'src/client/depth/depth.css', 'src/client/teams/editor.css', 'src/client/designer/designer.css']) {
      for (const m of read(f).matchAll(/var\((--(?:c|sp|fs|fw|r|e|dur|ease|font|tap|safe|tracking|viz)[\w-]*)/g)) used.add(m[1]!);
    }
    const defined = new Set([...tokens.matchAll(/^\s*(--[\w-]+):/gm)].map((m) => m[1]!));
    const missing = [...used].filter((t) => !defined.has(t));
    expect(missing).toEqual([]);
  });
});
