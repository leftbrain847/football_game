/**
 * The screen's Carrier chips (Q9 part 3 PR 2, #241): who may carry the called run, greyed with the league's reason, and
 * the layer a named non-back needs. What is greyed by a rule is exactly what the league's step refuses (the same
 * pattern as line_choices.test.ts); the run's shape (a mesh play hands only to a back or the QB) is the engine's.
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, canReceiveHandoff, createPlay, deepMerge, resolveConfig, runPlay, type DeepPartial, type GameConfig, type PlayerInput } from '../../engine/src';
import { baseProgram } from '../../src/league/match';
import { COL, replayPlay, startJob, stateCheck, stepSnap } from '../../src/league';
import { parityGames } from '../league/stepper_fixtures';
import { callInputs, carrierIdOf, compileProgram } from '../../src/league/adapt/program';
import { newDesign, programOf } from '../../src/league/adapt/design';
import { refuseLineChanges, presnapView } from '../../src/league/adapt/legality/line_change';
import { viewOfProgram } from '../../src/league/adapt/legality/view';
import { CARRIER_CHOICES, carrierChoices, carrierLayers, carrierRowShown, defaultCarrierId, type LineContext } from '../../src/game/line_choices';

const ruled = (carriers: number): GameConfig => deepMerge(DEFAULT_GAME_CONFIG, { formationRules: { rules: { carriers } } } as DeepPartial<GameConfig>);

function ctxOf(base: GameConfig, play: string, league = true, layers: DeepPartial<GameConfig>[] = []): LineContext {
  const config = resolveConfig(base, ...(layers as never[]));
  const given = callInputs(play).filter((x) => x.input.type === 'callPlay');
  const { state } = presnapView(config, createPlay(config, { seed: 1, down: 1, distance: 10, yardsToGoal: 70 }), given);
  return { program: baseProgram(play), base, state, config, made: [], league };
}
const name = (id: string, role: string): string => `${role} ${id}`;

describe('carrierIdOf and the layers a named carrier needs', () => {
  it('carrierIdOf passes a designed non-back carrier through, and names none for a back or a pass', () => {
    const d = newDesign('user.9', 'run', 'Carry');
    d.run.scheme = 'directPower';
    d.run.carrier = d.men.findIndex((m) => m.role === 'WR');
    const p = programOf(d);
    expect(carrierIdOf(p)).toBe(`o${d.run.carrier + 1}`);
    expect(carrierIdOf(programOf(newDesign('user.8', 'run')))).toBeUndefined();
    expect(carrierIdOf(baseProgram('fourVerticals'))).toBeUndefined();
    expect(carrierIdOf(undefined)).toBeUndefined();
  });

  it('adds the run.carrierRoles layer only for a chosen non-back; a default snap, a back or a designed carrier adds none', () => {
    expect(carrierLayers(null, undefined)).toEqual([]);
    expect(carrierLayers('RB', undefined)).toEqual([]);
    expect(carrierLayers('WR', 'o3')).toEqual([]);
    const l = carrierLayers('TE', undefined);
    expect(l).toHaveLength(1);
    expect(l[0]).toEqual({ run: { carrierRoles: ['RB', 'QB', 'WR', 'TE'] } });
    // The layer is what lets the engine honour him: with it his role is in the run's carrier roles.
    expect((resolveConfig(DEFAULT_GAME_CONFIG, ...(l as never[])).run.carrierRoles as string[])).toContain('TE');
    expect(resolveConfig(DEFAULT_GAME_CONFIG).run.carrierRoles).toEqual(['RB']);
    // The layer a designed carrier compiles to is the same one.
    const d = newDesign('user.9', 'run', 'Carry');
    d.run.scheme = 'directPower';
    d.run.carrier = d.men.findIndex((m) => m.role === 'WR');
    expect(compileProgram(programOf(d), 1, 0).run).toMatchObject(l[0]!.run as object);
  });
});

describe('carrier chips', () => {
  it('a pass has none; a run lists the first back first, then the other men', () => {
    expect(carrierChoices(ctxOf(DEFAULT_GAME_CONFIG, 'fourVerticals'), name)).toEqual([]);
    const c = ctxOf(DEFAULT_GAME_CONFIG, 'insideZone');
    const chips = carrierChoices(c, name);
    expect(chips[0]!.id).toBe(defaultCarrierId(c.state));
    expect(chips[0]!.role).toBe('RB');
    expect(chips.length).toBeGreaterThan(1);
    expect(chips.every((x) => ['RB', 'TE', 'WR', 'QB'].includes(x.role))).toBe(true);
  });

  it('a mesh run greys a WR/TE with the engine\'s reason; a direct snap allows him; a back and the QB are never refused for the shape', () => {
    const mesh = ctxOf(DEFAULT_GAME_CONFIG, 'insideZone');
    const run = mesh.config.run.plays.find((r) => r.id === 'insideZone')!;
    for (const x of carrierChoices(mesh, name)) {
      const handoff = canReceiveHandoff(run, x.role as never);
      expect(x.reason === CARRIER_CHOICES.noHandoff, x.role).toBe(!handoff);
      expect(x.byRule).toBe(false);
    }
    const direct = ctxOf(DEFAULT_GAME_CONFIG, 'insideZone');
    const swapped = { ...direct, config: { ...direct.config, run: { ...direct.config.run, plays: direct.config.run.plays.map((r) => (r.id === 'insideZone' ? { ...r, directSnap: true } : r)) } } };
    expect(carrierChoices(swapped, name).every((x) => x.reason === null)).toBe(true);
  });

  it('what a rule greys is exactly what the league step refuses (carriers: back only, back+QB, any)', () => {
    for (const rule of [0, 1, 2]) {
      const c = ctxOf(ruled(rule), 'insideZone');
      const first = defaultCarrierId(c.state);
      for (const x of carrierChoices(c, name)) {
        if (x.id === first) continue;
        const input: PlayerInput = { type: 'callPlay', playId: 'insideZone', carrierId: x.id };
        const r = refuseLineChanges([{ tick: 0, input }], viewOfProgram(baseProgram('insideZone')!, c.base), c.base.formationRules, undefined, () => ({ state: c.state, config: c.config }));
        expect(r.refused.length > 0, `${rule} ${x.role}`).toBe(x.byRule);
        if (x.byRule) expect(x.reason, `${rule} ${x.role}`).toBe(r.refused[0]!.reason);
      }
    }
  });

  it('the row shows only when the rules let someone besides the back carry', () => {
    const shown = (rule: number): boolean => { const c = ctxOf(ruled(rule), 'insideZone'); return carrierRowShown(carrierChoices(c, name), defaultCarrierId(c.state)); };
    expect(shown(0)).toBe(false);
    expect(shown(1)).toBe(true);
    expect(shown(2)).toBe(true);
  });

  it('quick play holds only the engine\'s limits: with the back alone allowed, the row is hidden; with a role allowed, it shows', () => {
    const c = ctxOf(DEFAULT_GAME_CONFIG, 'insideZone', false);
    const chips = carrierChoices(c, name);
    expect(chips.filter((x) => x.role !== 'RB').every((x) => x.reason === CARRIER_CHOICES.noRole)).toBe(true);
    expect(carrierRowShown(chips, defaultCarrierId(c.state))).toBe(false);
    const allowed = ctxOf(DEFAULT_GAME_CONFIG, 'insideZone', false, [{ run: { carrierRoles: ['RB', 'TE'] } } as DeepPartial<GameConfig>]);
    const chips2 = carrierChoices(allowed, name);
    expect(carrierRowShown(chips2, defaultCarrierId(allowed.state))).toBe(true);
    expect(chips2.find((x) => x.role === 'TE')!.reason).toBe(CARRIER_CHOICES.noHandoff);
    expect(chips2.find((x) => x.role === 'WR')!.reason).toBe(CARRIER_CHOICES.noRole);
  });
});

describe('a named carrier in a league snap', () => {
  const g = parityGames().find((x) => x.name === 'adaptive 0')!;
  const d = newDesign('user.9', 'run', 'Direct');
  d.run.scheme = 'directPower';
  const prog = programOf(d);
  const staffs = Object.fromEntries(Object.entries(g.ctx.coaching!.staffs).map(([t, s]) => [t, { ...s, book: [...s.book, { program: prog, mastery: 1, since: 0, origin: 'user' as const }] }]));
  // States its config: laterals off in the engine, so no staff makes a lateral call on any snap (`callLateral`). A
  // staff's lateral rate is its own decision and rides a snap as a layer whenever it is not the league's dial; the
  // test below asks that a snap with no named carrier logs no layer at all, which is about a snap no staff decision
  // touched. It held by the fixture: with the one expected-points table on (docs/decisions/switch_on_3.md) the fixture
  // league's history is another one, its staffs' lateral film says "often" pays more (+1.09 points a try over 31 tries,
  // against +0.59 over 33), and the same second snap (same seed, same down and spot) is called with it.
  const game = { ...g.ctx.game, engine: deepMerge((g.ctx.game.engine ?? {}) as GameConfig, { yac: { lateral: { enabled: false } } } as DeepPartial<GameConfig> as GameConfig) as DeepPartial<GameConfig> };
  const start = () => startJob({ ...g.ctx, game, coaching: { ...g.ctx.coaching!, staffs } }, g.job);

  it('a back-designed run called with a TE named and the layer: he gets the ball, the layer and carrier are in the row, and it replays bit for bit; the default snap logs neither', () => {
    const run = start();
    let named = 0;
    for (let i = 0; i < 200 && named < 2; i++) {
      const p = run.peek();
      if (!p) break;
      if (p.kind !== 'snap') { stepSnap(run); continue; }
      const base = { team: p.snap.offense, play: prog.id };
      const plain = run.peek(base)!;
      if (plain.kind !== 'snap') { stepSnap(run); continue; }
      const cfg0 = plain.snap.config;
      const te = createPlay(cfg0, plain.snap.setup).disks.find((x) => x.side === 'offense' && x.role === 'TE');
      if (!te || named === 1) {
        // The default: no layer, no named man; its row carries no carrier and replays as ever.
        const res = stepSnap(run, base);
        const wh = run.view().log!, row = res.rows[0]!;
        expect(wh.plays[row]![COL.layer]).toBe(-1);
        expect(stateCheck(replayPlay(wh, row).state)).toBe(wh.plays[row]![COL.check]);
        if (res.done) break;
        if (te) named++;
        continue;
      }
      const ov = { ...base, layers: carrierLayers('TE', undefined), inputs: callInputs(prog.id, te.id) };
      const q = run.peek(ov)!;
      expect(q.kind).toBe('snap');
      if (q.kind !== 'snap') break;
      expect(q.snap.config.run.carrierRoles).toContain('TE');
      const seen: { type: string; toId?: string }[] = [];
      const r = runPlay({ config: q.snap.config, setup: q.snap.setup, inputs: [...ov.inputs], inputsAt: (st) => { seen.push(...(st.events as typeof seen)); return []; }, log: false });
      expect([...seen, ...(r.state.events as typeof seen)].find((e) => e.type === 'directSnap')).toMatchObject({ toId: te.id });
      const res = stepSnap(run, ov);
      const wh = run.view().log!, row = res.rows[0]!;
      expect(wh.layers[wh.plays[row]![COL.layer]!]).toContain('carrierRoles');
      const back = replayPlay(wh, row).state;
      expect(stateCheck(back)).toBe(wh.plays[row]![COL.check]);
      expect(wh.strings).toContain(te.id);
      named++;
      if (res.done) break;
    }
    expect(named).toBeGreaterThan(0);
  });
});
