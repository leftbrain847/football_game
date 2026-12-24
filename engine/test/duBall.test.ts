import { describe, expect, it } from 'vitest';
import {
  applyPlay, startSeries, ballHolder, contestBoost, defenderAction, duBallCue, duBallMoves, duSwitchTo, hitTiming, humanOf, inputsFromLog, isReceiver, nearestDefenderToBall, runPlay, step,
  type PlayState, type PlayerInput, type ResolvedConfig, type Vec,
} from '../src';
import { BALL_MOVES } from '../src/config/next/du';
import { SETUP, disk, feed, fullConfig, idle, play, speedOf } from './helpers';

const ON = fullConfig({ next: { du: { enabled: true } }, qb: { policy: 'player' } });
const OFF = fullConfig({ qb: { policy: 'player' } });
const D = ON.next.du;
const control = (id: string): PlayerInput => ({ type: 'controlDefender', defenderId: id });
const move = (m: (typeof BALL_MOVES)[number]): PlayerInput => ({ type: 'defMove', move: m });
const at = (s: PlayState, id: string, pos: Vec, vel: Vec = { x: 0, y: 0 }): PlayState => ({ ...s, disks: s.disks.map((d) => (d.id === id ? { ...d, pos, vel } : d)) });
const ev = <T extends PlayState['events'][number]['type']>(s: PlayState, type: T) => s.events.find((e): e is Extract<PlayState['events'][number], { type: T }> => e.type === type);
const passLive = (cfg: ResolvedConfig, seed: number, n = 14, who = 'd5') => idle(feed(play(cfg, { ...SETUP, seed, yardsToGoal: 70 }), [control(who), { type: 'callPlay', playId: 'slants' }, { type: 'snap' }], cfg), n, cfg);

/** A throw to the first receiver with your man a yard off the spot; `m` pressed `lead` ms before it comes down. */
function thrown(seed: number, m: 'pick' | 'swat' | null, lead = 250): PlayState {
  let s = passLive(ON, seed);
  s = feed(s, [{ type: 'throw', receiverId: s.disks.find(isReceiver)!.id }], ON);
  if (s.ball.status !== 'inFlight') throw new Error('no throw');
  const ball = s.ball, id = s.human!.id;
  while (s.phase === 'live' && s.ball.status === 'inFlight') {
    s = at(s, id, { x: ball.to.x + 1, y: ball.to.y });
    s = step(s, m && !s.human!.jump && ball.arriveMs - s.timeMs <= lead ? [move(m)] : [], ON);
  }
  return s;
}
const N = 60;
const tally = (m: 'pick' | 'swat' | null, lead?: number) => {
  const out = { picks: 0, caught: 0 };
  for (let seed = 1; seed <= N; seed++) {
    const s = thrown(seed, m, lead);
    if (s.result?.outcome === 'interception' && s.result.winnerId === 'd5') out.picks++;
    if (!s.result || s.result.outcome === 'catch') out.caught++;
  }
  return out;
};

describe('off', () => {
  it('none of it does anything: the same play, and no state; a short steer is a full one', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const cfg = fullConfig(), setup = { ...SETUP, seed, yardsToGoal: 70 };
      const base = [{ tick: 0, input: control('d5') }, { tick: 0, input: { type: 'callPlay', playId: 'mesh' } as PlayerInput }, { tick: 1, input: { type: 'snap' } as PlayerInput }];
      const presses = Array.from({ length: 24 }, (_, i) => ({ tick: 4 + i * 2, input: move(BALL_MOVES[i % 4]!) }));
      const run = (inputs: { tick: number; input: PlayerInput }[]) => runPlay({ config: cfg, setup, inputs, log: false }).state;
      const a = run(base), b = run([...base, ...presses]);
      expect(b).toEqual(a);
      expect(a.human && 'du' in a.human).toBe(false);
    }
    const s = passLive(OFF, 3);
    const go = (k: number) => { let p = step(s, [{ type: 'defSteer', x: k, y: 0 }], OFF); for (let i = 0; i < 12; i++) p = step(p, [], OFF); return disk(p, 'd5'); };
    expect(go(0.4)).toEqual(go(1));
    expect([duBallMoves(s, OFF), duBallCue(s, OFF)]).toEqual([[], null]);
  });
});

