/**
 * Engine-run defenders play the ball as a person can (`next.du.ai`, docs/decisions/ai_defender_moves.md): the pick, the
 * swat, or the ordinary play, by what each is worth. Off (as shipped) nothing here runs.
 */
import { describe, expect, it } from 'vitest';
import { duAiLeadMs, duAiStakes, duAiValues, expectedPoints, startSeries, tryMark, twoPointSetup, isReceiver, jumpBoost, runPlay, step, type PlayState, type PlayerInput, type ResolvedConfig, type Vec } from '../../src';
import type { Ratings } from '../../src/config/ratings';
import { SETUP, feed, fullConfig, idle, play } from '../helpers';

const cfgOf = (ai: boolean, more: object = {}): ResolvedConfig => fullConfig({ next: { du: { enabled: true, ai: { enabled: ai, ...more } } }, qb: { policy: 'player' } });
const ON = cfgOf(true), OFF = cfgOf(false);
const MAN = 'd5';
const at = (s: PlayState, id: string, pos: Vec): PlayState => ({ ...s, disks: s.disks.map((d) => (d.id === id ? { ...d, pos, vel: { x: 0, y: 0 } } : d)) });
const rate = (s: PlayState, id: string, ratings: Partial<Ratings>): PlayState => ({ ...s, disks: s.disks.map((d) => (d.id === id ? { ...d, ratings: { ...d.ratings, ...ratings } } : d)) });
type Ev = PlayState['events'][number];

interface Throw { state: PlayState; events: Ev[]; decisions: (readonly [string, string, number])[] }
/**
 * A throw to the first receiver with `MAN` (engine-run unless `human`) held a yard off where it comes down, the other
 * defenders as they play. `down`, his `ratings` and who the person has are the knobs.
 */
function thrown(cfg: ResolvedConfig, seed: number, o: { ratings?: Partial<Ratings>; down?: number; human?: string } = {}): Throw {
  const start: PlayerInput[] = [...(o.human ? [{ type: 'controlDefender', defenderId: o.human } as PlayerInput] : []), { type: 'callPlay', playId: 'slants' }, { type: 'snap' }];
  let s = idle(feed(play(cfg, { ...SETUP, seed, yardsToGoal: 70, down: o.down ?? 1 }), start, cfg), 14, cfg);
  if (o.ratings) s = rate(s, MAN, o.ratings);
  s = feed(s, [{ type: 'throw', receiverId: s.disks.find(isReceiver)!.id }], cfg);
  if (s.ball.status !== 'inFlight') throw new Error('no throw');
  const ball = s.ball, events: Ev[] = [];
  let decisions = s.decisions ?? [];
  while (s.phase === 'live' && s.ball.status === 'inFlight') {
    s = step(at(s, MAN, { x: ball.to.x + 1, y: ball.to.y }), [], cfg);
    events.push(...s.events);
    decisions = s.decisions ?? decisions;
  }
  return { state: s, events, decisions: decisions as Throw['decisions'] };
}
const N = 80;
interface Tally { picks: number; caught: number; yards: number; jumps: Record<string, number>; quality: number; calls: number[] }
function tally(cfg: ResolvedConfig, o: Parameters<typeof thrown>[2] = {}): Tally {
  const out: Tally = { picks: 0, caught: 0, yards: 0, jumps: {}, quality: 0, calls: [0, 0, 0] };
  for (let seed = 1; seed <= N; seed++) {
    const t = thrown(cfg, seed, o);
    // Played on to the whistle, so a beaten man's time on the ground shows up as yards.
    const end = t.state.phase === 'resolved' ? t.state : idle(t.state, 200, cfg);
    const r = end.result;
    if (r?.outcome === 'interception' && r.winnerId === MAN) out.picks++;
    if (!r || r.outcome === 'catch') { out.caught++; out.yards += r?.yards ?? 0; }
    for (const e of t.events) if (e.type === 'jump' && e.defenderId === MAN) { out.jumps[e.how ?? ''] = (out.jumps[e.how ?? ''] ?? 0) + 1; out.quality += e.quality; }
    for (const d of t.decisions) if (d[0] === MAN && d[1] === 'ballPlay') out.calls[d[2]]!++;
  }
  return out;
}
const total = (j: Record<string, number>): number => Object.values(j).reduce((a, b) => a + b, 0);

