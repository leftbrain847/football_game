import { describe, expect, it } from 'vitest';
import { step, type PlayState } from '../../../engine/src';
import { AI_MAN, groupOf, mapOf, readDials, setDials, shared, shortName, type Dials } from '../../../src/game/learned/full/dials';
import { DialMinds, type Library } from '../../../src/game/learned/full/minds';
import { IN_PLAY } from '../../../src/game/learned/full/in_play';
import { CORE_PLAYS, partsOf } from '../../../src/game/learned/core_plays';
import { ZONE_TAUGHT } from '../../../src/game/learned/full/trained';
import { TRIAL, Trial, sideDials } from '../../../src/game/learned/full/trial';
import { FullSession, readFull } from '../../../src/game/learned/full/session';
import { inputsOf, type Side } from '../../../src/game/learned/drill';
import { newNet, type Net } from '../../../src/game/learned/net';
import { COACH, Coach } from '../../../src/game/learned/session';

/** A snap run to the whistle as the screen runs it. */
function run(f: FullSession, each: (s: PlayState) => void = () => {}): PlayState {
  let s = f.fresh;
  s = step(s, [...f.inputs(s), { type: 'snap' }], f.config);
  for (let i = 0; i < 400 && s.phase !== 'resolved'; i++) { s = step(s, f.inputs(s), f.config); each(s); }
  return s;
}
const session = (library: Library = {}, play = 'core_mesh', part = 'full', seed = 7): FullSession => {
  const f: FullSession = new FullSession(readFull({ play, part, down: 1, distance: 10 }), seed, new DialMinds(library));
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
    const d = setDials({}, groupOf('line'), { learning: 1000, strength: 'q25' });
    expect(Object.keys(d)).toHaveLength(5);
    expect(shared(d, groupOf('line'), 'learning')).toBe(1000);
    expect(shared(d, groupOf('offense'), 'learning')).toBeUndefined();
    expect(shared(d, groupOf('defense'), 'learning')).toBe('ai');
    expect(ids.filter((x) => (groupOf('everyone') as readonly string[]).includes(x))).toHaveLength(22);
  });
  it('opens on 3rd and 4, and keeps the situation you picked', () => {
    expect(readFull(null)).toMatchObject({ down: 3, distance: 4 });
    expect(readFull({ down: 1, distance: 10 })).toMatchObject({ down: 1, distance: 10 });
    expect(readFull({ down: 2, distance: 7 })).toMatchObject({ down: 3, distance: 4 });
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

/** A back who always runs straight upfield. */
const runsStraight = (): Net => {
  const d = IN_PLAY.tackle!.drill, n = newNet(inputsOf(d), 2, d.options.back.length, () => 0.5), at = d.options.back.findIndex((o) => o.id === 'straight');
  n.w.fill(0);
  n.w[n.w.length - 3 * (n.outputs - at) + 2] = 1;
  return n;
};
/** Minds of the real size with made-up numbers in them: whatever they choose, the play must hold up. */
const madeUp = ((): Library => {
  let r = 7;
  const draw = (): number => { r = (Math.imul(r, 1664525) + 1013904223) >>> 0; return r / 2 ** 32; };
  return Object.fromEntries(Object.entries(IN_PLAY).flatMap(([id, p]) => {
    if (!p) return [];
    const of = (side: Side) => { const n = newNet(inputsOf(p.drill), COACH.hidden, p.drill.options[side].length, draw); for (let i = n.w.length - (COACH.hidden + 1) * n.outputs; i < n.w.length; i++) n.w[i] = (draw() - 0.5) * 0.2; return n; };
    return [[id, new Map([[100, { back: of('back'), tackler: of('tackler') }]])]];
  }));
})();

describe('a full play', () => {
  it('runs every play, part, look and both defenses with every man on a mind', () => {
    const met = new Set<string>();
    for (const p of CORE_PLAYS) for (const part of partsOf(p)) for (const [look, defense] of [['core', 'zone'], ['core', 'man'], ['trips', 'zone'], ['ten', 'man'], ['twelve', 'zone']] as const) {
      const f = session(madeUp, p.id, part);
      Object.assign(f.settings, { defense, look });
      f.settings.dials = setDials({}, groupOf('everyone'), { learning: 100, keeps: true }); f.line();
      const s = run(f, () => { for (const x of f.spots) { const n = f.minds.nowOf(x.id); if (n?.kind === 'mind') met.add(n.matchup); } });
      expect(s.phase).toBe('resolved');
      expect(Number.isFinite(f.end(s).epa)).toBe(true);
      expect(f.minds.lacked.size).toBe(0);
    }
    // Every matchup that has a drill came up, from both sides.
    expect(met.size).toBeGreaterThanOrEqual(2 * Object.values(IN_PLAY).filter(Boolean).length - 1);
  });
  it("is today's play when everyone is today's AI", () => {
    for (const p of CORE_PLAYS) for (const part of partsOf(p)) {
      const f = session({}, p.id, part), mine = run(f);
      // (With only the lines a run ends at the line to gain, so it is today's play up to there.)
      if (mine.result!.reason === 'whistle') { expect(mine.result!.yards).toBeGreaterThanOrEqual(10); expect(mine.result!.yards).toBeLessThan(13); continue; }
      f.line();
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
  it('whistles a run with only the lines dead at the line to gain, for a learned back too', () => {
    const open = { ...trained, tackle: new Map([[100, { back: runsStraight(), tackler: trained.tackle!.get(100)!.tackler }]]) };
    let there = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const f = session(open, 'insideZone', 'lines', seed);
      f.settings.dials = setDials({}, ['RB'], { learning: 100 }); f.line();
      const s = run(f);
      if (s.result!.yards >= 10) { there++; expect(s.result!.reason).toBe('whistle'); }
      expect(s.result!.yards).toBeLessThan(13);
    }
    expect(there).toBeGreaterThan(0);
  });
  it('says so when a learned man is given an area nobody has learned to guard', () => {
    const f = session(madeUp, 'core_mesh');
    f.settings.dials = setDials({}, ['CB_L'], { learning: 100 }); f.line();
    expect(f.zoneUntaught).toBe(!ZONE_TAUGHT);
    for (const to of [{ learning: 'ai' }, { learning: 0 }, { learning: 100, strength: 'none' }] as const) { f.settings.dials = setDials({}, ['CB_L'], to); f.line(); expect(f.zoneUntaught).toBe(false); }
    f.settings.dials = setDials({}, ['CB_L'], { learning: 100 }); f.settings.defense = 'man'; f.line();
    expect(f.zoneUntaught).toBe(false);
  });
  it('plays the same snap again exactly, minds and all', () => {
    const f = session(trained, 'toss');
    f.settings.dials = setDials({}, f.spots.filter((s) => s.role === 'RB' || s.side === 'defense').map((s) => s.place), { learning: 100 }); f.line();
    const a = run(f), said = new Set<string>();
    f.line();
    const b = run(f, () => { const n = f.minds.nowOf(idOf(f, 'RB')); if (n) said.add(n.kind); });
    expect(b.result).toEqual(a.result);
    expect(spotsOf(b)).toEqual(spotsOf(a));
    // The handoff is the engine's, said out loud; then his own mind carries it.
    expect([...said]).toEqual(expect.arrayContaining(['engine', 'mind']));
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
  it('tries a setting over many snaps the same way twice, however it is cut up', () => {
    const f = session(trained, 'insideZone', 'lines');
    f.settings.dials = setDials({}, groupOf('back'), { learning: 100, keeps: true });
    const whole = new Trial(f.settings, trained, (x) => x), bits = new Trial(f.settings, trained, (x) => x);
    whole.run(() => false);
    let k = 0;
    while (!bits.done) bits.run(() => ++k % 7 === 0);
    expect(whole.tried.n).toBe(TRIAL.snaps);
    expect(bits.tried).toEqual(whole.tried);
    // The snap on the screen and its men are untouched by it.
    expect(f.minds.learnedHere(idOf(f, 'RB'))).toBe(0);
    const on = f.spots.map((x) => x.place);
    expect(sideDials(f.settings.dials, 'defense', on)?.learning).toBe('ai');
    expect(sideDials(f.settings.dials, 'offense', on)).toBeNull();
  });
  it('practices: a man who keeps learning learns from every snap, and a try then plays with it and teaches nobody', () => {
    const f = session(trained, 'insideZone', 'lines'), me = idOf(f, 'RB');
    f.settings.dials = setDials({}, ['RB'], { learning: 0, strength: 'epa', keeps: true });
    const shipped = trained.tackle!.get(100)!.back!.w.slice(), once = (): unknown => { const t = new Trial(f.settings, trained, (x) => x, f.minds); t.run(() => false); return t.tried; };
    const empty = once(), p = new Trial(f.settings, trained, (x) => x, f.minds, 5);
    let k = 0;
    while (!p.done) p.run(() => ++k % 50 === 0);
    expect(p.tried.n).toBe(TRIAL.snaps);
    expect(f.minds.learnedHere(me)).toBe(TRIAL.snaps);
    const after = once();
    expect(after).not.toEqual(empty);
    expect(once()).toEqual(after);
    expect(f.minds.learnedHere(me)).toBe(TRIAL.snaps);
    expect(trained.tackle!.get(100)!.back!.w).toEqual(shipped);
    f.minds.forget();
    expect(once()).toEqual(empty);
  });
});
