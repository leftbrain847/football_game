/**
 * Engine-run defenders play the ball as a person can (`next.du.ai`, docs/decisions/ai_defender_moves.md): the pick, the
 * swat, or the ordinary play, by what each is worth. On as shipped (2026-12-29, docs/decisions/switch_on_5.md); off, nothing here runs.
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, contestantsAt, contestOdds, type Flight, duAiLeadMs, duAiStakes, duAiValues, expectedPoints, startSeries, tryMark, twoPointSetup, isReceiver, jumpBoost, leadQuality, runPlay, step, type PlayState, type PlayerInput, type ResolvedConfig, type Vec } from '../../src';
import type { Ratings } from '../../src/config/ratings';
import { HEIGHT_FULL } from '../../src/config/height';
import { SETUP, feed, fullConfig, idle, play } from '../helpers';

const cfgOf = (ai: boolean, more: object = {}, rest: object = {}): ResolvedConfig => fullConfig({ next: { du: { enabled: true, ai: { enabled: ai, ...more } } }, qb: { policy: 'player' }, ...rest });
const ON = cfgOf(true), OFF = cfgOf(false);
const MAN = 'd5';
const at = (s: PlayState, id: string, pos: Vec): PlayState => ({ ...s, disks: s.disks.map((d) => (d.id === id ? { ...d, pos, vel: { x: 0, y: 0 } } : d)) });
const rate = (s: PlayState, id: string, ratings: Partial<Ratings>): PlayState => ({ ...s, disks: s.disks.map((d) => (d.id === id ? { ...d, ratings: { ...d.ratings, ...ratings } } : d)) });
type Ev = PlayState['events'][number];

type Press = { how: 'pick' | 'swat'; leadMs: number } | undefined;
interface Throw { state: PlayState; events: Ev[]; decisions: (readonly [string, string, number])[] }
/**
 * A throw to the first receiver with `MAN` (engine-run unless `human`) held a yard off where it comes down, the other
 * defenders as they play. `down`, his `ratings` and who the person has are the knobs.
 */
function thrown(cfg: ResolvedConfig, seed: number, o: { ratings?: Partial<Ratings>; down?: number; human?: string; press?: { how: 'pick' | 'swat'; leadMs: number } } = {}): Throw {
  const start: PlayerInput[] = [...(o.human ? [{ type: 'controlDefender', defenderId: o.human } as PlayerInput] : []), { type: 'callPlay', playId: 'slants' }, { type: 'snap' }];
  let s = idle(feed(play(cfg, { ...SETUP, seed, yardsToGoal: 70, down: o.down ?? 1 }), start, cfg), 14, cfg);
  if (o.ratings) s = rate(s, MAN, o.ratings);
  s = feed(s, [{ type: 'throw', receiverId: s.disks.find(isReceiver)!.id }], cfg);
  if (s.ball.status !== 'inFlight') throw new Error('no throw');
  const ball = s.ball, events: Ev[] = [];
  let decisions = s.decisions ?? [];
  while (s.phase === 'live' && s.ball.status === 'inFlight') {
    // The person presses once, `press.leadMs` before it comes down.
    const now: PlayerInput[] = o.press && !s.human?.jump && ball.arriveMs - s.timeMs <= o.press.leadMs ? [{ type: 'defMove', move: o.press.how }] : [];
    s = step(at(s, MAN, { x: ball.to.x + 1, y: ball.to.y }), now, cfg);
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
  it('ships on, and with the switch off nobody the engine plays goes up: no jump, no call, no state', () => {
    expect(fullConfig().next.du.ai.enabled).toBe(true);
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
      expect(run(fullConfig({ next: { du: { ai: { enabled: true } } } }), 'slants')).toEqual(run(fullConfig({ next: { du: { ai: { enabled: false } } } }), 'slants'));
      expect(run(fullConfig({ next: { du: { enabled: true, ai: { enabled: true } } } }), 'insideZone')).toEqual(run(fullConfig({ next: { du: { enabled: true, ai: { enabled: false } } } }), 'insideZone'));
    }
  });
});

