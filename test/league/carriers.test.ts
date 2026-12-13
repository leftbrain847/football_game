/**
 * Who carries (Q9 3a-iii PR 2, docs/decisions/designer_all_eleven_duties.md): the league's `carriers` rule (RB only,
 * RB+QB, any: standard any), a non-back on a run the engine can't hand to is shown disabled with why, a design that names
 * a WR/TE writes `carrierSpot` (no swap) and the snap carries the engine's `carrierId`; a back carrier is bit for bit as before.
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, deepMerge, runPlay, type DeepPartial, type GameConfig } from '../../engine/src';
import { newDesign, programOf, violationsOf, type PlayDesign } from '../../src/league/adapt/design';
import { dutyChoices } from '../../src/league/adapt/eleven';
import { STANDARD_FORMATION_RULES, settingOf } from '../../src/league/adapt/legality/rules';
import { callInputs, carrierIdOf, compileProgram, withCarrier } from '../../src/league/adapt/program';
import { viewOfProgram } from '../../src/league/adapt/legality/view';
import { replayPlay, startJob, stateCheck, stepSnap, COL } from '../../src/league';
import { playReads } from '../../src/league/playview';
import { parityGames } from './stepper_fixtures';

const ruled = (carriers: number): GameConfig => deepMerge(DEFAULT_GAME_CONFIG, { formationRules: { rules: { carriers } } } as DeepPartial<GameConfig>);
const rules = (d: PlayDesign, base?: GameConfig): string[] => [...new Set(violationsOf(d, base).map((v) => v.rule))];

/** A run whose carrier is the first man of this role. */
function runBy(role: 'WR' | 'TE' | 'RB', scheme = 'directPower'): PlayDesign {
  const d = newDesign('user.9', 'run', 'Carry');
  d.run.scheme = scheme;
  d.run.carrier = d.men.findIndex((m) => m.role === role);
  return d;
}

describe('the carriers rule', () => {
  it('is standard "any" and offers RB only, RB+QB and any', () => {
    const r = STANDARD_FORMATION_RULES.find((x) => x.id === 'carriers')!;
    expect(r.choices!.map((c) => c.label)).toEqual(['RB only', 'RB+QB', 'Any']);
    expect(settingOf(DEFAULT_GAME_CONFIG.formationRules, 'carriers')).toBe(2);
  });

  it('any (the default) lets a WR carry a direct snap; RB only and RB+QB bench him', () => {
    const d = runBy('WR');
    expect(rules(d)).toEqual([]);
    expect(rules(d, ruled(2))).toEqual([]);
    for (const v of [0, 1]) {
      const vs = violationsOf(d, ruled(v)).filter((x) => x.rule === 'carriers');
      expect(vs).toHaveLength(1);
      expect(vs[0]!.players).toEqual([`m${d.run.carrier}`]);
    }
    expect(violationsOf(d, ruled(0))[0]!.text).toMatch(/only backs/);
  });

  it('a back is never refused, and RB+QB reads a back the same as RB only', () => {
    const d = runBy('RB');
    for (const v of [0, 1, 2]) expect(rules(d, ruled(v))).toEqual([]);
  });

  it('passes are not held to it', () => {
    const d = runBy('WR');
    d.kind = 'pass';
    expect(rules(d, ruled(0))).not.toContain('carriers');
  });
});

