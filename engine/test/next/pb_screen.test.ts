import { describe, expect, it } from 'vitest';
import { createPlay, engagedIn, resolveConfig, runPlay, step, DEFAULT_GAME_CONFIG, type DeepPartial, type GameConfig, type PlayState, type PlayerInput, type ResolvedConfig, type RunPlayResult } from '../../src';
import { DEFAULT_NEXT_PB } from '../../src/config/next/pb';

const on = (o: DeepPartial<GameConfig> = {}): ResolvedConfig => resolveConfig(DEFAULT_GAME_CONFIG, { next: { pb: { enabled: true } } }, o);
const mine = on({ qb: { policy: 'player' }, yac: { carrier: { control: 'player' } } });
const setup = (seed: number) => ({ seed, down: 1, distance: 10, yardsToGoal: 70 });
const since = (s: PlayState) => (s.snapTimeMs === null ? -1 : s.timeMs - s.snapTimeMs);
const SCREENS = DEFAULT_NEXT_PB.entries.flatMap((e) => (e.screen ? [{ id: e.id, spec: e.screen }] : []));
const run = (config: ResolvedConfig, playId: string, seed: number, inputsAt?: (s: PlayState) => PlayerInput[], extra: PlayerInput[] = []): RunPlayResult =>
  runPlay({ config, setup: setup(seed), inputs: [{ tick: 0, input: { type: 'callPlay', playId } }, ...extra.map((input) => ({ tick: 0, input })), { tick: 10, input: { type: 'snap' } }], ...(inputsAt ? { inputsAt } : {}) });
const events = (r: RunPlayResult) => r.log.ticks.flatMap((t) => t.events);
/** A person throws it on time. */
const thrower = (throwMs: number) => {
  let done = false;
  return (s: PlayState): PlayerInput[] => {
    if (done || since(s) < throwMs || !s.screen || s.ball.status !== 'held' || s.yac) return [];
    done = true;
    return [{ type: 'throw', receiverId: s.screen.targetId }];
  };
};