describe('the ball in the air', () => {
  const none = tally(null), pick = tally('pick'), swat = tally('swat'), early = tally('pick', 640);
  it('a swat never picks it and gives up the fewest catches; going for the pick gets some', () => {
    expect(swat.picks).toBe(0);
    expect(swat.caught).toBeLessThan(none.caught);
    expect(swat.caught).toBeLessThanOrEqual(pick.caught);
    expect(pick.picks).toBeGreaterThan(none.picks);
  });
  it('a badly timed pick is worth less than a well timed one', () => {
    expect(early.picks).toBeLessThan(pick.picks);
    expect(early.caught).toBeGreaterThan(pick.caught);
  });
  it('nobody goes up for a pitch', () => {
    const cfg = ON;
    let s = passLive(cfg, 4);
    s = feed(s, [{ type: 'throw', receiverId: s.disks.find(isReceiver)!.id }], cfg);
    if (s.ball.status !== 'inFlight') throw new Error('no throw');
    const near = at(s, s.human!.id, { x: s.ball.to.x + 1, y: s.ball.to.y });
    expect(defenderAction(near, cfg)).toBe('playBall');
    const pitch: PlayState = { ...near, ball: { ...s.ball, lateral: { fromId: 'o1', targetId: 'o2', odds: null, catchYards: 0, catchMs: 0, kind: 'run' } as never } };
    expect([defenderAction(pitch, cfg), duBallMoves(pitch, cfg)]).toEqual([null, []]);
  });
  it('beaten on the pick he is out of the play for a moment', () => {
    let beaten = 0;
    for (let seed = 1; seed <= N; seed++) {
      const s = thrown(seed, 'pick');
      if (s.phase !== 'live' || !s.yac) continue;
      beaten++;
      expect(humanOf(s)!.stunUntilMs).toBe(s.timeMs + D.jump.pick.beatenStunMs);
    }
    expect(beaten).toBeGreaterThan(0);
  });
  it('one jump a throw, and only near it; the one button knocks it down', () => {
    let s = passLive(ON, 4);
    s = feed(s, [{ type: 'throw', receiverId: s.disks.find(isReceiver)!.id }], ON);
    if (s.ball.status !== 'inFlight') throw new Error('no throw');
    const id = s.human!.id, to = s.ball.to;
    expect(duBallMoves(at(s, id, { x: to.x, y: to.y + ON.defender.playBall.rangeYds + 1 }), ON)).toEqual([]);
    const near = at(s, id, { x: to.x + 1, y: to.y });
    expect(duBallMoves(near, ON)).toEqual(['pick', 'swat']);
    const tap = step(near, [{ type: 'defAction' }], ON);
    expect(tap.human!.jump!.how).toBe('swat');
    if (tap.phase === 'live' && tap.ball.status === 'inFlight') expect(duBallMoves(tap, ON)).toEqual([]);
    expect(contestBoost(tap, ON)?.interceptChance).toBe(0);
  });
});

/** A run with your man put `gap` yards in front of the carrier, both running at each other; nobody else near. */
function facing(seed: number, gap: number): PlayState {
  let s = feed(play(ON, { ...SETUP, seed, yardsToGoal: 70 }), [control('d5'), { type: 'setRun', runId: 'insideZone', dir: 1 }, { type: 'snap' }], ON);
  while (s.phase === 'live' && !s.yac) s = step(s, [], ON);
  const c = ballHolder(s)!, id = s.human!.id, spot = { x: 26, y: s.losY + 15 };
  s = { ...s, line: null, disks: s.disks.map((d, i) => (d.id === c.id || d.id === id ? d : { ...d, pos: { x: 3 + (i % 5) * 2, y: 5 + i }, vel: { x: 0, y: 0 } })) };
  return at(at(s, c.id, spot, { x: 0, y: 6 }), id, { x: spot.x, y: spot.y + gap }, { x: 0, y: -4 });
}

