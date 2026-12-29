/**
 * A press, then a switch before the next tick (two thumbs, or a slow frame): the dive is the man's you were playing when
 * you pressed, and the snap's inputs run again to the same play (PD playtest, 2026-12-23: the new man dived instead, and
 * the logged snap replayed as a different one). The game screen itself, in ./tap_screen_harness.ts.
 */
import { expect, it } from 'vitest';
import { defenderAction, step, type PlayerInput, type PlayState } from '../../engine/src';
import { config, hooks, key, rec, start, wait } from './tap_screen_harness';
import { NEXT_STORE } from '../../src/client/game/next/panel';

type Hooks = { play: () => PlayState; theirBall: () => void; take: (id: string) => void; human: () => string | null };

/**
 * Both ways the screen plays: Next gameplay as it comes (on, the default since 2026-12-25: nothing stored) and switched
 * off on the gear sheet (the plain engine and the plain clock).
 */
const WAYS = [['Next gameplay on (the default)', true], ['Next gameplay off', false]] as const;
const store = (on: boolean): void => {
  const s = ((window as unknown as { localStorage: Storage }).localStorage = localStorage);
  if (on) s.removeItem(NEXT_STORE.key);
  else s.setItem(NEXT_STORE.key, JSON.stringify({ on: false, off: [] }));
};

it.each(WAYS)('the dive is his who pressed it, and the switch comes after: %s', async (_way, on) => {
  store(on);
  // Seed 5 (7 until the fourth switch-on: there the run is over before your man is near enough to dive).
  await start({ seed: 5 });
  const h = hooks as unknown as Hooks;
  h.theirBall();
  await wait(3000);
  key('1');
  // Their snap, live: always the man nearest the ball, until he can dive at the carrier.
  const canDive = () => h.play().phase === 'live' && h.play().human?.id === h.human() && defenderAction(h.play(), config()) === 'tackle';
  for (let i = 0; i < 900 && !canDive(); i++) {
    if (h.play().phase === 'live') key('q');
    await wait(16);
  }
  expect(canDive()).toBe(true);
  const mine = h.human()!, other = h.play().disks.find((d) => d.side === 'defense' && d.id !== mine)!.id;
  // Both before the next tick.
  const from = rec.steps.length;
  key(' ');
  h.take(other);
  expect(h.human()).toBe(other);
  // The next tick: within one on the plain clock. With Next gameplay on a press can bring a tick forward (input to
  // response, src/game/input_response.ts), and the Q presses above did: the time one owes is paid before the next, so
  // this press's tick is up to a tick more away.
  await wait(on ? 100 : 50);
  const s = rec.steps.slice(from).find((x) => (x.inputs as PlayerInput[]).some((i) => i.type === 'defAction'))!;
  const state = s.state as PlayState, inputs = s.inputs as PlayerInput[];
  // The state the step took still has him in it, so the dive is his; the log's inputs alone run to the same play.
  expect(state.human?.id).toBe(mine);
  const after = step(state, inputs, config());
  expect(after.events.find((e) => e.type === 'dive')).toMatchObject({ defenderId: mine });
});

it.each(WAYS)('with nothing pressed the switch is there at once, so a press right after it is the new man\'s: %s', async (_way, on) => {
  store(on);
  await start({ seed: 7 });
  const h = hooks as unknown as Hooks;
  h.theirBall();
  await wait(3000);
  key('1');
  for (let i = 0; i < 900 && h.play().phase !== 'live'; i++) await wait(16);
  expect(h.play().phase).toBe('live');
  const other = h.play().disks.find((d) => d.side === 'defense' && d.id !== h.human())!.id;
  h.take(other);
  expect(h.play().human?.id).toBe(other);
  const from = rec.steps.length;
  key(' ');
  await wait(50);
  // The step that took the switch started from him, so whatever was pressed with it was his.
  const s = rec.steps.slice(from).find((x) => (x.inputs as PlayerInput[]).some((i) => i.type === 'controlDefender'))!;
  expect((s.state as PlayState).human?.id).toBe(other);
  // The press is the action button's. With "Your defender" (`next.du`) on, a rusher's press this soon after the snap is
  // his get-off (a `defMove`; the feature's own tests are test/game/next/du_*.test.ts); on the plain engine it is the action.
  const inputs = s.inputs as PlayerInput[];
  expect(inputs.map((i) => i.type)).toEqual(['controlDefender', on ? 'defMove' : 'defAction']);
  if (on) expect(inputs[1]).toEqual({ type: 'defMove', move: 'getOff' });
});