describe('on, with nobody going up', () => {
  it('a thrown pass where every call is to play it as always is the snap with nobody choosing (same physics), event for event and roll for roll', () => {
    // By construction, not by seed: a jump that is exactly standing however it is timed (its edge is `-flat`, no more
    // reach, the ordinary chance to hold it, hands not read, nothing lost for going too soon) and still costs a beaten
    // man something. Level or worse on every throw, so every call is to play it as always.
    const base = fullConfig().resolution.interceptChance, flat = 0.4;
    const same = { bonus: -flat, reachScale: 0 };
    const on = fullConfig({
      next: { du: { enabled: true, ai: { enabled: true, physics: { flat, jump: { pick: { ...same, interceptChance: base }, swat: same } } }, jump: { pick: { earlyPenalty: 0 }, swat: { earlyPenalty: 0, interceptChance: base } } } },
      defender: { playBall: { perHands: 0 } }, qb: { policy: 'player' },
    });
    expect(on.next.du.jump.pick).toMatchObject({ ...same, interceptChance: base, earlyPenalty: 0 });
    // The switch's physics (`withJumpPhysics`) are the contest's for everybody, so the off side is given the same ones: what is left is the choosing.
    const off = fullConfig({ next: { du: { enabled: true, ai: { enabled: false }, flat: on.next.du.flat, jump: on.next.du.jump } }, defender: { playBall: { perHands: 0 } }, qb: { policy: 'player' } });
    const me = thrown(on, 1).state.disks.find((x) => x.id === MAN)!;
    for (const lead of [0, 100, 250, 400, 650, 651, 2000]) for (const how of ['pick', 'swat'] as const) expect(jumpBoost(me, how, lead, on)).toEqual({ id: MAN, bonus: -flat, reachScale: 1, interceptChance: lead > on.defender.playBall.windowMs ? null : base });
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
    expect(total(on.jumps)).toBeGreaterThan(0);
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
    // A man who goes for the pick whenever it is near (being beaten weighs nothing to him), so the sample is not left to what he would choose.
    const EAGER = cfgOf(true, { beatenEpa: { pick: -9, swat: 0 } });
    let down = 0, up = 0, seen = 0;
    for (let seed = 1; seed <= N; seed++) {
      const t = thrown(EAGER, seed, { ratings: { hands: 100 } });
      if (!t.events.some((e) => e.type === 'jump' && e.defenderId === MAN && e.how === 'pick') || t.state.phase !== 'live' || t.state.ball.status !== 'held') continue;
      seen++;
      const end = (s: PlayState): number => idle(s, 240, EAGER).result?.yards ?? 0;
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

describe('the physics that come with the switch (`next.du.ai.physics`), for everybody', () => {
  const P = ON.next.du.ai.physics, D = DEFAULT_GAME_CONFIG.next.du;
  it('off, nothing is touched; on, they are the new defaults of `flat` and the jumps', () => {
    expect(OFF.next.du.flat).toBe(0);
    expect(OFF.next.du.jump).toEqual(D.jump);
    expect(ON.next.du.flat).toBe(P.flat);
    expect(ON.next.du.jump.swat).toEqual({ ...D.jump.swat, ...P.jump.swat });
    expect(ON.next.du.jump.pick).toEqual({ ...D.jump.pick, ...P.jump.pick });
    // What a miss costs is not theirs to change.
    expect(ON.next.du.jump.pick.beatenStunMs).toBe(D.jump.pick.beatenStunMs);
  });
  it('a league\'s or a drill\'s own number keeps its proportion on the new default; where the old default was 0, it stands', () => {
    const twice = cfgOf(true, {}), c = fullConfig({ next: { du: { enabled: true, ai: { enabled: true }, flat: 0.1, jump: { swat: { bonus: D.jump.swat.bonus * 2 }, pick: { interceptChance: 0 } } } } });
    expect(c.next.du.jump.swat.bonus).toBeCloseTo(P.jump.swat.bonus * 2, 12);
    expect(c.next.du.jump.pick.interceptChance).toBe(0);
    expect(c.next.du.flat).toBe(0.1);
    expect(twice.next.du.jump.swat.bonus).toBe(P.jump.swat.bonus);
  });
  /** The contest at a ball that lands on the first receiver, `MAN` a yard off it: his score. */
  const scoreOf = (cfg: ResolvedConfig, flight: Partial<Flight>): number => {
    let s = idle(feed(play(cfg, { ...SETUP, seed: 5, yardsToGoal: 70 }), [{ type: 'callPlay', playId: 'slants' }, { type: 'snap' }], cfg), 14, cfg);
    s = feed(s, [{ type: 'throw', receiverId: s.disks.find(isReceiver)!.id }], cfg);
    if (s.ball.status !== 'inFlight') throw new Error('no throw');
    const ball = s.ball, men = contestantsAt(at(s, MAN, { x: ball.to.x + 1, y: ball.to.y }), ball.to, cfg, 'o0', { from: ball.from, style: ball.style, jumpable: true, ...flight });
    return contestOdds(men, cfg).scores[men.findIndex((c) => c.id === MAN)]!;
  };
  it('flat-footed: a defender who plays the ball without going up loses `flat`; one who goes up, or plays the man, does not', () => {
    const plain = scoreOf(OFF, {});
    expect(scoreOf(ON, {})).toBeCloseTo(plain - P.flat, 12);
    const up = { id: MAN, bonus: 0, reachScale: 1, interceptChance: null };
    expect(scoreOf(ON, { boosts: [up] })).toBeCloseTo(plain, 12);
    // A person's man is no different: pressed (`boost`), or not.
    expect(scoreOf(ON, { boost: up })).toBeCloseTo(plain, 12);
    expect(scoreOf(ON, { playMan: [MAN] })).toBeCloseTo(scoreOf(OFF, { playMan: [MAN] }), 12);
    // It is playing the man that spares him, not what the league pays for it: with no man bonus at all he still loses nothing.
    const free = (ai: boolean): ResolvedConfig => cfgOf(ai, {}, { defense: { catchPoint: { manBonus: 0 } } });
    expect(scoreOf(free(true), { playMan: [MAN] })).toBeCloseTo(scoreOf(free(false), { playMan: [MAN] }), 12);
    expect(scoreOf(free(true), {})).toBeCloseTo(scoreOf(free(false), {}) - P.flat, 12);
  });
  it('only on a pass a man could have gone up for: a tipped ball and a lateral charge nobody', () => {
    // The contest at a tip or a lateral carries no `jumpable` (`arriveBall`).
    expect(scoreOf(ON, { jumpable: false })).toBeCloseTo(scoreOf(OFF, { jumpable: false }), 12);
    expect(scoreOf(ON, { jumpable: false, everyReachScale: 1.2, everyScore: 0.1 })).toBeCloseTo(scoreOf(OFF, { everyReachScale: 1.2, everyScore: 0.1 }), 12);
    expect(scoreOf(ON, { jumpable: false, onlyOffenseId: 'o1' })).toBeCloseTo(scoreOf(OFF, { onlyOffenseId: 'o1' }), 12);
  });
  it('so going up in time beats standing, standing beats having gone up too soon, and a swat is worth less than it was', () => {
    const me = thrown(ON, 5).state.disks.find((x) => x.id === MAN)!, mine = thrown(OFF, 5).state.disks.find((x) => x.id === MAN)!;
    const ideal = ON.defender.playBall.idealMs, early = ON.defender.playBall.windowMs + 1;
    for (const how of ['pick', 'swat'] as const) {
      expect(jumpBoost(me, how, ideal, ON).bonus).toBeGreaterThan(-P.flat);
      // Too soon: flat-footed as if he never went up, and what being early always cost on top.
      expect(jumpBoost(me, how, early, ON).bonus).toBe(-ON.next.du.jump[how].earlyPenalty - P.flat);
      expect(jumpBoost(mine, how, early, OFF).bonus).toBe(-D.jump[how].earlyPenalty);
    }
    // A swat timed right against a man standing: a smaller gap than the old swat had over the old ordinary play.
    expect(jumpBoost(me, 'swat', ideal, ON).bonus + P.flat).toBeLessThan(jumpBoost(mine, 'swat', ideal, OFF).bonus);
    expect(jumpBoost(me, 'swat', ideal, ON).reachScale).toBeLessThan(jumpBoost(mine, 'swat', ideal, OFF).reachScale);
  });
});

describe('one physics, and the person\'s man is his own', () => {
  it('the jump an engine-run man makes is the person\'s jump: the same edge from the same function', () => {
    const s = thrown(ON, 5).state.disks.find((x) => x.id === MAN)!;
    const J = ON.next.du.jump, ideal = ON.defender.playBall.idealMs;
    expect(jumpBoost(s, 'swat', ideal, ON)).toEqual({ id: MAN, bonus: expect.closeTo(J.swat.bonus, 12), reachScale: 1 + J.swat.reachScale, interceptChance: 0 });
    // No timing in it (the edge of the window): what standing is worth, `flat` down. Timing earns the rest, evenly.
    const W = ON.defender.playBall.windowMs, F = ON.next.du.flat;
    expect(jumpBoost(s, 'swat', W, ON).bonus).toBeCloseTo(-F, 12);
    expect(jumpBoost(s, 'swat', (ideal + W) / 2, ON).bonus).toBeCloseTo((J.swat.bonus - F) / 2, 12);
    // Off there is no `flat`: the jump a person always had, to the bit.
    expect(jumpBoost(s, 'swat', 400, OFF).bonus).toBe(leadQuality(400, OFF)! * OFF.next.du.jump.swat.bonus);
    expect(jumpBoost({ ...s, ratings: { hands: 100 } }, 'pick', ideal, ON).interceptChance).toBeCloseTo(J.pick.interceptChance + ON.defender.playBall.perHands, 12);
    expect(jumpBoost(s, 'pick', ON.defender.playBall.windowMs + 1, ON).bonus).toBe(-J.pick.earlyPenalty - ON.next.du.flat);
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
    // Height, where the league plays with it (`body.height.highPointPerInch`): the taller man's jump is worth more, the shorter man's less.
    const tall = fullConfig({ next: { du: { enabled: true, ai: { enabled: true } } }, qb: { policy: 'player' }, body: { height: { highPointPerInch: HEIGHT_FULL.highPointPerInch } } });
    const n = tall.body.neutral[me.role], of = (inches: number): number[] => {
      const he = { ...me, body: { ...n, heightIn: n.heightIn + inches } };
      return duAiValues({ ...s, disks: s.disks.map((x) => (x.id === MAN ? he : x)) }, he, tall);
    };
    for (const j of [1, 2]) {
      expect(of(4)[j]!).toBeGreaterThan(of(0)[j]!);
      expect(of(-4)[j]!).toBeLessThan(of(0)[j]!);
    }
  });
});

describe('only a pass is his to go up for', () => {
  it('a fumble hopping along the ground is not: a run that ends in one is the same snap with the switch on and off', () => {
    const cfg = (enabled: boolean): ResolvedConfig => fullConfig({ next: { du: { enabled: true, ai: { enabled } }, bl: { enabled: true } }, yac: { fumbles: { chancePerTackle: 1, perBallSecurity: 0, perTacklerStrength: 0 } } });
    let loose = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const run = (config: ResolvedConfig): { events: Ev[]; end: PlayState } => {
        const events: Ev[] = [];
        let s = feed(play(config, { ...SETUP, seed, yardsToGoal: 60 }), [{ type: 'callPlay', playId: 'insideZone' }, { type: 'snap' }], config);
        for (let i = 0; i < 2000 && s.phase !== 'resolved'; i++) { s = step(s, [], config); events.push(...s.events); }
        return { events, end: s };
      };
      const on = run(cfg(true)), off = run(cfg(false));
      if (on.events.some((e) => e.type === 'looseBall')) loose++;
      expect(on.events.filter((e) => e.type === 'jump')).toEqual([]);
      expect(on.events).toEqual(off.events);
      expect(on.end.decisions).toEqual(off.end.decisions);
    }
    expect(loose).toBeGreaterThan(5);
  });
});

describe('he weighs the contest as it is settled', () => {
  /** A slant to the first receiver, `MAN` a yard off it, at the ideal moment to go up. */
  const moment = (cfg: ResolvedConfig): PlayState => {
    let s = idle(feed(play(cfg, { ...SETUP, seed: 9, yardsToGoal: 70 }), [{ type: 'callPlay', playId: 'slants' }, { type: 'snap' }], cfg), 14, cfg);
    s = feed(s, [{ type: 'throw', receiverId: s.disks.find(isReceiver)!.id }], cfg);
    if (s.ball.status !== 'inFlight') throw new Error('no throw');
    const ball = s.ball;
    while (ball.arriveMs - s.timeMs > cfg.defender.playBall.idealMs) s = step(at(s, MAN, { x: ball.to.x + 1, y: ball.to.y }), [], cfg);
    return s;
  };
  const values = (s: PlayState, cfg: ResolvedConfig): number[] => duAiValues(s, s.disks.find((d) => d.id === MAN)!, cfg);
  const catching = (contested: number): ResolvedConfig => cfgOf(true, {}, { next: { du: { enabled: true, ai: { enabled: true } }, ct: { enabled: true, calls: { high: { contested }, secure: { contested }, run: { contested } } } } });

  it('how the receiver goes for it counts: the harder he is to beat to the ball, the less every way of playing it is worth', () => {
    const s = moment(catching(0)), easy = values(s, catching(0)), hard = values(s, catching(1));
    hard.forEach((v, i) => expect(v).toBeLessThan(easy[i]!));
  });

  it('where the passer put it, the men\'s styles and the ground count too', () => {
    const ct = (ground: number): ResolvedConfig => cfgOf(true, {}, { next: { du: { enabled: true, ai: { enabled: true } }, ct: { enabled: true, track: { ground } } } });
    const s = moment(ct(0));
    // Standing, on a ball nobody holds on to: worth more to him than a catch.
    expect(values(s, ct(3))[0]!).toBeGreaterThan(values(s, ct(0))[0]!);
    if (s.ball.status !== 'inFlight') throw new Error('no throw');
    const plain = values(s, ct(0));
    const high: PlayState = { ...s, ball: { ...s.ball, place: { receiverId: s.ball.targetId, kind: 'lead', height: 'high', asked: false, spot: s.ball.to, along: { x: 0, y: 1 } } } };
    expect(values(high, ct(0))).not.toEqual(plain);
    // A hawk's read of the ball alone (`bonus`), his hands as they were.
    const st = cfgOf(true, {}, { next: { du: { enabled: true, ai: { enabled: true } }, st: { enabled: true, ballHawk: { airMs: 0, bonus: 0.5, interceptChance: 0 } } } });
    const b = moment(st), hawk = values({ ...b, disks: b.disks.map((d) => (d.id === MAN ? { ...d, star: 'ballHawk' as const } : d)) }, st);
    expect(hawk[0]!).toBeGreaterThan(values(b, st)[0]!);
  });

  it('a ball hawk with time to read it knows he holds on to more of them: the pick is worth more to him', () => {
    const cfg = cfgOf(true, {}, { next: { du: { enabled: true, ai: { enabled: true } }, st: { enabled: true, ballHawk: { airMs: 0, bonus: 0, interceptChance: 1 } } } });
    const s = moment(cfg), plain = values(s, cfg);
    const hawk = values({ ...s, disks: s.disks.map((d) => (d.id === MAN ? { ...d, star: 'ballHawk' as const } : d)) }, cfg);
    expect(hawk[1]!).toBeGreaterThan(plain[1]!);
  });
});

describe.runIf(process.env.LONG)('a person\'s man under the old physics and these (measured, 358 throws)', () => {
  it('left alone, a swat and a pick on time, a pick at the wrong moment: caught and picked', { timeout: 1_200_000 }, () => {
    // Nobody else chooses on either side (`ai` off): only the contest's physics differ. `with them`: the switch on, so the other defenders choose too.
    const was = cfgOf(false), now = fullConfig({ next: { du: { enabled: true, ai: { enabled: false }, flat: ON.next.du.flat, jump: ON.next.du.jump } }, qb: { policy: 'player' } });
    const ideal = ON.defender.playBall.idealMs, n = 358;
    const rows: [string, Press][] = [['left alone', undefined], ['swat on time', { how: 'swat', leadMs: ideal }], ['pick on time', { how: 'pick', leadMs: ideal }], ['pick early (640 ms)', { how: 'pick', leadMs: 640 }], ['pick late (50 ms)', { how: 'pick', leadMs: 50 }], ['swat early (640 ms)', { how: 'swat', leadMs: 640 }], ['swat too soon (700 ms)', { how: 'swat', leadMs: 700 }]];
    const line = (cfg: ResolvedConfig, press: Press): string => {
      let caught = 0, picks = 0;
      for (let seed = 1; seed <= n; seed++) {
        const r = thrown(cfg, seed, { human: MAN, press }).state.result;
        if (r?.outcome === 'interception') picks++;
        if (!r || r.outcome === 'catch') caught++;
      }
      return `${Math.round((100 * caught) / n)}% caught, ${Math.round((100 * picks) / n)}% picked`;
    };
    console.log(rows.map(([name, press]) => `${name}: was ${line(was, press)}; now ${line(now, press)}; with them ${line(ON, press)}`).join('\n'));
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
