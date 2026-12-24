import { describe, expect, it } from 'vitest';
import { applyPresnapInputs, createPlay, resolveConfig, runPlay, step, wideCommands, wideLines, DEFAULT_GAME_CONFIG, type DeepPartial, type GameConfig, type PlayState, type PlayerInput, type ResolvedConfig, type RunPlayResult } from '../../src';

const on = (o: DeepPartial<GameConfig> = {}): ResolvedConfig => resolveConfig(DEFAULT_GAME_CONFIG, { next: { pb: { enabled: true } } }, o);
const mine = on({ qb: { policy: 'player' }, yac: { carrier: { control: 'player' } } });
const setup = (seed: number) => ({ seed, down: 1, distance: 10, yardsToGoal: 70 });
const run = (config: ResolvedConfig, playId: string, seed: number, inputsAt?: (s: PlayState) => PlayerInput[], extra: PlayerInput[] = []): RunPlayResult =>
  runPlay({ config, setup: setup(seed), inputs: [{ tick: 0, input: { type: 'callPlay', playId } }, ...extra.map((input) => ({ tick: 0, input })), { tick: 10, input: { type: 'snap' } }], ...(inputsAt ? { inputsAt } : {}) });
const events = (r: RunPlayResult) => r.log.ticks.flatMap((t) => t.events);
const hands = (r: RunPlayResult) => events(r).flatMap((e) => (e.type === 'handoff' ? [`${e.fromId}>${e.toId}`] : []));
const SEEDS = Array.from({ length: 20 }, (_, i) => i + 1);
const PLAYS = ['jetSweep', 'endAround', 'reverse'];

