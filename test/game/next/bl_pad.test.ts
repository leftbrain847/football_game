/**
 * The real game screen, run headless (../tap_screen_harness.ts): your fumble is loose, a finger taps, and your nearest
 * man is sent for it.
 */
import { afterAll, beforeAll, expect, it } from 'vitest';
import type { PlayerInput, PlayState } from '../../../engine/src';
import { NEXT_FEATURES } from '../../../src/game/next';
import { NEXT_BL } from '../../../src/game/next/bl';
import { NEXT_STORE } from '../../../src/client/game/next/panel';
import { hooks, key, lineUp, places, press, rec, wait } from '../tap_screen_harness';

const layer = NEXT_BL.layer;
beforeAll(() => { (NEXT_BL as { layer: typeof layer }).layer = { ...layer, yac: { fumbles: { chancePerTackle: 1 } } }; });
afterAll(() => { (NEXT_BL as { layer: typeof layer }).layer = layer; });

const moves = () => (rec.sent as PlayerInput[]).filter((i) => i.type === 'move');

/** Your run, until the ball is loose and somebody could win it. */
async function fumble(): Promise<void> {
  const store = globalThis.localStorage;
  (window as unknown as { localStorage: Storage }).localStorage = store;
  store.setItem(NEXT_STORE.key, JSON.stringify({ on: true, off: NEXT_FEATURES.map((f) => f.id).filter((id) => id !== 'bl') }));
  await lineUp(390, 844, 'run');
  key(' ');
  for (let i = 0; i < 1500 && !(hooks.play().loose && hooks.play().timeMs - hooks.play().loose!.sinceMs >= 250); i++) await wait(16);
}

for (const [name, where] of [['on the d-pad', () => places().moves], ['on the field', () => ({ x: 200, y: 330 })]] as const) {
  it(`a tap ${name} while your fumble is loose goes for it`, async () => {
    await fumble();
    const s: PlayState = hooks.play();
    expect(s.loose && s.phase).toBe('live');
    const before = moves().length;
    const finger = press(where());
    await wait(30);
    finger.up();
    await wait(80);
    expect(moves().length).toBe(before + 1);
    expect(hooks.play().loose!.pressMs).toBeGreaterThanOrEqual(s.loose!.sinceMs + 250);
  });
}

it('a thumb back on the run stick, or one that only rested, does not', async () => {
  await fumble();
  const before = moves().length, c = places().run;
  const back = press(c);
  await wait(30);
  back.up();
  const rested = press(places().moves);
  for (let i = 0; i < 40 && hooks.play().phase === 'live'; i++) await wait(16);
  rested.up();
  await wait(60);
  expect(moves().length).toBe(before);
});
