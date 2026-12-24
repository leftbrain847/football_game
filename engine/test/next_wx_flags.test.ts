/** Penalty flags (lane WX, `next.wx.flags`): off changes nothing, on changes only what a flag does, each foul from a set-up situation, what each costs, the answer, replays and how often they fly. */
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_GAME_CONFIG, afterPlay, applyPlay, applyTwoPoint, beforeSnap, callDefense, callOffense, clockEventOfPlay, createPlay, deepMerge, defenseLayer, goalLineY, houseRuling, resolveConfig, ruledEvents, runPlay, startClock,
  step, type DeepPartial, type GameConfig, type LayeredConfig, type PlayResult, type PlaySetup, type PlayState, type PlayerInput, type ResolvedConfig, type SeriesState, type SimEvent, type Stone,
} from '../src';
import { flagOnPlay } from '../src/sim/next/wx_flag_rules';
import { flagTick, type FlagEvent } from '../src/sim/next/wx_flags';

type Layer = DeepPartial<LayeredConfig>;
const ON: Layer = { next: { wx: { enabled: true } } };
/** Every threshold thrown open: a flag on almost any contact. */
const LOOSE: Layer = { next: { wx: { flags: { holding: { grabCos: -1, grabBallYds: 60, chaseYdsPerS: -99 }, interference: { ownYdsPerS: -99, earlyMs: 0, touchYds: 5, closeYdsPerS: -99, throughCos: -2 } } } } };
const LOOKS: Layer[] = [
  {}, { formation: { mirror: true } }, { formation: { receiverRoles: ['WR', 'WR', 'WR', 'TE', 'RB'] } }, { formation: { receiverRoles: ['WR', 'WR', 'TE', 'TE', 'RB'] } },
  { formation: { receiverRoles: ['WR', 'WR', 'WR', 'WR', 'RB'] } }, { formation: { receiverRoles: ['WR', 'WR', 'TE', 'RB', 'RB'] } },
];

interface Snap { setup: PlaySetup; playId: string; layers: Layer[]; drive: SeriesState }
/** Snap `i` of a spread: situations, looks, both callers' calls. */
function snapOf(i: number): Snap {
  const down = 1 + (i % 4), yardsToGoal = Math.max(3, 95 - ((i * 37) % 93)), distance = Math.min([10, 7, 4, 2, 12][i % 5]!, yardsToGoal);
  const seed = (i * 7919 + 13) >>> 0, look = LOOKS[i % LOOKS.length]!, sit = { down, distance, yardsToGoal };
  const base = resolveConfig(DEFAULT_GAME_CONFIG, look);
  return { setup: { seed, ...sit }, playId: callOffense(sit, base, (seed * 3) >>> 0), layers: [look, defenseLayer(callDefense(sit, base, (seed * 7) >>> 0))], drive: at(sit) };
}
const at = (d: { down: number; distance: number; yardsToGoal: number }): SeriesState => ({ score: [7, 3], plays: 20, last: null, drive: { offense: 0, spotX: DEFAULT_GAME_CONFIG.sport.field.widthYds / 2, plays: 2, ...d } });
function play(s: Snap, ...more: Layer[]): { config: ResolvedConfig; state: PlayState; events: SimEvent[] } {
  const config = resolveConfig(DEFAULT_GAME_CONFIG, ...s.layers, ...more), events: SimEvent[] = [];
  const r = runPlay({ config, setup: s.setup, inputs: [{ tick: 0, input: { type: 'callPlay', playId: s.playId } }, { tick: 1, input: { type: 'snap' } }], inputsAt: (x) => { events.push(...x.events); return []; }, log: false });
  return { config, state: r.state, events: [...events, ...r.state.events] };
}
const flags = (events: readonly SimEvent[]): FlagEvent[] => events.filter((e): e is FlagEvent => e.type === 'flag');
/** A final state without what the officials wrote on it. */
const unflagged = (s: PlayState): PlayState => { const { flags: _, ...rest } = s; return { ...rest, events: s.events.filter((e) => e.type !== 'flag') }; };

