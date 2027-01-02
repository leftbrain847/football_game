import { describe, expect, it } from 'vitest';
import { step, type PlayState } from '../../../engine/src';
import { AI_MAN, groupOf, mapOf, namesOf, readDials, setDials, shared, type Dials } from '../../../src/game/learned/full/dials';
import { SeatMinds, FULL_DRILLS, type Library } from '../../../src/game/learned/full/minds';
import { FULL_PLAYS } from '../../../src/game/learned/full/plays';
import { FullSession, readFull } from '../../../src/game/learned/full/session';
import { COACH, Coach } from '../../../src/game/learned/session';

/** A snap run to the whistle as the screen runs it. */
function run(f: FullSession, each: (s: PlayState) => void = () => {}): PlayState {
  let s = f.fresh;
  s = step(s, [...f.inputs(s), { type: 'snap' }], f.config);
  for (let i = 0; i < 400 && s.phase !== 'resolved'; i++) { s = step(s, f.inputs(s), f.config); each(s); }
  return s;
}
const session = (library: Library = {}, play = 'mesh', seed = 7): FullSession => {
  const f: FullSession = new FullSession(readFull({ play }, FULL_PLAYS), FULL_PLAYS, seed, new SeatMinds(library, () => f.situation));
  return f;
};
const spotsOf = (s: PlayState): Record<string, { x: number; y: number }> => Object.fromEntries(s.disks.map((d) => [d.id, { ...d.pos }]));
/** A little of Oklahoma's training, so there is a mind to play. */
const trained = ((): Library => {
  const c = new Coach(3, null, { ...COACH, keep: 3000, stages: [0, 100] }, FULL_DRILLS.tackle!);
  c.ask({ back: 'line', tackler: 'line' }); c.goal = FULL_DRILLS.tackle!.goal(4); c.left = 100; c.run(() => false);
  return { tackle: new Map([[100, c.nets]]) };
})();

describe('the two dials', () => {
  const f = session(), ids = f.spots.map((s) => s.id);
  it('sets one man, a group or a side, and nobody else', () => {
    const d = setDials({}, groupOf('line', f.spots), { learning: 1000, strength: 'q25' });
    expect(Object.keys(d)).toHaveLength(5);
    expect(shared(d, groupOf('line', f.spots), 'learning')).toBe(1000);
    expect(shared(d, groupOf('offense', f.spots), 'learning')).toBeUndefined();
    expect(shared(d, groupOf('defense', f.spots), 'learning')).toBe('ai');
    expect(groupOf('everyone', f.spots)).toHaveLength(22);
  });
  it('reads back what was stored and drops what is broken', () => {
    const d: Dials = { o5: { learning: 5000, strength: 'epa', keeps: true }, d0: AI_MAN };
    expect(readDials(JSON.parse(JSON.stringify(d)))).toEqual(d);
    expect(readDials({ o5: { learning: 7, strength: 'line', keeps: true }, '__proto__x': AI_MAN, d1: null })).toEqual({});
  });
  it('draws all 22 on the map with nobody on top of anybody', () => {
    const at = mapOf(f.spots, 53.33), names = namesOf(f.spots);
    expect(Object.keys(at).sort()).toEqual([...ids].sort());
    for (const a of ids) for (const b of ids) if (a < b && at[a]!.row === at[b]!.row) expect(Math.abs(at[a]!.x - at[b]!.x)).toBeGreaterThan(0.1);
    for (const a of ids) { expect(at[a]!.x).toBeGreaterThan(0.04); expect(at[a]!.x).toBeLessThan(0.96); }
    expect(Object.values(names).sort().join()).toBe('C,CB,CB,DE,DE,DT,DT,H,LB,LB,LG,LT,N,QB,RB,RG,RT,S,S,X,Y,Z');
  });
});

describe('a full play', () => {
  it("is today's play when everyone is today's AI", () => {
    for (const p of FULL_PLAYS) {
      const f = session({}, p.id), mine = run(f);
      let s = step(f.fresh, [{ type: 'snap' }], f.config);
      for (let i = 0; i < 400 && s.phase !== 'resolved'; i++) s = step(s, [], f.config);
      expect(mine.result).toEqual(s.result);
      expect(spotsOf(mine)).toEqual(spotsOf(s));
    }
  });
  it('leaves empty men standing where they lined up', () => {
    const f = session(), from = spotsOf(f.fresh), men = ['o1', 'd6', 'd9'];
    f.settings.dials = setDials({}, men, { learning: 0 });
    run(f, (s) => { const at = spotsOf(s); for (const id of men) expect(Math.hypot(at[id]!.x - from[id]!.x, at[id]!.y - from[id]!.y)).toBeLessThan(1.5); });
  });
  it('says so when nobody has trained a man for what he is doing', () => {
    const f = session();
    f.settings.dials = setDials({}, ['o6'], { learning: 1000 });
    run(f);
    expect(f.lacked.has('o6')).toBe(true);
    expect(f.now.get('o6')?.kind).not.toBe('mind');
  });
  it('plays the same snap again exactly, minds and all', () => {
    const f = session(trained, 'toss');
    f.settings.dials = setDials({}, f.spots.filter((s) => s.role === 'RB' || s.side === 'defense').map((s) => s.id), { learning: 100 });
    const a = run(f), said = new Set<string>();
    f.line();
    const b = run(f, () => { const n = f.now.get('o5'); if (n) said.add(n.kind); });
    expect(b.result).toEqual(a.result);
    expect(spotsOf(b)).toEqual(spotsOf(a));
    // The handoff is today's AI's, said out loud; then his own mind carries it.
    expect([...said]).toEqual(expect.arrayContaining(['ai', 'mind']));
  });
  it('changes nobody else when one man keeps learning, and forgets on request', () => {
    const f = session(trained, 'toss');
    f.settings.dials = setDials({}, ['o5'], { learning: 100, keeps: true });
    const s = run(f), shared0 = trained.tackle!.get(100)!.back!.w.slice();
    f.end(s);
    while (f.minds!.study!(() => false));
    expect(f.minds!.learnedHere!('o5')).toBe(1);
    expect(trained.tackle!.get(100)!.back!.w).toEqual(shared0);
    f.minds!.forget!();
    expect(f.minds!.learnedHere!('o5')).toBe(0);
  });
});
