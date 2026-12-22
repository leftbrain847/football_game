import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { actOnSecondFinger, SECOND_FINGER } from '../../src/client/game/second_finger';

/** A button with listeners as the DOM calls them at the target: capture first, then the rest in order. */
function button() {
  const on: { type: string; f: (e: never) => void; capture: boolean }[] = [];
  const el = { addEventListener: (type: string, f: (e: never) => void, capture = false) => void on.push({ type, f, capture }) } as unknown as HTMLElement;
  const send = (type: string, props: Record<string, unknown> = {}) => {
    let stopped = false;
    const e = { ...props, stopImmediatePropagation: () => { stopped = true; }, preventDefault: () => {} } as never;
    for (const l of [...on.filter((x) => x.capture), ...on.filter((x) => !x.capture)]) if (l.type === type && !stopped) l.f(e);
  };
  return { el, send };
}

describe('a button tapped while a thumb holds the stick', () => {
  beforeEach(() => void vi.useFakeTimers({ toFake: ['performance', 'setTimeout'] }));
  afterEach(() => void vi.useRealTimers());
  const set = () => {
    const act = vi.fn(), b = button();
    b.el.addEventListener('click', act as never);
    actOnSecondFinger(b.el, act);
    return { act, send: b.send };
  };

  it('the second finger acts as it lands, once, even if a click follows', () => {
    const { act, send } = set();
    send('pointerdown', { isPrimary: false, pointerType: 'touch' });
    expect(act).toHaveBeenCalledTimes(1);
    send('click');
    expect(act).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(SECOND_FINGER.echoMs + 1);
    send('click');
    expect(act).toHaveBeenCalledTimes(2);
  });

  it('a lone finger, the mouse and the keyboard act through click, once', () => {
    for (const pointer of [{ isPrimary: true, pointerType: 'touch' }, { isPrimary: true, pointerType: 'mouse' }, null]) {
      const { act, send } = set();
      if (pointer) send('pointerdown', pointer);
      expect(act).not.toHaveBeenCalled();
      send('click');
      expect(act).toHaveBeenCalledTimes(1);
    }
  });
});
