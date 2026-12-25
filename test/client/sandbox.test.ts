import { describe, expect, it } from 'vitest';
import {
  BOX, boxNodes, densityAt, densityPath, fieldProblem, logOffered, niceTicks, pushed, snap, snapStep, spreadLabels, valueOfX, viewOf, xOf,
} from '../../src/client/sandbox/boxplot';
import { exhibitionLayer, loadExhibition, loadExhibitionBook, saveExhibition, saveExhibitionBook, SANDBOX_STORE } from '../../src/client/sandbox/store';
import { walk } from '../../src/client/teams/svg';
import { limitsOf, standardDist } from '../../src/league/sandbox';
import { DEFAULT_TRY_IT, tryRule as tryRuleDirect } from '../../src/league/sandbox/tryit';
import { CONDITION_ITEMS, OUTCOME_ITEMS, filterItems, focusesField } from '../../src/client/sandbox/picker';
import { RULE_CONDITIONS, RULE_GROUPS, RULE_OUTCOMES } from '../../engine/src';

const memory = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m }; };

describe('distribution editor geometry', () => {
  it('x and value invert each other', () => expect(valueOfX(xOf(300, 20, 1072), 20, 1072)).toBeCloseTo(300, 6));
  it('dragging a handle past its neighbour pushes it along', () => {
    const d = { min: 150, p25: 200, median: 214, p75: 220, max: 380 };
    expect(pushed(d, 'p75', 500)).toEqual({ min: 150, p25: 200, median: 214, p75: 500, max: 500 });
    expect(pushed(d, 'median', 100)).toEqual({ min: 100, p25: 100, median: 100, p75: 220, max: 380 });
  });
  it('the view fits the shape inside the limits', () => {
    const v = viewOf(standardDist('RB', 'weightLb'), standardDist('RB', 'weightLb'), limitsOf('RB', 'weightLb'));
    expect(v[0]).toBeGreaterThanOrEqual(20);
    expect(v[1]).toBeLessThanOrEqual(1072);
    expect(v[1] - v[0]).toBeLessThan(1072 - 20);
  });
  it('a log axis inverts too, and is offered only for wide ranges above 0', () => {
    expect(valueOfX(xOf(300, 20, 1072, 'log'), 20, 1072, 'log')).toBeCloseTo(300, 6);
    expect(xOf(Math.sqrt(20 * 1072), 20, 1072, 'log')).toBeCloseTo((BOX.w) / 2, 6);
    expect(logOffered([20, 1072])).toBe(true);
    expect(logOffered([0, 225])).toBe(false);
    expect(logOffered([12, 60])).toBe(false);
  });
  it('labels are pushed apart so none overlap, inside the plot', () => {
    const xs = [100, 101, 102], ws = [30, 30, 30];
    const c = spreadLabels(xs, ws, 0, 340);
    for (let i = 1; i < c.length; i++) expect(c[i]! - c[i - 1]!).toBeGreaterThanOrEqual(30 + BOX.labelGap - 1e-9);
    const edge = spreadLabels([338, 339], [40, 40], 0, 340);
    expect(edge[1]! + 20).toBeLessThanOrEqual(340 + 1e-9);
    expect(spreadLabels([50, 200], [20, 20], 0, 340)).toEqual([50, 200]);
  });
  it('drags snap to round units for the stretch shown, never finer than the base', () => {
    expect(snapStep([20, 1072], 1, 200)).toBe(10);
    expect(snapStep([180, 260], 1, 200)).toBe(1);
    expect(snapStep([60, 80], 0.5, 70)).toBe(0.5);
    expect(snap(0.1 + 0.2, 0.05)).toBe(0.3);
    expect(niceTicks(20, 1072).every((v) => v >= 20 && v <= 1072)).toBe(true);
    expect(niceTicks(20, 1072, 'log')).toEqual(expect.arrayContaining([50, 100, 200, 500, 1000]));
  });
  it('typed values are checked in order and never move the others', () => {
    const d = { min: 150, p25: 200, median: 214, p75: 220, max: 380 };
    expect(fieldProblem(d, 'p25', 230, [20, 1072], String)).toMatch(/median \(214\)/);
    expect(fieldProblem(d, 'max', 210, [20, 1072], String)).toMatch(/75th \(220\)/);
    expect(fieldProblem(d, 'min', 5, [20, 1072], String)).toMatch(/20 to 1072/);
    expect(fieldProblem(d, 'median', NaN, [20, 1072], String)).toMatch(/number/);
    expect(fieldProblem(d, 'p75', 220, [20, 1072], String)).toBeNull();
  });
  it('the density strip peaks at the median and is empty outside the limits', () => {
    const d = { min: 150, p25: 200, median: 214, p75: 230, max: 380 };
    expect(densityAt(d, 214)).toBeGreaterThan(densityAt(d, 250));
    expect(densityAt(d, 100)).toBe(0);
    expect(densityPath(d, [100, 400])).toMatch(/^M.* Z$/);
  });
  it('a max equal to the 75th keeps its own knob on the rail below the box', () => {
    const d = { min: 150, p25: 207, median: 214, p75: 491, max: 491 };
    const n = walk(boxNodes(d, d, [20, 662], String));
    const knob = n.find((x) => x.attrs['data-k'] === 'max')!, grip = n.find((x) => x.attrs['data-k'] === 'p75')!;
    expect(Number(knob.attrs.cy)).toBeGreaterThan(Number(grip.attrs.y) + Number(grip.attrs.height));
  });
  it('the drawing has no style attributes and labels itself', () => {
    const n = boxNodes(standardDist('RB', 'weightLb'), standardDist('RB', 'weightLb'), [20, 1072], String);
    expect(walk(n).some((x) => Object.keys(x.attrs).some((k) => /^(style|on)/i.test(k)))).toBe(false);
    expect(String(n.attrs['aria-label'])).toMatch(/Median 214/);
  });
});

