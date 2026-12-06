/**
 * The play designer's field drawing (src/client/designer/draw.ts) and the editing steps the screen takes
 * (src/league/adapt/design.ts): SVG as data with no style or handler attributes, and drags and strokes that keep a
 * design sensible.
 */
import { describe, expect, it } from 'vitest';
import { drawField } from '../../src/client/designer/draw';
import { walk } from '../../src/client/teams/svg';
import { DESIGN_LIMITS, legalityOf, linemenOf, moveLineman, moveMan, newDesign, parseNumber, routeShown, runPathShown, snapQb, snapSpot, thinPath, violationsOf, withNumber } from '../../src/league/adapt/design';
import { DESIGN_PRESETS } from '../../src/league/adapt/presets';
import { eligibilityMarks } from '../../src/client/designer/draw';
import { DEFAULT_FORMATION_RULES } from '../../engine/src';

describe('the designer field', () => {
  it('draws the line, the QB and five men to hit-test, each route, and no style or handler attributes', () => {
    const d = newDesign('user.1', 'pass', 'Name <b>as text</b>');
    d.men[0]!.route = { kind: 'library', id: 'go' };
    d.men[3]!.route = { kind: 'drawn', end: 'continue', points: [{ x: -8, y: 6 }, { x: 2, y: 10 }] };
    d.pass.reads = [3, 0];
    const nodes = walk(drawField(d, { selected: 3 }));
    expect(nodes.filter((n) => n.attrs['data-man'] !== undefined)).toHaveLength(5);
    expect(nodes.filter((n) => n.attrs['data-qb'] !== undefined)).toHaveLength(1);
    expect(nodes.filter((n) => n.tag === 'polyline' && String(n.attrs['class']).startsWith('dz-route'))).toHaveLength(2);
    expect(nodes.filter((n) => n.tag === 'rect' && n.attrs['class'] === 'dz-ol')).toHaveLength(5);
    expect(nodes.filter((n) => String(n.attrs['class']).startsWith('dz-read'))).toHaveLength(2);
    for (const n of nodes) for (const k of Object.keys(n.attrs)) expect(k).not.toMatch(/^(style|on)/i);
    // The name only ever goes in as an attribute value or text, never markup.
    expect(nodes.some((n) => n.tag === 'b')).toBe(false);
  });

  it('a run shows the carrier\'s path: the scheme\'s (dashed) until one is drawn', () => {
    const d = newDesign('user.2', 'run');
    const scheme = walk(drawField(d, { selected: null })).find((n) => String(n.attrs['class']).startsWith('dz-path'))!;
    expect(scheme.attrs['class']).toBe('dz-path scheme');
    expect(runPathShown(d)[0]).toEqual(d.men[d.run.carrier]!.at);
    d.run.path = [{ x: 3, y: -2 }, { x: 4, y: 3 }];
    expect(walk(drawField(d, { selected: null })).find((n) => String(n.attrs['class']).startsWith('dz-path'))!.attrs['class']).toBe('dz-path');
  });
});

describe('editing a design', () => {
  it('a dragged man snaps to half yards, on the line or a yard off it, on the field', () => {
    expect(snapSpot({ x: -10.3, y: -0.3 })).toEqual({ x: -10.5, y: 0 });
    expect(snapSpot({ x: 4.1, y: -0.7 })).toEqual({ x: 4, y: -1 });
    expect(snapSpot({ x: 40, y: -40 })).toEqual({ x: 22.6, y: -DESIGN_LIMITS.maxDepthYds });
    expect(snapSpot({ x: 0, y: 3 })).toEqual({ x: 0, y: 0 });
    expect(snapQb({ x: 0.2, y: 0 })).toEqual({ x: 0, y: -1 });
  });

  it('a drawn route (and the run path he carries) moves with its man; a library route is re-mirrored to his side', () => {
    let d = newDesign('user.3', 'pass');
    d.men[3]!.route = { kind: 'drawn', end: 'stop', points: [{ x: -8, y: 5 }] };
    d.men[0]!.route = { kind: 'library', id: 'out' };
    d = moveMan(d, 3, { x: -5, y: -1 });
    expect(d.men[3]!.route).toEqual({ kind: 'drawn', end: 'stop', points: [{ x: -5, y: 6.1 }] });
    // An out goes toward his sideline: left of the ball, it breaks left; moved right of the ball, right.
    expect(routeShown(d, 0).at(-1)!.x).toBeLessThan(d.men[0]!.at.x);
    d = moveMan(d, 0, { x: 15, y: 0 });
    expect(routeShown(d, 0).at(-1)!.x).toBeGreaterThan(15);
    expect(legalityOf(d)).toEqual([]);
  });

  it('a finger\'s trail becomes a few clean points, the end kept, no more than the limit', () => {
    const trail = Array.from({ length: 200 }, (_, i) => ({ x: i * 0.1, y: Math.min(10, i * 0.2) }));
    const p = thinPath(trail, { x: 0, y: 0 });
    expect(p.length).toBeGreaterThan(1);
    expect(p.length).toBeLessThanOrEqual(DESIGN_LIMITS.maxPoints);
    expect(p.at(-1)).toEqual({ x: 19.9, y: 10 });
  });
});

