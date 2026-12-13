/**
 * The Film Room screen (#241 item 4): the state becomes `findSnaps`' query (a one-ended range capped at a decade,
 * a backwards one caught), the listing over real games honours every filter and sort the screen offers, and the
 * page itself (on a small stand-in DOM) offers Rebuild for the seasons that can't answer and hands it those seasons.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { coachingOf, gameSeed, gradeIndex, mergeWarehouses, newSeason, newWorld, nextWeekGames, playGame, staffsOf, type Warehouse } from '../../src/league';
import { findSnaps, type FilmHit } from '../../src/league/filmroom';
import { memorySource, type InsightSource } from '../../src/league/insight';
import { RESULT_BITS, resultsOf, type SeasonIndex } from '../../src/league/warehouse';
import { addressWords, backwards, filmQueryOf, filmRoom, rebuildWords, seasonsOf, type FilmState } from '../../src/client/insight/filmroom';
import type { Nav } from '../../src/client/insight/shell';
import { SMALL, smallFranchise } from '../league/fixtures';

const base: FilmState = { from: null, to: null, team: null, side: 'either', down: null, dist: null, family: null, result: null, area: null, pkg: null, sort: 'grade' };

/** One week of a small league's games, logged as `season` (the same games: enough for ordering and filters). */
const week = ((): { year: number; log: (season: number) => Warehouse } => {
  const w = newWorld(smallFranchise(2031), { adaptive: true }), s = newSeason(w.franchise, SMALL);
  const log = (season: number): Warehouse => mergeWarehouses(nextWeekGames(s).map((g) => playGame(w.franchise, g.home, g.away, gameSeed(w.franchise, s.year, g.id), { config: SMALL.game, staffs: staffsOf(coachingOf(w), g.home, g.away, s.tape), ep: coachingOf(w)!.ep, log: { season, week: 0 } }).log!));
  return { year: s.year, log };
})();
const Y = week.year;

/** Two seasons, graded as a digest grades them, but for `ungraded`. */
async function league(ungraded: number | null = null): Promise<{ src: InsightSource; idx: Map<number, SeasonIndex> }> {
  const src = memorySource({ almanac: null, logs: [week.log(Y), week.log(Y + 1)] });
  const idx = new Map<number, SeasonIndex>();
  for (const y of src.seasons()) {
    const x = (await src.index(y))!;
    if (y !== ungraded) gradeIndex(x, (await src.rows!(y))!, null);
    idx.set(y, x);
  }
  return { src, idx };
}

/** Scrimmage snaps the Film Room lists (no kicks, no tries), as a brute force over the index. */
const listed = (x: SeasonIndex, i: number): boolean => x.cols.type[i] !== 3; // tries are snaps too (the default, 2026-12-13)
const rowOf = (idx: Map<number, SeasonIndex>, h: FilmHit) => { const x = idx.get(h.address.season)!; return { x, i: h.address.row }; };
/** Best first with ties to the newer snap (later season, then later row). */
const ranked = (hits: FilmHit[], value: (h: FilmHit) => number): boolean => hits.every((h, k) => {
  const n = hits[k + 1];
  if (!n) return true;
  const a = value(h), b = value(n);
  return a > b || (a === b && (h.address.season > n.address.season || (h.address.season === n.address.season && h.address.row > n.address.row)));
});

