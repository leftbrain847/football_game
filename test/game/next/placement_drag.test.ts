/** The drag's rules, then the drag through the game screen itself (harness: ../tap_screen_harness.ts), on and off. */
import { describe, expect, it } from 'vitest';
import { dotsNow, hooks, live, press, rec, screenAt, settle, thrown, wait } from '../tap_screen_harness';
import { DEFAULT_TAP_THROW as TAP } from '../../../src/game/tap_throw';
import { DEFAULT_PLACEMENT_DRAG as D, placementOffset, placementSpot, placementWords, PLACEMENT_HELP, PLACEMENT_HINT } from '../../../src/game/next/placement_drag';
import { controlsHelp } from '../../../src/game/help';
import { NEXT_STORE } from '../../../src/client/game/next/panel';

describe('the drag', () => {
  it('counts only past the slop, then grows from the least to the most and stops there', () => {
    expect(placementOffset(TAP.slopPx, 0, TAP.slopPx, 0)).toBeNull();
    const at = (px: number) => Math.hypot(...Object.values(placementOffset(px, 0, TAP.slopPx, 0)!) as [number, number]);
    expect(at(TAP.slopPx + 0.001)).toBeCloseTo(D.minYds, 3);
    expect(at(D.fullPx)).toBeCloseTo(D.maxYds, 9);
    expect(at(D.fullPx * 5)).toBeCloseTo(D.maxYds, 9);
    expect(at(40)).toBeGreaterThan(at(25));
  });
  it('goes the way the finger does on the field, whichever way the camera is turned', () => {
    const up = placementOffset(0, -100, TAP.slopPx, 0)!;
    expect([up.x, up.y]).toEqual([expect.closeTo(0, 9), expect.closeTo(D.maxYds, 9)]);
    const turned = placementOffset(0, -100, TAP.slopPx, 90)!;
    expect(Math.abs(turned.x)).toBeCloseTo(D.maxYds, 9);
    expect(turned.y).toBeCloseTo(0, 9);
  });
  it('stays inside the sidelines', () => {
    expect(placementSpot({ x: 0.6, y: 20 }, { x: -2, y: 1 }, 53)).toEqual({ x: D.sidelineYds, y: 21 });
    expect(placementSpot({ x: 52.8, y: 20 }, { x: 2, y: 1 }, 53)).toEqual({ x: 53 - D.sidelineYds, y: 21 });
  });
  it('is in the help sheet for touch while it is on, and nothing else there changes', () => {
    const rows = (placement?: boolean, mode: 'touch' | 'keys' = 'touch') => controlsHelp(mode, undefined, undefined, undefined, { placement }).flatMap((s) => s.rows);
    expect(rows()).not.toContainEqual(PLACEMENT_HELP);
    expect(rows(true).filter((r) => r.action !== PLACEMENT_HELP.action)).toEqual(rows());
    expect(rows(true)).toContainEqual(PLACEMENT_HELP);
    expect(rows(true, 'keys')).toEqual(rows(false, 'keys'));
  });
  it('says what it was in a word or two', () => {
    expect(placementWords(undefined)).toBe('');
    expect(placementWords({ kind: 'side', height: 'chest', asked: false })).toBe('');
    expect(placementWords({ kind: 'side', height: 'low', asked: false })).toBe('Low');
    expect(placementWords({ kind: 'backShoulder', height: 'high', asked: true })).toBe('Back shoulder, high');
    expect(placementWords({ kind: 'lead', height: 'chest', asked: true })).toBe('Lead');
  });
});