describe('a non-back on a run the engine can\'t hand to', () => {
  it('is disabled with the reason, never quietly a QB keep; a direct snap or a back is allowed', () => {
    const mesh = runBy('RB', 'insideZone');
    const wr = mesh.men.findIndex((m) => m.role === 'WR');
    const c = dutyChoices(mesh, `m${wr}`).find((x) => x.kind === 'carry')!;
    expect(c.allowed).toBe(false);
    expect(c.why.join(' ')).toMatch(/can't hand to him/);
    const iso = runBy('RB', 'iso');
    expect(dutyChoices(iso, `m${wr}`).find((x) => x.kind === 'carry')!.allowed).toBe(false);
    const direct = runBy('RB', 'directPower');
    expect(dutyChoices(direct, `m${wr}`).find((x) => x.kind === 'carry')!.allowed).toBe(true);
    const back = mesh.men.findIndex((m) => m.role === 'RB');
    expect(dutyChoices(mesh, `m${back}`).find((x) => x.kind === 'carry')!.allowed).toBe(true);
  });

  it('the design itself is illegal with the engine violation, and a TE too', () => {
    const d = runBy('TE', 'insideZone');
    expect(violationsOf(d).filter((v) => v.rule === 'engine.carrier')[0]!.text).toMatch(/can't hand to him.*directPower/);
    expect(rules(runBy('TE'))).toEqual([]);
  });

  it('a league that allows backs only disables the carry on a direct snap, with the rule\'s reason', () => {
    const direct = runBy('RB', 'directPower');
    const wr = direct.men.findIndex((m) => m.role === 'WR');
    const c = dutyChoices(direct, `m${wr}`, ruled(0)).find((x) => x.kind === 'carry')!;
    expect(c.allowed).toBe(false);
    expect(c.why.join(' ')).toMatch(/only backs/);
  });
});

describe('the program', () => {
  it('a back carrier is as before: swapped to the front, no carrierSpot', () => {
    const d = newDesign('user.8', 'run');
    const p = programOf(d);
    expect(p.run).toEqual({ runId: 'insideZone', side: expect.any(String) });
    expect(carrierIdOf(p)).toBeUndefined();
    expect(JSON.stringify(compileProgram(p, 1, 0))).not.toMatch(/carrierRoles/);
  });

  it('a WR carrier writes his spot, keeps the men in order, lets his role carry and names the engine id', () => {
    const d = runBy('WR');
    const p = programOf(d);
    expect(p.run!.carrierSpot).toBe(d.run.carrier);
    expect(p.formation.receivers).toEqual(d.men.map((m) => m.role));
    expect(carrierIdOf(p)).toBe(`o${d.run.carrier + 1}`);
    expect(compileProgram(p, 1, 0).run).toMatchObject({ carrierRoles: ['RB', 'QB', 'WR', 'TE'] });
    expect(callInputs(p.id, carrierIdOf(p))[0]!.input).toEqual({ type: 'callPlay', playId: p.id, carrierId: carrierIdOf(p) });
    expect(callInputs(p.id)[0]!.input).toEqual({ type: 'callPlay', playId: p.id });
  });

  it('the rules read the named man as the carrier and take the snap on a direct snap', () => {
    const p = programOf(runBy('WR'));
    const carry = viewOfProgram(p).men.filter((m) => m.carries);
    expect(carry.map((m) => m.role)).toEqual(['WR']);
    expect(carry[0]!.takesSnap).toBe(true);
    expect(playReads(p).reads[0]!.role).toBe('WR');
  });
});

describe('in a league snap', () => {
  it('a WR carries a direct snap end to end, the snap names him, and the row replays', () => {
    const g = parityGames().find((x) => x.name === 'adaptive 0')!;
    const prog = programOf(runBy('WR'));
    const staffs = Object.fromEntries(Object.entries(g.ctx.coaching!.staffs).map(([t, s]) => [t, { ...s, book: [...s.book, { program: prog, mastery: 1, since: 0, origin: 'user' as const }] }]));
    const run = startJob({ ...g.ctx, coaching: { ...g.ctx.coaching!, staffs } }, g.job);
    let checked = 0;
    for (let i = 0; i < 200 && checked < 3; i++) {
      const p = run.peek();
      if (!p) break;
      if (p.kind !== 'snap') { stepSnap(run); continue; }
      const ov = { team: p.snap.offense, play: prog.id };
      const q = run.peek(ov)!;
      if (q.kind !== 'snap') { stepSnap(run); continue; }
      const carrierId = carrierIdOf(prog)!;
      expect(q.snap.inputs[0]!.input).toMatchObject({ type: 'callPlay', carrierId });
      const seen: { type: string; toId?: string }[] = [];
      const r = runPlay({ config: q.snap.config, setup: q.snap.setup, inputs: [...q.snap.inputs], inputsAt: (st) => { seen.push(...(st.events as typeof seen)); return []; }, log: false });
      const direct = [...seen, ...(r.state.events as typeof seen)].find((e) => e.type === 'directSnap');
      expect(direct).toMatchObject({ toId: carrierId });
      expect(r.state.result).toBeTruthy();
      const res = stepSnap(run, ov);
      // The row replays bit for bit (a simmed snap: the program names the carrier).
      const wh = run.view().log!, row = res.rows[0]!;
      expect(stateCheck(replayPlay(wh, row).state)).toBe(wh.plays[row]![COL.check]);
      if (res.done) break;
      checked++;
    }
    expect(checked).toBe(3);
  });
});

describe('withCarrier', () => {
  it('names the program\'s carrier on an unnamed call, leaves a named call and a no-carrier play alone', () => {
    const bare = [{ tick: 0, input: { type: 'callPlay' as const, playId: 'p' } }, { tick: 1, input: { type: 'snap' as const } }];
    expect(withCarrier(bare, 'o3')[0]!.input).toEqual({ type: 'callPlay', playId: 'p', carrierId: 'o3' });
    expect(withCarrier(bare, 'o3')[1]).toBe(bare[1]);
    expect(withCarrier(bare, undefined)).toBe(bare);
    const named = callInputs('p', 'o2');
    expect(withCarrier(named, 'o3')[0]!.input).toMatchObject({ carrierId: 'o2' });
  });
});