describe('off', () => {
  it('ships off, and with the switch off nobody the engine plays goes up: no jump, no call, no state', () => {
    expect(fullConfig().next.du.ai.enabled).toBe(false);
    for (let seed = 1; seed <= 12; seed++) {
      const t = thrown(OFF, seed);
      expect(t.events.some((e) => e.type === 'jump')).toBe(false);
      expect(t.decisions.some((d) => d[1] === 'ballPlay')).toBe(false);
      expect('duAi' in t.state).toBe(false);
    }
  });
  it('on without Your defender is off too, and a snap nobody throws on is the same snap', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const setup = { ...SETUP, seed, yardsToGoal: 70 };
      const run = (config: ResolvedConfig, playId: string) => runPlay({ config, setup, inputs: [{ tick: 0, input: { type: 'callPlay', playId } }, { tick: 1, input: { type: 'snap' } }], log: false }).state;
      expect(run(fullConfig({ next: { du: { ai: { enabled: true } } } }), 'slants')).toEqual(run(fullConfig(), 'slants'));
      expect(run(fullConfig({ next: { du: { enabled: true, ai: { enabled: true } } } }), 'insideZone')).toEqual(run(fullConfig({ next: { du: { enabled: true } } }), 'insideZone'));
    }
  });
});

describe('on, with nobody going up', () => {
  it('a thrown pass where every call is to play it as always is the off snap, event for event and roll for roll', () => {
    // A jump that is worth nothing: everyone near the ball weighs it and plays it as always.
    const never = { jump: { pick: { bonus: -9, reachScale: 0, interceptChance: 0 }, swat: { bonus: -9, reachScale: 0 } } };
    const on = fullConfig({ next: { du: { enabled: true, ai: { enabled: true }, ...never } }, qb: { policy: 'player' } });
    const off = fullConfig({ next: { du: { enabled: true, ...never } }, qb: { policy: 'player' } });
    let calls = 0;
    for (let seed = 1; seed <= 16; seed++) {
      const a = thrown(on, seed), b = thrown(off, seed);
      const mine = a.decisions.filter((d) => d[1] === 'ballPlay');
      calls += mine.length;
      expect(mine.every((d) => d[2] === 0)).toBe(true);
      expect(a.events).toEqual(b.events);
      expect(a.state.rng).toBe(b.state.rng);
      // The whole state, but for the calls written down.
      const { decisions: _d, ...rest } = a.state;
      void _d;
      expect({ ...rest, ...(b.state.decisions ? { decisions: b.state.decisions } : {}) }).toEqual(b.state);
      expect(a.decisions.filter((d) => d[1] !== 'ballPlay')).toEqual(b.decisions);
    }
    expect(calls).toBeGreaterThan(16);
  });
});