describe('exhibition settings', () => {
  it('nothing stored: no layer', () => expect(exhibitionLayer(memory())).toEqual({}));
  it('saved settings come back tidied and reach the game layer (bodies and coaches never)', () => {
    const s = memory();
    saveExhibition(s, { physics: { windSpeed: 10, topSpeed: 1 }, players: { RB: { weightLb: { median: 500, p25: 450, p75: 550, min: 300, max: 900 } } } });
    expect(loadExhibition(s).physics).toEqual({ windSpeed: 10 });
    const layer = exhibitionLayer(s) as { qb?: { wind?: { speedYdsPerS: number } }; body?: unknown };
    expect(layer.qb?.wind?.speedYdsPerS).toBe(10);
    expect(layer.body).toBeUndefined();
  });
  it('junk in storage reads as nothing', () => {
    const s = memory();
    s.setItem(SANDBOX_STORE.key, '{not json');
    expect(loadExhibition(s)).toEqual({});
  });
  it("a preset's rulebook picks reach the exhibition layer; unknown rules and choices are dropped", () => {
    const s = memory();
    saveExhibitionBook(s, { downs: 3, firstDown: 15 });
    expect(loadExhibitionBook(s)).toEqual({ downs: 3, firstDown: 15 });
    const layer = exhibitionLayer(s) as { sport?: { series?: { downsPerSeries?: number } } };
    expect(layer.sport?.series?.downsPerSeries).toBe(3);
    s.setItem(SANDBOX_STORE.rulebookKey, JSON.stringify({ downs: 'lots', nope: 1, firstDown: 15 }));
    expect(loadExhibitionBook(s)).toEqual({ firstDown: 15 });
    s.setItem(SANDBOX_STORE.rulebookKey, '{not json');
    expect(loadExhibitionBook(s)).toEqual({});
    saveExhibitionBook(s, {});
    expect(exhibitionLayer(s)).toEqual({});
  });
});

describe('Try it', () => {
  it('counts how often a rule fires on seeded snaps, the same every time', () => {
    const rule = { when: [{ id: 'forwardPass' }], then: { id: 'incomplete' } };
    const a = tryRuleDirect(rule, {}, 5, { ...DEFAULT_TRY_IT, snaps: 16, examples: 2, maxBatches: 1 });
    expect(a.fired).toBeGreaterThan(0);
    expect(a.fired).toBeLessThan(16);
    expect(a.examples.length).toBe(2);
    expect(tryRuleDirect(rule, {}, 5, { ...DEFAULT_TRY_IT, snaps: 16, examples: 2, maxBatches: 1 })).toEqual(a);
  });
});

describe('Try it makes the rule possible', () => {
  it('raises AI laterals for a lateral rule when nobody laterals, says so, and films a snap it fired on', () => {
    const rule = { when: [{ id: 'lateral' }], then: { id: 'incomplete' } };
    const r = tryRuleDirect(rule, {}, 3);
    expect(r.raised.length).toBe(1);
    expect(r.raised[0]).toMatch(/laterals/);
    expect(r.fired).toBeGreaterThan(0);
    expect(r.film?.frames.length).toBeGreaterThan(2);
    expect(r.filmWords).toBe(r.examples[0]);
    // The words say what the rule made of the snap: an incomplete pass gains nothing, whatever the play did.
    for (const w of r.examples) expect(w).toMatch(/(?:^|, )(?:0 yds|by the rule 0 yds) → /);
  });
  it('raises nothing when the person already turned the knob up, or when the rule needs no help', () => {
    expect(tryRuleDirect({ when: [{ id: 'lateral' }], then: { id: 'incomplete' } }, { aiLaterals: 0.3 }, 3, { ...DEFAULT_TRY_IT, maxBatches: 1 }).raised).toEqual([]);
    expect(tryRuleDirect({ when: [{ id: 'catch' }], then: { id: 'incomplete' } }, {}, 3, { ...DEFAULT_TRY_IT, maxBatches: 1 }).raised).toEqual([]);
  });
  it('raises fumbles for a fumble rule', () => {
    const r = tryRuleDirect({ when: [{ id: 'fumble' }], then: { id: 'turnover' } }, {}, 3);
    expect(r.raised[0]).toMatch(/[Ff]umbles/);
    expect(r.fired).toBeGreaterThan(0);
  });
});

