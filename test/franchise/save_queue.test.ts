import { describe, expect, it } from 'vitest';
import { saveQueue } from '../../src/client/franchise/save_queue';

/** A slot whose every write takes a turn, and the state on screen. */
function desk() {
  let state = 'a', dirty = false, writing = 0, most = 0, fail = false;
  const slot: string[] = [], said: (string | null)[] = [], waits: (() => void)[] = [];
  const save = saveQueue<string>({
    current: () => state,
    write: async (s) => {
      writing++; most = Math.max(most, writing);
      await new Promise<void>((ok) => waits.push(ok));
      writing--;
      if (fail) throw new Error('out of room');
      slot.push(s);
    },
    clean: () => { dirty = false; },
    ended: (e) => said.push(e),
  });
  return {
    save, slot, said, edit: (s: string) => { state = s; dirty = true; }, isDirty: () => dirty, most: () => most, failing: (v: boolean) => { fail = v; },
    /** The write under way finishes. */
    land: async () => { waits.shift()!(); await new Promise((ok) => setTimeout(ok, 0)); },
  };
}

describe('one save at a time', () => {
  it('a save asked for during another waits, then writes the newest state; never two at once', async () => {
    const d = desk();
    d.edit('b'); const first = d.save();
    d.edit('c'); const second = d.save();
    await d.land(); await d.land();
    expect(await first).toBe(true); expect(await second).toBe(true);
    expect(d.slot).toEqual(['b', 'c']);
    expect(d.most()).toBe(1);
    expect(d.isDirty()).toBe(false);
  });
  it('an edit made while a save runs is still unsaved when it ends', async () => {
    const d = desk();
    d.edit('b'); const s = d.save();
    d.edit('c');
    await d.land(); await s;
    expect(d.slot).toEqual(['b']);
    expect(d.isDirty()).toBe(true);
  });
  it('a failed save says so, keeps the change unsaved, and the next one works', async () => {
    const d = desk();
    d.failing(true); d.edit('b');
    const s = d.save(); await d.land();
    expect(await s).toBe(false);
    expect(d.said).toEqual(['out of room']);
    expect(d.isDirty()).toBe(true);
    d.failing(false);
    const t = d.save(); await d.land();
    expect(await t).toBe(true);
    expect(d.slot).toEqual(['b']);
    expect(d.isDirty()).toBe(false);
  });
});
