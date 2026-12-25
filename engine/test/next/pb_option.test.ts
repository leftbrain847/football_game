import { describe, expect, it } from 'vitest';
import { applyPresnapInputs, createPlay, optionCommands, optionKeyOf, resolveConfig, runPlay, step, DEFAULT_GAME_CONFIG, type DeepPartial, type GameConfig, type PlayState, type PlayerInput, type ResolvedConfig, type RunPlayResult } from '../../src';
import { DEFAULT_NEXT_PB } from '../../src/config/next/pb';

const on = (o: DeepPartial<GameConfig> = {}): ResolvedConfig => resolveConfig(DEFAULT_GAME_CONFIG, { next: { pb: { enabled: true } } }, o);
/** A person at QB and carrying. */
const mine = (crash?: number): ResolvedConfig =>
  on({ qb: { policy: 'player' }, yac: { carrier: { control: 'player' } }, ...(crash === undefined ? {} : { next: { pb: { option: { crash: { read: crash, rpo: crash } } } } }) });
const setup = (seed: number) => ({ seed, down: 1, distance: 10, yardsToGoal: 70 });
const snapAt = 10;
const run = (config: ResolvedConfig, playId: string, seed: number, inputsAt?: (s: PlayState) => PlayerInput[]): RunPlayResult =>
  runPlay({ config, setup: setup(seed), inputs: [{ tick: 0, input: { type: 'callPlay', playId } }, { tick: snapAt, input: { type: 'snap' } }], ...(inputsAt ? { inputsAt } : {}) });
const events = (r: RunPlayResult) => r.log.ticks.flatMap((t) => t.events);
const since = (s: PlayState) => (s.snapTimeMs === null ? -1 : s.timeMs - s.snapTimeMs);
const OPTIONS = DEFAULT_NEXT_PB.entries.filter((e) => e.option).map((e) => e.id);
const READS = ['readOption'];
const RPOS = OPTIONS.filter((id) => !READS.includes(id));

describe('off', () => {
  it('an added play is unknown, and the standard book plays the same with the feature on or off', () => {
    const off = resolveConfig(DEFAULT_GAME_CONFIG);
    const s = applyPresnapInputs(createPlay(off, setup(1)), [{ type: 'callPlay', playId: 'readOption' }], off).state;
    expect(s.playId).toBeNull();
    for (const p of off.plays.entries) for (const seed of [3, 11]) {
      const a = run(off, p.id, seed), b = run(on(), p.id, seed);
      expect(b.log.ticks).toEqual(a.log.ticks);
      expect(b.state).toEqual(a.state);
      expect('option' in a.state).toBe(false);
    }
  });
});

describe('the read', () => {
  it('a read option leaves the end on the back side alone; an RPO a linebacker (or safety), never blocked before the ball is out', () => {
    for (const id of OPTIONS) for (const seed of [1, 2, 3]) {
      let s = createPlay(on(), setup(seed));
      s = step(s, [{ type: 'callPlay', playId: id }], on());
      const key = optionKeyOf(s)!;
      expect(READS.includes(id) ? ['DL'] : ['LB', 'S']).toContain(key.role);
      if (s.call.type === 'pass' && READS.includes(id)) expect((key.pos.x - s.spotX) * s.call.option!.dir).toBeLessThan(0);
      s = step(s, [{ type: 'snap' }], on());
      expect(s.option?.keyId).toBe(key.id);
      expect(s.line?.rushers).not.toContain(key.id);
      expect(Object.values(s.line!.assignments)).not.toContain(key.id);
      while (s.phase === 'live' && s.option?.stage === 'ride') {
        s = step(s, [], on());
        expect(s.line!.engagements.some((e) => e.rusherId === key.id) && s.option?.stage === 'ride').toBe(false);
      }
    }
  });

  it('he crashes or sits by a seeded choice, and shows it: a crash comes to the back, a sit holds the edge or drops', () => {
    const plans = new Set<string>();
    for (let seed = 1; seed <= 20; seed++) plans.add(run(on(), 'readOption', seed).state.option!.plan);
    expect([...plans].sort()).toEqual(['crash', 'sit']);
    const at = (crash: number, id: string) => {
      const c = mine(crash);
      let s = step(createPlay(c, setup(4)), [{ type: 'callPlay', playId: id }, { type: 'snap' }], c);
      const y0 = s.disks.find((d) => d.id === s.option!.keyId)!.pos;
      while (since(s) < c.next.pb.option.rideMs - 50) s = step(s, [], c);
      const k = s.disks.find((d) => d.id === s.option!.keyId)!.pos;
      return { across: Math.abs(k.x - s.spotX) - Math.abs(y0.x - s.spotX), deep: k.y - y0.y };
    };
    expect(at(1, 'readOption').across).toBeLessThan(-1);
    expect(at(0, 'readOption').across).toBeGreaterThan(-0.5);
    expect(at(1, 'rpoGlance').deep).toBeLessThan(-1.5);
    expect(at(0, 'rpoGlance').deep).toBeGreaterThan(-1);
  });
});

