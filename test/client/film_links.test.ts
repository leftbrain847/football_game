/**
 * Film Room deep links (#241 item 5b): the `{ k: 'film', filter }` route carries a link's filters and the Film Room
 * opens with them set (over real games, its hits honour them); the link is a page of its own, so Back returns to
 * where it was tapped; and the link sources: a fact row ("On film ›", its concept and seasons), an Explore question
 * and an Explore row (the Film Room counts the same snaps Explore did), a team's page.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { coachingOf, gameSeed, gradeIndex, mergeWarehouses, newSeason, newWorld, nextWeekGames, playGame, staffsOf, type Warehouse } from '../../src/league';
import { findSnaps } from '../../src/league/filmroom';
import { memorySource, simVocabulary, type InsightSource } from '../../src/league/insight';
import { query, type Fact, type SeasonIndex } from '../../src/league/warehouse';
import { exploreFilm, exploreRowFilm, factFilm, familyFilm, teamFilm } from '../../src/client/insight/film_links';
import { filmQueryOf, filmRoom, type FilmState } from '../../src/client/insight/filmroom';
import { queryOf, type ExploreState } from '../../src/client/insight/explore';
import { factRow, mountSection, type Nav, type Route } from '../../src/client/insight/shell';
import { SMALL, smallFranchise } from '../league/fixtures';

const fresh: FilmState = { from: null, to: null, team: null, side: 'either', down: null, dist: null, family: null, result: null, sort: 'grade' };
const ex0: ExploreState = { from: null, to: null, type: null, down: null, dist: null, zone: null, off: null, def: null, family: null, call: null, body: null, group: 'family', bySeason: false, measure: 'epaPerPlay' };
const v = simVocabulary(null);

const week = ((): { year: number; log: (season: number) => Warehouse } => {
  const w = newWorld(smallFranchise(2031), { adaptive: true }), s = newSeason(w.franchise, SMALL);
  const log = (season: number): Warehouse => mergeWarehouses(nextWeekGames(s).map((g) => playGame(w.franchise, g.home, g.away, gameSeed(w.franchise, s.year, g.id), { config: SMALL.game, staffs: staffsOf(coachingOf(w), g.home, g.away, s.tape), ep: coachingOf(w)!.ep, log: { season, week: 0 } }).log!));
  return { year: s.year, log };
})();
const Y = week.year;

async function league(): Promise<{ src: InsightSource; idx: SeasonIndex[] }> {
  const src = memorySource({ almanac: null, logs: [week.log(Y), week.log(Y + 1)] });
  const idx: SeasonIndex[] = [];
  for (const y of src.seasons()) { const x = (await src.index(y))!; gradeIndex(x, (await src.rows!(y))!, null); idx.push(x); }
  return { src, idx };
}

const fact = (o: Partial<Fact>): Fact => ({ influence: 'family', kind: 'tookOver', season: 2040, subject: 'run:power', text: 'run:power took over.', evidence: {}, ...o });

describe('Film Room links: what a row names becomes the filters', () => {
  it('a fact: its concept (run or pass only) and its seasons', () => {
    expect(factFilm(fact({}), v)).toEqual({ from: 2040, family: 'run:power' });
    expect(factFilm(fact({ kind: 'shifted', evidence: { fromSeason: 2031, from: 0.1, to: 0.3 } }), v)).toEqual({ from: 2031, to: 2040, family: 'run:power' });
    expect(factFilm(fact({ kind: 'faded' }), v)).toEqual({ to: 2040, family: 'run:power' });
    // A call's fact, or a kick's: seasons only (the Film Room filters neither).
    expect(factFilm(fact({ influence: 'call', subject: 'nickel|poach|0' }), v)).toEqual({ from: 2040 });
    expect(factFilm(fact({ subject: 'kick:punt' }), v)).toEqual({ from: 2040 });
  });

  it('a team, a concept', () => {
    expect(teamFilm('t3')).toEqual({ team: 't3', side: 'either' });
    expect(teamFilm('t3', 2035)).toEqual({ team: 't3', side: 'either', from: 2035, to: 2035 });
    expect(familyFilm('pass:mesh', v)).toEqual({ family: 'pass:mesh' });
    expect(familyFilm('kick:punt', v)).toBeNull();
  });

  it('an Explore question: what carries, and what the Film Room has no filter for', () => {
    const dict = { teams: ['t0', 't1'], families: ['run:power', 'kick:punt'], programs: [], calls: ['c'] };
    expect(exploreFilm({ ...ex0, from: 2031, down: 3, dist: 1, off: 1, family: 0 }, dict, v)).toEqual({ filter: { from: 2031, team: 't1', side: 'off', family: 'run:power', down: 3, dist: 1 }, left: [] });
    expect(exploreFilm({ ...ex0, def: 0, zone: 2, call: 0 }, dict, v)).toEqual({ filter: { team: 't0', side: 'def' }, left: ['field zone', 'defensive call'] });
    expect(exploreFilm({ ...ex0, off: 0, def: 1, family: 1 }, dict, v)).toEqual({ filter: { team: 't0', side: 'off' }, left: ['defense', 'concept'] });
    // A row sets its group over the question's filters.
    const base = { down: 3 };
    expect(exploreRowFilm(base, 'def', 1, dict, v)).toEqual({ down: 3, team: 't1', side: 'def' });
    expect(exploreRowFilm(base, 'season', 2033, dict, v)).toEqual({ down: 3, from: 2033, to: 2033 });
    expect(exploreRowFilm(base, 'family', 1, dict, v)).toBeNull();
    expect(exploreRowFilm(base, 'down', 0, dict, v)).toBeNull();
    expect(exploreRowFilm(base, 'zone', 1, dict, v)).toBeNull();
  });

  it('the Film Room lists the snaps Explore counted (an Explore question and a row of it, over real games)', async () => {
    const { src, idx } = await league();
    const dict = src.dictionary();
    const x0 = idx[0]!, i0 = [...Array(x0.rows).keys()].find((i) => x0.cols.type[i] === 1 && x0.cols.down[i]! > 0)!;
    const st: ExploreState = { ...ex0, from: Y, to: Y + 1, down: x0.cols.down[i0]!, off: x0.cols.off[i0]!, group: 'family' };
    const { filter, left } = exploreFilm(st, dict, v);
    expect(left).toEqual([]);
    const explored = query(idx, queryOf(st));
    const snaps = explored.rows.reduce((a, r) => a + r.values[0]!, 0);
    const film = await findSnaps(src, filmQueryOf({ ...fresh, ...filter }, 500));
    expect(film.matched).toBe(snaps);
    // One row (a run concept): the same count as that row.
    const row = explored.rows.find((r) => v.familyKind(dict.families[r.key[0]!]!) === 'run')!;
    const rf = exploreRowFilm(filter, 'family', row.key[0]!, dict, v)!;
    expect((await findSnaps(src, filmQueryOf({ ...fresh, ...rf }, 500))).matched).toBe(row.values[0]);
  });
});

// --- the page and the route, on a small stand-in DOM -------------------------------------------------------------

class FakeNode {
  children: FakeNode[] = [];
  parent: FakeNode | null = null;
  className = '';
  dataset: Record<string, string> = {};
  attrs: Record<string, string> = {};
  value = '';
  selected = false;
  tabIndex = -1;
  scrollTop = 0; scrollLeft = 0; scrollHeight = 0; clientHeight = 0; scrollWidth = 0; clientWidth = 0;
  private own: string | null = null;
  private on = new Map<string, ((e: unknown) => void)[]>();
  constructor(readonly tagName: string, text: string | null = null) { this.own = text; }
  get textContent(): string { return this.own ?? this.children.map((c) => c.textContent).join(''); }
  set textContent(t: string) { this.own = t; this.children = []; }
  appendChild(c: FakeNode): FakeNode { c.parent = this; this.children.push(c); return c; }
  replaceChildren(...cs: FakeNode[]): void { this.own = null; for (const c of cs) c.parent = this; this.children = cs; }
  setAttribute(k: string, val: string): void { this.attrs[k] = val; }
  addEventListener(t: string, f: (e: unknown) => void): void { this.on.set(t, [...(this.on.get(t) ?? []), f]); }
  /** A click bubbles to the parents unless a listener stops it. */
  fire(t: string): void { let stop = false; const e = { stopPropagation: () => { stop = true; } }; for (let n: FakeNode | null = this; n && !stop; n = n.parent) for (const f of n.on.get(t) ?? []) f(e); }
  click(): void { this.fire('click'); }
  getBoundingClientRect(): { top: number } { return { top: 0 }; }
  querySelectorAll(): FakeNode[] { return this.all().filter((n) => n.dataset['vs'] !== undefined); }
  all(): FakeNode[] { return [this, ...this.children.flatMap((c) => c.all())]; }
}