describe('the hit', () => {
  /** Press at `gap` yards over many plays. */
  const from = (gap: number) => {
    const out = { big: 0, hit: 0, miss: 0, n: 0 };
    for (let seed = 1; seed <= 40; seed++) {
      let s = step(facing(seed, gap), [move('hit')], ON);
      for (let i = 0; i < 12 && s.phase === 'live' && !ev(s, 'dive'); i++) s = step(s, [], ON);
      const e = ev(s, 'dive');
      out.n++;
      if (e?.made) out[e.how === 'bigHit' ? 'big' : 'hit']++;
      else out.miss++;
      if (e?.made) expect(['tackle', 'fumble']).toContain((ev(s, 'fumble') ?? ev(s, 'tackle'))!.type);
      else if (s.phase === 'live') {
        expect(humanOf(s)!.stunUntilMs!).toBeGreaterThan(s.timeMs);
        expect(duBallMoves(s, ON)).toEqual([]);
      }
    }
    return out;
  };
  it('timed right it is mostly a big hit; far too soon he goes by and is on the ground', () => {
    const cue = (gap: number) => duBallCue(facing(1, gap), ON)?.timing ?? 0;
    const gaps = [2, 2.5, 3, 3.5, 4, 4.5, 5, 5.5, 6];
    const best = gaps.reduce((a, b) => (cue(b) > cue(a) ? b : a));
    expect(cue(best)).toBeGreaterThan(0.6);
    const good = from(best), wild = from(6.9);
    expect(good.big).toBeGreaterThan(good.n * 0.5);
    expect(wild.big).toBe(0);
    expect(wild.miss).toBeGreaterThan(good.miss);
  });
  it('the timing: best at idealMs, nothing a window away', () => {
    expect([hitTiming(D.hit.idealMs, ON), hitTiming(D.hit.idealMs + D.hit.windowMs, ON)]).toEqual([1, 0]);
  });
  it('he can’t steer out of it, and switching away leaves him on the ground', () => {
    const s = step(facing(2, 6.5), [move('hit')], ON), id = s.human!.id;
    const a = step(s, [{ type: 'defSteer', x: 1, y: 0 }], ON), b = step(s, [], ON);
    expect(disk(a, id).pos).toEqual(disk(b, id).pos);
    const other = s.disks.find((d) => d.side === 'defense' && d.id !== id)!.id;
    const gone = step(s, [control(other)], ON);
    expect(disk(gone, id).stunUntilMs!).toBeGreaterThan(gone.timeMs);
    expect(gone.human!.id).toBe(other);
  });
  it('blocked, there is no launch', () => {
    let s = feed(play(ON, { ...SETUP, seed: 5, yardsToGoal: 70 }), [control(play(ON, SETUP).disks.find((d) => d.role === 'DL')!.id), { type: 'callPlay', playId: 'slants' }, { type: 'snap' }], ON);
    for (let i = 0; i < 40 && !s.line?.engagements.some((e) => e.rusherId === s.human!.id); i++) s = step(s, [], ON);
    expect(duBallMoves(s, ON)).not.toContain('hit');
    expect(step(s, [move('hit')], ON).human!.du?.hit).toBeUndefined();
  });
});

describe('the big hit on the passer', () => {
  /** Your man free, 3 yards behind the passer's shoulder, launched at the best moment; `y`: where the ball was snapped, yards to go. */
  const strips = (yardsToGoal: number, cfg = ON) => {
    const out = { n: 0, big: 0, loose: 0, lost: 0, last: null as PlayState | null };
    for (let seed = 1; seed <= 160; seed++) {
      let s = idle(feed(play(cfg, { ...SETUP, seed, yardsToGoal }), [control('d5'), { type: 'callPlay', playId: 'slants' }, { type: 'snap' }], cfg), 14, cfg);
      const qb = ballHolder(s)!, id = s.human!.id;
      s = at(at({ ...s, line: { ...s.line!, engagements: [] } }, qb.id, qb.pos), id, { x: qb.pos.x + 2.9, y: qb.pos.y });
      s = step(s, [move('hit')], cfg);
      for (let i = 0; i < 8 && s.phase === 'live' && !ev(s, 'dive'); i++) s = step(s, [], cfg);
      if (s.result?.reason !== 'sack' || s.result.tacklerId !== id) continue;
      out.n++;
      expect(ev(s, 'sack')!.rusherId).toBe(id);
      if (ev(s, 'dive')!.how === 'bigHit') out.big++;
      const f = ev(s, 'fumble');
      if (f) {
        out.loose++;
        expect(ev(s, 'dive')!.how).toBe('bigHit');
        if (s.result.kind === 'fumbleLost') { out.lost++; out.last = s; expect([f.recoveredById, s.result.winnerId, s.result.targetId]).toEqual([id, id, qb.id]); }
        else expect([s.result.kind, f.recoveredById]).toEqual(['sack', qb.id]);
      } else expect(s.result.kind).toBe('sack');
    }
    return out;
  };
  it('now and then knocks the ball out, and either side may fall on it', () => {
    const o = strips(60);
    expect(o.big).toBeGreaterThan(40);
    expect(o.loose / o.big).toBeGreaterThan(0.08);
    expect(o.loose / o.big).toBeLessThan(0.35);
    expect(o.lost).toBeGreaterThan(0);
    expect(o.lost).toBeLessThan(o.loose);
  });
  it('follows the league’s fumble dial and his ball security', () => {
    const dial = (x: number) => fullConfig({ next: { du: { enabled: true } }, qb: { policy: 'player' }, yac: { fumbles: { chancePerTackle: ON.yac.fumbles.chancePerTackle * x } } });
    expect(strips(60, dial(0)).loose).toBe(0);
    expect(strips(60, dial(4)).loose).toBeGreaterThan(2 * strips(60).loose);
  });
  it('lost, the other side takes over where he went down', () => {
    const lost = strips(60).last!, series = startSeries(ON), next = applyPlay(series, lost, ON);
    if (lost.ball.status !== 'dead') throw new Error('not dead');
    expect(next.last?.outcome).toBe('fumbleLost');
    expect(next.drive.offense).not.toBe(series.drive.offense);
    // Where the ball lay, seen from the other end.
    expect(next.drive.yardsToGoal).toBeCloseTo(lost.ball.pos.y - ON.sport.field.endZoneYds, 0);
  });
  it('never in his own end zone (that is a safety), nor with fumbles off', () => {
    expect(strips(98).loose).toBe(0);
    expect(strips(98).n).toBeGreaterThan(20);
    expect(strips(60, fullConfig({ next: { du: { enabled: true } }, qb: { policy: 'player' }, yac: { fumbles: { enabled: false } } })).loose).toBe(0);
  });
});