describe('flags off', () => {
  it('every play and series is as the default config has it, whatever the flag numbers say', () => {
    for (let i = 0; i < 60; i++) {
      const s = snapOf(i), was = play(s);
      expect(was.config.next.wx.enabled).toBe(false);
      expect(was.state).not.toHaveProperty('flags');
      for (const off of [LOOSE, { next: { wx: { enabled: true, flags: { on: false, ...LOOSE.next!.wx!.flags } } } } as Layer]) {
        const now = play(s, off);
        expect(now.state).toEqual(was.state);
        expect(now.events).toEqual(was.events);
        expect(applyPlay(s.drive, now.state, now.config, now.events)).toEqual(applyPlay(s.drive, was.state, was.config, was.events));
      }
    }
  });
  it('a game config saved before the slot existed, loaded over the defaults as saves are, plays on', () => {
    const { next: _, ...old } = DEFAULT_GAME_CONFIG, base = deepMerge(DEFAULT_GAME_CONFIG, old as DeepPartial<GameConfig>);
    const s = snapOf(3), run = (c: ResolvedConfig) => runPlay({ config: c, setup: s.setup, inputs: [{ tick: 0, input: { type: 'callPlay', playId: s.playId } }, { tick: 1, input: { type: 'snap' } }], log: false }).state;
    const now = resolveConfig(base), was = resolveConfig(DEFAULT_GAME_CONFIG), a = run(now), b = run(was);
    expect(a).toEqual(b);
    expect(applyPlay(s.drive, a, now)).toEqual(applyPlay(s.drive, b, was));
  });
});

describe('flags on', () => {
  it('no flag: the play and the series are the same; a flag changes nothing on the field', () => {
    let clean = 0, thrown = 0;
    for (let i = 0; i < 150; i++) {
      const s = snapOf(i), was = play(s), now = play(s, ON);
      expect(unflagged(now.state)).toEqual(was.state);
      expect(now.events.filter((e) => e.type !== 'flag')).toEqual(was.events);
      if (flags(now.events).length) { thrown++; continue; }
      clean++;
      expect(applyPlay(s.drive, now.state, now.config, now.events)).toEqual(applyPlay(s.drive, was.state, was.config, was.events));
    }
    expect(clean).toBeGreaterThan(100);
    expect(thrown).toBeGreaterThan(0);
  });
  it('at most one flag a play, also when almost anything is a foul', () => {
    let n = 0;
    for (let i = 0; i < 80; i++) {
      const r = play(snapOf(i), LOOSE, ON), f = flags(r.events);
      expect(f.length).toBeLessThanOrEqual(1);
      n += f.length;
      // Whoever has only the final state finds the same flag.
      expect(flagOnPlay(r.state)).toEqual(f[0] ?? null);
    }
    expect(n).toBeGreaterThan(50);
  });
});

/** A play lined up and run to `until` (a state), flags on: the first seed that gets there. */
function runTo(until: (s: PlayState) => boolean, playId: string, config: ResolvedConfig): PlayState {
  for (let seed = 1; seed < 60; seed++) {
    let s = createPlay(config, { seed, down: 1, distance: 10, yardsToGoal: 60 });
    for (let t = 0; s.phase !== 'resolved'; t++) {
      s = step(s, t === 0 ? [{ type: 'callPlay', playId }] : t === 1 ? [{ type: 'snap' }] : [], config);
      if (!s.flags?.thrown && until(s)) return s;
    }
  }
  throw new Error('no seed gets there');
}
const move = (s: PlayState, id: string, f: (d: Stone) => Partial<Stone>): PlayState => ({ ...s, disks: s.disks.map((d) => (d.id === id ? { ...d, ...f(d) } : d)) });
const man = (s: PlayState, id: string): Stone => s.disks.find((d) => d.id === id)!;

