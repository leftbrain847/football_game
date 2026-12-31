/** The move to try, on the game screen's own help line (src/game/next/tips.ts). */
import { describe, expect, it } from 'vitest';
import { lineUp, live, press, rec, settle } from '../tap_screen_harness';
import { TIPS_CHOICE } from '../../../src/client/tips_choice';
import { parseTips, TIPS } from '../../../src/game/next/tips';

const kept = (used: string[], more: Record<string, string> = {}) => {
  rec.hints.length = 0;
  for (const [k, v] of Object.entries({ [TIPS.key]: JSON.stringify({ used, seen: {} }), ...more })) localStorage.setItem(k, v);
  Object.assign(window, { localStorage });
};
const tip = (id: string) => TIPS.list.find((t) => t.id === id)!;

describe('at the line', () => {
  it('a first game says how to hike and throw, as before', async () => {
    kept([]);
    await lineUp();
    expect(rec.hints.at(-1)).toMatch(/Tap HIKE|to throw/);
  });

  it('once you have thrown in an earlier game it names a move you have not used', async () => {
    kept(['throw', 'bullet', 'route', 'pump', 'catch', 'look', 'place', 'slide', 'mike', 'keepIn']);
    await live();
    // (The play is called from the keyboard here, so the line names the key.)
    expect(rec.hints).toContain(tip('away').keys);
  });

  it('switched off in Settings, the help line is as it was', async () => {
    kept(['throw'], { [TIPS_CHOICE.key]: '0' });
    await lineUp();
    expect(rec.hints.at(-1)).toMatch(/Tap HIKE|to throw/);
    for (const t of TIPS.list) for (const words of [t.touch, t.keys]) expect(rec.hints).not.toContain(words);
  });

  it('a throw counts, on the device', async () => {
    kept([]);
    await live();
    press({ x: 195, y: 250 }).up();
    await settle();
    expect(parseTips(localStorage.getItem(TIPS.key)).used).toContain('throw');
  });
});
