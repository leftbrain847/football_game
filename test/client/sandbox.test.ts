import { describe, expect, it } from 'vitest';
import { boxNodes, pushed, viewOf, xOf, valueOfX } from '../../src/client/sandbox/boxplot';
import { exhibitionLayer, loadExhibition, saveExhibition, SANDBOX_STORE } from '../../src/client/sandbox/store';
import { walk } from '../../src/client/teams/svg';
import { limitsOf, standardDist } from '../../src/league/sandbox';
import { DEFAULT_TRY_IT, tryRule as tryRuleDirect } from '../../src/league/sandbox/tryit';
import { CONDITION_ITEMS, OUTCOME_ITEMS, filterItems } from '../../src/client/sandbox/picker';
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