describe('each foul, from the field', () => {
  // The shipped rules hold everyone back of the line before the snap; these lift that to put a man over it.
  const S = DEFAULT_GAME_CONFIG.sport;
  const cfg = resolveConfig({ ...DEFAULT_GAME_CONFIG, sport: { ...S, los: { ...S.los, defenseConfinedPresnap: false } } }, ON);
  const lined = step(createPlay(cfg, { seed: 5, down: 1, distance: 10, yardsToGoal: 60 }), [{ type: 'callPlay', playId: 'slants' }], cfg);
  const hike = (s: PlayState): PlayState => step(s, [{ type: 'snap' }], cfg);

  it('offside: your defender over the line at the snap; not one a step back', () => {
    const lb = lined.disks.find((d) => d.side === 'defense' && d.role === 'LB')!.id;
    const you = (y: number): PlayState => move({ ...lined, human: { id: lb, steer: { x: 0, y: -1 }, jump: null, moveReadyMs: 0 } }, lb, () => ({ pos: { x: 20, y }, vel: { x: 0, y: 0 } }));
    expect(flags(hike(you(lined.losY - 1.5)).events)).toMatchObject([{ foul: 'offside', side: 'defense', playerId: lb }]);
    expect(flags(hike(you(lined.losY + 1)).events)).toEqual([]);
  });
  it('false start: a man not in motion moving up at the snap, ahead of an offside on the same snap', () => {
    const early = move(lined, 'o1', (d) => ({ pos: { x: d.pos.x, y: lined.losY - 4 }, vel: { x: 0, y: 4 } }));
    expect(flags(hike(early).events)).toMatchObject([{ foul: 'falseStart', side: 'offense', playerId: 'o1' }]);
    const both = move(early, 'd0', (d) => ({ pos: { x: d.pos.x, y: lined.losY - 2 }, vel: { x: 0, y: 0 } }));
    expect(flags(hike(both).events)).toMatchObject([{ foul: 'falseStart' }]);
  });
  it('illegal motion: snapped while the orbit man turns back up to the line; fine while he runs across', () => {
    const run = (wait: number): FlagEvent[] => {
      const c = resolveConfig(DEFAULT_GAME_CONFIG, ON);
      let s = createPlay(c, { seed: 5, down: 1, distance: 10, yardsToGoal: 60 });
      s = step(s, [{ type: 'callPlay', playId: 'slants' }, { type: 'setMotion', diskId: 'o1', motionId: 'orbit' }], c);
      for (let t = 0; t < wait; t++) s = step(s, [], c);
      return flags(step(s, [{ type: 'snap' }], c).events);
    };
    const called = Array.from({ length: 80 }, (_, t) => run(t).length);
    const first = called.indexOf(1), last = called.lastIndexOf(1);
    expect(first).toBeGreaterThan(20);
    expect(run(first)).toMatchObject([{ foul: 'illegalMotion', playerId: 'o1' }]);
    // One short stretch at the end of the motion, and none once he's set.
    expect((last - first) * 50).toBeLessThan(1500);
    expect(called[79]).toBe(0);
  });

  /** A deep ball just thrown, defender `d9` put on its target (`side` -1: at his back, 1: between him and the ball), coming into him `speed` yd/s faster than he runs. */
  const live = resolveConfig(DEFAULT_GAME_CONFIG, ON);
  const up = runTo((s) => s.ball.status === 'inFlight' && s.ball.to.y > s.losY + 8 && s.ball.arriveMs - s.timeMs > 700, 'fourVerticals', live);
  const ball = up.ball as Extract<PlayState['ball'], { status: 'inFlight' }>;
  const beside = (side: 1 | -1, speed: number): PlayState => {
    const r = man(up, ball.targetId), dx = ball.to.x - r.pos.x, dy = ball.to.y - r.pos.y, l = Math.hypot(dx, dy);
    const clear = { ...up, disks: up.disks.map((d) => (d.side === 'defense' ? { ...d, pos: { x: 2, y: 5 }, vel: { x: 0, y: 0 } } : d)) };
    const u = { x: dx / l, y: dy / l };
    return move(clear, 'd9', () => ({ pos: { x: r.pos.x + side * u.x * 0.7, y: r.pos.y + side * u.y * 0.7 }, vel: { x: r.vel.x - side * u.x * speed, y: r.vel.y - side * u.y * speed } }));
  };
  it('pass interference: through the receiver\'s back early; not a light touch, and not late', () => {
    expect(flags(step(beside(-1, 6), [], live).events)).toMatchObject([{ foul: 'passInterference', side: 'defense', playerId: 'd9', againstId: ball.targetId }]);
    expect(flags(step(beside(-1, 0.5), [], live).events)).toEqual([]);
    const late: PlayState = { ...beside(-1, 6), timeMs: ball.arriveMs - 200 };
    expect(flags(step(late, [], live).events)).toEqual([]);
  });
  it('no interference on a man he beats to the ball, a ball out of reach, or a pass that never crosses the line', () => {
    const cut = beside(1, 6), r = man(up, ball.targetId);
    // He runs at the ball in front of the receiver: his to play.
    expect(flags(step(move(cut, 'd9', () => ({ vel: { x: r.vel.x * 0.5, y: r.vel.y * 0.5 } })), [], live).events)).toEqual([]);
    const far = { ...beside(-1, 6), ball: { ...ball, to: { x: ball.to.x, y: ball.to.y + 25 } } };
    expect(flags(step(far, [], live).events)).toEqual([]);
    const short = { ...beside(-1, 6), ball: { ...ball, to: { x: ball.to.x, y: up.losY - 1 } } };
    expect(flags(step(short, [], live).events)).toEqual([]);
  });
  it('no interference on a man standing still, or backing away, whom the receiver runs into', () => {
    for (const vy of [0, 1, 4]) {
      const still = move(beside(1, 0), 'd9', () => ({ vel: { x: 0, y: vy } }));
      expect(flags(step(still, [], live).events)).toEqual([]);
      expect(flags(step({ ...still, human: { id: 'd9', steer: { x: 0, y: 0 }, jump: null, moveReadyMs: 0 } }, [], live).events)).toEqual([]);
    }
  });
  it('pass interference: your defender who went up too soon has no excuse for the contact', () => {
    const you = (atMs: number): PlayState => ({ ...beside(-1, 1), human: { id: 'd9', steer: { x: 0, y: 0 }, jump: { atMs, launchMs: ball.launchMs }, moveReadyMs: 0 } });
    expect(flags(step(you(up.timeMs), [], live).events)).toMatchObject([{ foul: 'passInterference', playerId: 'd9' }]);
    expect(flags(step(beside(-1, 1), [], live).events)).toEqual([]);
  });

  /** A run block: the carrier `past` yards beyond the defender (the blocker then behind his man) or short of him, the defender running at him at `speed`. */
  const ran = runTo((s) => s.yac?.kind === 'run' && !!s.line?.engagements.length, 'insideZone', live);
  const blocked = (past: number, speed: number): PlayState => {
    const e = ran.line!.engagements[0]!, b = man(ran, e.blockerIds[0]!);
    const s = move(ran, e.rusherId, () => ({ pos: { x: b.pos.x, y: b.pos.y + 1 }, vel: { x: 0, y: speed * Math.sign(past) } }));
    return move({ ...s, line: { ...s.line!, engagements: [e], freeUntil: {} } }, s.yac!.carrierId, () => ({ pos: { x: b.pos.x, y: b.pos.y + 1 + past } }));
  };
  it('holding: a man on his way to the ball, grabbed from behind; it takes less if he had got off his block', () => {
    const grab = (past: number, shed: boolean, speed = 4): FlagEvent[] => {
      const s = blocked(past, speed), id = s.line!.engagements[0]!.rusherId, line = { ...s.line!, freeUntil: shed ? { [id]: s.timeMs - 100 } : {} };
      return flags(flagTick({ ...s, line: { ...line, engagements: [] } }, { ...s, line }, live).events);
    };
    expect(grab(5.5, true)).toMatchObject([{ foul: 'holding', side: 'offense', playerId: ran.line!.engagements[0]!.blockerIds[0] }]);
    expect(grab(3, false)).toMatchObject([{ foul: 'holding' }]);
    expect(grab(5.5, false)).toEqual([]);
    // In front of his man; the ball far away; a man standing there.
    expect(grab(-3, true)).toEqual([]);
    expect(grab(8, true)).toEqual([]);
    expect(grab(3, true, 1)).toEqual([]);
  });
  it('holding: not a steady block the runner simply passes, however long it lasts', () => {
    let s = blocked(-3, 0);
    for (let t = 0; t < 3000; t += 50) s = flagTick(s, { ...blocked(-3 + t / 300, 0), timeMs: s.timeMs + 50 }, live);
    expect(flags(s.events)).toEqual([]);
    expect(s).not.toHaveProperty('flags');
  });
  it('a block in the back downfield; a block from the front is clean', () => {
    const c = man(ran, ran.yac!.carrierId).pos;
    const field = (vy: number): FlagEvent[] => {
      const s = { ...ran, line: { ...ran.line!, engagements: [] } };
      const set = move(move(s, 'o1', () => ({ pos: { x: c.x + 1, y: c.y - 1 } })), 'd9', () => ({ pos: { x: c.x + 1, y: c.y }, vel: { x: 0, y: vy } }));
      return flags(flagTick({ ...set, events: [] }, { ...set, events: [{ type: 'block', blockerId: 'o1', defenderId: 'd9', timeMs: set.timeMs }] }, live).events);
    };
    expect(field(7)).toMatchObject([{ foul: 'blockInBack', side: 'offense', playerId: 'o1', againstId: 'd9' }]);
    expect(field(-7)).toEqual([]);
  });
});