describe('receiver carries', () => {
  it('the slot receiver gets it: from the QB on a jet and an end-around, from the back on a reverse', () => {
    for (const c of [on(), mine]) for (const seed of SEEDS) {
      expect(hands(run(c, 'jetSweep', seed)), `jet ${seed}`).toEqual(['o0>o4']);
      expect(hands(run(c, 'endAround', seed)), `around ${seed}`).toEqual(['o0>o4']);
      const r = run(c, 'reverse', seed);
      // A back run down before they meet keeps it: rare.
      expect(hands(r)[0], `reverse ${seed}`).toBe('o0>o5');
      if (hands(r).length > 1) expect(hands(r)).toEqual(['o0>o5', 'o5>o4']);
    }
    expect(SEEDS.filter((seed) => hands(run(mine, 'reverse', seed)).length === 2).length).toBeGreaterThan(17);
  });

  it('they are close when it changes hands, behind the line, and he runs the other way from where he lined up', () => {
    for (const id of PLAYS) for (const seed of [1, 2, 3, 4, 5]) {
      let s = step(createPlay(mine, setup(seed)), [{ type: 'callPlay', playId: id }, { type: 'snap' }], mine);
      const from = s.disks.find((d) => d.id === 'o4')!.pos.x;
      let got = false, far = 0;
      while (s.phase === 'live') {
        s = step(s, [], mine);
        const e = s.events.find((x) => x.type === 'handoff' && x.toId === 'o4');
        const him = s.disks.find((d) => d.id === 'o4')!;
        if (e && e.type === 'handoff') {
          got = true;
          const giver = s.disks.find((d) => d.id === e.fromId)!;
          expect(Math.hypot(giver.pos.x - him.pos.x, giver.pos.y - him.pos.y), `${id} ${seed}`).toBeLessThan(2.2);
          expect(him.pos.y).toBeLessThan(s.losY);
          expect(s.yac?.carrierId).toBe('o4');
          expect(s.ball).toMatchObject({ status: 'held', carrierId: 'o4' });
        }
        if (got) far = Math.max(far, (him.pos.x - s.spotX) * Math.sign(s.spotX - from));
      }
      if (got) expect(far, `${id} ${seed}`).toBeGreaterThan(0);
    }
  });

  it('after the exchange he is yours to steer, and it counts as a run', () => {
    const seen = new Set<number>();
    for (const x of [-1, 1]) {
      const r = run(mine, 'jetSweep', 3, (s) => (s.yac?.carrierId === 'o4' ? [{ type: 'steer', x, y: 0.2 }] : []));
      expect(r.state.call.type).toBe('run');
      expect(r.state.result?.winnerId).toBe('o4');
      seen.add(Math.round(r.state.disks.find((d) => d.id === 'o4')!.pos.x));
    }
    expect(seen.size).toBe(2);
  });

  it('no pitch while the back has it on a reverse, and the linebackers let the fake go once it is gone', () => {
    for (const seed of SEEDS) {
      const r = run(mine, 'reverse', seed, (s) => (s.yac && s.wide?.gotMs === null ? [{ type: 'lateral', receiverId: 'o4' }, { type: 'lateral', receiverId: 'o0' }] : []));
      expect(events(r).some((e) => e.type === 'lateral'), `seed ${seed}`).toBe(false);
    }
    // After the exchange the receiver may pitch it like any carrier.
    const late = SEEDS.map((seed) => run(mine, 'reverse', seed, (s) => (s.yac?.carrierId === 'o4' ? [{ type: 'lateral', receiverId: 'o5' }, { type: 'lateral', receiverId: 'o0' }] : [])));
    expect(late.some((r) => events(r).some((e) => e.type === 'lateral'))).toBe(true);
  });

  it('a man comes up to set the edge he runs for', () => {
    const depth = (jetMs: number) => {
      const c = on({ qb: { policy: 'player' }, yac: { carrier: { control: 'player' } }, next: { pb: { wide: { force: { jetMs } } } } });
      let sum = 0;
      for (const seed of SEEDS) {
        let s = step(createPlay(c, setup(seed)), [{ type: 'callPlay', playId: 'jetSweep' }, { type: 'snap' }], c);
        while (s.phase === 'live' && s.timeMs - s.snapTimeMs! < 1100) s = step(s, [], c);
        const x = s.spotX + s.wide!.dir * c.next.pb.wide.force.edgeYds;
        sum += Math.min(...s.disks.filter((d) => d.side === 'defense' && d.role !== 'DL').map((d) => Math.hypot(d.pos.x - x, d.pos.y - s.losY)));
      }
      return sum / SEEDS.length;
    };
    expect(depth(400)).toBeLessThan(depth(5000) - 0.5);
  });

  it('another man named to carry it: a plain run, no receiver left waiting', () => {
    const r = runPlay({ config: on({ formation: { receiverRoles: ['WR', 'WR', 'WR', 'RB', 'RB'] } }), setup: setup(3), inputs: [{ tick: 0, input: { type: 'callPlay', playId: 'jetSweep', carrierId: 'o5' } }, { tick: 5, input: { type: 'snap' } }] });
    expect(r.state.wide).toBeUndefined();
    expect(r.state.phase).toBe('resolved');
  });

  it('a reverse never waits on a man who has nothing to hand on: the slot man named to carry it, the back in motion', () => {
    for (const seed of SEEDS) {
      const named = runPlay({ config: mine, setup: setup(seed), inputs: [{ tick: 0, input: { type: 'callPlay', playId: 'reverse', carrierId: 'o4' } }, { tick: 5, input: { type: 'snap' } }] });
      expect(named.state.wide).toBeUndefined();
      const jet = runPlay({ config: mine, setup: setup(seed), inputs: [{ tick: 0, input: { type: 'callPlay', playId: 'reverse' } }, { tick: 0, input: { type: 'setMotion', diskId: 'o5', motionId: 'jet' } }, { tick: 60, input: { type: 'snap' } }] });
      expect(jet.state.wide!.gotMs, `seed ${seed}`).toBe(-1);
      expect(jet.state.yac!.carrierId, `seed ${seed}`).toBe('o0');
    }
  });

  it('the back leads a jet sweep: he goes for a free man out where it is run', () => {
    const gap = (reachYds: number) => {
      const c = resolveConfig(mine, { next: { pb: { wide: { lead: { reachYds } } } } });
      return SEEDS.filter((seed) => {
        let s = step(createPlay(c, setup(seed)), [{ type: 'callPlay', playId: 'jetSweep' }, { type: 'snap' }], c), got = false;
        while (s.phase === 'live' && !got) (s = step(s, [], c)), (got = !!wideCommands(s, c)?.[s.wide?.fakeId ?? '']);
        return got;
      }).length;
    };
    expect(gap(0)).toBe(0);
    expect(gap(6)).toBeGreaterThan(15);
  });

  it('on a jet the receiver gets it behind the quarterback, clear of the line', () => {
    for (const seed of SEEDS) {
      let s = step(createPlay(mine, setup(seed)), [{ type: 'callPlay', playId: 'jetSweep' }, { type: 'snap' }], mine);
      while (s.phase === 'live' && !s.yac) s = step(s, [], mine);
      const at = (role: string, id?: string) => s.disks.find((d) => (id ? d.id === id : d.role === role))!.pos.y;
      expect(at('', s.wide!.carrierId), `seed ${seed}`).toBeLessThan(at('QB'));
    }
  });

  it('once he pitches it the back stops leading for him', () => {
    let seen = 0;
    for (const seed of SEEDS) {
      let s = step(createPlay(mine, setup(seed)), [{ type: 'callPlay', playId: 'jetSweep' }, { type: 'snap' }], mine);
      while (s.phase === 'live') {
        s = step(s, s.yac?.carrierId === s.wide?.carrierId ? ['o1', 'o2', 'o3', 'o0', 'o5'].map((receiverId) => ({ type: 'lateral' as const, receiverId })) : [], mine);
        if (s.phase !== 'live' || s.wide?.gotMs == null || s.ball.status !== 'held' || s.ball.carrierId === s.wide.carrierId) continue;
        seen++;
        expect(wideCommands(s, mine)?.[s.wide.fakeId!]).toBeUndefined();
      }
    }
    expect(seen).toBeGreaterThan(0);
  });

  it('the back never turns round for a man behind the runner', () => {
    for (const seed of SEEDS) {
      let s = step(createPlay(mine, setup(seed)), [{ type: 'callPlay', playId: 'jetSweep' }, { type: 'snap' }], mine);
      while (s.phase === 'live' && !s.yac) s = step(s, [], mine);
      const w = s.wide!, x = s.spotX + w.dir * 7, runner = { x: s.spotX + w.dir * 4, y: s.losY - 0.5 };
      // One free defender in reach, the rest far off: ahead of the runner he is blocked, behind him he isn't.
      const only = (y: number) => {
        let first = true;
        return { ...s, line: null, disks: s.disks.map((d) => (d.id === w.carrierId ? { ...d, pos: runner } : d.side !== 'defense' ? d : first ? ((first = false), { ...d, pos: { x, y }, block: undefined }) : { ...d, pos: { x: d.pos.x, y: s.losY + 40 } })) } as PlayState;
      };
      expect(wideCommands(only(runner.y + 2), mine)?.[w.fakeId!], `seed ${seed}`).toBeDefined();
      expect(wideCommands(only(runner.y - 1.5), mine)?.[w.fakeId!], `seed ${seed}`).toBeUndefined();
    }
  });

  it('the edge man lets go of a runner who is outside him', () => {
    let held = 0, past = 0;
    for (const seed of SEEDS) {
      let s = step(createPlay(mine, setup(seed)), [{ type: 'callPlay', playId: 'endAround' }, { type: 'snap' }], mine);
      while (s.phase === 'live') {
        const w = s.wide!;
        s = step(s, s.yac ? [{ type: 'steer', x: w.dir, y: 0.1 }] : [], mine);
        if (s.phase !== 'live' || !s.wide || s.wide.gotMs === null || s.yac?.carrierId !== w.carrierId) continue;
        const who = s.disks.find((d) => d.id === w.carrierId)!, orders = wideCommands(s, mine) ?? {};
        for (const d of s.disks.filter((x) => x.side === 'defense' && orders[x.id])) (who.pos.x - d.pos.x) * w.dir > mine.next.pb.wide.force.passedYds ? past++ : held++;
      }
    }
    expect(held).toBeGreaterThan(0);
    expect(past).toBe(0);
  });

  it('the man setting the edge lets go once the ball is pitched on', () => {
    let seen = 0;
    for (const seed of SEEDS) {
      let s = step(createPlay(mine, setup(seed)), [{ type: 'callPlay', playId: 'endAround' }, { type: 'snap' }], mine);
      while (s.phase === 'live') {
        s = step(s, s.yac?.carrierId === 'o4' ? [{ type: 'lateral', receiverId: 'o5' }, { type: 'lateral', receiverId: 'o0' }] : [], mine);
        if (s.phase !== 'live' || !s.wide || s.wide.gotMs === null || s.ball.status !== 'held' || s.ball.carrierId === 'o4') continue;
        seen++;
        expect(Object.keys(wideCommands(s, mine) ?? {})).toEqual([]);
      }
    }
    expect(seen).toBeGreaterThan(0);
  });

  it('nobody in the slot: the back runs it', () => {
    const c = on({ formation: { receiverRoles: ['WR', 'WR', 'TE', 'TE', 'RB'] } });
    for (const id of PLAYS) {
      const r = run(c, id, 2);
      expect(hands(r).every((h) => h.endsWith('>o5'))).toBe(true);
      expect(r.state.wide).toBeUndefined();
      expect(r.state.phase).toBe('resolved');
    }
  });

  it('flipped, it goes the other way; drawn as it runs', () => {
    for (const id of PLAYS) {
      const dirs = [false, true].map((mirror) => {
        const c = on({ formation: { mirror } });
        const s = applyPresnapInputs(createPlay(c, setup(1)), [{ type: 'callPlay', playId: id }], c).state;
        const lines = wideLines(s, c), his = lines.find((l) => l.id === 'o4')!;
        expect(his.points[0]).toEqual(s.disks.find((d) => d.id === 'o4')!.pos);
        return Math.sign(his.points[his.points.length - 1]!.x - s.spotX);
      });
      expect(dirs[0]).toBe(-dirs[1]!);
    }
  });

  it('replays bit for bit, and a motion on him first does not break it', () => {
    for (const id of PLAYS) {
      const r = run(mine, id, 7, (s) => (s.yac ? [{ type: 'steer', x: 0.5, y: 1 }] : []), [{ type: 'setMotion', diskId: 'o4', motionId: 'shiftIn' }]);
      expect(r.state.phase).toBe('resolved');
      const inputs = r.log.ticks.flatMap((t, tick) => t.inputs.map((input) => ({ tick, input })));
      const again = runPlay({ config: mine, setup: setup(7), inputs });
      expect(again.state).toEqual(r.state);
      expect(JSON.parse(JSON.stringify(r.state))).toEqual(r.state);
    }
  });
});
