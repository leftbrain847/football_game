/** The learned Oklahoma drill (src/game/learned/, docs/decisions/learned_matchups.md). */
import { describe, expect, it } from 'vitest';
import { step, type PlayerInput, type PlayState } from '../../../engine/src';
import { decide, mirrorOf, openOptions, optionsOf, rollFor } from '../../../src/game/learned/brain';
import { drawPair, idsOf, lineUpRep, MATCHUP, matchupSetup } from '../../../src/game/learned/matchup';
import { drawRep, sceneOf, type RepSpec } from '../../../src/game/learned/mode';
import { packNet, unpackNet } from '../../../src/game/learned/net';
import { brainDriver, payOf, playRep, type Assignments } from '../../../src/game/learned/rep';
import { Coach, DEFAULT_LEARNED, freshNets, LearnedSession, MIND_ROWS, readKept, readLearned, replayRep, SIDES, type LearnedSettings, type Nets, type RepRecord } from '../../../src/game/learned/session';
import { beyondOf, drawSituation, epaOf, goalSituation, LANE_YDS, madeIt } from '../../../src/game/learned/situation';

const NONE: Assignments = { back: 'none', tackler: 'none' }, LINE: Assignments = { back: 'line', tackler: 'line' };
const four = goalSituation(4);
const snapped = (seed: number, { pair, sit }: RepSpec = drawRep(seed)): PlayState => { const { config } = sceneOf(sit); return step(lineUpRep(config, matchupSetup(config, seed, pair, sit)), [{ type: 'snap' }], config); };
const both = (n: Nets, seed = 1) => (c: Parameters<typeof brainDriver>[1]) => ({ back: brainDriver(n.back, c, seed), tackler: brainDriver(n.tackler, c, seed) });
const taught = (reps: number, asks: Assignments = LINE, seed = 1): Coach => { const c = new Coach(seed); c.goal = four; c.ask(asks); c.left = reps; c.run(() => false); return c; };

/** A session's rep, `you` pressing what it is given. */
function play(S: LearnedSession, you: (s: PlayState, tick: number) => PlayerInput[] = () => []): PlayState {
  let s = snapped(S.seed, S.spec);
  const { config } = S.scene;
  for (let k = 0; k < 400 && s.phase !== 'resolved'; k++) s = step(s, S.inputs(s, s.phase === 'live' ? you(s, k) : []), config);
  return s;
}
const session = (more: Partial<LearnedSettings> = {}, nets = freshNets(1)): LearnedSession => new LearnedSession({ ...readLearned(null), ...more }, 5, nets);

describe('two empty minds', () => {
  it('stand where they are, whatever the seed, the men or the situation', () => {
    for (const seed of [1, 2, 3, 99]) {
      const n = freshNets(seed);
      for (let i = 0; i < 6; i++) {
        const rep = drawRep(i), start = snapped(i, rep), x = playRep(i, rep, both(n, i), NONE);
        for (const side of SIDES) {
          expect([...x.driver.traces[side].did.subarray(0, x.driver.traces[side].n)].every((o) => o === 0)).toBe(true);
          const id = idsOf(start)[side], a = start.disks.find((d) => d.id === id)!.pos, b = x.state.disks.find((d) => d.id === id)!.pos;
          expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan(0.75);
        }
      }
    }
  });

  it('say so at the whistle, and learn nothing from practice with no assignment', () => {
    const S = session();
    S.begin();
    expect(S.end(play(S)).story.headline).toBe('Nobody moved');
    const c = taught(60, NONE), n = freshNets(1);
    expect(c.nets.back.w).toEqual(n.back.w);
    expect(c.nets.tackler.w).toEqual(n.tackler.w);
  });
});

describe('an assignment', () => {
  it('pays for the goal and nothing else, and says nothing of how', () => {
    const scene = sceneOf(four);
    const x = playRep(3, { pair: drawPair(3), sit: four }, () => ({ back: () => 3, tackler: () => 0 }), LINE);
    const made = madeIt(four, x.yards);
    expect(made).toBe(true);
    expect(payOf(x.state, four, 'back', 'line')).toBe(1);
    expect(payOf(x.state, four, 'tackler', 'line')).toBe(0);
    expect(payOf(x.state, four, 'back', 'none')).toBe(0);
    expect(payOf(x.state, four, 'back', 'epa')).toBeCloseTo(-payOf(x.state, four, 'tackler', 'epa'), 9);
    // Short of the line it is all the tackler's, however close.
    const y = playRep(3, { pair: drawPair(3), sit: four }, () => ({ back: () => 0, tackler: () => 0 }), LINE);
    expect([payOf(y.state, four, 'back', 'line'), payOf(y.state, four, 'tackler', 'line')]).toEqual([0, 1]);
    expect(scene.sit).toBe(four);
  });

  it('only the man who has one learns', () => {
    const c = taught(60, { back: 'line', tackler: 'none' }), n = freshNets(1);
    expect(c.nets.back.w).not.toEqual(n.back.w);
    expect(c.nets.tackler.w).toEqual(n.tackler.w);
  });

  it('from zero, a few hundred reps teach the back to get to the line against a man who stands', () => {
    const c = taught(300, { back: 'line', tackler: 'none' });
    let made = 0;
    for (let i = 0; i < 40; i++) made += madeIt(four, playRep(8000 + i, drawRep(8000 + i, four), both(c.nets, i), c.asks).yards) ? 1 : 0;
    expect(made).toBeGreaterThan(20);
  }, 60_000);
});