/** A finished play with this result and flag, from `yardsToGoal` out. */
const donePlay = resolveConfig(DEFAULT_GAME_CONFIG);
const finished = play(snapOf(0)).state;
function ended(yardsToGoal: number, r: Partial<PlayResult>, flag: Partial<FlagEvent> & Pick<FlagEvent, 'foul' | 'side'>, spotYds = 5): { state: PlayState; events: SimEvent[] } {
  const losY = goalLineY(donePlay.sport) - yardsToGoal, x = finished.spotX;
  const result: PlayResult = { ...finished.result!, kind: 'run', outcome: 'ballDown', yards: 0, timeMs: 6000, reason: 'tackle', ...r };
  const f: FlagEvent = { type: 'flag', playerId: flag.side === 'offense' ? 'o6' : 'd9', timeMs: 3000, spot: { x, y: losY + spotYds }, ...flag };
  return { state: { ...finished, losY, result, ball: { status: 'dead', pos: { x, y: losY + result.yards } }, events: [], flags: { thrown: f } }, events: [{ type: 'snap', timeMs: 100 }, f] };
}
const TD: Partial<PlayResult> = { outcome: donePlay.sport.outcomeMapping.receiverWinsInGoal, reason: 'touchdown' };
const cfgOf = (answer: 'auto' | 'accept' | 'decline'): ResolvedConfig => resolveConfig(DEFAULT_GAME_CONFIG, ON, { next: { wx: { flags: { answer } } } });
function after(d: { down: number; distance: number; yardsToGoal: number }, r: Partial<PlayResult>, flag: Partial<FlagEvent> & Pick<FlagEvent, 'foul' | 'side'>, answer: 'auto' | 'accept' | 'decline' = 'accept', spotYds = 5): SeriesState {
  const p = ended(d.yardsToGoal, r, flag, spotYds);
  return applyPlay(at(d), p.state, cfgOf(answer), p.events);
}
const HOLD = { foul: 'holding', side: 'offense' } as const, PI = { foul: 'passInterference', side: 'defense' } as const, OFF = { foul: 'offside', side: 'defense' } as const;
const INC: Partial<PlayResult> = { kind: 'noContest', outcome: 'incomplete', reason: 'arrival' };

