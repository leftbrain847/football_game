import { describe, expect, it } from 'vitest';
import { STAR_STYLES } from '../../../engine/src/config/next/st';
import { STAR_CALLOUTS, STAR_TAG, STAR_WORDS, edgeTag, placeTags, starCallout, starTags } from '../../../src/game/next/st';
import type { PlayState } from '../../../engine/src';

const disks = [{ id: 'o5', side: 'offense', star: 'power', pos: { x: 26, y: 24 } }, { id: 'o1', side: 'offense', pos: { x: 5, y: 29 } }, { id: 'd8', side: 'defense', star: 'ballHawk', pos: { x: 26, y: 40 } }] as unknown as PlayState['disks'];

describe('star tags and words (next gameplay, ST)', () => {
  it('every style has a name and a way to beat it', () => {
    for (const s of STAR_STYLES) { expect(STAR_WORDS[s].name).toBeTruthy(); expect(STAR_WORDS[s].beat).toBeTruthy(); }
  });
  it('tags only the stars, only before the snap, and says how to beat the other team’s', () => {
    const jersey = (id: string) => (id === 'o5' ? 22 : null);
    expect(starTags({ phase: 'presnap', disks, losY: 30 }, 'offense', jersey)).toEqual([
      { id: 'o5', lines: ['★ #22 Power back'], below: true },
      { id: 'd8', lines: ['★ Ball hawk', 'Throw quick and hard'], below: false },
    ]);
    expect(starTags({ phase: 'presnap', disks, losY: 30 }, 'defense', jersey)[0]!.lines).toHaveLength(2);
    expect(starTags({ phase: 'presnap', disks, losY: 30 }, null, jersey).every((t) => t.lines.length === 1)).toBe(true);
    expect(starTags({ phase: 'live', disks, losY: 30 }, 'offense', jersey)).toEqual([]);
  });
  it('a callout is good for the side that did it', () => {
    const e = { type: 'star', style: 'power', playerId: 'o5', otherId: 'd8', timeMs: 1 } as const;
    expect(starCallout([e], 'offense')).toEqual({ text: STAR_CALLOUTS.power, tone: 'good' });
    expect(starCallout([e], 'defense')!.tone).toBe('bad');
    expect(starCallout([{ ...e, style: 'hammer' }], 'defense')).toEqual({ text: STAR_CALLOUTS.hammer, tone: 'good' });
    expect(starCallout([], 'offense')).toBeNull();
  });
  it('a man wide of the screen gets an arrow at its edge, one above or below it no tag', () => {
    const tag = { id: 'o1', lines: ['★ Burner', 'Keep a man deep'], below: false }, at = (x: number, y: number) => edgeTag({ x, y }, tag, 390, 844);
    expect(at(200, 400)).toEqual({ x: 200, y: 400, lines: tag.lines, below: false, edge: false });
    expect(at(-300, 400)).toEqual({ x: 0, y: 400, lines: ['◂ ★ Burner', 'Keep a man deep'], below: false, edge: true });
    expect(at(900, 400)).toEqual({ x: 390, y: 400, lines: ['★ Burner ▸', 'Keep a man deep'], below: false, edge: true });
    expect(at(200, -5)).toBeNull();
    expect(at(200, 900)).toBeNull();
  });
  it('tags stay on the screen and off each other', () => {
    const t = (x: number, y: number) => ({ x, y, w: 120, h: 34, lines: ['a', 'b'] });
    const out = placeTags([t(10, 200), t(30, 205), t(60, 198), t(385, 200)], 390);
    for (const b of out) { expect(b.x).toBeGreaterThanOrEqual(STAR_TAG.edgePx); expect(b.x + b.w).toBeLessThanOrEqual(390 - STAR_TAG.edgePx); }
    expect(placeTags([{ ...t(200, 100), below: true }], 390)[0]).toMatchObject({ y: 100, at: { x: 200, y: 100 } });
    expect(placeTags([t(200, 10), t(200, 300), { ...t(200, 840), below: true }], 390, STAR_TAG, 844).map((b) => b.at.y)).toEqual([300]);
    out.forEach((a, i) => out.slice(i + 1).forEach((b) => expect(a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h).toBe(false)));
  });
});