describe('the matchup', () => {
  it('is one back and one tackler in the lane, every rating and body drawn on its own', () => {
    const s = snapped(1);
    expect(s.disks.filter((d) => d.side === 'defense').length).toBe(1);
    expect(s.yac?.carrierId).toBe(idsOf(s).back);
    const many = Array.from({ length: 300 }, (_, i) => drawPair(i));
    const w = many.map((p) => p.back.body.weightLb), e = many.map((p) => p.back.ratings.elusiveness!);
    expect(Math.min(...w)).toBeLessThan(MATCHUP.backBody.weightLb.lo + 10);
    expect(Math.max(...w)).toBeGreaterThan(MATCHUP.backBody.weightLb.hi - 10);
    // No types: a man's weight says nothing of his elusiveness.
    const avg = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length, mw = avg(w), me = avg(e);
    const r = avg(w.map((x, i) => (x - mw) * (e[i]! - me))) / Math.sqrt(avg(w.map((x) => (x - mw) ** 2)) * avg(e.map((x) => (x - me) ** 2)));
    expect(Math.abs(r)).toBeLessThan(0.15);
  });
});

describe('the situation', () => {
  it('draws every down, distances 1 to 20, and never a line past the goal line', () => {
    const many = Array.from({ length: 2000 }, (_, i) => drawSituation(i));
    expect(new Set(many.map((s) => s.down)).size).toBe(4);
    expect(Math.min(...many.map((s) => s.distance))).toBe(1);
    expect(Math.max(...many.map((s) => s.distance))).toBe(20);
    for (const s of many) expect(s.distance).toBeLessThanOrEqual(s.yardsToGoal);
  });

  it('pays EPA: the line is worth far more than the yards past it, and no gain is ever worth less for being longer', () => {
    for (const s of [{ down: 4, distance: 1, yardsToGoal: 60 }, four]) {
      const line = epaOf(s, s.distance) - epaOf(s, s.distance - 1), after = epaOf(s, s.distance + 1) - epaOf(s, s.distance);
      expect(line).toBeGreaterThan(10 * after);
      expect(after).toBeGreaterThan(0);
    }
    for (let i = 0; i < 300; i++) {
      const s = drawSituation(i);
      for (let g = -8; g < LANE_YDS; g += 0.5) expect(epaOf(s, g + 0.5)).toBeGreaterThanOrEqual(epaOf(s, g) - 1e-9);
      // A lost ball costs more than going down there, except short on fourth down: that hands it over anyway.
      if (s.down === 4 && !madeIt(s, 2)) expect(epaOf(s, 2, true)).toBeCloseTo(epaOf(s, 2), 6);
      else expect(epaOf(s, 2, true)).toBeLessThan(epaOf(s, 2));
    }
  });

  it('counts yards beyond the line apart from the pay', () => {
    expect([beyondOf(four, 3), beyondOf(four, 4), beyondOf(four, 10)]).toEqual([0, 0, 6]);
  });
});