describe('Film Room screen: the query', () => {
  it('a state becomes the query layer\'s query', () => {
    expect(filmQueryOf(base, 50)).toEqual({ sort: 'grade', limit: 50 });
    expect(filmQueryOf({ ...base, from: 2031, to: 2040, team: 't3', side: 'def', down: 3, dist: 0, family: 'run:power', result: 'sack', sort: 'yards' }, 20)).toEqual({
      seasons: { from: 2031, to: 2040 }, team: { team: 't3', side: 'def' }, downs: [3], distances: [0], families: ['run:power'], results: ['sack'], sort: 'yards', limit: 20,
    });
  });

  it('one end of the range reads a decade from it, never the whole history', () => {
    expect(seasonsOf({ from: 2031, to: null })).toEqual({ from: 2031, to: 2040 });
    expect(seasonsOf({ from: null, to: 2040 })).toEqual({ from: 2031, to: 2040 });
    expect(seasonsOf({ from: null, to: null })).toBeNull();
    expect(seasonsOf({ from: 2031, to: 2090 })).toEqual({ from: 2031, to: 2090 });
    expect(filmQueryOf({ ...base, to: 2100 }).seasons).toEqual({ from: 2091, to: 2100 });
    expect(backwards({ from: 2040, to: 2031 })).toBe(true);
    expect(backwards({ from: 2031, to: 2031 })).toBe(false);
    expect(backwards({ from: 2040, to: null })).toBe(false);
  });

  it('names the seasons that can\'t answer, and offers Rebuild only when making them again helps', () => {
    expect(rebuildWords([])).toBeNull();
    expect(rebuildWords([{ season: 2031, why: 'grade' }, { season: 2032, why: 'index' }])).toEqual({
      text: 'Left out: 2031, 2032, because they were never graded and their plays were cleared. Making a season again brings its plays back.', seasons: [2031], button: true,
    });
    expect(rebuildWords([{ season: 2032, why: 'index' }])).toEqual({ text: 'Not on this device: 2032.', seasons: [2032], button: false });
    expect(rebuildWords([2030, 2031, 2032, 2033].map((s) => ({ season: s, why: 'rows' as const })))!.text).toMatch(/^Left out: 4 seasons \(2030–2033\), because their plays were cleared/);
  });
});

describe('Film Room screen: the listing over real games', () => {
  it('sorts: grade (the default) and newest rank best first, ties to the newer snap; yards and points added too', async () => {
    const { src, idx } = await league();
    const grade = await findSnaps(src, filmQueryOf(base, 500));
    // Every scrimmage snap of the two seasons (under the 500 cap), each with its stored grade.
    expect(grade.hits.length).toBe([...idx.values()].reduce((n, x) => n + [...Array(x.rows).keys()].filter((i) => listed(x, i)).length, 0));
    expect(grade.hits.every((h) => h.grade !== null && h.grade === idx.get(h.address.season)!.cols.grade[h.address.row])).toBe(true);
    expect(ranked(grade.hits, (h) => h.grade!)).toBe(true);
    // The best grade anywhere in the two seasons leads.
    const best = Math.max(...[...idx.values()].flatMap((x) => [...x.cols.grade].filter((g, i) => listed(x, i) && g <= 100)));
    expect(grade.hits[0]!.grade).toBe(best);

    const newest = await findSnaps(src, filmQueryOf({ ...base, sort: 'newest' }, 30));
    expect(ranked(newest.hits, (h) => h.address.season)).toBe(true);
    const x1 = idx.get(Y + 1)!, last = [...Array(x1.rows).keys()].filter((i) => listed(x1, i)).pop()!;
    expect(newest.hits[0]!.address).toMatchObject({ season: Y + 1, row: last });

    const yards = await findSnaps(src, filmQueryOf({ ...base, sort: 'yards' }, 10));
    expect(ranked(yards.hits, (h) => h.yards)).toBe(true);
    const pts = await findSnaps(src, filmQueryOf({ ...base, sort: 'epa' }, 10));
    expect(pts.hits.map((h) => h.epa)).toEqual([...pts.hits.map((h) => h.epa)].sort((a, b) => b - a));
    expect(addressWords(yards.hits[0]!)).toMatch(/^\d+ · wk 0 · drive \d+$/);
  });

  it('filters: team on offense, on defense, on either side; down, distance, concept, result', async () => {
    const { src, idx } = await league();
    const dict = src.dictionary(), x0 = idx.get(Y)!, team = dict.teams[x0.cols.off[0]!]!, t = x0.cols.off[0]!;
    const count = (f: (x: SeasonIndex, i: number) => boolean): number => [...idx.values()].reduce((n, x) => n + [...Array(x.rows).keys()].filter((i) => listed(x, i) && f(x, i)).length, 0);

    const off = await findSnaps(src, filmQueryOf({ ...base, team, side: 'off', down: 3, sort: 'epa' }, 500));
    expect(off.hits.length).toBe(count((x, i) => x.cols.off[i] === t && x.cols.down[i] === 3));
    for (const h of off.hits) { expect(h.off).toBe(team); const { x, i } = rowOf(idx, h); expect(x.cols.down[i]).toBe(3); }

    const def = await findSnaps(src, filmQueryOf({ ...base, team, side: 'def', sort: 'yards' }, 500));
    expect(def.matched).toBe(count((x, i) => x.cols.def[i] === t));
    expect(def.hits.every((h) => h.def === team)).toBe(true);

    const either = await findSnaps(src, filmQueryOf({ ...base, team, side: 'either', sort: 'yards' }, 500));
    expect(either.matched).toBe(count((x, i) => x.cols.off[i] === t || x.cols.def[i] === t));
    expect(either.hits.length).toBe(Math.min(500, either.matched));
    expect(either.hits.every((h) => h.off === team || h.def === team)).toBe(true);
    expect(either.hits.some((h) => h.off === team) && either.hits.some((h) => h.def === team)).toBe(true);
    expect(ranked(either.hits, (h) => h.yards)).toBe(true);

    const dist = await findSnaps(src, filmQueryOf({ ...base, dist: 3, sort: 'newest' }, 500));
    expect(dist.matched).toBe(count((x, i) => x.cols.dist[i] === 3));
    for (const h of dist.hits) { const { x, i } = rowOf(idx, h); expect(x.cols.dist[i]).toBe(3); }

    const fam = x0.cols.family[[...Array(x0.rows).keys()].find((i) => listed(x0, i))!]!, family = dict.families[fam]!;
    const concept = await findSnaps(src, filmQueryOf({ ...base, family, sort: 'yards' }, 500));
    expect(concept.matched).toBe(count((x, i) => x.cols.family[i] === fam));
    expect(concept.hits.every((h) => h.family === family)).toBe(true);

    const res = new Map([...idx].map(([y, x]) => [y, resultsOf(x)]));
    const tds = await findSnaps(src, filmQueryOf({ ...base, result: 'td', sort: 'newest' }, 500));
    expect(tds.hits.length).toBe(count((x, i) => !!(res.get(x.season)![i]! & RESULT_BITS.td)));
    for (const h of tds.hits) expect(res.get(h.address.season)![h.address.row]! & RESULT_BITS.td).toBeTruthy();
  });
});

