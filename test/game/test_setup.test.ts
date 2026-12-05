import { describe, expect, it } from 'vitest';
import { createPlay, step } from '../../engine/src';
import { generateFranchise } from '../../src/franchise';
import { customPlayer, DEFAULT_TEST_SETUP as C, DEFAULT_TUTORIAL as T, EMPTY_TEST_SETUP, hasTestSetup, lessonPlay, parseTestSetup, slotSpots, testPlayerOf, withTestSetup, type TestSetup } from '../../src/game';

const huge = customPlayer('O1', { heightIn: 80, weightLb: 400 }, 70);

describe('tutorial test setup', () => {
  it('maps slots onto each lesson: QB, the other offense in id order, the defenders in id order', () => {
    const run = lessonPlay(T, T.lessons.findIndex((l) => l.id === 'run'));
    const s = createPlay(run.config, run.setup);
    const spots = slotSpots(s);
    expect(spots.QB).toBe(s.disks.find((d) => d.role === 'QB')!.id);
    expect(spots.O1).toBeDefined();
    expect([spots.D1, spots.D2, spots.D3, spots.D4].every(Boolean)).toBe(true);
    expect(slotSpots(createPlay(lessonPlay(T, 0).config, lessonPlay(T, 0).setup)).D1).toBeUndefined();
  });

  it('puts the chosen bodies and ratings on the play through the lineup path, and the engine plays them', () => {
    const run = lessonPlay(T, T.lessons.findIndex((l) => l.id === 'run'));
    const s0 = createPlay(run.config, run.setup);
    const test: TestSetup = { slots: { O1: huge, D1: customPlayer('D1', { heightIn: 66, weightLb: 160 }, 20) } };
    const w = withTestSetup(s0, run.setup, test);
    const rb = slotSpots(s0).O1!, d1 = slotSpots(s0).D1!;
    expect(w.setup.bodies?.[rb]).toEqual({ heightIn: 80, weightLb: 400 });
    expect(w.setup.ratings?.[d1]?.speed).toBe(20);
    expect(w.onField[rb]?.body).toEqual({ heightIn: 80, weightLb: 400 });
    const s = createPlay(run.config, w.setup);
    expect(s.disks.find((d) => d.id === rb)!.ratings.speed).toBe(70);
    // A different body plays differently (same seed, same inputs).
    const go = (setup: typeof run.setup) => {
      let p = step(createPlay(run.config, setup), [{ type: 'callPlay', playId: run.lesson.playId }, { type: 'snap' }], run.config);
      for (let k = 0; k < 400 && p.phase !== 'resolved'; k++) p = step(p, [], run.config);
      return p.disks.map((d) => d.pos);
    };
    expect(go(w.setup)).not.toEqual(go(run.setup));
  });

  it('an empty setup changes nothing', () => {
    const run = lessonPlay(T, 1);
    const s0 = createPlay(run.config, run.setup);
    expect(withTestSetup(s0, run.setup, EMPTY_TEST_SETUP)).toEqual({ setup: run.setup, onField: {} });
    expect(hasTestSetup(EMPTY_TEST_SETUP)).toBe(false);
  });

  it('takes a league player with his own body and his ratings on the engine scale', () => {
    const f = generateFranchise(11);
    const p = Object.values(f.players).find((x) => x.position === 'TE')!;
    const t = testPlayerOf(p, 'ABC');
    expect(t).toMatchObject({ position: 'TE', heightIn: p.heightIn, weightLb: p.weightLb, from: 'ABC', jersey: p.jersey });
    expect(Object.keys(t.ratings).length).toBeGreaterThan(10);
  });

  it('reads a stored setup back held to the limits, dropping junk', () => {
    const back = parseTestSetup(JSON.parse(JSON.stringify({ slots: { O1: { ...huge, weightLb: 9999, ratings: { speed: 400, bogus: 3 } }, X9: huge } })));
    expect(Object.keys(back.slots)).toEqual(['O1']);
    expect(back.slots.O1!.weightLb).toBe(C.limits.weightLb.max);
    expect(back.slots.O1!.ratings).toEqual({ speed: C.limits.rating.max });
    expect(parseTestSetup('nonsense')).toEqual({ slots: {} });
    expect(parseTestSetup({ slots: { QB: huge } }).slots.QB).toEqual(huge);
  });
});