describe('what a flag costs', () => {
  it('holding: ten back from where it was snapped, the down again', () => {
    expect(after({ down: 2, distance: 7, yardsToGoal: 60 }, { yards: 20 }, HOLD)).toMatchObject({ score: [7, 3], plays: 21, drive: { offense: 0, down: 2, distance: 17, yardsToGoal: 70, plays: 3 }, last: { outcome: 'continue', yards: -10, flag: { foul: 'holding', side: 'offense', playerId: 'o6', accepted: true } } });
    expect(after({ down: 4, distance: 2, yardsToGoal: 60 }, { yards: 20 }, HOLD).drive).toMatchObject({ offense: 0, down: 4, distance: 12 });
  });
  it('half the distance near a goal line', () => {
    expect(after({ down: 1, distance: 10, yardsToGoal: 88 }, { yards: 3 }, HOLD).drive).toMatchObject({ yardsToGoal: 94, distance: 16 });
    expect(after({ down: 1, distance: 6, yardsToGoal: 6 }, INC, OFF).drive).toMatchObject({ down: 1, yardsToGoal: 3, distance: 3 });
  });
  it('holding in his own end zone is a safety', () => {
    const s = after({ down: 1, distance: 10, yardsToGoal: 97 }, { yards: 4 }, HOLD, 'accept', -4);
    expect(s).toMatchObject({ score: [7, 5], drive: { offense: 1, down: 1 }, last: { outcome: 'safety' } });
    expect(after({ down: 1, distance: 10, yardsToGoal: 97 }, { yards: 4 }, HOLD, 'accept', -2).score).toEqual([7, 3]);
  });
  it('offside: five up and the down again, or a first down if that is enough', () => {
    expect(after({ down: 3, distance: 8, yardsToGoal: 50 }, INC, OFF)).toMatchObject({ drive: { down: 3, distance: 3, yardsToGoal: 45 }, last: { outcome: 'continue', yards: 5 } });
    expect(after({ down: 4, distance: 5, yardsToGoal: 50 }, INC, OFF)).toMatchObject({ drive: { offense: 0, down: 1, distance: 10, yardsToGoal: 45 }, last: { outcome: 'firstDown' } });
  });
  it('pass interference: fifteen or the spot if closer, a first down; at the two from the end zone', () => {
    expect(after({ down: 3, distance: 25, yardsToGoal: 60 }, INC, PI, 'accept', 40)).toMatchObject({ drive: { down: 1, distance: 10, yardsToGoal: 45 }, last: { outcome: 'firstDown', yards: 15 } });
    expect(after({ down: 3, distance: 25, yardsToGoal: 60 }, INC, PI, 'accept', 6).drive).toMatchObject({ down: 1, distance: 10, yardsToGoal: 54 });
    expect(after({ down: 3, distance: 9, yardsToGoal: 9 }, INC, PI, 'accept', 12).drive).toMatchObject({ down: 1, distance: 2, yardsToGoal: 2 });
    expect(after({ down: 3, distance: 2, yardsToGoal: 2 }, INC, PI, 'accept', 6).drive).toMatchObject({ down: 1, distance: 1, yardsToGoal: 1 });
  });
  it('declined: exactly the play as it stands, with the flag noted', () => {
    const d = { down: 2, distance: 7, yardsToGoal: 60 }, p = ended(60, { yards: 20 }, HOLD);
    const stands = applyPlay(at(d), p.state, donePlay, p.events), no = after(d, { yards: 20 }, HOLD, 'decline');
    expect(no).toEqual({ ...stands, last: { ...stands.last, flag: { foul: 'holding', side: 'offense', playerId: 'o6', accepted: false } } });
  });
  it('left to choose, the wronged team takes the better one', () => {
    const picks = (...a: Parameters<typeof after>): boolean => after(a[0], a[1], a[2], 'auto', a[4]).last!.flag!.accepted;
    const d = { down: 2, distance: 7, yardsToGoal: 30 };
    // A touchdown wiped by holding; one kept over an offside or an interference.
    expect(picks(d, { ...TD, yards: 30 }, HOLD)).toBe(true);
    expect(picks(d, { ...TD, yards: 30 }, OFF)).toBe(false);
    expect(picks(d, { ...TD, yards: 30 }, PI, 'auto', 20)).toBe(false);
    // An interception wiped by a foul on the defense; kept over holding.
    expect(picks(d, { kind: 'defenderWins', outcome: 'interception' }, OFF)).toBe(true);
    expect(picks(d, { kind: 'defenderWins', outcome: 'interception' }, HOLD)).toBe(false);
    // Third and long, stopped: the defense would rather have fourth down.
    expect(picks({ down: 3, distance: 10, yardsToGoal: 70 }, INC, HOLD)).toBe(false);
    expect(picks({ down: 4, distance: 10, yardsToGoal: 70 }, INC, HOLD)).toBe(false);
    expect(picks({ down: 1, distance: 10, yardsToGoal: 70 }, { yards: 12 }, HOLD)).toBe(true);
    // A long gain beats five yards.
    expect(picks(d, { yards: 18 }, OFF)).toBe(false);
  });
  it('left to choose, nobody gives back his own score: a touchdown stands over any foul on the defense, from every spot and down', () => {
    for (let ytg = 1; ytg <= 30; ytg++) for (let down = 1; down <= 4; down++) for (const distance of [Math.min(10, ytg), Math.min(1, ytg)]) for (const [f, spot] of [[OFF, 0], [PI, ytg + 3], [PI, ytg / 2]] as const) {
      const s = after({ down, distance, yardsToGoal: ytg }, { ...TD, yards: ytg }, f, 'auto', spot);
      expect(s.last).toMatchObject({ outcome: 'touchdown', flag: { accepted: false } });
      // The same touchdown under the offense's own holding is always wiped out.
      expect(after({ down, distance, yardsToGoal: ytg }, { ...TD, yards: ytg }, HOLD, 'auto').last).toMatchObject({ flag: { accepted: true } });
    }
  });
  it('left to choose, the defense keeps its safety', () => {
    for (let ytg = 90; ytg < 100; ytg++) {
      const s = after({ down: 2, distance: 10, yardsToGoal: ytg }, { kind: 'sack', outcome: 'sack', reason: 'sack', yards: ytg - 101 }, HOLD, 'auto', -1);
      expect(s).toMatchObject({ score: [7, 5], last: { outcome: 'safety', flag: { accepted: false } } });
    }
  });
  it('a false start is dead: the play never counts, whatever the answer', () => {
    const s = after({ down: 1, distance: 10, yardsToGoal: 70 }, { yards: 40 }, { foul: 'falseStart', side: 'offense' }, 'decline');
    expect(s).toMatchObject({ drive: { down: 1, distance: 15, yardsToGoal: 75 }, last: { flag: { accepted: true } } });
  });
  it('a caller with only the final state gets the same series', () => {
    const p = ended(60, { yards: 20 }, HOLD), d = at({ down: 2, distance: 7, yardsToGoal: 60 });
    expect(applyPlay(d, p.state, cfgOf('auto'))).toEqual(applyPlay(d, p.state, cfgOf('auto'), p.events));
  });
  it('nothing on a wiped-out play counts; everything on a declined one does', () => {
    const p = ended(60, { yards: 20 }, HOLD), d = { down: 2, distance: 7, yardsToGoal: 60 };
    const yes = houseRuling(after(d, { yards: 20 }, HOLD).last, donePlay), no = houseRuling(after(d, { yards: 20 }, HOLD, 'decline').last, donePlay);
    expect(ruledEvents(p.events, yes)).toEqual([]);
    expect(ruledEvents(p.events, no)).toEqual(p.events);
  });
  it('a house rule still rules the play when the flag is declined', () => {
    const rules: Layer = { customRules: { list: [{ when: [{ id: 'run' }], then: { id: 'touchdown' } }] } } as Layer;
    const p = ended(60, { yards: 3 }, HOLD), d = at({ down: 2, distance: 7, yardsToGoal: 60 });
    const c = (answer: 'accept' | 'decline') => resolveConfig(DEFAULT_GAME_CONFIG, rules, ON, { next: { wx: { flags: { answer } } } });
    const state: PlayState = { ...p.state, call: { type: 'run', runId: 'insideZone', dir: 1 } };
    expect(applyPlay(d, state, c('decline'), p.events).last).toMatchObject({ outcome: 'touchdown', houseRule: 0, flag: { accepted: false } });
    expect(applyPlay(d, state, c('accept'), p.events).last).not.toHaveProperty('houseRule');
  });
  it('the clock stops on a penalty walked off, and a period never ends on one against the defense', () => {
    const d = { down: 2, distance: 7, yardsToGoal: 60 }, c = cfgOf('accept'), b = at(d);
    const tick = (secondsLeft: number, r: Partial<PlayResult>, f: typeof HOLD | typeof OFF, answer: 'accept' | 'decline' = 'accept') => {
      const p = ended(60, r, f), s = applyPlay(b, p.state, cfgOf(answer), p.events);
      return afterPlay(b, s, { ...startClock(b, c), secondsLeft }, clockEventOfPlay(b, s, p.state, c), c);
    };
    expect(tick(300, { yards: 3 }, HOLD)).toMatchObject({ running: false, secondsLeft: 294 });
    expect(tick(300, { yards: 3 }, HOLD, 'decline')).toMatchObject({ running: true });
    expect(tick(4, { yards: 3 }, OFF).secondsLeft).toBe(1);
    expect(tick(0.5, { yards: 3 }, OFF).secondsLeft).toBe(0.5);
    expect(tick(4, { yards: 3 }, HOLD).secondsLeft).toBe(0);
  });
});