describe('on: an engine-run man near the ball chooses', () => {
  const off = tally(OFF), on = tally(ON);
  const sure = tally(ON, { ratings: { hands: 100 } }), stone = tally(ON, { ratings: { hands: 0 } });
  if (process.env.SHOW) console.log(JSON.stringify({ off, on, sure, stone }));

  it('he goes up, once a throw, and it is written down: a jump event and his ballPlay call', () => {
    expect(total(on.jumps)).toBeGreaterThan(N / 2);
    expect(total(on.jumps)).toBeLessThanOrEqual(N);
    expect(on.calls[1]! + on.calls[2]!).toBe(total(on.jumps));
    expect(on.calls[1]).toBe(on.jumps.pick ?? 0);
    expect(on.calls[2]).toBe(on.jumps.swat ?? 0);
  });
  it('it pays: fewer catches than a man who only plays it as always', () => {
    expect(on.caught).toBeLessThan(off.caught);
  });
  it('good hands go for the pick more and get it; bad hands knock it down more and do not', () => {
    expect(sure.jumps.pick ?? 0).toBeGreaterThan(2 * (stone.jumps.pick ?? 0));
    expect(stone.jumps.swat ?? 0).toBeGreaterThan(sure.jumps.swat ?? 0);
    expect(sure.picks).toBeGreaterThan(off.picks);
    expect(sure.picks).toBeGreaterThan(stone.picks);
  });
  it('the risk is real: beaten in the air, he is on the ground exactly as long as a person\'s man is', () => {
    const J = ON.next.du.jump;
    let seen = 0;
    for (let seed = 1; seed <= N; seed++) {
      const t = thrown(ON, seed, { ratings: { hands: 100 } });
      const jump = t.events.find((e): e is Extract<Ev, { type: 'jump' }> => e.type === 'jump' && e.defenderId === MAN);
      if (!jump?.how || t.state.phase !== 'live' || t.state.ball.status !== 'held') continue;
      seen++;
      expect(t.state.disks.find((d) => d.id === MAN)!.stunUntilMs).toBe(t.state.timeMs + J[jump.how].beatenStunMs);
    }
    expect(seen).toBeGreaterThan(0);
  });
  it('and it costs yards: the catch over a beaten man gains more than the same catch with him on his feet', () => {
    let down = 0, up = 0, seen = 0;
    for (let seed = 1; seed <= N; seed++) {
      const t = thrown(ON, seed, { ratings: { hands: 100 } });
      if (!t.events.some((e) => e.type === 'jump' && e.defenderId === MAN && e.how === 'pick') || t.state.phase !== 'live' || t.state.ball.status !== 'held') continue;
      seen++;
      const end = (s: PlayState): number => idle(s, 240, ON).result?.yards ?? 0;
      down += end(t.state);
      up += end({ ...t.state, disks: t.state.disks.map((d) => (d.id === MAN ? { ...d, stunUntilMs: null } : d)) });
    }
    expect(seen).toBeGreaterThan(0);
    expect(down).toBeGreaterThan(up);
  });
  it('what he weighs is the game\'s own expected points: a pick is worth more than a breakup, a breakup more than a catch, until fourth down', () => {
    const live = (down: number): PlayState => {
      let s = idle(feed(play(ON, { ...SETUP, seed: 3, yardsToGoal: 70, down }), [{ type: 'callPlay', playId: 'slants' }, { type: 'snap' }], ON), 14, ON);
      s = feed(s, [{ type: 'throw', receiverId: s.disks.find(isReceiver)!.id }], ON);
      return s;
    };
    const first = duAiStakes(live(1), ON), fourth = duAiStakes(live(4), ON);
    expect(first.picked).toBeGreaterThan(first.incomplete);
    expect(first.incomplete).toBeGreaterThan(first.caught);
    // The table itself: second and ten at the same spot, negated.
    expect(first.incomplete).toBeCloseTo(-expectedPoints(ON.qb.epa, 2, 10, 70), 12);
    // Fourth down: an incompletion is the ball at the line, a pick is the ball further from their goal.
    expect(fourth.incomplete).toBeCloseTo(expectedPoints(ON.qb.epa, 1, 10, 30), 12);
    expect(fourth.picked).toBeLessThanOrEqual(fourth.incomplete);
  });
  it('a pick in the end zone is the ball at the series\' touchback spot; a try is worth its points and nothing else', () => {
    const goal = (extra: object): PlayState => {
      let s = idle(feed(play(ON, { ...SETUP, seed: 3, yardsToGoal: 2, distance: 2, down: 4, ...extra }), [{ type: 'callPlay', playId: 'slants' }, { type: 'snap' }], ON), 14, ON);
      s = feed(s, [{ type: 'throw', receiverId: s.disks.find(isReceiver)!.id }], ON);
      if (s.ball.status !== 'inFlight') throw new Error('no throw');
      return { ...s, ball: { ...s.ball, to: { x: s.ball.to.x, y: s.losY + 5 } } };
    };
    const fourth = duAiStakes(goal({}), ON), tryFor = duAiStakes(goal({ tryPoints: 2 }), ON);
    expect(fourth.scores).toBe(true);
    expect(fourth.picked).toBeCloseTo(expectedPoints(ON.qb.epa, 1, 10, ON.sport.series.touchbackYardsToGoal), 12);
    expect(fourth.caught).toBe(-(ON.sport.scoring[ON.sport.outcomeMapping.receiverWinsInGoal] ?? 0));
    expect(tryFor).toEqual({ caught: -2, incomplete: 0, picked: 0, scores: true });
    // Short of the line on a try: no good, whatever happens.
    const short = goal({ tryPoints: 2 });
    expect(duAiStakes({ ...short, ball: { ...short.ball, to: { x: 0, y: short.losY + 1 } } as PlayState['ball'] }, ON)).toEqual({ caught: 0, incomplete: 0, picked: 0, scores: false });
    // The mark stays off the play unless the switch is on, and `tryMark` makes none then.
    expect(play(OFF, { ...SETUP, tryPoints: 2 }).situation).toEqual({ down: SETUP.down, distance: SETUP.distance, yardsToGoal: SETUP.yardsToGoal });
    expect(tryMark(OFF, 2)).toEqual({});
    expect(tryMark(ON, 2)).toEqual({ tryPoints: ON.specialTeams.twoPoint.points });
    expect(twoPointSetup(startSeries(OFF), OFF, 1)).not.toHaveProperty('tryPoints');
    expect(twoPointSetup(startSeries(ON), ON, 1).tryPoints).toBe(ON.specialTeams.twoPoint.points);
  });
  it('fourth down: an incompletion is the ball already, so nobody risks the pick', () => {
    const fourth = tally(ON, { ratings: { hands: 100 }, down: 4 });
    expect(fourth.jumps.pick ?? 0).toBe(0);
    expect(fourth.jumps.swat ?? 0).toBeGreaterThan(sure.jumps.swat ?? 0);
  });
  it('awareness is his timing: a sharper man goes up nearer the moment', () => {
    const sharp = tally(ON, { ratings: { awareness: 100 } }), dull = tally(ON, { ratings: { awareness: 0 } });
    if (process.env.SHOW) console.log(JSON.stringify({ sharp, dull }));
    // Near the moment more often, he goes up more often (a man far off it knows, and plays it as always).
    expect(total(sharp.jumps)).toBeGreaterThan(total(dull.jumps));
    // The same error every engine-run player has (`moves.ai.timing`), about the same ideal moment.
    const ideal = ON.defender.playBall.idealMs, T = ON.moves.ai.timing;
    const s = thrown(ON, 3).state.disks.find((x) => x.id === MAN)!;
    const miss = (awareness: number): number => { let sum = 0; for (let rng = 1; rng <= 400; rng++) sum += Math.abs(duAiLeadMs({ ...s, ratings: { awareness } }, rng * 7919, ON) - ideal); return sum / 400; };
    expect(miss(100)).toBeLessThan(miss(50));
    expect(miss(50)).toBeLessThan(miss(0));
    // A normal error's mean miss is about 0.8 of its sd.
    expect(miss(50) / T.sdMs).toBeGreaterThan(0.6);
    expect(miss(50) / T.sdMs).toBeLessThan(1);
  });
});