describe('give, keep, throw (a person)', () => {
  it('hands off: the ball is given at the end of the ride and it is a run from there', () => {
    for (const id of OPTIONS) for (const seed of [1, 2, 3, 4]) {
      const c = mine(0), r = run(c, id, seed);
      const give = events(r).find((e) => e.type === 'handoff');
      expect(give, `${id} ${seed}`).toMatchObject({ fromId: 'o0', toId: 'o5' });
      expect(give!.timeMs - r.state.snapTimeMs!).toBeGreaterThanOrEqual(c.next.pb.option.rideMs);
      expect(give!.timeMs - r.state.snapTimeMs!).toBeLessThanOrEqual(c.next.pb.option.rideMs + 300);
      expect(r.state.call.type).toBe('run');
      expect(r.state.option?.stage).toBe('gave');
      expect(events(r).some((e) => e.type === 'throw')).toBe(false);
    }
  });

  it('a stick push keeps a read option: the QB is the runner; a push made the moment it is snapped waits for the tell', () => {
    for (const id of READS) {
      const c = mine(1);
      const r = run(c, id, 2, (s) => (s.phase === 'live' && s.option?.stage === 'ride' ? [{ type: 'qbMove', x: -1, y: 0 }] : []));
      const keep = events(r).find((e) => e.type === 'scramble')!;
      expect(keep.timeMs - r.state.snapTimeMs!).toBeGreaterThanOrEqual(c.next.pb.option.pullFromMs);
      expect(events(r).some((e) => e.type === 'handoff')).toBe(false);
      expect(r.state.result?.winnerId).toBe('o0');
    }
  });

  it('a read option has no throw', () => {
    const c = mine(0);
    const r = run(c, 'readOption', 5, (s) => (s.phase === 'live' && !s.yac ? [{ type: 'throwAt', x: 20, y: s.losY + 5 }, { type: 'throw', receiverId: 'o1' }, { type: 'throwAway' }] : []));
    expect(events(r).some((e) => e.type === 'throw')).toBe(false);
    expect(events(r).some((e) => e.type === 'handoff')).toBe(true);
  });

  it('a tap during the ride throws an RPO at once; a stick push pulls it and he can still throw, now with a rush on', () => {
    for (const id of RPOS) {
      const c = mine(1);
      let thrown = false;
      const quick = run(c, id, 3, (s) => {
        const target = s.call.type === 'pass' ? s.call.option?.targetId : undefined;
        if (thrown || since(s) < 500 || !target) return [];
        thrown = true;
        return [{ type: 'throw', receiverId: target }];
      });
      const t = events(quick).find((e) => e.type === 'throw')!;
      expect(t.timeMs - quick.state.snapTimeMs!).toBeLessThan(c.next.pb.option.rideMs);
      expect(events(quick).some((e) => e.type === 'handoff')).toBe(false);

      let s = step(createPlay(c, setup(3)), [{ type: 'callPlay', playId: id }, { type: 'snap' }], c);
      while (since(s) < 500) s = step(s, [], c);
      s = step(s, [{ type: 'qbMove', x: 0.5, y: 0 }], c);
      expect(s.option?.stage).toBe('pulled');
      expect(s.call.type).toBe('pass');
      expect(s.line?.mode).toBe('pass');
      s = step(s, [{ type: 'qbMove', x: 0, y: 0 }], c);
      for (let i = 0; i < 6; i++) s = step(s, [], c);
      expect(s.ball).toMatchObject({ status: 'held', carrierId: 'o0' });
      const target = s.call.type === 'pass' ? s.call.option!.targetId! : '';
      expect(step(s, [{ type: 'throw', receiverId: target }], c).events.some((e) => e.type === 'throw')).toBe(true);
    }
  });

  it('once an RPO is caught, or the QB tucks it, the key plays the ball: he has no orders left', () => {
    for (const crash of [0, 1]) {
      const c = mine(crash);
      for (const id of RPOS) for (const how of ['throw', 'scramble'] as const) {
        let s = step(createPlay(c, setup(1)), [{ type: 'callPlay', playId: id }, { type: 'snap' }], c), sent = false, seen = 0;
        while (s.phase === 'live') {
          const go: boolean = !sent && since(s) >= 750;
          sent ||= go;
          const target = s.call.type === 'pass' ? s.call.option!.targetId! : '';
          s = step(s, go ? [how === 'throw' ? { type: 'throw', receiverId: target } : { type: 'scramble' }] : [], c);
          if (s.phase !== 'live' || !s.yac) continue;
          seen++;
          expect(optionCommands(s, c)?.[s.option!.keyId!]).toBeUndefined();
        }
        if (how === 'scramble') expect(seen).toBeGreaterThan(0);
      }
    }
  });

  /** Playing his man: an RPO's key runs at the receiver, a read option's end widens. */
  const away = (s: PlayState, keyId: string): { x: number; y: number } => {
    const key = s.disks.find((d) => d.id === keyId)!, to = s.call.type === 'pass' && s.disks.find((d) => d.id === (s.call as { option?: { targetId?: string } }).option?.targetId);
    if (!to) return { x: Math.sign(key.pos.x - s.spotX) || 1, y: 0 };
    const dx = to.pos.x - key.pos.x, dy = to.pos.y - key.pos.y, n = Math.hypot(dx, dy) || 1;
    return { x: dx / n, y: dy / n };
  };

  it('an engine QB reads the key a person steers by what he does since the snap, not by the seed', () => {
    const c = resolveConfig(on(), { next: { pb: { option: { misread: 0 } } } });
    for (const id of ['readOption', ...RPOS]) for (const coverage of ['zone', 'cover3'] as const) for (let seed = 1; seed <= 8; seed++) for (const how of ['crash', 'back', 'wide', 'crashThenSwitch', 'nudge', 'handsOff'] as const) {
      const cfg = resolveConfig(c, { defense: { coverage } });
      let s = step(createPlay(cfg, setup(seed)), [{ type: 'callPlay', playId: id }], cfg);
      // The defense shifts before the snap: where he stands then is not where he started.
      for (let i = 0; i < 50; i++) s = step(s, [], cfg);
      const key = optionKeyOf(s)!;
      s = step(s, [{ type: 'controlDefender', defenderId: key.id }, { type: 'snap' }], cfg);
      const other = s.disks.find((d) => d.side === 'defense' && d.id !== key.id)!.id, plan = s.option!.plan;
      while (s.phase === 'live' && s.option!.stage === 'ride') {
        const dx = s.spotX - key.pos.x, dy = s.losY - 4 - key.pos.y, n = Math.hypot(dx, dy);
        const back = s.disks.find((d) => d.role === 'RB')!.pos, at = s.disks.find((d) => d.id === key.id)!.pos, m = Math.hypot(back.x - at.x, back.y - at.y) || 1;
        const nudged = how === 'nudge' && since(s) >= 100;
        const steer: PlayerInput[] = how === 'handsOff' ? [] : nudged ? [{ type: 'defSteer', x: 0, y: 0 }] : how === 'back' ? [{ type: 'defSteer', x: (back.x - at.x) / m, y: (back.y - at.y) / m }] : how === 'wide' ? [{ type: 'defSteer', ...away(s, key.id) }] : [{ type: 'defSteer', x: dx / n, y: dy / n }];
        s = step(s, how === 'crashThenSwitch' && since(s) >= 550 ? [{ type: 'controlDefender', defenderId: other }] : steer, cfg);
      }
      const want = how === 'handsOff' || how === 'nudge' ? plan === 'crash' : how !== 'wide';
      expect(s.option!.stage, `${id} ${coverage} ${seed} ${how}`).toBe(want ? 'pulled' : 'gave');
    }
  });

  it('given, then pitched on by the back: the key who crashed stops chasing him', () => {
    const c = mine(1);
    let seen = 0;
    for (let seed = 1; seed <= 20; seed++) {
      let s = step(createPlay(c, setup(seed)), [{ type: 'callPlay', playId: 'readOption' }, { type: 'snap' }], c);
      while (s.phase === 'live') {
        s = step(s, s.yac?.carrierId === 'o5' ? [{ type: 'lateral', receiverId: 'o0' }, { type: 'lateral', receiverId: 'o4' }] : [], c);
        if (s.phase !== 'live' || !s.yac || s.ball.status !== 'held' || s.yac.carrierId === 'o5') continue;
        seen++;
        expect(optionCommands(s, c)?.[s.option!.keyId!]).toBeUndefined();
      }
    }
    expect(seen).toBeGreaterThan(0);
  });

  it('nobody can sit on a pulled RPO: held, it is a pass rush like any other', () => {
    const c = mine(1);
    const ends = [1, 2, 3, 4, 5, 6].map((seed) => run(c, 'rpoGlance', seed, (s) => (s.phase === 'live' && s.option?.stage === 'ride' && since(s) >= 300 ? [{ type: 'qbMove', x: 0.4, y: 0 }] : [])).state.result!);
    expect(ends.filter((e) => e.kind === 'sack').length).toBeGreaterThan(2);
  });
});

