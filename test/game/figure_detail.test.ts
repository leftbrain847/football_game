import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { DEFAULT_FIGURE_DETAIL, FIGURE_DETAILS, detailScratch, pickDetails, screenShare, wantedDetail, type DetailAsk, type FigureDetailConfig } from '../../src/game/figure_detail';
import { figureLooksOf } from '../../src/game/figure_look';
import { faceSpec } from '3d_engine/faces.js';

const C = DEFAULT_FIGURE_DETAIL;
// 3d_engine 0.46's football body per level (Lane F bench, triangles): near 31.6k, mid 13.5k, far 4.4k.
const TRIS = { near: 31_600, mid: 13_500, far: 4_400 };
const ask = (share: number, prev: DetailAsk['prev'] = null): DetailAsk => ({ share, prev, tris: TRIS });

describe('screenShare', () => {
  it('is the figure over the view height at his distance', () => {
    // 90° fov at 1 m: the view is 2 m tall.
    expect(screenShare(1, 1, 90)).toBeCloseTo(0.5, 6);
    expect(screenShare(1.86, 10, 50)).toBeCloseTo(1.86 / (2 * 10 * Math.tan((25 * Math.PI) / 180)), 6);
    expect(screenShare(1.86, 0, 50)).toBe(Infinity);
  });

  it("the thresholds are 3d_engine's phone metres (near < 6 m, mid < 20 m) through a 50° lens", () => {
    expect(screenShare(C.heightM, 6, 50)).toBeCloseTo(C.near, 2);
    expect(screenShare(C.heightM, 20, 50)).toBeCloseTo(C.mid, 2);
  });

  it('a long lens far back draws a man as big as a wide lens near (why levels are not metres)', () => {
    // 60 m back on a 14° lens (a Tight broadcast shot) draws him as big as 17 m away through 50°.
    const tv = screenShare(C.heightM, 60, 14), near = screenShare(C.heightM, 17, 50);
    expect(tv / near).toBeGreaterThan(0.9);
    expect(tv / near).toBeLessThan(1.1);
    // 3d_engine's metres rule puts him at its far level; by share he is mid.
    expect(wantedDetail(tv, null)).toBe('mid');
  });
});

describe('wantedDetail', () => {
  it('goes finer as he is drawn bigger', () => {
    expect(wantedDetail(0.01, null)).toBe('far');
    expect(wantedDetail(C.mid, null)).toBe('mid');
    expect(wantedDetail(C.near, null)).toBe('near');
    expect(wantedDetail(0.99, null)).toBe('near'); // close is off until the close-zoom PR
  });

  it('holds a finer level a little under its threshold, then lets go', () => {
    expect(wantedDetail(C.near * 0.9, 'near')).toBe('near');
    expect(wantedDetail(C.near * 0.8, 'near')).toBe('mid');
    expect(wantedDetail(C.mid * 0.9, 'mid')).toBe('mid');
    expect(wantedDetail(C.mid * 0.5, 'mid')).toBe('far');
    // Going finer never waits.
    expect(wantedDetail(C.near, 'far')).toBe('near');
  });

  it('close is picked only when it is on (the close-zoom seam)', () => {
    const on: FigureDetailConfig = { ...C, close: { ...C.close, on: true } };
    expect(wantedDetail(C.close.share, null, on)).toBe('close');
    expect(wantedDetail(C.close.share, null)).toBe('near');
    expect(wantedDetail(C.near, 'close')).toBe('near');
  });
});

