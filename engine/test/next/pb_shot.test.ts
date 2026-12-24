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

  it('the read pays both ways: over the top when they came up, the shorter man when they stayed', () => {
    const c = (b: number) => resolveConfig(bites(b), { yac: { carrier: { control: 'auto' } } });
    const avg = (config: ResolvedConfig, target: string, id: string) => {
      let sum = 0, good = 0;
      for (let seed = 1; seed <= 120; seed++) {
        let thrown = false;
        const yards = runPlay({ config, setup: setup(seed), inputs: [{ tick: 0, input: { type: 'callPlay', playId: id } }, { tick: 5, input: { type: 'snap' } }], inputsAt: (s): PlayerInput[] => (thrown || since(s) < 1800 ? [] : ((thrown = true), [{ type: 'throw', receiverId: target }])) }).state.result!.yards;
        sum += yards;
        if (yards >= 4) good++;
      }
      return { yds: sum / 120, good: good / 120 };
    };
    for (const e of SHOTS) {
      const up = avg(c(1), 'o1', e.id), back = avg(c(0), 'o1', e.id), dig = (b: number) => avg(c(b), 'o2', e.id);
      console.log(e.id, up, back, dig(1), dig(0));
      expect(up.yds, e.id).toBeGreaterThan(back.yds + 4);
      expect(up.yds, e.id).toBeGreaterThan(dig(1).yds + 4);
      // Stayed: the shorter man is the play that works more often.
      expect(dig(0).good, e.id).toBeGreaterThan(back.good + 0.15);
    }
  });

  it('a safety who stayed gets over the top of the deep man; one given another route has nobody assigned', () => {
    const c = bites(0);
    const s = start(c, 'paPostCross', 2);
    expect(s.shot!.deepId).toBe('o1');
    expect(s.disks.find((d) => d.id === s.shot!.capId)!.role).toBe('S');
    const other = step(createPlay(c, setup(2)), [{ type: 'callPlay', playId: 'paPostCross' }, { type: 'setRoute', diskId: 'o1', routeId: 'hitch' }, { type: 'snap' }], c);
    expect(other.shot).toMatchObject({ deepId: null, capId: null });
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