describe('changes at the line', () => {
  it('a route or a motion given to the back does not cost him the ball', () => {
    const c = mine(0);
    for (const id of OPTIONS) for (const change of [{ type: 'setRoute', diskId: 'o5', routeId: 'flat' }, { type: 'setMotion', diskId: 'o5', motionId: 'jet' }] as PlayerInput[]) {
      let given = 0;
      for (let seed = 1; seed <= 10; seed++) {
        const r = runPlay({ config: c, setup: setup(seed), inputs: [{ tick: 0, input: { type: 'callPlay', playId: id } }, { tick: 0, input: change }, { tick: snapAt, input: { type: 'snap' } }] });
        if (events(r).some((e) => e.type === 'handoff')) given++;
      }
      expect(given, `${id} ${change.type}`).toBe(10);
    }
  });

  it('a pull is no free pitch: nobody takes a lateral until the fake is over', () => {
    const c = mine(1);
    for (const id of OPTIONS) {
      const r = run(c, id, 4, (s) => (since(s) < 300 ? [] : s.yac ? [{ type: 'lateral', receiverId: 'o5' }] : since(s) < 900 ? [{ type: 'scramble' }] : []));
      const tuck = events(r).find((e) => e.type === 'scramble')!, pitch = events(r).find((e) => e.type === 'lateral');
      if (pitch) expect(pitch.timeMs - tuck.timeMs).toBeGreaterThanOrEqual(c.next.pb.option.noPitchMs);
    }
  });
});

