import { describe, expect, it } from 'vitest';
import {
  captureParts, numberKeys, restorePass, scrollFits, stackBack, stackGo, stackLeft, stackOf, stackSwap, VIEW_STATE, type Part,
} from '../../src/client/nav/view_state';

/** A fake page: a sortable table and a scroll box that only takes once its content is tall enough. */
function fakePage() {
  const s = { sort: null as { col: number; dir: string } | null, scroll: 0, tall: 0, redraws: 0 };
  const table: Part = { get: () => ({ sort: s.sort }), set: (v) => { s.sort = (v as { sort: typeof s.sort }).sort; s.redraws++; } };
  const scroller: Part = {
    get: () => s.scroll,
    set: (v, last) => { const y = scrollFits(v as number, s.tall, last); if (y === null) return false; s.scroll = y; return true; },
  };
  return { s, parts: new Map<string, Part>([['table', table], [VIEW_STATE.windowKey, scroller]]) };
}

describe('view state: where you were on a page', () => {
  it('numbers repeated keys in page order', () => {
    expect(numberKeys(['table', 'chips', 'table', 'table'])).toEqual(['table', 'chips', 'table#1', 'table#2']);
  });

  it('a scroll waits until the content reaches it, and on the last try goes as far as there is', () => {
    expect(scrollFits(0, 0)).toBe(0);
    expect(scrollFits(900, 400)).toBeNull();
    expect(scrollFits(900, 400, true)).toBe(400);
    expect(scrollFits(900, 1200)).toBe(900);
  });

  it('a table sorted and scrolled 3/4 down comes back sorted and scrolled, the scroll once the rows are in', () => {
    const before = fakePage();
    before.s.sort = { col: 7, dir: 'desc' }; before.s.tall = 4000; before.s.scroll = 3000;
    const saved = captureParts(before.parts);
    expect(saved.parts).toEqual({ table: { sort: { col: 7, dir: 'desc' } }, [VIEW_STATE.windowKey]: 3000 });

    // The page comes back empty (rows load late): the sort takes at once, the scroll waits.
    const after = fakePage(), done = new Set<string>();
    expect(restorePass(saved, () => after.parts, done)).toEqual([VIEW_STATE.windowKey]);
    expect(after.s.sort).toEqual({ col: 7, dir: 'desc' });
    expect(after.s.scroll).toBe(0);
    // Next frame the rows are in: the scroll lands. Nothing is set twice.
    after.s.tall = 4000;
    expect(restorePass(saved, () => after.parts, done)).toEqual([]);
    expect(after.s.scroll).toBe(3000);
    expect(after.s.redraws).toBe(1);
  });

  it('parts not on the page yet wait; the window scroll goes last, after what changes the height', () => {
    const order: string[] = [];
    const part = (k: string): Part => ({ get: () => k, set: () => { order.push(k); } });
    const saved = { parts: { [VIEW_STATE.windowKey]: 10, a: 1, b: 2 } };
    const done = new Set<string>();
    const left = restorePass(saved, () => new Map([[VIEW_STATE.windowKey, part('w')], ['a', part('a')]]), done);
    expect(order).toEqual(['a', 'w']);
    expect(left).toEqual(['b']);
  });

  it('asks for the page again after a part that took (setting a filter redraws the rest)', () => {
    let gen = 0;
    const seen: number[] = [];
    const page = (): Map<string, Part> => {
      const g = gen;
      return new Map<string, Part>([
        ['filters', { get: () => 0, set: () => { gen++; } }],
        ['table', { get: () => 0, set: () => { seen.push(g); } }],
      ]);
    };
    restorePass({ parts: { filters: 1, table: 1 } }, page, new Set());
    expect(seen).toEqual([1]);
  });

  it('a stack of pages remembers how each was left; back lands on it, a tab swap keeps nothing', () => {
    const v1 = { parts: { '@window': 1200 } }, v2 = { parts: { table: { sort: null } } };
    let s = stackOf('story');
    s = stackGo(s, 'people', v1);
    s = stackGo(s, 'player', v2);
    expect(s.stack).toEqual(['story', 'people', 'player']);
    const b = stackBack(s);
    expect(b.s.stack).toEqual(['story', 'people']);
    expect(b.view).toBe(v2);
    expect(stackBack(s, 0).view).toBe(v1);
    expect(stackBack(stackOf('story')).view).toBeNull();
    expect(stackSwap(b.s, 'trends').views).toEqual([v1, null]);
    // A host keeping the section (to come back from another screen) gets the top page as it looks now.
    expect(stackLeft(s, v1).views).toEqual([v1, v2, v1]);
  });
});