describe('the picker lists', () => {
  it('hold every condition once, in the six groups, and every outcome', () => {
    expect(CONDITION_ITEMS.map((i) => i.id).sort()).toEqual(RULE_CONDITIONS.map((c) => c.id).sort());
    expect([...new Set(CONDITION_ITEMS.map((i) => i.group))]).toEqual([...RULE_GROUPS]);
    expect(OUTCOME_ITEMS.length).toBe(RULE_OUTCOMES.length);
    expect(CONDITION_ITEMS.every((i) => !/[{}]/.test(i.label))).toBe(true);
  });
  it('search matches every word, in labels, help or group, ignoring case', () => {
    expect(filterItems(CONDITION_ITEMS, 'LATERAL').map((i) => i.id)).toEqual(expect.arrayContaining(['lateral', 'lateralCaught', 'droppedLateral']));
    expect(filterItems(CONDITION_ITEMS, 'ground ball').map((i) => i.id)).toContain('groundBall');
    expect(filterItems(CONDITION_ITEMS, 'who').length).toBeGreaterThanOrEqual(3);
    expect(filterItems(CONDITION_ITEMS, 'zzzz')).toEqual([]);
    expect(filterItems(CONDITION_ITEMS, '  ').length).toBe(CONDITION_ITEMS.length);
  });
});

// The device's exhibition settings belong to quick play only: a franchise game is recorded into its league (which has
// its own sandbox) and the tutorial is scripted on the standard game.
describe('exhibition settings stay out of league games and the tutorial', () => {
  it('only quick play passes the exhibition layer', async () => {
    const { readFileSync } = await import('node:fs');
    const src = (p: string): string => readFileSync(`src/client/${p}`, 'utf8');
    expect(src('game/pick.ts')).toContain('layer: exhibitionLayer(storage())');
    for (const p of ['franchise/hub.ts', 'tutorial.ts', 'daily.ts', 'game/screen.ts']) expect(src(p), p).not.toMatch(/exhibitionLayer\(|import[^;]*exhibitionLayer/);
    // The exhibition is the league's own run (src/client/franchise/league_run.ts): the league's rules, as its season
    // games (behaviour: test/franchise/league_run.test.ts).
    expect(src('franchise/hub.ts')).toContain('run = exhibitionRun(state, team.id, t.id,');
    expect(src('franchise/hub.ts')).toMatch(/runGame\(team, t, home, \{\s*run,/);
  });
});

// Rules audit #1: in a league, every rule is on one screen, League rules (the Sandbox with the commissioner's rulebook
// as its first tab, confirmed on its own review step). Its one door is Design's Rules (J, 2026-12-22,
// docs/decisions/reorg_2026_12_22.md): the League section has none, and the hub opens it only from Design.
describe('one League rules screen', () => {
  it('the Sandbox shows the rulebook in a league (League setup too since 2026-12-11, not exhibition) and Design is the one way to it', async () => {
    const { readFileSync } = await import('node:fs');
    const src = (p: string): string => readFileSync(`src/client/${p}`, 'utf8');
    const sb = src('sandbox/index.ts');
    expect(sb).toContain('const rulebookHere = league;');
    expect(sb).toContain('const TABS = sandboxTabs(league);');
    // League setup's Rulebook tab reads season 1 and confirms into setup's picks (src/client/lab/setup.ts).
    expect(sb).toContain('state: ctx.setup?.rulebook.state ?? ctx.state!');
    const setup = src('lab/setup.ts');
    expect(setup).toContain("'Open the rules', rulesPage");
    expect(setup).not.toContain('Open the sandbox');
    expect(setup).not.toContain('Open the rulebook');
    expect(sb).toContain("tab === 'rulebook' ? rulebook()");
    expect(sb).toContain("...(tab === 'rulebook' ? [] : [bar])");
    expect(sb).toMatch(/rulesTab\(\{[^]*busy: ctx\.busy/);
    const hub = src('franchise/hub.ts');
    expect(hub).not.toContain("tile('League rules',");
    expect(hub).not.toContain("tile('Sandbox',");
    expect(hub).toContain('busy: simming');
    expect(hub).toContain("onRules: (tab) => rules(() => design('rules'), tab)");
    expect(hub.match(/openSandbox\(\{/g)).toHaveLength(1);
    expect(hub.match(/\brules\(\(\) =>/g)).toHaveLength(1);
    const league = src('league/screen.ts');
    expect(league).not.toContain('rulesTab(');
    expect(league).not.toContain('leagueRules');
  });
});

describe('the rule picker and the on-screen keyboard (J, 2026-12-25)', () => {
  const env = (matches: boolean) => ({ matchMedia: (q: string) => ({ matches: matches && q.includes('pointer: fine') && q.includes('hover: hover') }) });
  it('puts the caret in its field only for someone at a keyboard: a phone keeps its keyboard down', () => {
    expect(focusesField(env(true))).toBe(true);
    expect(focusesField(env(false))).toBe(false);
    expect(focusesField({})).toBe(false);
  });
});
