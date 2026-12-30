/** Pressing an arm of the d-pad on defense does what the word on that arm says (src/game/next/du_pad.ts `duPress`). */
import { describe, expect, it } from 'vitest';
import type { PlayerInput } from '../../../engine/src';
import { DEFAULT_DU_PAD, DU_AIR, duPress, type DuChoices } from '../../../src/game/next/du_pad';
import { DEFAULT_PAD_SWIPE } from '../../../src/game/pad_swipe';
import { hooks, key, places, press, rec, start, wait } from '../tap_screen_harness';

const P = DEFAULT_PAD_SWIPE.pressMinPx, C = { x: 300, y: 700 };

describe('which arm a press is on', () => {
  const at = (dx: number, dy: number, m: DuChoices) => duPress({ x: C.x + dx, y: C.y + dy }, C, m);
  it('the arm under the finger, when it has a word', () => {
    expect([at(0, -P, DU_AIR), at(0, P, DU_AIR)]).toEqual(['up', 'down']);
    expect(at(P, 0, DEFAULT_DU_PAD.rush)).toBe('right');
  });
  it('none in the middle, or on an arm with nothing on it: the one-button play is as it was', () => {
    expect(at(0, 0, DU_AIR)).toBeNull();
    expect(at(0, -P + 1, DU_AIR)).toBeNull();
    expect(at(P, 0, DU_AIR)).toBeNull();
    expect(at(0, -P, {})).toBeNull();
  });
});

describe.each([['upright', 390, 844], ['sideways', 844, 390]] as const)('on the game screen, %s', (_n, w, h) => {
  const sent = (type: PlayerInput['type']) => (rec.sent as PlayerInput[]).filter((i) => i.type === type);
  const g = () => hooks as unknown as { theirBall: () => void; holdSnap: () => void; snap: () => void; human: () => string; take: (id: string) => void };
  async function blocked(): Promise<void> {
    await start({}, w, h);
    g().theirBall();
    await wait(1500);
    key('1');
    g().holdSnap();
    await wait(2500);
    g().take(hooks.play().disks.filter((d) => d.role === 'DL').sort((a, b) => a.pos.x - b.pos.x)[1]!.id);
    g().snap();
    for (let i = 0; i < 60 && !(hooks.play().line?.engagements.some((e) => e.rusherId === g().human()) && hooks.play().timeMs - (hooks.play().snapTimeMs ?? 0) > 600); i++) await wait(50);
    expect(hooks.play().line!.engagements.some((e) => e.rusherId === g().human())).toBe(true);
    rec.sent.length = 0;
  }
  it('blocked, a press on ▲ is the bull rush it says, not the middle\'s move', async () => {
    await blocked();
    const pad = places().moves;
    press({ x: pad.x, y: pad.y - 36 }).up();
    await wait(60);
    expect(sent('defMove')).toEqual([{ type: 'defMove', move: 'bull' }]);
    expect(sent('defAction')).toEqual([]);
  });
});
