/** Run blocker v defender (src/game/learned/drills/run_block.ts, docs/decisions/learned_matchups.md). */
import { describe, expect, it } from 'vitest';
import { engagementOf, step, type PlayState } from '../../../engine/src';
import { lineUp, sceneFor, withStrength, type Assignments, type Drill, type Scene, type Side } from '../../../src/game/learned/drill';
import { LOOKS, RUN_BLOCK, drawBlockers, drawSpots, type BlockSituation } from '../../../src/game/learned/drills/run_block';
import { BLOCKER_OPTIONS, BLOCK_SEEN, DEFENDER_OPTIONS } from '../../../src/game/learned/drills/run_block_mind';
import { brainDriver, playRep, type Chooser } from '../../../src/game/learned/rep';
import { COACH, Coach, freshNets, type Nets } from '../../../src/game/learned/session';

const D: Drill = withStrength(RUN_BLOCK!);
const LINE: Assignments = { back: 'line', tackler: 'line' };
const SIDES: readonly Side[] = ['back', 'tackler'];
const is = (side: Side, id: string): number => (side === 'back' ? BLOCKER_OPTIONS : DEFENDER_OPTIONS).findIndex((o) => o.id === id);
const four = (seed: number) => D.draw(seed, D.goal(4));
/** Takes the first of these that is open, else stands. */
const does = (scene: Scene, side: Side, ...ids: string[]): Chooser => (s) => ids.map((id) => is(side, id)).find((o) => D.open(s, scene, side, D.men(s)) & (1 << o)) ?? 0;
const fixed = (back: string[], tackler: string[]) => (c: Scene) => ({ back: does(c, 'back', ...back), tackler: does(c, 'tackler', ...tackler) });
const minds = (n: Nets, seed: number) => (c: Scene) => ({ back: brainDriver(n.back, c, seed), tackler: brainDriver(n.tackler, c, seed) });
/** How often the back makes four yards, percent. */
function made(n: number, drivers: (seed: number) => (c: Scene) => Record<Side, Chooser>): number {
  let k = 0;
  for (let i = 0; i < n; i++) k += playRep(7000 + i, four(7000 + i), drivers(7000 + i), LINE, D).made ? 1 : 0;
  return (100 * k) / n;
}
const snapped = (seed: number): { s: PlayState; scene: Scene } => {
  const spec = four(seed), scene = sceneFor(D, spec.sit, LINE), s = lineUp(D, scene.config, D.setup(scene.config, seed, spec));
  return { s: step(s, [...D.snap!(s, D.men(s)), { type: 'snap' }], scene.config), scene };
};