describe('hands up', () => {
  /** Your man 3 yards in front of the passer, on the way to the first receiver; hands up `ms` before the throw (null = never). */
  const batted = (ms: number | null, aside = 0) => {
    let bats = 0;
    for (let seed = 1; seed <= 60; seed++) {
      let s = passLive(ON, seed);
      const to = s.disks.find(isReceiver)!, qb = ballHolder(s)!, id = s.human!.id;
      const len = Math.hypot(to.pos.x - qb.pos.x, to.pos.y - qb.pos.y), u = { x: (to.pos.x - qb.pos.x) / len, y: (to.pos.y - qb.pos.y) / len };
      const stand = (x: PlayState) => at(x, id, { x: qb.pos.x + u.x * 3 - u.y * aside, y: qb.pos.y + u.y * 3 + u.x * aside });
      s = stand({ ...s, line: null });
      if (ms !== null) {
        s = step(s, [move('hands')], ON);
        for (let t = 50; t < ms; t += 50) s = step(stand(s), [], ON);
      }
      if (!ballHolder(s)) continue;
      s = step(stand(s), [{ type: 'throwAt', x: to.pos.x, y: to.pos.y }], ON);
      if (ev(s, 'bat')) {
        bats++;
        expect(s.result?.outcome).toBe('incomplete');
        expect(ev(s, 'incomplete')?.defenderId).toBe(id);
      }
    }
    return bats;
  };
  it('up as he throws, in the lane, he bats a good share down; down, late or off to the side, none', () => {
    expect(batted(100)).toBeGreaterThan(15);
    expect(batted(null)).toBe(0);
    expect(batted(D.hands.upMs + 200)).toBe(0);
    expect(batted(100, 4)).toBe(0);
  });
  it('stops his feet, and can’t go up again at once, not even through another man', () => {
    // A free man 4 yards from the passer, coming.
    let s = passLive(ON, 6);
    const id = s.human!.id, qb = ballHolder(s)!;
    s = at({ ...s, line: null }, id, { x: qb.pos.x, y: qb.pos.y + 6 }, { x: 0, y: -5 });
    expect(duBallMoves(s, ON)).toContain('hands');
    let up = step(s, [{ type: 'defSteer', x: 0, y: -1 }, move('hands')], ON), on = step(s, [{ type: 'defSteer', x: 0, y: -1 }], ON);
    for (let i = 0; i < 4; i++) { up = step(up, [], ON); on = step(on, [], ON); }
    expect(speedOf(disk(up, id).vel)).toBeLessThan(0.6 * speedOf(disk(on, id).vel));
    const other = s.disks.find((d) => d.side === 'defense' && d.id !== id)!.id;
    const back = step(step(up, [control(other)], ON), [control(id)], ON);
    expect(duBallMoves(back, ON)).not.toContain('hands');
  });
});

