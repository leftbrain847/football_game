/**
 * Motion in play designs (Q9 part 3a-iii PR 3, #241): a design's man may carry a pre-snap motion (`DesignMan.motion`, an
 * engine motion id), the legality rules read it, the program carries it, and the snap sends it as `setMotion` so it is
 * logged and replays. Designs without motion are untouched.
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, deepMerge, type DeepPartial, type GameConfig } from '../../engine/src';
import { MOTION_IDS, newDesign, programOf, violationsOf, type PlayDesign } from '../../src/league/adapt/design';
import { viewOfProgram } from '../../src/league/adapt/legality/view';
import { callInputs, carrierIdOf, motionsOf } from '../../src/league/adapt/program';
import { COL, designsOf, replayPlay, saveDesign, snapOf, startJob, stateCheck, stepSnap } from '../../src/league';
import { smallFranchise } from './fixtures';
import { parityGames } from './stepper_fixtures';

const ruled = (rules: Record<string, number>): GameConfig => deepMerge(DEFAULT_GAME_CONFIG, { formationRules: { rules } } as DeepPartial<GameConfig>);
const withMotion = (kind: 'pass' | 'run', motion: string | undefined, role = 'RB'): PlayDesign => {
  const d = newDesign('user.1', kind, 'Motion');
  const i = d.men.findIndex((m) => m.role === role);
  if (motion !== undefined) d.men[i] = { ...d.men[i]!, motion };
  return d;
};
const motionLegal = (d: PlayDesign, base?: GameConfig): boolean => !violationsOf(d, base).some((v) => v.rule === 'motion' || v.rule === 'engine.motion');

describe('a design with motion', () => {
  it('the library is the engine\'s four: jet, shiftOut, shiftIn, orbit', () => {
    expect([...MOTION_IDS].sort()).toEqual(['jet', 'orbit', 'shiftIn', 'shiftOut']);
  });

  for (const id of ['jet', 'shiftOut', 'shiftIn', 'orbit']) {
    it(`${id}: round-trips through JSON and the design book, is legal, and the program and its snap carry it`, () => {
      for (const kind of ['pass', 'run'] as const) {
        const d = withMotion(kind, id);
        expect(JSON.parse(JSON.stringify(d))).toEqual(d);
        const saved = designsOf(saveDesign(JSON.parse(JSON.stringify(smallFranchise())), JSON.parse(JSON.stringify(d))));
        expect(saved.plays[0]).toEqual(d);
        expect(motionLegal(d)).toBe(true);
        const p = programOf(d), rb = d.men.findIndex((m) => m.role === 'RB');
        expect(p.formation.motions![rb]).toBe(id);
        expect(motionsOf(p)).toEqual([{ diskId: `o${rb + 1}`, motionId: id }]);
        expect(callInputs(p.id, carrierIdOf(p), motionsOf(p)).map((x) => x.input.type)).toEqual(['callPlay', 'setMotion', 'snap']);
        expect(viewOfProgram(p).men.find((m) => m.key === `m${rb}`)!.motion).toBeDefined();
      }
    });
  }

  it('motion travels with a back the carrier swap moves', () => {
    const d = newDesign('user.2', 'run', 'Two backs');
    d.men[1] = { ...d.men[1]!, role: 'RB', at: { x: 2.5, y: -4 } };
    d.men[d.men.length - 1] = { ...d.men[d.men.length - 1]!, motion: 'shiftOut' };
    const rbs = d.men.map((m, i) => (m.role === 'RB' ? i : -1)).filter((i) => i >= 0);
    d.run.carrier = rbs[rbs.length - 1]!;
    const p = programOf(d);
    expect(p.formation.motions!.filter(Boolean)).toEqual(['shiftOut']);
  });

  it('is illegal in a league whose rules allow no motion, in the rule\'s words; legal in the standard league', () => {
    const d = withMotion('pass', 'jet');
    expect(motionLegal(d)).toBe(true);
    const v = violationsOf(d, ruled({ motion: 0 })).filter((x) => x.rule === 'motion');
    expect(v).toHaveLength(1);
    expect(v[0]!.text).toMatch(/motion/);
    expect(motionLegal(d, ruled({ motion: 0 }))).toBe(false);
  });

  it('two men in motion break the one-man rule; a man on the line may not go in motion; an unknown motion is the engine\'s refusal', () => {
    const d = withMotion('pass', 'jet');
    const other = d.men.findIndex((m) => m.role === 'WR' && m.at.y < 0);
    if (other >= 0) {
      d.men[other] = { ...d.men[other]!, motion: 'shiftIn' };
      expect(violationsOf(d).some((v) => v.rule === 'motion' && /2 men in motion/.test(v.text))).toBe(true);
    }
    const onLine = withMotion('pass', 'jet', 'WR');
    const wr = onLine.men.findIndex((m) => m.role === 'WR' && m.motion);
    expect(onLine.men[wr]!.at.y).toBe(0);
    expect(violationsOf(onLine).some((v) => v.rule === 'motion' && /only a back/.test(v.text))).toBe(true);
    const bad = withMotion('pass', 'nope');
    expect(violationsOf(bad).some((v) => v.rule === 'engine.motion' && v.engine)).toBe(true);
  });
});

describe('a design without motion is unchanged', () => {
  it('the program has no motions, no setMotion is sent, and the sim\'s inputs are the call and the snap', () => {
    for (const kind of ['pass', 'run'] as const) {
      const p = programOf(withMotion(kind, undefined));
      expect('motions' in p.formation).toBe(false);
      expect(motionsOf(p)).toEqual([]);
      expect(callInputs('x', undefined, motionsOf(p))).toEqual(callInputs('x'));
      expect(callInputs('x')).toEqual([{ tick: 0, input: { type: 'callPlay', playId: 'x' } }, { tick: 1, input: { type: 'snap' } }]);
    }
  });
});

describe('in a league snap', () => {
  const prog = programOf(withMotion('pass', 'jet'));
  const withProg = (c: ReturnType<typeof parityGames>[number]['ctx']) => ({ ...c, coaching: { ...c.coaching!, staffs: Object.fromEntries(Object.entries(c.coaching!.staffs).map(([t, st]) => [t, { ...st, book: [...st.book, { program: prog, mastery: 1, since: 0, origin: 'user' as const }] }])) } });

  it('the snap sends the design\'s motion as setMotion, the row is the simmed one, and its replay reproduces the state', () => {
    const g = parityGames().find((x) => x.name === 'adaptive 0')!;
    const rn = startJob(withProg(g.ctx), g.job);
    for (let i = 0; i < 400; i++) {
      const p = rn.peek();
      if (!p) break;
      if (p.kind !== 'snap') { stepSnap(rn); continue; }
      const ov = { team: p.snap.offense, play: prog.id };
      const q = rn.peek(ov)!;
      if (q.kind !== 'snap') { stepSnap(rn); continue; }
      expect(q.snap.inputs.map((x) => x.input.type)).toEqual(['callPlay', 'setMotion', 'snap']);
      const res = stepSnap(rn, ov);
      const wh = rn.view().log!, row = res.rows[0]!;
      expect(wh.plays[row]![COL.inputs]).toBe(0);
      expect(snapOf(wh, row).inputs.map((x) => x.input.type)).toEqual(['callPlay', 'setMotion', 'snap']);
      expect(stateCheck(replayPlay(wh, row).state)).toBe(wh.plays[row]![COL.check]);
      return;
    }
    throw new Error('no snap');
  });

  it('the same snap handed in live (the design\'s inputs plus a coach\'s extra) is logged with the motion and replays', () => {
    const g = parityGames().find((x) => x.name === 'adaptive 0')!;
    const rn = startJob(withProg(g.ctx), g.job);
    for (let i = 0; i < 400; i++) {
      const p = rn.peek();
      if (!p) break;
      if (p.kind !== 'snap') { stepSnap(rn); continue; }
      const ov = { team: p.snap.offense, play: prog.id };
      const q = rn.peek(ov)!;
      if (q.kind !== 'snap') { stepSnap(rn); continue; }
      const it = rn.live(ov);
      it.next();
      let res = it.next([...q.snap.inputs]);
      // A touchdown asks for the try's inputs too: none, the sim's own.
      while (!res.done) res = it.next(undefined);
      const wh = rn.view().log!, row = res.value.rows[0]!;
      // Exactly the sim's own inputs: logged as simmed, motion and all.
      expect(wh.plays[row]![COL.inputs]).toBe(0);
      expect(stateCheck(replayPlay(wh, row).state)).toBe(wh.plays[row]![COL.check]);
      return;
    }
    throw new Error('no snap');
  });
});
