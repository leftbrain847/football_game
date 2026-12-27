/**
 * All eleven placed anywhere (J, 2026-12-06): the engine lines each lineman up where the design draws him
 * (`formation.lineSpots`), a lineman who reports eligible runs a route and can be thrown to (`formation.eligibleLine`),
 * a lineman split out wide blocks downfield instead of in the trenches, and the defense lines up to it (linemen across
 * the ones still in the trenches, a corner over each split or eligible one). Swinging gate and tackles wide run as
 * football: plays finish, blockers find men, nobody is left standing on the line. Every preset is legal under the
 * standard rules. Measured: Test it (`tryProgram`) on each preset against the standard formation.
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, applyPresnapInputs, createPlay, resolveConfig, runPlay, type PlaySetup } from '../../engine/src';
import { compileProgram } from '../../src/league/adapt/program';
import { legalityOf, newDesign, programOf, violationsOf, type PlayDesign } from '../../src/league/adapt/design';
import { DESIGN_PRESETS } from '../../src/league/adapt/presets';
import { programViolations } from '../../src/league/adapt/legality';
import { DEFAULT_TRYOUT, tryProgram } from '../../src/league/adapt/tryout';
import { beforeEv, unchanged } from '../../engine/test/before_ev';

const preset = (id: string, kind: 'pass' | 'run'): PlayDesign => DESIGN_PRESETS.find((p) => p.id === id)!.apply(newDesign(`user.${id}`, kind, id));

function called(d: PlayDesign, seed = 5) {
  const p = programOf(d);
  const cfg = resolveConfig(DEFAULT_GAME_CONFIG, compileProgram(p, 1, 9));
  const setup: PlaySetup = { seed, down: 1, distance: 10, yardsToGoal: 60 };
  const state = applyPresnapInputs(createPlay(cfg, setup), [{ type: 'callPlay', playId: p.id }], cfg).state;
  return { p, cfg, state, setup };
}

/** One snap; `fieldBlocks` = the split linemen seen holding a man downfield (ticks), `engaged` = trench engagements. */
function run(d: PlayDesign, seed: number) {
  const { p, cfg, setup } = called(d, seed);
  const blocking = new Set<string>();
  let engaged = 0;
  const r = runPlay({
    config: cfg, setup, log: false,
    inputs: [{ tick: 0, input: { type: 'callPlay', playId: p.id } }, { tick: 1, input: { type: 'snap' } }],
    inputsAt: (s) => {
      for (const x of s.disks) if (x.split && x.block) blocking.add(x.id);
      engaged += s.events.filter((e) => e.type === 'engage').length;
      return [];
    },
  });
  return { ...r, fieldBlocks: blocking.size, engaged };
}

describe('every preset is legal under the standard rules', () => {
  it('pass and run alike (empty is a pass, the direct snap a run)', () => {
    for (const pr of DESIGN_PRESETS) for (const kind of ['pass', 'run'] as const) {
      const d = pr.apply(newDesign('user.1', kind));
      expect(legalityOf(d), `${pr.id} ${kind}`).toEqual([]);
      expect(programViolations(programOf(d)), `${pr.id} ${kind} as a program`).toEqual([]);
    }
  });

  it('a lineman going out without reporting breaks the numbers rule, and names him', () => {
    const d = preset('tackleEligible', 'pass');
    d.line![4]!.reported = false;
    expect(violationsOf(d).find((v) => v.rule === 'numbers')).toMatchObject({ players: ['ol4'] });
  });
});