describe('strafing and switching', () => {
  it('slower, eyes on the ball, and he breaks the other way sooner', () => {
    const s = passLive(ON, 7, 4);
    const id = s.human!.id;
    const go = (first: number) => {
      let p = step(s, [{ type: 'defSteer', x: first, y: 0 }], ON);
      for (let i = 0; i < 14; i++) p = step(p, [], ON);
      const before = p;
      p = step(p, [{ type: 'defSteer', x: -1, y: 0 }], ON);
      let n = 1;
      while (disk(p, id).vel.x >= 0 && n < 40 && p.phase === 'live') { p = step(p, [], ON); n++; }
      return { before, n };
    };
    const slide = go(0.5), run = go(1);
    expect(speedOf(disk(slide.before, id).vel)).toBeLessThan(0.8 * speedOf(disk(run.before, id).vel));
    const qb = ballHolder(slide.before)!, me = disk(slide.before, id);
    const face = { x: Math.cos(me.facing), y: Math.sin(me.facing) }, to = { x: qb.pos.x - me.pos.x, y: qb.pos.y - me.pos.y };
    expect((face.x * to.x + face.y * to.y) / Math.hypot(to.x, to.y)).toBeGreaterThan(0.99);
    expect(slide.n).toBeLessThan(run.n);
  });
  it('a switch takes a free man who can get there, never the one you have or one in a block', () => {
    for (let seed = 1; seed <= 10; seed++) {
      let s = passLive(ON, seed);
      s = step(s, [{ type: 'throw', receiverId: s.disks.find(isReceiver)!.id }], ON);
      const a = duSwitchTo(s, ON)!;
      expect(a).not.toBe(s.human!.id);
      const b = duSwitchTo(step(s, [control(a)], ON), ON);
      expect(b).not.toBe(a);
    }
    // While he still holds it, the men in blocks are nearer: none of them is taken.
    let skipped = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const s = passLive(ON, seed, 20), held = (id: string) => s.line!.engagements.some((e) => e.rusherId === id);
      expect(held(duSwitchTo(s, ON)!)).toBe(false);
      if (held(nearestDefenderToBall(s)!)) skipped++;
    }
    expect(skipped).toBeGreaterThan(3);
  });
  it('gone up for the ball, a switch waits: no walking away from a bad jump', () => {
    let s = passLive(ON, 4);
    s = feed(s, [{ type: 'throw', receiverId: s.disks.find(isReceiver)!.id }], ON);
    if (s.ball.status !== 'inFlight') throw new Error('no throw');
    const id = s.human!.id;
    s = step(at(s, id, { x: s.ball.to.x + 1, y: s.ball.to.y }), [move('pick')], ON);
    const other = s.disks.find((d) => d.side === 'defense' && d.id !== id)!.id;
    const tried = step(s, [control(other)], ON);
    expect(tried).toEqual(step(s, [], ON));
  });
});

it('a logged snap with all of it replays bit for bit', () => {
  const cfg = fullConfig({ next: { du: { enabled: true } } });
  const used = new Set<string>();
  for (let seed = 1; seed <= 24; seed++) {
    const setup = { ...SETUP, seed, yardsToGoal: 70 };
    // Played live first: whatever he can do, he does (the man nearest the ball once it is thrown); then replayed from the log.
    let s = play(cfg, setup);
    const inputs: { tick: number; input: PlayerInput }[] = [];
    const say = (input: PlayerInput): PlayerInput => { inputs.push({ tick: s.tick, input }); return input; };
    s = step(s, [say(control(['d2', 'd8'][seed % 2]!)), say(seed % 3 ? { type: 'callPlay', playId: 'slants' } : { type: 'setRun', runId: 'insideZone', dir: 1 }), say({ type: 'snap' })], cfg);
    while (s.phase !== 'resolved') {
      const thrownNow = s.ball.status === 'inFlight' && !s.human!.jump && duBallMoves(s, cfg).length === 0 && s.human!.id !== nearestDefenderToBall(s);
      const can = duBallMoves(s, cfg);
      s = step(s, thrownNow ? [say(control(nearestDefenderToBall(s)!))] : can.length ? [say(move(can[(seed + s.tick) % can.length]!)), say({ type: 'defSteer', x: 0.2, y: -0.4 })] : [], cfg);
      for (const e of s.events) if (e.type === 'dive' || e.type === 'jump') used.add(`${e.type} ${e.how}`);
    }
    const a = runPlay({ config: cfg, setup, inputs, log: true });
    expect(a.state).toEqual(s);
    expect(runPlay({ config: cfg, setup, inputs: inputsFromLog(a.log!), log: false }).state).toEqual(s);
  }
  expect([...used]).toEqual(expect.arrayContaining(['dive hit', 'jump pick', 'jump swat']));
});