describe('it plays like football', () => {
  const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
  it('reading it right beats handing off into a crash (a person\'s RPO, 60 snaps)', () => {
    const c = mine(1);
    const seeds = Array.from({ length: 60 }, (_, i) => i + 1);
    const give = seeds.map((seed) => run(c, 'rpoStick', seed).state.result!.yards);
    let thrown = 0;
    const read = seeds.map((seed) => run(c, 'rpoStick', seed, (s) => {
      if (since(s) < 750 || thrown === seed || s.call.type !== 'pass') return [];
      thrown = seed;
      return [{ type: 'throw', receiverId: s.call.option!.targetId! }];
    }).state.result!.yards);
    expect(avg(read)).toBeGreaterThan(avg(give));
  });

  it('into a crash the read option\'s keep loses ground less often than the give (a person going round the end, 60 snaps)', () => {
    const c = mine(1);
    const seeds = Array.from({ length: 60 }, (_, i) => i + 1);
    const stuffed = (xs: number[]) => xs.filter((y) => y <= 0).length;
    const give = seeds.map((seed) => run(c, 'readOption', seed).state.result!.yards);
    const keep = seeds.map((seed) => run(c, 'readOption', seed, (s) => {
      const key = s.disks.find((d) => d.id === s.option?.keyId);
      if (!key) return [];
      const side = Math.sign(key.home.x - s.spotX), qb = s.disks.find((d) => d.id === 'o0')!;
      if (!s.yac) return since(s) >= 500 ? [{ type: 'qbMove', x: side, y: 0 }] : [];
      return [{ type: 'steer', ...((qb.pos.x - key.home.x) * side < 1.5 ? { x: side, y: qb.pos.y < s.losY - 2.5 ? 0.5 : 0.35 } : { x: 0, y: 1 }) }];
    }).state.result!.yards);
    expect(stuffed(keep)).toBeLessThan(stuffed(give));
  });

  it('an engine QB runs them too, mostly reading right, both ways, and a flipped one', () => {
    let right = 0, n = 0;
    for (const id of OPTIONS) for (let seed = 1; seed <= 20; seed++) {
      const r = run(on({ formation: { mirror: seed % 2 === 0 } }), id, seed);
      expect(r.state.phase).toBe('resolved');
      expect(Number.isFinite(r.state.result!.yards)).toBe(true);
      n++;
      if ((r.state.option!.plan === 'crash') === (r.state.option!.stage === 'pulled')) right++;
    }
    expect(right / n).toBeGreaterThan(0.65);
    expect(right / n).toBeLessThan(0.95);
  });

  it('a logged snap replays bit for bit, through JSON', () => {
    const c = mine();
    for (const id of OPTIONS) {
      const r = run(c, id, 9, (s) => (since(s) >= 400 && s.option?.stage === 'ride' && s.option.plan === 'crash' ? [{ type: 'qbMove', x: -0.7, y: 0.1 }] : s.yac ? [{ type: 'steer', x: -0.4, y: 1 }] : []));
      const inputs = r.log.ticks.flatMap((t, tick) => t.inputs.map((input) => ({ tick, input })));
      const again = runPlay({ config: resolveConfig(DEFAULT_GAME_CONFIG, JSON.parse(JSON.stringify({ next: { pb: { enabled: true } }, qb: { policy: 'player' }, yac: { carrier: { control: 'player' } } }))), setup: setup(9), inputs });
      expect(again.state).toEqual(r.state);
      expect(JSON.parse(JSON.stringify(r.state))).toEqual(r.state);
    }
  });
});