// --- the page, on a small stand-in DOM (the app's `el` needs createElement, createTextNode and events) ------------

class FakeNode {
  children: FakeNode[] = [];
  className = '';
  dataset: Record<string, string> = {};
  attrs: Record<string, string> = {};
  value = '';
  selected = false;
  tabIndex = -1;
  scrollTop = 0; scrollLeft = 0; scrollHeight = 0; clientHeight = 0; scrollWidth = 0; clientWidth = 0;
  private own: string | null = null;
  private on = new Map<string, (() => void)[]>();
  constructor(readonly tagName: string, text: string | null = null) { this.own = text; }
  get textContent(): string { return this.own ?? this.children.map((c) => c.textContent).join(''); }
  set textContent(t: string) { this.own = t; this.children = []; }
  appendChild(c: FakeNode): FakeNode { this.children.push(c); return c; }
  replaceChildren(...cs: FakeNode[]): void { this.own = null; this.children = cs; }
  setAttribute(k: string, v: string): void { this.attrs[k] = v; }
  addEventListener(t: string, f: () => void): void { this.on.set(t, [...(this.on.get(t) ?? []), f]); }
  fire(t: string): void { for (const f of this.on.get(t) ?? []) f(); }
  click(): void { this.fire('click'); }
  all(): FakeNode[] { return [this, ...this.children.flatMap((c) => c.all())]; }
}

