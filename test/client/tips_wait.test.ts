/** The box every wait shows (src/client/tips/wait.ts): when its words change, and that it lets go. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakePage, type FakeNode } from './fake_dom';
import { beforeGame, holdMs, TIP_BOX, tipBox, waitCard } from '../../src/client/tips/wait';
import { TIPS } from '../../src/client/tips/list';

/** Long enough for any tip to give way to the next. */
const LONGEST = Math.max(...TIPS.map((t) => holdMs(t))) + 2 * TIP_BOX.lookMs;

/** Each test starts later than the one before ended: the fake clock begins at 0 every time, the page's never goes back. */
let base = 0;
let page: ReturnType<typeof fakePage>;
const text = (n: FakeNode, c: string): string => n.byClass(c)[0]!.textContent;
const at = (n: HTMLElement): FakeNode => n as unknown as FakeNode;

beforeEach(() => { vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'performance', 'Date'] }); page = fakePage(); vi.advanceTimersByTime((base += 120_000)); });
afterEach(() => { page.restore(); vi.unstubAllGlobals(); vi.useRealTimers(); });

describe('a wait', () => {
  it('leaves time to read each tip: at least 2.5 words of it a second, and never under 6 seconds', () => {
    for (const t of TIPS) { expect(holdMs(t)).toBeGreaterThanOrEqual(6000); expect(holdMs(t)).toBeLessThan(15_000); expect(`${t.text} ${t.where}`.split(/\s+/).length / (holdMs(t) / 1000)).toBeLessThan(2.8); }
  });

  it('changes the tip and the line only when the time is up, and shows no line when there is none', () => {
    const lines = ['a', 'b'], box = at(tipBox(() => lines));
    page.app.appendChild(box);
    const first = text(box, 'tip-text'), line = text(box, 'tip-follow'), tip = TIPS.find((t) => t.text === first)!;
    expect(text(box, 'tip-where')).toBe(tip.where);
    vi.advanceTimersByTime(holdMs(tip) - 2 * TIP_BOX.lookMs);
    expect(text(box, 'tip-text')).toBe(first);
    vi.advanceTimersByTime(3 * TIP_BOX.lookMs);
    expect(text(box, 'tip-text')).not.toBe(first);
    expect(text(box, 'tip-follow')).not.toBe(line);
    lines.length = 0;
    vi.advanceTimersByTime(LONGEST);
    expect(box.byClass('tip-follow')[0]!.hidden).toBe(true);
    expect(at(tipBox()).byClass('tip-follow')[0]!.hidden).toBe(true);
  });

  it('a page drawn again keeps the tip that is up; a later wait opens on another', () => {
    const one = at(tipBox());
    page.app.appendChild(one);
    vi.advanceTimersByTime(1000);
    const said = text(one, 'tip-text');
    one.remove();
    expect(text(at(tipBox()), 'tip-text')).toBe(said);
    vi.advanceTimersByTime(TIP_BOX.carryMs + 1000);
    expect(text(at(tipBox()), 'tip-text')).not.toBe(said);
  });

  it('two boxes on one page change together', () => {
    const a = at(tipBox()), b = at(tipBox());
    page.app.appendChild(a); page.app.appendChild(b);
    const first = text(a, 'tip-text');
    expect(text(b, 'tip-text')).toBe(first);
    vi.advanceTimersByTime(LONGEST);
    expect(text(a, 'tip-text')).not.toBe(first);
    expect(text(b, 'tip-text')).toBe(text(a, 'tip-text'));
  });

  it('stops its timer once it has left the page', () => {
    const box = at(tipBox());
    page.app.appendChild(box);
    vi.advanceTimersByTime(1000);
    expect(vi.getTimerCount()).toBe(1);
    box.remove();
    vi.advanceTimersByTime(1000);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('fades new words in, and with reduced motion only changes them', () => {
    for (const still of [false, true]) {
      vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('reduced-motion') && still }));
      const box = at(tipBox()), fades: unknown[] = [];
      page.app.appendChild(box);
      for (const n of box.all()) (n as unknown as { animate: (...a: unknown[]) => void }).animate = (...a) => void fades.push(a);
      vi.advanceTimersByTime(LONGEST);
      expect(fades.length > 0).toBe(!still);
      box.remove();
      vi.advanceTimersByTime(3000);
    }
  });

  it('a line that can’t be worked out never stops the wait', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(at(tipBox(() => { throw new Error('no'); })).byClass('tip-follow')[0]!.hidden).toBe(true);
    warn.mockRestore();
  });

  it('before a game the card is drawn first, one game a tap, and it goes even when the game can’t start', () => {
    let paint: (() => void)[] = [], started = 0;
    vi.stubGlobal('requestAnimationFrame', (f: () => void) => { paint.push(f); return 0; });
    const later: (() => void)[] = [];
    vi.stubGlobal('setTimeout', (f: () => void) => { later.push(f); return 0; });
    const go = (): void => { started++; throw new Error('no field'); };
    beforeGame(go);
    beforeGame(go);
    expect([started, page.body.byClass('wait-card').length, page.body.byClass('wait-bar')[0]!.hidden]).toEqual([0, 1, true]);
    for (const f of paint) f();
    paint = [];
    expect(() => later.forEach((f) => f())).toThrow('no field');
    expect([started, page.body.byClass('wait-card').length]).toEqual([1, 0]);
    beforeGame(() => { started++; });
    for (const f of paint) f();
    later.at(-1)!();
    expect(started).toBe(2);
  });

  it('a wait of its own says what it is doing and how far it is, then goes', () => {
    const c = waitCard(), card = page.body.byClass('wait-card')[0]!;
    c.tell('Getting the league ready', 0.25);
    expect(text(card, 'wait-title')).toBe('Getting the league ready');
    expect(card.byClass('wait-bar')[0]!.value).toBe(0.25);
    c.close();
    expect(page.body.byClass('wait-card').length).toBe(0);
  });
});