const tick = (): Promise<void> => new Promise((ok) => setTimeout(ok, 5));
const selected = (page: FakeNode, label: string): string => page.all().find((n) => n.tagName === 'select' && n.attrs['aria-label'] === label)!.children.find((o) => o.selected)!.textContent;
const chipsOn = (page: FakeNode): string[] => page.all().filter((n) => n.tagName === 'button' && n.attrs['aria-pressed'] === 'true').map((n) => n.textContent);

describe('Film Room links: the route and the page', () => {
  const g = globalThis as { document?: unknown; window?: unknown };
  const had = { document: g.document, window: g.window };
  let doc: FakeNode;
  beforeAll(() => {
    doc = new FakeNode('#document');
    g.document = { createElement: (t: string) => new FakeNode(t), createTextNode: (t: string) => new FakeNode('#text', t), querySelectorAll: () => doc.querySelectorAll() };
    g.window = { addEventListener: () => {}, removeEventListener: () => {} };
  });
  afterAll(() => { g.document = had.document; g.window = had.window; });

  it('the route carries the filters, the Film Room opens with them set, and Back returns to the link', async () => {
    const { src, idx } = await league();
    const dict = src.dictionary(), x0 = idx[0]!;
    const i0 = [...Array(x0.rows).keys()].find((i) => x0.cols.type[i] === 2 && x0.cols.down[i] === 3) ?? [...Array(x0.rows).keys()].find((i) => x0.cols.type[i] === 2)!;
    const team = dict.teams[x0.cols.off[i0]!]!, down = x0.cols.down[i0]!;
    const filter = { from: Y, to: Y + 1, team, side: 'off' as const, down, sort: 'newest' as const };
    // A stand-in page with the link, and the real Film Room for the film route.
    const draw = (nav: Nav, r: Route): HTMLElement => (r.k === 'film' ? filmRoom(nav, r.filter) : (() => { const b = document.createElement('button'); b.textContent = 'link'; b.addEventListener('click', () => nav.go({ k: 'film', filter })); return b; })());
    const root = new FakeNode('div');
    doc.replaceChildren(root);
    const nav = mountSection(root as unknown as HTMLElement, { source: src }, { k: 'explore' }, draw);
    root.all().find((n) => n.textContent === 'link' && n.tagName === 'button')!.click();
    expect(nav.memo().stack).toEqual([{ k: 'explore' }, { k: 'film', filter }]);
    let page = root.all().find((n) => n.className.includes('ins-film-room'))!;
    expect(selected(page, 'From')).toBe(String(Y));
    expect(selected(page, 'To')).toBe(String(Y + 1));
    expect(selected(page, 'Team')).toBe(v.team(team).name);
    expect(chipsOn(page)).toEqual(expect.arrayContaining(['Offense', ['', '1st', '2nd', '3rd', '4th'][down] ?? String(down), 'Newest']));
    for (let k = 0; k < 400 && !page.all().some((n) => n.tagName === 'table'); k++) await tick();
    const hits = await findSnaps(src, filmQueryOf({ ...fresh, ...filter }, 50));
    expect(hits.hits.length).toBeGreaterThan(0);
    expect(hits.hits.every((h) => h.off === team)).toBe(true);
    expect(page.all().filter((n) => n.tagName === 'tr' && n.className === 'go').length).toBe(hits.hits.length);
    // A filter changed on the page: the route drops the link's filters, the state keeps the change.
    page.all().find((n) => n.tagName === 'button' && n.textContent === 'Grade')!.click();
    expect(nav.memo().stack[1]).toEqual({ k: 'film' });
    page = root.all().find((n) => n.className.includes('ins-film-room'))!;
    expect(selected(page, 'Team')).toBe(v.team(team).name);
    expect(chipsOn(page)).toContain('Grade');
    for (let k = 0; k < 400 && !page.all().some((n) => n.tagName === 'table'); k++) await tick();
    nav.back();
    expect(nav.memo().stack).toEqual([{ k: 'explore' }]);
    expect(root.all().some((n) => n.textContent === 'link')).toBe(true);
  });

  it('a fact row\'s "On film ›" opens the Film Room on its concept and seasons', () => {
    const src = memorySource({ almanac: null, logs: [week.log(Y)] });
    const went: unknown[] = [];
    const nav = { ctx: { source: src }, src, famSlots: new Map(), callSlots: new Map(), go: (r: unknown) => went.push(r), back: () => {}, swap: () => {}, memo: () => ({ stack: [], views: [] }) } as unknown as Nav;
    const row = factRow(nav, fact({ kind: 'shifted', season: Y + 9, evidence: { fromSeason: Y } })) as unknown as FakeNode;
    row.all().find((n) => n.tagName === 'button' && n.textContent === 'On film ›')!.click();
    expect(went).toEqual([{ k: 'film', filter: { from: Y, to: Y + 9, family: 'run:power' } }]);
  });
});