describe('run blocker v defender', () => {
  it('two empty minds stand, and nobody blocks anybody', () => {
    for (let seed = 1; seed < 8; seed++) {
      const x = playRep(seed, four(seed), minds(freshNets(seed, COACH.hidden, D), seed), { back: 'none', tackler: 'none' }, D);
      for (const side of SIDES) expect([...x.driver.traces[side].did.subarray(0, x.driver.traces[side].n)].every((o) => o === 0)).toBe(true);
      expect(x.state.line?.engagements ?? []).toEqual([]);
    }
  });

  it('lines up one blocker, one defender and a back, in every look, each thing drawn on its own', () => {
    for (let k = 0; k < LOOKS.length; k++) {
      const spec = four(3), sit: BlockSituation = { ...spec.sit, look: k }, config = D.config(sit), s = lineUp(D, config, D.setup(config, 3, { ...spec, sit })), L = LOOKS[k]!, get = (id: string) => s.disks.find((d) => d.id === id)!;
      const { back, tackler } = D.men(s);
      expect([get(back).role, get(tackler).role, s.disks.length]).toEqual([L.blockerRole, L.defenderRole, 4]);
      expect(get(tackler).pos.x - get(back).pos.x).toBeCloseTo(L.defenderX, 6);
      expect(s.disks.find((d) => d.role === 'RB')!.pos.x - s.spotX).toBeCloseTo(L.backX, 6);
    }
    const many = Array.from({ length: 600 }, (_, i) => drawSpots(i)), gaps = many.map((m) => m.ask);
    expect(Math.min(...gaps.map(Math.abs))).toBeGreaterThanOrEqual(0.8);
    expect(Math.max(...gaps.map(Math.abs))).toBeLessThanOrEqual(3.5);
    expect(gaps.filter((g) => g > 0).length).toBeGreaterThan(230);
    expect(gaps.filter((g) => g < 0).length).toBeGreaterThan(230);
    const w = Array.from({ length: 300 }, (_, i) => drawBlockers(i).back);
    expect(w.filter((m) => m.ratings.runBlock! > 55 && m.ratings.strength! < 55).length).toBeGreaterThan(40);
  });

  it('a man sees only what he could: the defender never the gap, the blocker not the back behind him', () => {
    const { s, scene } = snapped(5), men = D.men(s), look = (q: PlayState, c: Scene, side: Side): number[] => { const out = new Float32Array(BLOCK_SEEN + 1).fill(7); D.see(q, c, side, men, out, 0); return [...out]; };
    const other: Scene = { ...scene, sit: { ...scene.sit, ask: -(scene.sit.ask ?? 0) } };
    expect(look(s, other, 'tackler')).toEqual(look(s, scene, 'tackler'));
    expect(look(s, other, 'back')).not.toEqual(look(s, scene, 'back'));
    const shifted: PlayState = { ...s, disks: s.disks.map((d) => (d.role === 'RB' ? { ...d, pos: { x: d.pos.x + 1, y: d.pos.y } } : d)) };
    expect(look(shifted, scene, 'back')).toEqual(look(s, scene, 'back'));
    expect(look(shifted, scene, 'tackler')).not.toEqual(look(s, scene, 'tackler'));
    // `see` writes as many numbers as it says.
    for (const side of SIDES) { const l = look(s, scene, side); expect(l[BLOCK_SEEN]).toBe(7); expect(l.slice(0, BLOCK_SEEN)).not.toContain(7); }
  });

  it('a mirrored rep looks the same to both', () => {
    const { s, scene } = snapped(5), men = D.men(s), flip: PlayState = { ...s, disks: s.disks.map((d) => ({ ...d, pos: { x: 2 * s.spotX - d.pos.x, y: d.pos.y }, vel: { x: -d.vel.x, y: d.vel.y } })) };
    for (const side of SIDES) {
      const a = new Float32Array(BLOCK_SEEN), b = new Float32Array(BLOCK_SEEN);
      D.see(s, scene, side, men, a, 0);
      D.see(flip, { ...scene, sit: { ...scene.sit, ask: -scene.sit.ask! } }, side, men, b, 0);
      a.forEach((v, i) => expect(b[i]).toBeCloseTo(v, 4));
    }
  });

  it('blocking a man matters, and so does running to the ball', () => {
    const free = made(80, () => fixed(['stand'], ['cut_off'])), blocked = made(80, () => fixed(['drive_away', 'at_him'], ['cut_off']));
    expect(free).toBeLessThan(25);
    expect(blocked).toBeGreaterThan(free + 20);
  });

  it('a block goes where he works it, and ends when he lets go', () => {
    let drove = 0, n = 0;
    for (let seed = 1; seed < 30; seed++) {
      const spec = four(seed), x = [fixed(['drive_away', 'at_him'], ['stand']), fixed(['drive_across', 'at_him'], ['stand'])].map((d) => {
        let to = NaN;
        const wrap = (c: Scene) => { const both = d(c); return { ...both, back: ((s, side, last) => { if (engagementOf(s.line, D.men(s).tackler)) to = s.disks.find((q) => q.id === D.men(s).tackler)!.pos.x; return both.back(s, side, last); }) as Chooser }; };
        playRep(seed, spec, wrap, LINE, D);
        return to;
      });
      if (x.some(Number.isNaN)) continue;
      n++;
      drove += (x[1]! - x[0]!) * Math.sign(spec.sit.ask!) > 0 ? 1 : 0;
    }
    expect(n).toBeGreaterThan(15);
    expect(drove / n).toBeGreaterThan(0.9);
    // The look after he lets go, nobody has hold of anybody.
    let went = 0;
    for (let seed = 1; seed < 12; seed++) {
      const wrap = (c: Scene) => { const both = fixed(['let_go', 'at_him'], ['stand'])(c); return { ...both, back: ((s, side, last) => { if (last === is('back', 'let_go')) { went++; expect(s.line?.engagements ?? []).toEqual([]); } return both.back(s, side, last); }) as Chooser }; };
      playRep(seed, four(seed), wrap, LINE, D);
    }
    expect(went).toBeGreaterThan(5);
  });

  it('pays the goal and nothing for how', () => {
    for (let seed = 1; seed < 20; seed++) {
      const spec = four(seed), x = playRep(seed, spec, fixed(['drive', 'at_him'], ['dive', 'cut_off']), LINE, D), men = D.men(x.state), job = (side: Side) => D.job(x.state, spec.sit, side, men);
      expect([job('back'), job('tackler')]).toEqual(x.made ? [1, 0] : [0, 1]);
    }
  });

  it('a person in his place: the stick moves that man and never the back, and is read as what he did', () => {
    const { s, scene } = snapped(5), men = D.men(s);
    const b = D.mine!(s, scene, 'back', [{ type: 'steer', x: 0, y: 1 }], men), t = D.mine!(s, scene, 'tackler', [{ type: 'defSteer', x: 0, y: -1 }, { type: 'defAction' }], men);
    expect([...b, ...t].every((i) => i.type === 'mind')).toBe(true);
    expect(D.read(s, scene, 'back', [{ type: 'steer', x: 0, y: 0 }], men)).toBe(0);
    for (const side of SIDES) for (let o = 1; o < D.options[side].length; o++) {
      const i = D.inputs(s, scene, side, o, men).find((q) => q.type === 'mind');
      if (!(D.open(s, scene, side, men) & (1 << o)) || i?.type !== 'mind' || !i.go || i.act) continue;
      const read = D.read(s, scene, side, [{ type: side === 'back' ? 'steer' : 'defSteer', ...i.go }], men), again = D.inputs(s, scene, side, read, men).find((q) => q.type === 'mind');
      expect(again?.type === 'mind' ? again.go!.x * i.go.x + again.go!.y * i.go.y : 0).toBeCloseTo(1, 5);
    }
  });

  it('the same rep twice is the same rep', () => {
    const c = new Coach(1, null, COACH, D);
    c.goal = D.goal(4); c.ask(LINE); c.left = 60; c.run(() => false);
    const go = () => playRep(42, four(42), minds(c.nets, 42), LINE, D).state;
    expect(go()).toEqual(go());
  }, 60_000);

  it('from zero, 500 reps alone teach each man his job against a man who stands', () => {
    const empty = freshNets(1, COACH.hidden, D), teach = (side: Side): Nets => {
      const c = new Coach(1, null, COACH, D);
      c.goal = D.goal(4); c.ask({ back: 'none', tackler: 'none', [side]: 'line' }); c.left = 500; c.run(() => false);
      return c.nets;
    };
    const one = teach('back'), two = teach('tackler');
    const start = made(80, (seed) => minds(empty, seed)), blocker = made(80, (seed) => minds(one, seed)), defender = made(80, (seed) => minds(two, seed));
    expect(blocker).toBeGreaterThan(start + 8);
    expect(defender).toBeLessThan(start - 20);
  }, 120_000);
});
