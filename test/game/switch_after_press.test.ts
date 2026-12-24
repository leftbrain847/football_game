/**
 * A press, then a switch before the next tick (two thumbs, or a slow frame): the dive is the man's you were playing when
 * you pressed, and the snap's inputs run again to the same play (PD playtest, 2026-12-23: the new man dived instead, and
 * the logged snap replayed as a different one). The game screen itself, in ./tap_screen_harness.ts.
 */
import { expect, it } from 'vitest';
import { defenderAction, step, type PlayerInput, type PlayState } from '../../engine/src';
import { config, hooks, key, rec, start, wait } from './tap_screen_harness';

type Hooks = { play: () => PlayState; theirBall: () => void; take: (id: string) => void; human: () => string | null };

it('the dive is his who pressed it, and the switch comes after', async () => {
  await start({ seed: 7 });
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
  await wait(50);
  const s = rec.steps.slice(from).find((x) => (x.inputs as PlayerInput[]).some((i) => i.type === 'defAction'))!;
  const state = s.state as PlayState, inputs = s.inputs as PlayerInput[];
  // The state the step took still has him in it, so the dive is his; the log's inputs alone run to the same play.
  expect(state.human?.id).toBe(mine);
  const after = step(state, inputs, config());
  expect(after.events.find((e) => e.type === 'dive')).toMatchObject({ defenderId: mine });
});

it('with nothing pressed the switch is there at once, so a press right after it is the new man\'s', async () => {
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
  expect((s.inputs as PlayerInput[]).map((i) => i.type)).toEqual(['controlDefender', 'defAction']);
});
