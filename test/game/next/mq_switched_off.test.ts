/** Running quarterback switched off while its cards are up or its play is lined up, through the real screen. */
import { describe, expect, it, vi } from 'vitest';
import type { PlayState } from '../../../engine/src';
import { hooks, key, start } from '../tap_screen_harness';

// The settings the screen reads, handed out as one object so the test can flip the switch as the panel does. New plays stay off: they take the card keys after the seven runs.
const settings = vi.hoisted(() => ({ on: true, off: ['pb'] }));
vi.mock('../../../src/client/game/next/panel', async (original) => ({ ...(await original<object>()), loadNext: () => settings }));

const at = () => hooks as unknown as { play: () => PlayState; stage: () => { kind: string } };

describe('a quarterback run whose feature was switched off', () => {
  it('is refused, the picker stays, and other plays still work', async () => {
    settings.off = ['pb'];
    await start({});
    key('r');
    settings.off = ['pb', 'mq'];
    key('8');
    await vi.advanceTimersByTimeAsync(500);
    expect(at().stage().kind).toBe('call');
    expect(at().play().playId).toBeNull();
    key('1');
    await vi.advanceTimersByTimeAsync(500);
    expect(at().play().playId).toBe('insideZone');
  }, 60000);

  it('already lined up, it still runs', async () => {
    settings.off = ['pb'];
    await start({});
    key('r');
    key('9');
    await vi.advanceTimersByTimeAsync(1000);
    expect(at().play().playId).toBe('qbSneak');
    settings.off = ['pb', 'mq'];
    key(' ');
    await vi.advanceTimersByTimeAsync(300);
    expect(at().play().phase).toBe('live');
  }, 60000);
});
