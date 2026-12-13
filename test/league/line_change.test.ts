/**
 * Line-of-scrimmage changes (Q9 PR 2, #241): `lineChangeViolations` applies the league's rules (the designer's legality
 * set) and the engine's own limits to one setRoute / setMotion / carrier; a snap's illegal ones are dropped before the
 * engine and the log and reported in `StepResult.override.refused`, legal ones pass through unchanged.
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_FORMATION_RULES, DEFAULT_GAME_CONFIG, createPlay, deepMerge, resolveConfig, type DeepPartial, type GameConfig, type PlayerInput } from '../../engine/src';
import { newDesign, programOf, type PlayDesign } from '../../src/league/adapt/design';
import { lineChangeViolations, manOfDisk, refuseLineChanges, presnapView, LINE_CHANGE_TEXT } from '../../src/league/adapt/legality/line_change';
import { viewOfProgram } from '../../src/league/adapt/legality/view';
import type { FormationView } from '../../src/league/adapt/legality/types';
import { baseBook, callInputs, carrierIdOf } from '../../src/league/adapt/program';
import { COL, replayPlay, snapOf, startJob, stateCheck, stepSnap } from '../../src/league';
import { parityGames } from './stepper_fixtures';

const ruled = (rules: Record<string, number>): GameConfig => deepMerge(DEFAULT_GAME_CONFIG, { formationRules: { rules } } as DeepPartial<GameConfig>);
const idOf = (v: FormationView, role: string): string => `o${Number(v.men.find((m) => m.role === role)!.key.slice(1)) + 1}`;
function runBy(role: 'WR' | 'TE' | 'RB'): PlayDesign {
  const d = newDesign('user.9', 'run', 'Carry');
  d.run.scheme = 'directPower';
  d.run.carrier = d.men.findIndex((m) => m.role === role);
  return d;
}

describe('lineChangeViolations: the league\'s rules on one change', () => {
  const pass = viewOfProgram(programOf(newDesign('user.1', 'pass', 'P')));

  it('a back in motion is legal; none-allowed and a lineman-spot man in motion are not, each with its reason', () => {
    const rb = idOf(pass, 'RB'), jet = { type: 'setMotion' as const, diskId: rb, motionId: 'jet' };
    expect(lineChangeViolations(pass, jet)).toEqual([]);
    const none = lineChangeViolations(pass, jet, ruled({ motion: 0 }).formationRules);
    expect(none.map((v) => v.rule)).toEqual(['motion']);
    expect(none[0]!.text).toMatch(/0|motion/);
    // A man on the line (a receiver split out) may not go in motion at all.
    const line = pass.men.find((m) => m.role !== 'RB' && m.role !== 'QB' && Math.abs(m.at.y) <= 0.25);
    if (line) expect(lineChangeViolations(pass, { type: 'setMotion', diskId: `o${Number(line.key.slice(1)) + 1}`, motionId: 'jet' }).some((v) => /only a back/.test(v.text))).toBe(true);
  });

  it('a second man in motion breaks a one-man rule; clearing a motion is always legal', () => {
    const [a, b] = pass.men.filter((m) => m.role === 'RB' || m.role === 'WR').map((m) => m.key);
    const view: FormationView = { ...pass, men: pass.men.map((m) => (m.key === a ? { ...m, motion: { x: -5, y: 0 } } : m)) };
    const id = (k: string) => `o${Number(k.slice(1)) + 1}`;
    const v = lineChangeViolations({ ...view, men: view.men.map((m) => (m.key === b ? { ...m, at: { x: m.at.x, y: -5 } } : m)) }, { type: 'setMotion', diskId: id(b!), motionId: 'shiftOut' });
    expect(v.some((x) => x.rule === 'motion' && /2 men in motion/.test(x.text))).toBe(true);
    expect(lineChangeViolations(view, { type: 'setMotion', diskId: id(a!), motionId: null })).toEqual([]);
  });

  it('a route for a man the rules bar (a 50-79 not reported) is refused; the same man reported, or with no route, is not', () => {
    const base = pass.men.find((m) => m.role === 'WR')!;
    const bar = (reported: boolean): FormationView => ({ ...pass, men: pass.men.map((m) => (m.key === base.key ? { ...m, number: 70, reported, catches: false } : m)) });
    const id = `o${Number(base.key.slice(1)) + 1}`;
    const v = lineChangeViolations(bar(false), { type: 'setRoute', diskId: id, routeId: 'go' });
    expect(v.map((x) => x.rule)).toEqual(['numbers']);
    expect(v[0]!.players).toEqual([base.key]);
    expect(lineChangeViolations(bar(true), { type: 'setRoute', diskId: id, routeId: 'go' })).toEqual([]);
    expect(lineChangeViolations(bar(false), { type: 'setRoute', diskId: id, routeId: null })).toEqual([]);
    // Already broken before the change: not blamed on it.
    expect(lineChangeViolations({ ...bar(false), men: bar(false).men.map((m) => (m.key === base.key ? { ...m, catches: true } : m)) }, { type: 'setRoute', diskId: id, routeId: 'go' })).toEqual([]);
  });

  it('a carrier: a WR is refused where only backs (or backs and the QB) carry, a back never is, any allows all', () => {
    const run = viewOfProgram(programOf(runBy('RB')));
    const wr = { type: 'carrier' as const, carrierId: idOf(run, 'WR') }, rb = { type: 'carrier' as const, carrierId: idOf(run, 'RB') };
    for (const c of [0, 1]) {
      const v = lineChangeViolations(run, wr, ruled({ carriers: c }).formationRules);
      expect(v.map((x) => x.rule)).toEqual(['carriers']);
      expect(v[0]!.text).toMatch(/only backs/);
      expect(lineChangeViolations(run, rb, ruled({ carriers: c }).formationRules)).toEqual([]);
    }
    expect(lineChangeViolations(run, wr, ruled({ carriers: 2 }).formationRules)).toEqual([]);
    expect(lineChangeViolations(run, { type: 'carrier', carrierId: 'o99' })[0]!.text).toBe(LINE_CHANGE_TEXT.unknown_disk);
    // The QB (`o0`) is judged too: refused where only backs carry, allowed with backs and the QB.
    expect(manOfDisk(run, 'o0')?.key).toBe('qb');
    expect(lineChangeViolations(run, { type: 'carrier', carrierId: 'o0' }, ruled({ carriers: 0 }).formationRules).map((x) => x.rule)).toEqual(['carriers']);
    expect(lineChangeViolations(run, { type: 'carrier', carrierId: 'o0' }, ruled({ carriers: 1 }).formationRules)).toEqual([]);
  });

  it('the engine\'s own limits come with the engine view: unknown route, not a receiver, unknown motion', () => {
    const config = resolveConfig(DEFAULT_GAME_CONFIG);
    const engine = { config, state: createPlay(config, { seed: 1, down: 1, distance: 10, yardsToGoal: 60 }) };
    const rb = idOf(pass, 'RB');
    expect(lineChangeViolations(pass, { type: 'setRoute', diskId: rb, routeId: 'nope' }, DEFAULT_FORMATION_RULES, engine)[0]).toMatchObject({ rule: 'engine', engine: true, text: LINE_CHANGE_TEXT.unknown_route });
    expect(lineChangeViolations(pass, { type: 'setMotion', diskId: rb, motionId: 'nope' }, DEFAULT_FORMATION_RULES, engine)[0]!.text).toBe(LINE_CHANGE_TEXT.unknown_motion);
    const ol = engine.state.disks.find((d) => d.side === 'offense' && d.role === 'OL')!;
    expect(lineChangeViolations(pass, { type: 'setRoute', diskId: ol.id, routeId: 'go' }, DEFAULT_FORMATION_RULES, engine)[0]!.text).toBe(LINE_CHANGE_TEXT.not_a_receiver);
    expect(lineChangeViolations(pass, { type: 'setMotion', diskId: rb, motionId: 'jet' }, DEFAULT_FORMATION_RULES, engine)).toEqual([]);
    expect(manOfDisk(pass, rb)?.role).toBe('RB');
  });
});

describe('refuseLineChanges', () => {
  const pass = viewOfProgram(programOf(newDesign('user.1', 'pass', 'P')));
  const none = ruled({ motion: 0 }).formationRules;
  const rb = idOf(pass, 'RB');
  const mk = (...i: PlayerInput[]) => [{ tick: 0, input: { type: 'callPlay', playId: 'p' } as PlayerInput }, ...i.map((input) => ({ tick: 0, input })), { tick: 1, input: { type: 'snap' } as PlayerInput }];

  it('inputs with no line change come back as given (the same array), with no engine work', () => {
    const g = mk();
    const r = refuseLineChanges(g, pass, none, undefined, () => { throw new Error('not asked'); });
    expect(r.kept).toBe(g);
    expect(r.refused).toEqual([]);
  });

  it('drops the illegal change, keeps the order of the rest, and says why', () => {
    const g = mk({ type: 'setMotion', diskId: rb, motionId: 'jet' }, { type: 'setRoute', diskId: rb, routeId: 'go' });
    const r = refuseLineChanges(g, pass, none, undefined, () => undefined);
    expect(r.kept.map((x) => x.input.type)).toEqual(['callPlay', 'setRoute', 'snap']);
    expect(r.refused).toHaveLength(1);
    expect(r.refused[0]).toMatchObject({ change: { type: 'setMotion', diskId: rb, motionId: 'jet' }, rules: ['motion'] });
    expect(r.refused[0]!.reason).toMatch(/motion/);
  });

  it('counts the legal ones: the second motion is refused when the first stands', () => {
    const other = pass.men.filter((m) => m.role === 'RB' || (m.role === 'WR' && m.at.y < -0.25)).map((m) => `o${Number(m.key.slice(1)) + 1}`);
    const r = refuseLineChanges(mk({ type: 'setMotion', diskId: rb, motionId: 'jet' }, { type: 'setMotion', diskId: other.find((x) => x !== rb) ?? rb, motionId: 'shiftIn' }), pass, DEFAULT_FORMATION_RULES, undefined, () => undefined);
    expect(other.length).toBeGreaterThan(1);
    expect(r.kept.filter((x) => x.input.type === 'setMotion')).toHaveLength(1);
    expect(r.refused).toHaveLength(1);
  });

  it('a refused carrier is stripped from its call, which stands', () => {
    const run = viewOfProgram(programOf(runBy('RB')));
    const wr = idOf(run, 'WR');
    const g = [{ tick: 0, input: { type: 'callPlay', playId: 'p', carrierId: wr } as PlayerInput }, { tick: 1, input: { type: 'snap' } as PlayerInput }];
    const r = refuseLineChanges(g, run, ruled({ carriers: 0 }).formationRules, undefined, () => undefined);
    expect(r.kept[0]!.input).toEqual({ type: 'callPlay', playId: 'p' });
    expect(r.refused[0]!.change).toEqual({ type: 'carrier', carrierId: wr });
    // The program's own carrier is not a change.
    expect(refuseLineChanges(g, run, ruled({ carriers: 0 }).formationRules, wr, () => undefined).refused).toEqual([]);
  });

  it('presnapView applies the call, so the engine checks see the called play', () => {
    const config = resolveConfig(DEFAULT_GAME_CONFIG);
    const s = presnapView(config, createPlay(config, { seed: 1, down: 1, distance: 10, yardsToGoal: 60 }), callInputs(config.plays.entries[0]!.id));
    expect(s.state.playId).toBe(config.plays.entries[0]!.id);
  });
});

describe('in a league snap', () => {
  /** The view of a standard league's engine play (the base book's program). */
  const viewOfBase = (playId: string): FormationView => viewOfProgram(baseBook().find((p) => p.id === `base.${playId}`)!);
  const idFor = (v: FormationView, pick: (m: FormationView['men'][number]) => boolean): string => `o${Number(v.men.find(pick)!.key.slice(1)) + 1}`;

  /** Step the first snap of the game with the peeked inputs plus `extra`, handed in live; the league may set rules. */
  function stepWith(extra: (playId: string) => PlayerInput[], rules: Record<string, number>, name = 'standard full length') {
    const g = parityGames().find((x) => x.name === name)!;
    const ctx = { ...g.ctx, game: { ...g.ctx.game, engine: deepMerge((g.ctx.game.engine ?? {}) as DeepPartial<GameConfig>, { formationRules: { rules } } as DeepPartial<GameConfig>) } };
    const run = startJob(ctx, g.job);
    for (let i = 0; i < 400; i++) {
      const p = run.peek();
      if (!p) break;
      if (p.kind !== 'snap') { stepSnap(run); continue; }
      const it = run.live();
      it.next();
      const r = it.next([...p.snap.inputs, ...extra(p.snap.playId).map((input) => ({ tick: 0, input }))]);
      if (!r.done) throw new Error('step not done');
      return { run, result: r.value, snap: p.snap };
    }
    throw new Error('no snap');
  }
  const motionOf = (playId: string): PlayerInput[] => [{ type: 'setMotion', diskId: idFor(viewOfBase(playId), (m) => m.role === 'RB'), motionId: 'jet' }];

  it('an illegal setMotion is dropped before the engine and the log and reported; the row is the simmed one', () => {
    const r = stepWith(motionOf, { motion: 0 });
    expect(r.result.override?.refused).toHaveLength(1);
    expect(r.result.override!.refused![0]).toMatchObject({ change: { type: 'setMotion', motionId: 'jet' }, rules: ['motion'] });
    expect(r.result.override!.applied).toEqual([]);
    const wh = r.run.view().log!, row = r.result.rows[0]!;
    expect(wh.plays[row]![COL.inputs]).toBe(0);
    expect(snapOf(wh, row).inputs.some((x) => x.input.type === 'setMotion')).toBe(false);
    expect(stateCheck(replayPlay(wh, row).state)).toBe(wh.plays[row]![COL.check]);
  });

  it('a legal setMotion passes through unchanged: no report, logged, and the row replays', () => {
    const r = stepWith(motionOf, {});
    expect(r.result.override).toBeUndefined();
    const wh = r.run.view().log!, row = r.result.rows[0]!;
    expect(snapOf(wh, row).inputs.some((x) => x.input.type === 'setMotion')).toBe(true);
    expect(stateCheck(replayPlay(wh, row).state)).toBe(wh.plays[row]![COL.check]);
  });

  it('an illegal setRoute (the engine\'s limit: no such route) is dropped and reported with the engine\'s reason', () => {
    const r = stepWith((playId) => [{ type: 'setRoute', diskId: idFor(viewOfBase(playId), (m) => m.role === 'WR'), routeId: 'nope' }], {});
    expect(r.result.override?.refused).toHaveLength(1);
    expect(r.result.override!.refused![0]).toMatchObject({ change: { type: 'setRoute', routeId: 'nope' }, reason: LINE_CHANGE_TEXT.unknown_route, rules: ['engine'] });
    const wh = r.run.view().log!, row = r.result.rows[0]!;
    expect(snapOf(wh, row).inputs.some((x) => x.input.type === 'setRoute')).toBe(false);
  });

  it('a snap that gets only its own inputs reports nothing and changes nothing (the sim path)', () => {
    const r = stepWith(() => [], { motion: 0 });
    expect(r.result.override).toBeUndefined();
  });

  it('a carrier: refused where only backs carry (the call keeps the program\'s carrier), allowed where anyone may', () => {
    const prog = programOf(runBy('RB'));
    const wr = idOf(viewOfProgram(prog), 'WR');
    const withProg = (c: ReturnType<typeof parityGames>[number]['ctx']) => ({ ...c, coaching: { ...c.coaching!, staffs: Object.fromEntries(Object.entries(c.coaching!.staffs).map(([t, st]) => [t, { ...st, book: [...st.book, { program: prog, mastery: 1, since: 0, origin: 'user' as const }] }])) } });
    const run = (rules: Record<string, number>) => {
      const g = parityGames().find((x) => x.name === 'adaptive 0')!;
      const ctx = withProg({ ...g.ctx, game: { ...g.ctx.game, engine: deepMerge((g.ctx.game.engine ?? {}) as DeepPartial<GameConfig>, { formationRules: { rules } } as DeepPartial<GameConfig>) } });
      const rn = startJob(ctx, g.job);
      for (let i = 0; i < 400; i++) {
        const p = rn.peek();
        if (!p) break;
        if (p.kind !== 'snap') { stepSnap(rn); continue; }
        const ov = { team: p.snap.offense, play: prog.id };
        const q = rn.peek(ov)!;
        if (q.kind !== 'snap') { stepSnap(rn); continue; }
        const it = rn.live(ov);
        it.next();
        const res = it.next([{ tick: 0, input: { type: 'callPlay', playId: prog.id, carrierId: wr } }, { tick: 1, input: { type: 'snap' } }]);
        if (!res.done) throw new Error('step not done');
        return { rn, res: res.value };
      }
      throw new Error('no snap');
    };
    const no = run({ carriers: 0 });
    expect(no.res.override?.refused?.[0]).toMatchObject({ change: { type: 'carrier', carrierId: wr }, rules: ['carriers'] });
    const wh = no.rn.view().log!, row = no.res.rows[0]!;
    expect(snapOf(wh, row).inputs[0]!.input).toEqual({ type: 'callPlay', playId: prog.id });
    expect(stateCheck(replayPlay(wh, row).state)).toBe(wh.plays[row]![COL.check]);
    expect(carrierIdOf(prog)).toBeUndefined();
  });
});
