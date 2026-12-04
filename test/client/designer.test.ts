/**
 * The play designer's field drawing (src/client/designer/draw.ts) and the editing steps the screen takes
 * (src/league/adapt/design.ts): SVG as data with no style or handler attributes, and drags and strokes that keep a
 * design sensible.
 */
import { describe, expect, it } from 'vitest';
import { drawField } from '../../src/client/designer/draw';
import { walk } from '../../src/client/teams/svg';
import { DESIGN_LIMITS, legalityOf, moveMan, newDesign, routeShown, runPathShown, snapQb, snapSpot, thinPath } from '../../src/league/adapt/design';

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
