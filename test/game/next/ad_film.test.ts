/** What their practice runs back is your snap as you ran it: hot routes, feet and all (src/game/next/ad_ideas.ts `runBack`). */
import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, NEXT_ALL_ON, createPlay, landingOf, runPlay, step, type DeepPartial, type LayeredConfig, type PlayerInput, type SimEvent } from '../../../engine/src';
import { DEFAULT_AD_IDEAS, runBack } from '../../../src/game/next/ad_ideas';
import { newGame, nextPlay } from '../../../src/game/session';

const base = DEFAULT_GAME_CONFIG, LINE_MS = DEFAULT_AD_IDEAS.lineMs;
/** A stick with the slot man sent long, the passer moving right for a second, thrown at 1.5 s; `wait` ticks spent at the line first. */
function play(wait: number, lineAt: PlayerInput[], after: (ms: number) => PlayerInput[], seed = 11) {
  const np = nextPlay(newGame(seed, base), base, null, null, [NEXT_ALL_ON as DeepPartial<LayeredConfig>]), taken: { tick: number; input: PlayerInput }[] = [], events: SimEvent[] = [];
  let s = createPlay(np.config, np.setup);
  const go = (xs: PlayerInput[]): void => { for (const input of xs) taken.push({ tick: s.tick, input }); s = step(s, xs, np.config); events.push(...s.events); };
  go([{ type: 'callPlay', playId: 'stick' }]);
  go(lineAt);
  for (let k = 0; k < wait; k++) go([]);
  go([{ type: 'snap' }]);
  for (let k = 0; k < 1500 && s.phase === 'live'; k++) go(after(s.timeMs - (s.snapTimeMs ?? 0)));
  return { np, taken, events, end: s, at: landingOf(s, events) };
}
const thrower = (id: string, atMs: number, x = 0) => { let sent = false; return (ms: number): PlayerInput[] => { if (sent) return []; if (ms >= atMs) { sent = true; return [{ type: 'throw', receiverId: id, style: 'touch' }]; } return [{ type: 'qbMove', x: ms < 1000 ? x : 0, y: 0 }]; }; };

describe('their film of your snap', () => {
  it('runs back your hot route, your feet and your throw: on the same luck it is the same snap', () => {
    const r = play(0, [{ type: 'setRoute', diskId: 'o3', routeId: 'go' }], thrower('o3', 1500, 1));
    expect(r.at).not.toBeNull();
    const inputs = runBack(r.taken, r.at!.atMs, r.np.config.sim.tickMs, LINE_MS)!, seen: SimEvent[] = [];
    const again = runPlay({ config: r.np.config, setup: r.np.setup, inputs, inputsAt: (st) => { seen.push(...st.events); return []; }, log: false }).state;
    expect(again.disks.find((d) => d.id === 'o3')!.routeId).toBe('go');
    expect(landingOf(again, seen)).toEqual(r.at);
  });

  it('time spent choosing at the line is cut, time in motion stands up to its limit', () => {
    const hot = play(300, [{ type: 'setRoute', diskId: 'o3', routeId: 'go' }], thrower('o3', 1500)), tickMs = hot.np.config.sim.tickMs;
    const snapAt = (xs: { tick: number; input: PlayerInput }[]): number => xs.find((x) => x.input.type === 'snap')!.tick;
    expect(snapAt(runBack(hot.taken, hot.at!.atMs, tickMs, LINE_MS)!)).toBe(0);
    const moving = play(60, [{ type: 'setMotion', diskId: 'o3', motionId: 'jet' }], thrower('o3', 1500));
    expect(snapAt(runBack(moving.taken, moving.at!.atMs, tickMs, LINE_MS)!)).toBe(61);
    expect(snapAt(runBack(moving.taken, moving.at!.atMs, tickMs, 500)!)).toBe(Math.round(500 / tickMs));
  });

  it('a snap you did not throw keeps only what you did at the line; no snap, nothing', () => {
    const r = play(0, [{ type: 'setRoute', diskId: 'o3', routeId: 'go' }], () => [{ type: 'qbMove', x: 1, y: 0 }]), tickMs = r.np.config.sim.tickMs;
    expect(runBack(r.taken, null, tickMs, LINE_MS)!.map((x) => x.input.type)).toEqual(['callPlay', 'setRoute', 'snap']);
    expect(runBack([], null, tickMs, LINE_MS)).toBeNull();
  });
});