describe.each([[390, 844], [844, 390]])('on the game screen (%i x %i)', (w, h) => {
  const turnOn = (off: string[] = []) => {
    localStorage.setItem(NEXT_STORE.key, JSON.stringify({ on: true, off }));
    Object.assign(window, { localStorage });
  };
  const onScreen = () => dotsNow().find((d) => { const s = screenAt(d.at); return s.x > 60 && s.x < w - 60 && s.y > 120 && s.y < h - 120; }) ?? dotsNow()[2]!;
  const dotOf = (id: string) => dotsNow().find((d) => d.receiverId === id)!;

  it('a drag off a dot throws a touch pass that far off it as the finger lifts', async () => {
    turnOn();
    await live(w, h);
    const d = onScreen(), s = screenAt(d.at), f = press(s);
    f.move(s.x + 20, s.y);
    f.move(s.x + 100, s.y);
    await wait(120);
    expect(thrown()).toEqual([]);
    const now = dotOf(d.receiverId);
    f.up();
    await settle();
    expect(thrown()).toEqual([{ type: 'throwAt', x: expect.closeTo(now.at.x + D.maxYds, 6), y: expect.closeTo(now.at.y, 6), style: 'touch' }]);
    expect(rec.hints.some((t) => /Lead|Back shoulder|Away/.test(t))).toBe(true);
  });

  it('up the screen is up the field, and a second finger does not take the drag over', async () => {
    turnOn();
    await live(w, h);
    const d = onScreen(), s = screenAt(d.at), f = press(s);
    f.move(s.x, s.y - 100);
    const other = press({ x: s.x + 5, y: s.y });
    other.move(s.x + 90, s.y);
    other.up();
    const now = dotOf(d.receiverId);
    f.up();
    await settle();
    expect(thrown()).toEqual([{ type: 'throwAt', x: expect.closeTo(now.at.x, 6), y: expect.closeTo(now.at.y + D.maxYds, 6), style: 'touch' }]);
  });

  it('dragged and held it leaves as one bullet, and the lift adds nothing', async () => {
    turnOn();
    await live(w, h);
    const s = screenAt(onScreen().at), f = press(s);
    f.move(s.x - 50, s.y);
    await wait(D.bulletMs - 60);
    expect(thrown()).toEqual([]);
    await wait(160);
    expect(thrown()).toEqual([expect.objectContaining({ type: 'throwAt', style: 'bullet' })]);
    f.up();
    await settle();
    expect(thrown()).toHaveLength(1);
  });

  it('brought back to where it landed, or begun on open field, it throws nothing', async () => {
    turnOn();
    await live(w, h);
    const s = screenAt(onScreen().at), f = press(s);
    f.move(s.x + 60, s.y);
    f.move(s.x + 3, s.y);
    f.up();
    await settle();
    expect(thrown()).toEqual([]);
    const clear = (x: number, y: number) => dotsNow().every((d) => Math.hypot(screenAt(d.at).x - x, screenAt(d.at).y - y) > TAP.dotRadiusPx + 10);
    const xs = [0.2, 0.35, 0.5, 0.65], ys = [0.15, 0.2, 0.25, 0.3, 0.35, 0.5];
    const open = xs.flatMap((x) => ys.map((y) => ({ x: x * w, y: y * h }))).find((q) => clear(q.x, q.y))!;
    expect(open).toBeDefined();
    const g = press(open);
    g.move(open.x + 60, open.y);
    g.up();
    await settle();
    expect(thrown()).toEqual([]);
  });

  it('a plain tap sends the dot itself', async () => {
    turnOn();
    await live(w, h);
    const d = onScreen();
    press(screenAt(d.at)).up();
    await settle();
    expect(thrown()).toEqual([{ type: 'throwAt', x: d.at.x, y: d.at.y, style: 'touch' }]);
    expect(hooks.play().phase).toBe('live');
  });

  it('says so as he drops back, only while it is on', async () => {
    turnOn();
    await live(w, h);
    expect(rec.hints).toContain(PLACEMENT_HINT);
  });

  it('with the feature off a drag throws nothing', async () => {
    turnOn(['qb']);
    rec.hints.length = 0;
    await live(w, h);
    expect(rec.hints).not.toContain(PLACEMENT_HINT);
    expect(rec.hints).toContain('Throw when a dot lights up');
    const s = screenAt(onScreen().at), f = press(s);
    f.move(s.x + 60, s.y);
    await wait(D.bulletMs + 100);
    f.up();
    await settle();
    expect(thrown()).toEqual([]);
  });
});
