import { describe, expect, it } from 'vitest';
import { createPlay, resolveConfig, runPlay, step, DEFAULT_GAME_CONFIG, type DeepPartial, type GameConfig, type PlayState, type PlayerInput, type ResolvedConfig } from '../../src';
import { DEFAULT_NEXT_PB } from '../../src/config/next/pb';

const on = (o: DeepPartial<GameConfig> = {}): ResolvedConfig => resolveConfig(DEFAULT_GAME_CONFIG, { next: { pb: { enabled: true } }, qb: { policy: 'player' } }, o);
const bites = (chance: number) => on({ next: { pb: { shot: { biteChance: chance, minChance: chance, maxChance: chance } } } });
const setup = (seed: number) => ({ seed, down: 1, distance: 10, yardsToGoal: 70 });
const since = (s: PlayState) => (s.snapTimeMs === null ? -1 : s.timeMs - s.snapTimeMs);
const SHOTS = DEFAULT_NEXT_PB.entries.filter((e) => e.shot);
const start = (c: ResolvedConfig, id: string, seed: number) => step(createPlay(c, setup(seed)), [{ type: 'callPlay', playId: id }, { type: 'snap' }], c);

describe('shot plays', () => {
  it('safeties bite sometimes, by a seeded choice, less often the more aware they are', () => {
    const count = (c: ResolvedConfig, awareness?: number) => Array.from({ length: 60 }, (_, i) => {
      const ratings = awareness === undefined ? {} : { ratings: { d9: { awareness }, d10: { awareness } } };
      return step(createPlay(c, { ...setup(i + 1), ...ratings }), [{ type: 'callPlay', playId: 'paPostCross' }, { type: 'snap' }], c).shot!.biters.length;
    }).reduce((a, b) => a + b, 0);
    expect(count(on())).toBeGreaterThan(15);
    expect(count(on())).toBeLessThan(60);
    expect(count(on(), 95)).toBeLessThan(count(on(), 20));
  });

  it('one who bites comes up; one who does not, does not', () => {
    for (const e of SHOTS) {
      const depth = (c: ResolvedConfig) => {
        let s = start(c, e.id, 2);
        while (since(s) < 1000) s = step(s, [], c);
        return s.disks.filter((d) => d.role === 'S').reduce((sum, d) => sum + d.pos.y - s.losY, 0) / 2;
      };
      expect(depth(bites(0)) - depth(bites(1)), e.id).toBeGreaterThan(3);
    }
  });

  it('the read pays: over the top gains more when they came up (80 snaps each)', () => {
    for (const e of SHOTS) {
      const target = e.id === 'paPostCross' ? 'o1' : 'o4';
      const avg = (c: ResolvedConfig) => {
        let sum = 0;
        for (let seed = 1; seed <= 80; seed++) {
          let thrown = false;
          sum += runPlay({ config: c, setup: setup(seed), inputs: [{ tick: 0, input: { type: 'callPlay', playId: e.id } }, { tick: 5, input: { type: 'snap' } }], inputsAt: (s): PlayerInput[] => (thrown || since(s) < 1800 ? [] : ((thrown = true), [{ type: 'throw', receiverId: target }])) }).state.result!.yards;
        }
        return sum / 80;
      };
      expect(avg(bites(1)), e.id).toBeGreaterThan(avg(bites(0)) + 5);
    }
  });

  it('is a play action: the back carries out the fake, no other play has the state, and it replays', () => {
    const c = on();
    for (const e of SHOTS) {
      const s = start(c, e.id, 3);
      expect(s.call).toMatchObject({ type: 'pass', fake: { runId: e.type === 'pass' ? e.fake!.runId : '' } });
      const play = (inputs: { tick: number; input: PlayerInput }[]) => runPlay({ config: c, setup: setup(3), inputs }).state;
      const inputs = [{ tick: 0, input: { type: 'callPlay', playId: e.id } as PlayerInput }, { tick: 5, input: { type: 'snap' } as PlayerInput }, { tick: 40, input: { type: 'throw', receiverId: 'o1' } as PlayerInput }];
      expect(play(inputs)).toEqual(play(JSON.parse(JSON.stringify(inputs))));
    }
    expect(start(c, 'paBoot', 3).shot).toBeUndefined();
  });
});