describe('screens', () => {
  it('there are four: back, two to receivers and tight end', () => {
    expect(SCREENS.map((s) => s.spec.target)).toEqual(['RB', 'H', 'X', 'Y']);
  });

  it('an engine QB throws it on time, unless a defender stands on it', () => {
    const at = (coveredYds: number, id: string, seed: number) => {
      const r = run(on({ next: { pb: { screen: { coveredYds } } } }), id, seed);
      const snap = events(r).find((e) => e.type === 'snap')!.timeMs, thrown = events(r).find((e) => e.type === 'throw');
      return thrown ? thrown.timeMs - snap : Infinity;
    };
    for (const { id, spec } of SCREENS) for (let seed = 1; seed <= 6; seed++) {
      expect(at(0, id, seed), `${id} ${seed}`).toBeLessThan(spec.throwMs + 400);
      expect(at(60, id, seed), `${id} ${seed}`).toBeGreaterThan(at(0, id, seed));
    }
  });

  it('thrown on time, it is mostly caught, behind the line or on it, and he runs with it', () => {
    for (const { id, spec } of SCREENS) {
      let caught = 0;
      for (let seed = 1; seed <= 20; seed++) {
        const r = run(mine, id, seed, thrower(spec.throwMs));
        const c = events(r).find((e) => e.type === 'catch');
        if (c?.type !== 'catch') continue;
        caught++;
        expect(c.receiverId).toBe(r.state.screen!.targetId);
        expect(c.yards, `${id} ${seed}`).toBeLessThan(2.5);
      }
      expect(caught, id).toBeGreaterThanOrEqual(14);
    }
  });

  it('the linemen hold their blocks, then let go and get out to his side; their men come free at the QB', () => {
    for (const { id, spec } of SCREENS.filter((x) => x.spec.linemen.length)) {
      let s = step(createPlay(mine, setup(3)), [{ type: 'callPlay', playId: id }, { type: 'snap' }], mine);
      const men = s.screen!.linemen;
      expect(men).toHaveLength(spec.linemen.length);
      while (since(s) < spec.releaseMs - 50) s = step(s, [], mine);
      expect(men.every((m) => m in s.line!.assignments), id).toBe(true);
      expect(s.screen!.out).toBe(false);
      const at = men.map((m) => s.disks.find((d) => d.id === m)!.pos.x);
      for (let i = 0; i < 16 && s.phase === 'live'; i++) s = step(s, [], mine);
      expect(s.screen!.out).toBe(true);
      expect(men.some((m) => m in (s.line?.assignments ?? {}) || engagedIn(s.line, m))).toBe(false);
      const moved = men.map((m, i) => (s.disks.find((d) => d.id === m)!.pos.x - at[i]!) * s.screen!.dir);
      expect(moved.reduce((a, b) => a + b, 0), id).toBeGreaterThan(1);
    }
  });

  it('they block downfield once he has it', () => {
    let blocks = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const r = run(mine, 'rbScreen', seed, thrower(1350));
      const men = new Set(r.state.screen!.linemen);
      blocks += events(r).filter((e) => e.type === 'block' && men.has(e.blockerId)).length;
    }
    expect(blocks).toBeGreaterThan(20);
  });

  it('held too long, the free rush gets there', () => {
    const sacks = Array.from({ length: 10 }, (_, i) => run(mine, 'rbScreen', i + 1).state.result!).filter((r) => r.kind === 'sack').length;
    expect(sacks).toBeGreaterThan(5);
  });

  it('is for the man it was called for, wherever motion leaves him', () => {
    for (const [id, man] of [['tunnelScreen', 'o1'], ['bubbleScreen', 'o4'], ['teScreen', 'o3'], ['rbScreen', 'o5']] as const) for (const mover of ['o1', 'o3', 'o4']) {
      const r = runPlay({ config: mine, setup: setup(3), inputs: [{ tick: 0, input: { type: 'callPlay', playId: id } }, { tick: 1, input: { type: 'setMotion', diskId: mover, motionId: 'jet' } }, { tick: 45, input: { type: 'snap' } }] });
      expect(r.state.screen?.targetId, `${id}, ${mover} in motion`).toBe(man);
    }
  });

  it('a different route for the target makes it a plain pass', () => {
    const r = run(mine, 'rbScreen', 2, undefined, [{ type: 'setRoute', diskId: 'o5', routeId: 'flat' }]);
    expect(r.state.screen).toBeUndefined();
  });

  it('an engine QB throws it too, and nobody in the slot is a plain pass', () => {
    for (const { id } of SCREENS) {
      const throws = Array.from({ length: 10 }, (_, i) => run(on(), id, i + 1)).filter((r) => events(r).some((e) => e.type === 'throw' && e.receiverId === r.state.screen!.targetId)).length;
      expect(throws, id).toBeGreaterThanOrEqual(7);
    }
    const r = run(on({ formation: { receiverRoles: ['WR', 'WR', 'TE', 'TE', 'RB'] } }), 'bubbleScreen', 2);
    expect(r.state.screen).toBeUndefined();
    expect(r.state.phase).toBe('resolved');
  });

  it('replays bit for bit', () => {
    for (const { id, spec } of SCREENS) {
      const throwIt = thrower(spec.throwMs);
      const r = run(mine, id, 5, (s) => (s.yac ? [{ type: 'steer', x: s.screen!.dir * 0.4, y: 1 }] : throwIt(s)));
      const inputs = r.log.ticks.flatMap((t, tick) => t.inputs.map((input) => ({ tick, input })));
      expect(runPlay({ config: mine, setup: setup(5), inputs }).state).toEqual(r.state);
      expect(JSON.parse(JSON.stringify(r.state))).toEqual(r.state);
    }
  });
});