describe('the engine lines all eleven up where drawn', () => {
  it('linemen stand on their drawn spots; the old line is untouched without them', () => {
    const { state } = called(preset('swingingGate', 'pass'));
    const ol = state.disks.filter((x) => x.role === 'OL').map((x) => Math.round((x.pos.x - state.spotX) * 10) / 10);
    expect(ol).toEqual([12, 13.6, 0, 15.2, 16.8]);
    const plain = called(newDesign('user.0', 'pass')).state;
    expect(plain.disks.filter((x) => x.role === 'OL').map((x) => Math.round((x.pos.x - plain.spotX) * 10) / 10)).toEqual([-3.2, -1.6, 0, 1.6, 3.2]);
    expect(plain.disks.some((x) => x.eligible || x.split)).toBe(false);
  });

  it('split linemen are marked split; the defensive line sets over the ones in the trenches; corners cover the split men', () => {
    const { state } = called(preset('tacklesWide', 'pass'));
    const ol = state.disks.filter((x) => x.role === 'OL');
    expect(ol.filter((x) => x.split).map((x) => Math.round(x.pos.x - state.spotX))).toEqual([-10, 10]);
    const dl = state.disks.filter((x) => x.role === 'DL').map((x) => x.pos.x - state.spotX);
    expect(Math.max(...dl.map(Math.abs))).toBeLessThan(6);
    // Every split lineman has a defender over him (within 3 yards across).
    for (const s of ol.filter((x) => x.split)) expect(state.disks.some((d) => d.side === 'defense' && Math.abs(d.pos.x - s.pos.x) < 3)).toBe(true);
  });

  it('an eligible tackle runs his route, catches what is thrown to him, and the engine QB throws to him', () => {
    const d = preset('tackleEligible', 'pass');
    const { state, p } = called(d);
    const rt = state.disks.find((x) => x.role === 'OL' && x.eligible)!;
    expect(rt.routeId).toBe(`${p.id}#L4`);
    // A person's throw to him (the input the game screen sends) once he's out on his flat.
    let caught = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const { cfg, setup } = called(d, seed);
      const r = runPlay({ config: cfg, setup, log: false, inputs: [{ tick: 0, input: { type: 'callPlay', playId: p.id } }, { tick: 1, input: { type: 'snap' } }, { tick: 25, input: { type: 'throw', receiverId: rt.id } }] });
      expect(r.state.result?.targetId).toBe(rt.id);
      if (r.state.result?.outcome === 'catch') caught++;
    }
    expect(caught).toBeGreaterThan(5);
    // The engine's QB reads him like any receiver (his flat is the play's best option most snaps).
    let targeted = 0;
    for (let seed = 1; seed <= 20; seed++) if (run(d, seed).state.result?.targetId === rt.id) targeted++;
    expect(targeted).toBeGreaterThan(0);
  });
});

describe('swinging gate and tackles wide run as football', () => {
  for (const id of ['swingingGate', 'tacklesWide'] as const) {
    for (const kind of ['pass', 'run'] as const) {
      // States its config (docs/decisions/switch_on_3.md): written against the engine before carriers chose by expected points and the move and tackle physics that came with it (the swinging gate's run only: the other three play as shipped).
      it(`${id} (${kind}): plays finish, split linemen block downfield, the trenches still block`, () => (id === 'swingingGate' && kind === 'run' ? beforeEv : unchanged)(() => {
        const d = preset(id, kind);
        let blocks = 0, splitBlocks = 0, finished = 0;
        for (let seed = 1; seed <= 30; seed++) {
          const r = run(d, seed);
          if (r.state.phase === 'resolved') finished++;
          blocks += r.engaged;
          splitBlocks += r.fieldBlocks;
          expect(Number.isFinite(r.state.result?.yards ?? 0)).toBe(true);
        }
        expect(finished).toBe(30);
        if (kind === 'run') expect(splitBlocks).toBeGreaterThan(0);
        expect(blocks).toBeGreaterThan(0);
      }));
    }
  }
});

describe('measured: Test it on each preset', () => {
  it('yards a snap against the eight test defenses, over ten tryouts (80 snaps a play)', () => {
    const rows: string[] = [];
    for (const id of ['standard', 'swingingGate', 'tacklesWide', 'tackleEligible', 'empty', 'directSnap']) {
      for (const kind of ['pass', 'run'] as const) {
        const d = preset(id, kind);
        if (kind === 'pass' && id === 'directSnap') continue; // a direct snap is a run
        if (kind === 'run' && id === 'empty') continue; // empty is a pass
        if (id === 'standard' && kind === 'pass') d.men = d.men.map((m, i) => ({ ...m, route: { kind: 'library', id: ['go', 'hitch', 'slant', 'curl', 'flat'][i]! } }));
        const snaps = [];
        for (let seed = 1; seed <= 10; seed++) snaps.push(...tryProgram(programOf(d), {}, { ...DEFAULT_TRYOUT, seed }).snaps);
        const yds = snaps.reduce((a, s) => a + s.yards, 0) / snaps.length;
        const td = snaps.filter((s) => s.outcome === 'touchdown').length;
        rows.push(`${id} ${kind}: ${yds.toFixed(1)} yd a snap over ${snaps.length}, ${td} TD`);
        expect(snaps.length).toBe(80);
      }
    }
    if (process.env['PRINT']) console.log(rows.join('\n'));
  });
});