describe('pickDetails', () => {
  it('gives each the level he wants when the budget allows', () => {
    expect(pickDetails([ask(C.near * 1.1), ask(C.mid * 1.2), ask(0.01)])).toEqual(['near', 'mid', 'far']);
  });

  it('keeps all 22 under the phone budget, the biggest on screen finest', () => {
    // A Tight shot: every man drawn big enough for near; 22 near would be 695k triangles.
    const shares = Array.from({ length: 22 }, (_, i) => C.near * 1.5 - i * 0.005);
    const got = pickDetails(shares.map((s) => ask(s)));
    const tris = got.reduce((s, d) => s + TRIS[d as keyof typeof TRIS], 0);
    expect(tris).toBeLessThanOrEqual(C.trisBudget.phone);
    expect(got[0]).toBe('near');
    // Never a finer man drawn smaller than a coarser one.
    for (let i = 1; i < got.length; i++) expect(FIGURE_DETAILS.indexOf(got[i]!)).toBeGreaterThanOrEqual(FIGURE_DETAILS.indexOf(got[i - 1]!));
    // The desktop budget takes more near.
    const desk = pickDetails(shares.map((s) => ask(s)), 'desktop');
    expect(desk.filter((d) => d === 'near').length).toBeGreaterThan(got.filter((d) => d === 'near').length);
  });

  it('is the same whatever order the figures come in', () => {
    const shares = [0.2, 0.01, 0.3, 0.07, 0.17, 0.25, 0.22, 0.19, 0.18, 0.21, 0.24, 0.23];
    const a = pickDetails(shares.map((s) => ask(s)), 'phone', { ...C, trisBudget: { phone: 150_000, desktop: 0 } });
    const order = shares.map((_, i) => i).reverse();
    const b = pickDetails(order.map((i) => ask(shares[i]!)), 'phone', { ...C, trisBudget: { phone: 150_000, desktop: 0 } });
    expect(order.map((_, k) => b[order.indexOf(k)])).toEqual(a);
  });

  it('a kit with no costs is never held back; at most close.max close', () => {
    const on: FigureDetailConfig = { ...C, close: { ...C.close, on: true } };
    const free = [0.9, 0.8, 0.4].map((share) => ({ share, prev: null, tris: {} }));
    expect(pickDetails(free, 'phone', on)).toEqual(['close', 'near', 'near']);
  });

  it('far alone over the budget leaves everyone far', () => {
    expect(pickDetails([ask(0.5), ask(0.5)], 'phone', { ...C, trisBudget: { phone: 1000, desktop: 1000 } })).toEqual(['far', 'far']);
  });
});

describe('figureLooksOf', () => {
  it("takes each known man's skin from his face, and keeps who he is", () => {
    const face = faceSpec(7, { age: 25, build: 'big' });
    const looks = figureLooksOf({ o0: 'p1', d3: 'p2' }, (id) => (id === 'p1' ? face : null));
    expect(looks['o0']).toEqual({ personId: 'p1', skin: face.colors['skin']!.toLowerCase() });
    expect(looks['d3']).toEqual({ personId: 'p2' });
    expect(looks['o1']).toBeUndefined();
  });
});

describe('not tied to football', () => {
  it('the detail and look rules import no sport, engine or browser code', () => {
    const detail = readFileSync('src/game/figure_detail.ts', 'utf8');
    expect(detail).not.toMatch(/^import /m);
    const look = readFileSync('src/game/figure_look.ts', 'utf8');
    expect(look.match(/^import .*$/gm)).toEqual(["import type { FaceSpec } from '../franchise';"]);
  });
});

describe('pickDetails under a full budget (no flicker)', () => {
  // Room for one man at near (the rest far): two of nearly the same size.
  const one: FigureDetailConfig = { ...C, trisBudget: { phone: TRIS.far * 2 + (TRIS.near - TRIS.far), desktop: 0 } };
  it('the man who has the level keeps it against one a little bigger', () => {
    expect(pickDetails([ask(0.4, 'near'), ask(0.41, 'far')], 'phone', one)).toEqual(['near', 'far']);
    expect(pickDetails([ask(0.41, 'far'), ask(0.4, 'near')], 'phone', one)).toEqual(['far', 'near']);
    // Frame after frame with sizes swapping back and forth inside the hold: no trade.
    let prev: [DetailAsk['prev'], DetailAsk['prev']] = ['near', 'far'];
    for (let k = 0; k < 20; k++) {
      const a = k % 2 ? 0.4 : 0.42, b = k % 2 ? 0.42 : 0.4;
      const got = pickDetails([ask(a, prev[0]), ask(b, prev[1])], 'phone', one);
      expect(got).toEqual(['near', 'far']);
      prev = [got[0]!, got[1]!];
    }
  });

  it('a newcomer drawn hold bigger takes it', () => {
    expect(pickDetails([ask(0.4, 'near'), ask(0.4 * (1 + C.hold) + 0.01, 'far')], 'phone', one)).toEqual(['far', 'near']);
  });

  it('reuses its scratch arrays', () => {
    const sc = detailScratch();
    const a = pickDetails([ask(0.4), ask(0.01)], 'phone', C, sc);
    expect(a).toBe(sc.out);
    expect(pickDetails([ask(0.01)], 'phone', C, sc)).toEqual(['far']);
  });
});