describe('Film Room screen: the page', () => {
  const had = (globalThis as { document?: unknown }).document;
  beforeAll(() => { (globalThis as { document?: unknown }).document = { createElement: (t: string) => new FakeNode(t), createTextNode: (t: string) => new FakeNode('#text', t) }; });
  afterAll(() => { (globalThis as { document?: unknown }).document = had; });

  it('offers Rebuild for a season never graded, and hands the host that season', async () => {
    const { src } = await league(Y);
    const asked: number[][] = [], went: unknown[] = [];
    const nav = {
      ctx: { source: src, rebuild: (ss: number[]) => asked.push(ss) }, src, famSlots: new Map(), callSlots: new Map(),
      go: (r: unknown) => went.push(r), back: () => {}, swap: () => {}, memo: () => ({ stack: [], views: [] }),
    } as unknown as Nav;
    const page = filmRoom(nav) as unknown as FakeNode;
    const find = (): FakeNode | undefined => page.all().find((n) => n.tagName === 'button' && n.textContent === 'Rows cleared · Rebuild');
    for (let k = 0; k < 400 && !find(); k++) await new Promise((ok) => setTimeout(ok, 5));
    const b = find();
    expect(b).toBeDefined();
    expect(page.all().some((n) => n.textContent.startsWith(`Left out: ${Y}, because it was never graded`))).toBe(true);
    b!.click();
    expect(asked).toEqual([[Y]]);
    // The graded season still answers: its snaps are listed, and a row opens its snap.
    const row = page.all().find((n) => n.tagName === 'tr' && n.className === 'go');
    expect(row).toBeDefined();
    row!.click();
    expect(went[0]).toMatchObject({ k: 'snap', season: Y + 1 });
  });

  it('a backwards range says so instead of reading nothing', async () => {
    const { src } = await league();
    let page: FakeNode;
    const nav = { ctx: { source: src }, src, famSlots: new Map(), callSlots: new Map(), go: () => {}, back: () => {}, memo: () => ({ stack: [], views: [] }),
      swap: () => { page = filmRoom(nav) as unknown as FakeNode; } } as unknown as Nav;
    page = filmRoom(nav) as unknown as FakeNode;
    const pick = (label: string, v: number): void => { const sel = page.all().find((n) => n.tagName === 'select' && n.attrs['aria-label'] === label)!; sel.value = String(v); sel.fire('change'); };
    pick('From', Y + 1);
    pick('To', Y);
    const status = page!.all().find((n) => n.className === 'ins-ex-status')!;
    expect(status.textContent).toBe(`The range is backwards: From (${Y + 1}) is after To (${Y}). Swap them.`);
    expect(page!.all().some((n) => n.tagName === 'table')).toBe(false);
  });

  it('the lineup chips are on the page and a tap asks for that area; Show packages reads the rows and lists them', async () => {
    const { src } = await league();
    let page: FakeNode;
    const nav = { ctx: { source: src }, src, famSlots: new Map(), callSlots: new Map(), go: () => {}, back: () => {}, memo: () => ({ stack: [], views: [] }),
      swap: () => { page = filmRoom(nav) as unknown as FakeNode; } } as unknown as Nav;
    page = filmRoom(nav) as unknown as FakeNode;
    const chipOf = (label: string): FakeNode | undefined => page.all().find((n) => n.tagName === 'button' && n.textContent === label);
    expect(chipOf('Eight in the box')).toBeDefined();
    expect(page.all().some((n) => n.textContent === 'Where they lined up')).toBe(true);
    chipOf('Eight in the box')!.click();
    expect(chipOf('Eight in the box')!.attrs['aria-pressed']).toBe('true');
    const show = (): FakeNode | undefined => page.all().find((n) => n.tagName === 'button' && n.textContent.startsWith('Show packages'));
    expect(show()).toBeDefined();
    show()!.click();
    for (let k = 0; k < 400 && show(); k++) await new Promise((ok) => setTimeout(ok, 5));
    expect(show()).toBeUndefined();
    // Either the established packages are listed (tappable lines) or the empty state says why.
    expect(page.all().some((n) => n.className.startsWith('ins-snapline') || (n.className === 'ins-note' && /often enough|cleared/.test(n.textContent)))).toBe(true);
  });
});