describe('the minds', () => {
  const c = taught(150);
  it('only pick what is open, and play the same rep twice the same', () => {
    for (let seed = 1; seed < 8; seed++) {
      const rep = drawRep(seed), scene = sceneOf(rep.sit);
      let s = snapped(seed, rep);
      for (let k = 0; k < 60 && s.phase === 'live'; k++) {
        if (s.yac) for (const side of SIDES) expect(openOptions(s, scene.config, side) & (1 << decide(c.nets[side], s, scene, side, rollFor(seed, s.tick, side), null).option)).not.toBe(0);
        s = step(s, [{ type: 'steer', x: 0, y: 1 }], scene.config);
      }
    }
    expect(playRep(42, drawRep(42), both(c.nets), LINE).state).toEqual(playRep(42, drawRep(42), both(c.nets), LINE).state);
  });

  it('see a rep and its mirror the same way', () => {
    const s = snapped(9), W = MATCHUP.lane.widthYds, scene = sceneOf(drawRep(9).sit);
    const shift = (q: PlayState, by: number): PlayState => ({ ...q, disks: q.disks.map((d) => (d.side === 'defense' ? { ...d, pos: { x: d.pos.x + by, y: d.pos.y } } : d)) });
    const flip: PlayState = { ...s, disks: s.disks.map((d) => ({ ...d, pos: { x: W - d.pos.x, y: d.pos.y }, vel: { x: -d.vel.x, y: d.vel.y } })) };
    const off = shift(s, 1), offFlip = shift(flip, -1);
    expect(mirrorOf(off)).toBe(-mirrorOf(offFlip));
    const a = decide(c.nets.back, off, scene, 'back', 0.5, null).worth, b = decide(c.nets.back, offFlip, scene, 'back', 0.5, null).worth;
    a.forEach((v, i) => { if (!Number.isNaN(v)) expect(b[i]).toBeCloseTo(v, 3); });
  });

  it('every option is on the panel once', () => {
    for (const side of SIDES) expect(MIND_ROWS[side].flatMap((r) => r.of).sort((a, b) => a - b)).toEqual(Array.from({ length: optionsOf(side) }, (_, i) => i));
  });

  it('are kept and read back whole; a broken save starts them from zero', () => {
    const k = JSON.parse(JSON.stringify(c.save())), back = new Coach(1, readKept(k));
    expect([back.reps, back.asks, back.stages.map((s) => s.reps)]).toEqual([150, LINE, [0, 100]]);
    const p = packNet(c.nets.back);
    back.nets.back.w.forEach((v, i) => expect(Math.abs(v - c.nets.back.w[i]!)).toBeLessThanOrEqual(p.scale));
    expect(unpackNet({ ...p, data: p.data.slice(8) })).toBeNull();
    expect([readKept(null), readKept({ version: 1 }), readKept({ ...k, now: { ...k.now, back: { ...p, data: '!!' } } })]).toEqual([null, null, null]);
  });
});

describe('a session', () => {
  it('a rep you played replays exactly from what would be sent, and teaches the man you faced', () => {
    const c = taught(120), S = session({ seat: 'carry', asks: LINE, goal: 4 }, c.nets);
    S.reps = c.reps;
    S.begin();
    const s = play(S, (_x, k) => (k % 7 === 0 ? [{ type: 'steer', x: 0.4, y: 0.9 }] : k === 22 ? [{ type: 'move', move: 'juke', dir: 1 }] : []));
    const { traces } = S.end(s);
    const r = JSON.parse(JSON.stringify(S.toSend(1))).reps[0] as RepRecord;
    expect(JSON.stringify(r).length).toBeLessThan(3000);
    const again = replayRep(r);
    expect(again.state.result).toEqual(s.result);
    expect(again.state.disks).toEqual(s.disks);
    expect(again.traces.tackler.got).toEqual(traces.tackler.got);
    const l = c.saw(traces).tackler!;
    expect(l.to).not.toBe(l.from);
  });

  it('plays with what they know at the snap, not when they lined up', () => {
    const S = session({ asks: LINE, goal: 4 });
    S.begin();
    const c = taught(150);
    S.nets = c.nets; S.reps = c.reps;
    const { config, sit } = S.scene;
    let s = lineUpRep(config, matchupSetup(config, S.seed, S.pair, sit));
    s = step(s, S.inputs(s, [{ type: 'snap' }]), config);
    for (let k = 0; k < 40; k++) s = step(s, S.inputs(s, []), config);
    expect(S.mind.back!.worth.some((v) => v > 0.01)).toBe(true);
  });

  it('plays a saved stage on the same rep, and the first stage stands', () => {
    const c = taught(120), S = session({ asks: LINE, goal: 4, same: true, learn: { back: false, tackler: false } }, c.nets);
    S.stages = c.stages;
    S.begin();
    const spec = JSON.stringify(S.spec);
    expect(S.end(play(S)).story.headline).not.toBe('Nobody moved');
    S.settings.stage = 0;
    S.begin();
    expect(JSON.stringify(S.spec)).toBe(spec);
    expect(S.end(play(S)).story.headline).toBe('Nobody moved');
  });

  it('sends nothing when you only watched, and reads stored settings safely', () => {
    const S = session();
    S.begin();
    S.end(play(S));
    expect(S.toSend(1)).toBeNull();
    expect(readLearned(null)).toEqual(DEFAULT_LEARNED);
    expect(readLearned({ seat: 'x', asks: { back: 'toString' }, learn: { back: 1 }, speed: 99, goal: 7, same: 1, stage: 3 })).toEqual(DEFAULT_LEARNED);
  });
});