describe('interference when it matters', () => {
  const d = { down: 4, distance: 12, yardsToGoal: 48 }, late = ended(48, INC, PI, 20), c = cfgOf('auto');
  it('fourth down: the turnover on downs is wiped, and it is first down for the same team', () => {
    expect(applyPlay(at(d), late.state, cfgOf('decline'), late.events)).toMatchObject({ drive: { offense: 1 }, last: { outcome: 'turnoverOnDowns' } });
    expect(applyPlay(at(d), late.state, c, late.events)).toMatchObject({ drive: { offense: 0, down: 1, distance: 10, yardsToGoal: 33 }, last: { outcome: 'firstDown', flag: { accepted: true } } });
  });
  it('as a half or the game runs out: one more snap, then it ends', () => {
    for (const quarter of [2, 4]) {
      const b = at(d), s = applyPlay(b, late.state, c, late.events);
      const clock = afterPlay(b, s, { ...startClock(b, c), quarter, secondsLeft: 4 }, clockEventOfPlay(b, s, late.state, c), c);
      expect(clock).toMatchObject({ quarter, secondsLeft: 1, running: false, phase: 'play' });
      const next = beforeSnap(s, clock, 25, c);
      expect(next.clock).toMatchObject({ quarter, secondsLeft: 1 });
      expect(next.series.drive).toEqual(s.drive);
      // An ordinary play on that snap: the period is over.
      const run = ended(33, { yards: 3 }, HOLD), plain: PlayState = { ...run.state, flags: undefined };
      const s2 = applyPlay(next.series, plain, c, []), after2 = afterPlay(next.series, s2, next.clock, clockEventOfPlay(next.series, s2, plain, c), c);
      const end = beforeSnap(s2, after2, 25, c).clock;
      expect(quarter === 4 ? end.phase : end.quarter).toBe(quarter === 4 ? 'final' : 3);
    }
  });
  it('a two-point try is scored as it was played: penalties are not walked off on one', () => {
    const p = ended(2, { ...TD, yards: 2 }, HOLD, 1), b = at({ down: 1, distance: 10, yardsToGoal: 75 });
    expect(applyTwoPoint(b, p.state, c, 2, { events: p.events })).toEqual(applyTwoPoint(b, p.state, donePlay, 2, { events: p.events }));
  });
});