/**
 * All eleven in play (J, 2026-12-06: "offensive line out wide / swinging gate / eligible receivers - all in play ...
 * Maybe something signals legal vs not in real time with a list of why not."): linemen drawn to hit-test and drag,
 * an eligibility marker on everyone, the players a broken rule names lit, and the quick formations.
 */
describe('the designer: all eleven', () => {
  const preset = (id: string, kind: 'pass' | 'run' = 'pass') => DESIGN_PRESETS.find((p) => p.id === id)!.apply(newDesign('user.1', kind));
  const groups = (d: ReturnType<typeof newDesign>, s: Parameters<typeof drawField>[1] = { selected: null }) => walk(drawField(d, s));

  it('draws the five linemen as players to drag, each with his number, where the design puts them', () => {
    const d = moveLineman(newDesign('user.1', 'pass'), 4, { x: 14, y: -1 });
    const line = groups(d).filter((n) => n.attrs['data-line'] !== undefined);
    expect(line).toHaveLength(5);
    expect(String(line[4]!.attrs['transform'])).toMatch(/^translate\(14,/);
    const nums = groups(d).filter((n) => n.attrs['class'] === 'dz-olnum').map((n) => n.text);
    expect(nums).toEqual(['72', '66', '55', '64', '77']);
    // The others keep their spots; the line was drawn from the engine's and only the right tackle moved.
    expect(linemenOf(d).slice(0, 4).map((l) => l.at)).toEqual(linemenOf(newDesign('user.1', 'pass')).slice(0, 4).map((l) => l.at));
  });

  it('marks who may catch: ends and backs eligible, linemen not, a reported tackle R; house rules and rules turned off count', () => {
    const std = eligibilityMarks(newDesign('user.1', 'pass'));
    expect([0, 1, 2, 3, 4].map((i) => std[`ol${i}`])).toEqual(['ineligible', 'ineligible', 'ineligible', 'ineligible', 'ineligible']);
    expect(Object.keys(std).filter((k) => k.startsWith('m') && std[k] === 'eligible').length).toBeGreaterThanOrEqual(4);
    const te = eligibilityMarks(preset('tackleEligible'));
    expect(te['ol4']).toBe('reported');
    expect(te['m2']).toBe('ineligible'); // the 68 at tight end, covered and unreported
    const any = eligibilityMarks(newDesign('user.1', 'pass'), { ...DEFAULT_FORMATION_RULES, house: { ...DEFAULT_FORMATION_RULES.house, anyEligible: 'on' } });
    expect(Object.values(any).every((e) => e === 'eligible')).toBe(true);
    const noNumbers = eligibilityMarks(moveLineman(newDesign('user.1', 'pass'), 4, { x: 3.2, y: -1 }), { ...DEFAULT_FORMATION_RULES, rules: { ...DEFAULT_FORMATION_RULES.rules, numbers: 'off' } });
    expect(noNumbers['ol4']).toBe('eligible'); // off the line at the end, numbers not checked
    // Every player but the QB wears a marker on the field.
    expect(groups(newDesign('user.1', 'pass')).filter((n) => String(n.attrs['class']).startsWith('dz-elig'))).toHaveLength(10);
  });

  it('lights up the players a broken rule names, and only them', () => {
    const d = preset('tackleEligible');
    d.line![4]!.reported = false;
    const v = violationsOf(d).find((x) => x.rule === 'numbers')!;
    const lit = groups(d, { selected: null, highlight: v.players }).filter((n) => / hl\b/.test(String(n.attrs['class'])));
    expect(lit.map((n) => n.attrs['data-line'])).toEqual([4]);
    expect(groups(d).some((n) => / hl\b/.test(String(n.attrs['class'])))).toBe(false);
  });

  it('draws a lineman\'s route on a pass, never on a run', () => {
    const lm = (d: ReturnType<typeof newDesign>) => groups(d).filter((n) => n.tag === 'polyline' && String(n.attrs['class']).startsWith('dz-route lm'));
    expect(lm(preset('tackleEligible', 'pass'))).toHaveLength(1);
    expect(lm({ ...preset('tackleEligible', 'pass'), kind: 'run' })).toHaveLength(0);
  });

  it('every quick formation lines up legal under the standard rules, and puts linemen where it says', () => {
    for (const p of DESIGN_PRESETS) expect(violationsOf(p.apply(newDesign('user.1', 'pass'))), p.id).toEqual([]);
    expect(linemenOf(preset('tacklesWide')).map((l) => l.at.x)).toEqual([-10, -1.6, 0, 1.6, 10]);
    expect(preset('standard').line).toBeUndefined();
    expect(preset('directSnap').kind).toBe('run');
    expect(preset('empty').men.every((m) => m.at.y >= -1)).toBe(true);
  });

  it('a typed number is one or two digits, else the usual one; setting it back drops it', () => {
    expect(parseNumber(' 68 ')).toBe(68);
    expect(parseNumber('7')).toBe(7);
    expect(parseNumber('')).toBeUndefined();
    expect(parseNumber('100')).toBeUndefined();
    expect(parseNumber('6a')).toBeUndefined();
    const plain: { at: { x: number; y: number }; route: null; number?: number } = { at: { x: 0, y: 0 }, route: null };
    const m = withNumber(plain, 68);
    expect(m.number).toBe(68);
    expect('number' in withNumber(m, undefined)).toBe(false);
  });
});
