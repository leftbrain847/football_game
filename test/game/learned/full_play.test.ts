import { describe, expect, it } from 'vitest';
import { step, type PlayState } from '../../../engine/src';
import { AI_MAN, groupOf, mapOf, readDials, setDials, shared, shortName, type Dials } from '../../../src/game/learned/full/dials';
import { DialMinds, type Library } from '../../../src/game/learned/full/minds';
import { IN_PLAY } from '../../../src/game/learned/full/in_play';
import { CORE_PLAYS, partsOf } from '../../../src/game/learned/core_plays';
import { FullSession, readFull } from '../../../src/game/learned/full/session';
import { COACH, Coach } from '../../../src/game/learned/session';

/** A snap run to the whistle as the screen runs it. */
function run(f: FullSession, each: (s: PlayState) => void = () => {}): PlayState {
  let s = f.fresh;
  s = step(s, [...f.inputs(s), { type: 'snap' }], f.config);
  for (let i = 0; i < 400 && s.phase !== 'resolved'; i++) { s = step(s, f.inputs(s), f.config); each(s); }
  return s;
}
const session = (library: Library = {}, play = 'core_mesh', part = 'full', seed = 7): FullSession => {
  const f: FullSession = new FullSession(readFull({ play, part }), seed, new DialMinds(library));
  return f;
};
const idOf = (f: FullSession, place: string): string => f.spots.find((x) => x.place === place)!.id;
const spotsOf = (s: PlayState): Record<string, { x: number; y: number }> => Object.fromEntries(s.disks.map((d) => [d.id, { ...d.pos }]));
/** A little of Oklahoma's training, so there is a mind to play. */
const trained = ((): Library => {
  const c = new Coach(3, null, { ...COACH, keep: 3000, stages: [0, 100] }, IN_PLAY.tackle!.drill);
  c.ask({ back: 'line', tackler: 'line' }); c.goal = IN_PLAY.tackle!.drill.goal(4); c.left = 100; c.run(() => false);
  return { tackle: new Map([[100, c.nets]]) };
})();

describe('the two dials', () => {
  const f = session(), ids: string[] = f.spots.map((s) => s.place);
  it('sets one man, a group or a side, and nobody else', () => {
    const d = setDials({}, groupOf('line', f.spots), { learning: 1000, strength: 'q25' });
    expect(Object.keys(d)).toHaveLength(5);
    expect(shared(d, groupOf('line', f.spots), 'learning')).toBe(1000);
    expect(shared(d, groupOf('offense', f.spots), 'learning')).toBeUndefined();
    expect(shared(d, groupOf('defense', f.spots), 'learning')).toBe('ai');
    expect(groupOf('everyone', f.spots)).toHaveLength(22);
  });
  it('reads back what was stored and drops what is broken', () => {
    const d: Dials = { RB: { learning: 5000, strength: 'epa', keeps: true }, DE_L: AI_MAN };
    expect(readDials(JSON.parse(JSON.stringify(d)))).toEqual(d);
    expect(readDials({ RB: { learning: 7, strength: 'line', keeps: true }, nobody: AI_MAN, QB: null })).toEqual({});
  });
  it('draws all 22 on the map with nobody on top of anybody', () => {
    const at = mapOf(f.spots, 53.33);
    expect(Object.keys(at).sort()).toEqual([...ids].sort());
    for (const a of ids) for (const b of ids) if (a < b && at[a]!.row === at[b]!.row) expect(Math.abs(at[a]!.x - at[b]!.x)).toBeGreaterThan(0.1);
    for (const a of ids) { expect(at[a]!.x).toBeGreaterThan(0.04); expect(at[a]!.x).toBeLessThan(0.96); }
    expect(ids.map(shortName).sort().join()).toBe('C,CB,CB,DE,DE,DT,DT,H,LB,LB,LG,LT,N,QB,RB,RG,RT,S,S,X,Y,Z');
  });
});

describe('a full play', () => {
  it("is today's play when everyone is today's AI", () => {
    for (const p of CORE_PLAYS) for (const part of partsOf(p)) {
      const f = session({}, p.id, part), mine = run(f);
      let s = step(f.fresh, [{ type: 'snap' }], f.config);
      for (let i = 0; i < 400 && s.phase !== 'resolved'; i++) s = step(s, [], f.config);
      expect(mine.result).toEqual(s.result);
      expect(spotsOf(mine)).toEqual(spotsOf(s));
    }
  });
  it('leaves empty men standing where they lined up', () => {
    const f = session(), from = spotsOf(f.fresh), places = ['X', 'CB_L', 'S_L'], men = f.spots.filter((x) => places.includes(x.place)).map((x) => x.id);
    f.settings.dials = setDials({}, places, { learning: 0 }); f.line();
    run(f, (s) => { const at = spotsOf(s); for (const id of men) expect(Math.hypot(at[id]!.x - from[id]!.x, at[id]!.y - from[id]!.y)).toBeLessThan(1.5); });
  });
  it('says so when nobody has trained a man for what he is doing', () => {
    const f = session();
    f.settings.dials = setDials({}, ['LT'], { learning: 1000 }); f.line();
    const kinds = new Set<string>();
    run(f, () => { const n = f.minds.nowOf(idOf(f, 'LT')); if (n) kinds.add(n.kind); });
    expect(f.minds.lacked.has(idOf(f, 'LT'))).toBe(true);
    expect([...kinds].sort()).not.toContain('mind');
    expect(kinds).toContain('none');
  });
  it('plays the same snap again exactly, minds and all', () => {
    const f = session(trained, 'toss');
    f.settings.dials = setDials({}, f.spots.filter((s) => s.role === 'RB' || s.side === 'defense').map((s) => s.place), { learning: 100 }); f.line();
    const a = run(f), said = new Set<string>();
    f.line();
    const b = run(f, () => { const n = f.minds.nowOf(idOf(f, 'RB')); if (n) said.add(n.kind); });
    expect(b.result).toEqual(a.result);
    expect(spotsOf(b)).toEqual(spotsOf(a));
    // The handoff is the play's own, said out loud; then his own mind carries it.
    expect([...said]).toEqual(expect.arrayContaining(['idle', 'mind']));
  });
  it('changes nobody else when one man keeps learning, and forgets on request', () => {
    const f = session(trained, 'toss');
    f.settings.dials = setDials({}, ['RB'], { learning: 100, keeps: true }); f.line();
    const s = run(f), shared0 = trained.tackle!.get(100)!.back!.w.slice();
    f.end(s);
    while (f.minds.study(() => false));
    expect(f.minds.learnedHere(idOf(f, 'RB'))).toBe(1);
    expect(trained.tackle!.get(100)!.back!.w).toEqual(shared0);
    f.minds.forget();
    expect(f.minds.learnedHere(idOf(f, 'RB'))).toBe(0);
  });
});