describe('one physics, and the person\'s man is his own', () => {
  it('the jump an engine-run man makes is the person\'s jump: the same edge from the same function', () => {
    const s = thrown(ON, 5).state.disks.find((x) => x.id === MAN)!;
    const J = ON.next.du.jump, ideal = ON.defender.playBall.idealMs;
    expect(jumpBoost(s, 'swat', ideal, ON)).toEqual({ id: MAN, bonus: J.swat.bonus, reachScale: 1 + J.swat.reachScale, interceptChance: 0 });
    expect(jumpBoost({ ...s, ratings: { hands: 100 } }, 'pick', ideal, ON).interceptChance).toBeCloseTo(J.pick.interceptChance + ON.defender.playBall.perHands, 12);
    expect(jumpBoost(s, 'pick', ON.defender.playBall.windowMs + 1, ON).bonus).toBe(-J.pick.earlyPenalty);
  });
  it('the chooser never acts for the man a person has, whatever he does or does not press', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const t = thrown(ON, seed, { human: MAN });
      expect(t.events.some((e) => e.type === 'jump' && e.defenderId === MAN)).toBe(false);
      expect(t.decisions.some((d) => d[0] === MAN && d[1] === 'ballPlay')).toBe(false);
    }
  });
  it('his values are the contest\'s own odds: a swat is worth more than standing, a pick more with better hands', () => {
    let s = idle(feed(play(ON, { ...SETUP, seed: 9, yardsToGoal: 70 }), [{ type: 'callPlay', playId: 'slants' }, { type: 'snap' }], ON), 14, ON);
    s = feed(s, [{ type: 'throw', receiverId: s.disks.find(isReceiver)!.id }], ON);
    if (s.ball.status !== 'inFlight') throw new Error('no throw');
    const ball = s.ball;
    while (ball.arriveMs - s.timeMs > OFF.defender.playBall.idealMs) s = step(at(s, MAN, { x: ball.to.x + 1, y: ball.to.y }), [], OFF);
    const me = s.disks.find((x) => x.id === MAN)!;
    const [stand, pick, swat] = duAiValues(s, me, ON);
    expect(swat!).toBeGreaterThan(stand!);
    expect(duAiValues(s, { ...me, ratings: { hands: 100 } }, ON)[1]!).toBeGreaterThan(pick!);
    expect(duAiValues(s, { ...me, ratings: { hands: 0 } }, ON)[1]!).toBeLessThan(pick!);
  });
});

describe('seeded', () => {
  it('the same snap twice is the same snap, jumps and all', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const a = thrown(ON, seed), b = thrown(ON, seed);
      expect(b.state).toEqual(a.state);
      expect(b.events).toEqual(a.events);
    }
  });
});