describe('the answer after the whistle', () => {
  it('is one more layer: the same snap bit for bit, through JSON too, and a different series', () => {
    let n = 0;
    for (let i = 0; i < 400 && n < 4; i++) {
      const s = snapOf(i), live = play(s, ON);
      if (!flags(live.events).length) continue;
      n++;
      const seen: SeriesState[] = [];
      for (const answer of ['accept', 'decline'] as const) {
        const logged = JSON.parse(JSON.stringify({ ...s, layers: [...s.layers, ON, { next: { wx: { flags: { answer } } } }] })) as Snap;
        const again = play(logged);
        expect(again.config.next.wx.flags.answer).toBe(answer);
        expect(again.state).toEqual(live.state);
        expect(JSON.stringify(again.events)).toBe(JSON.stringify(live.events));
        const out = applyPlay(s.drive, again.state, again.config, again.events);
        expect(out.last!.flag!.accepted).toBe(answer === 'accept');
        seen.push(out);
      }
      expect(seen[0]!.drive).not.toEqual(seen[1]!.drive);
    }
    expect(n).toBe(4);
  });
  it('a play saved as JSON after the flag and picked up again ends the same, with no second flag', () => {
    const c = resolveConfig(DEFAULT_GAME_CONFIG, LOOSE, ON);
    const go = (save: boolean): { s: PlayState; n: number } => {
      let s = createPlay(c, { seed: 11, down: 1, distance: 10, yardsToGoal: 60 }), n = 0;
      const call: PlayerInput[] = [{ type: 'callPlay', playId: 'counter' }];
      for (let t = 0; s.phase !== 'resolved'; t++) {
        s = step(s, t === 0 ? call : t === 1 ? [{ type: 'snap' }] : [], c);
        n += flags(s.events).length;
        if (save && s.flags) s = JSON.parse(JSON.stringify(s)) as PlayState;
      }
      return { s, n };
    };
    const kept = go(false);
    expect(kept.n).toBe(1);
    expect(go(true)).toEqual(kept);
  });
});

describe('how often flags fly, AI against AI', () => {
  it('holding on 1.5 to 3% of plays, interference on 1 to 2% of passes, and nothing else to speak of', () => {
    const N = 4000, c: Record<string, number> = {};
    let passes = 0;
    for (let i = 0; i < N; i++) {
      const r = play(snapOf(i), ON);
      if (r.state.call.type === 'pass') passes++;
      for (const f of flags(r.events)) c[f.foul] = (c[f.foul] ?? 0) + 1;
    }
    const share = (k: string, of: number): number => (c[k] ?? 0) / of;
    expect(share('holding', N)).toBeGreaterThanOrEqual(0.015);
    expect(share('holding', N)).toBeLessThanOrEqual(0.03);
    expect(share('passInterference', passes)).toBeGreaterThanOrEqual(0.01);
    expect(share('passInterference', passes)).toBeLessThanOrEqual(0.02);
    expect(share('blockInBack', N) + share('offside', N) + share('falseStart', N) + share('illegalMotion', N)).toBeLessThan(0.003);
  }, 240_000);
});
