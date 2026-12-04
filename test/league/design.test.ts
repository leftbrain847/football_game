/**
 * The play designer's model (src/league/adapt/design.ts): legal designs compile with `compileProgram` and run headless
 * through the real engine exactly as drawn; illegal ones say why in plain words; nothing else is rejected.
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, createPlay, resolveConfig, runPlay, applyPresnapInputs, type PlaySetup } from '../../engine/src';
import { compileProgram } from '../../src/league/adapt/program';
import { cross, mutateOnce } from '../../src/league/adapt/mutate';
import { seeded } from '../../src/teams';
import { coveredMen, legalityOf, newDesign, programOf, strongOf, type PlayDesign } from '../../src/league/adapt/design';
import { tryProgram } from '../../src/league/adapt/tryout';
import { forestersDesign } from './design_fixtures';

const SETUP: PlaySetup = { seed: 5, down: 1, distance: 10, yardsToGoal: 60 };

/** The design run once, headless: the snap's config, its first state (after the call) and the result. */
function snap(d: PlayDesign, setup: PlaySetup = SETUP) {
  const p = programOf(d);
  const cfg = resolveConfig(DEFAULT_GAME_CONFIG, compileProgram(p, 1, 9));
  const called = applyPresnapInputs(createPlay(cfg, setup), [{ type: 'callPlay', playId: p.id }], cfg).state;
  const r = runPlay({ config: cfg, setup, inputs: [{ tick: 0, input: { type: 'callPlay', playId: p.id } }, { tick: 1, input: { type: 'snap' } }] });
  return { p, cfg, called, r };
}

describe('the play designer: legal plays ship', () => {
  it('a new play is legal, and the engine lines everyone up where the design says', () => {
    for (const kind of ['pass', 'run'] as const) expect(legalityOf(newDesign('user.1', kind))).toEqual([]);
    const d = newDesign('user.1', 'pass');
    d.men[0]!.at = { x: -15, y: 0 };
    d.men[3]!.at = { x: -4, y: -3 };
    const { called } = snap(d);
    const o = (i: number) => called.disks.find((x) => x.id === `o${i + 1}`)!;
    expect(o(0).pos.x - called.spotX).toBeCloseTo(-15);
    expect(o(3).pos.x - called.spotX).toBeCloseTo(-4);
    expect(called.losY - o(3).pos.y).toBeCloseTo(3);
    // On the line = just off the ball, like any end.
    expect(called.losY - o(0).pos.y).toBeLessThan(1.5);
  });

  it('each man runs his own route, even two in the same slot, drawn routes as drawn and library routes mirrored to his side', () => {
    const d = newDesign('user.2', 'pass');
    // Two slot receivers (both H) with different routes, one drawn, one from the library.
    d.men[1]!.at = { x: 10, y: -1 };
    d.men[1]!.role = 'WR';
    d.men[0]!.route = { kind: 'library', id: 'go' };
    d.men[3]!.route = { kind: 'drawn', end: 'continue', points: [{ x: -8, y: 5 }, { x: 3, y: 9 }] };
    d.men[1]!.route = { kind: 'library', id: 'slant' };
    expect(legalityOf(d)).toEqual([]);
    const { called, r } = snap(d);
    const routes = called.disks.filter((x) => x.side === 'offense' && x.role !== 'QB' && x.role !== 'OL').map((x) => x.routeId);
    expect(routes).toEqual(['user.2#0', 'user.2#1', null, 'user.2#3', null]);
    expect(r.state.result).not.toBeNull();
    // The drawn route breaks toward the middle (+x from the left slot), as drawn, not mirrored.
    const cfg = resolveConfig(DEFAULT_GAME_CONFIG, compileProgram(programOf(d), 1, 9));
    const drawn = cfg.routes.entries.find((e) => e.id === 'user.2#3')!;
    expect(drawn.mirror).toBe(false);
    expect(drawn.waypoints[1]!.dx).toBeGreaterThan(0);
  });

  it('a hand-drawn concept runs headless against every test defense', () => {
    const d = forestersDesign();
    expect(legalityOf(d)).toEqual([]);
    const t = tryProgram(programOf(d));
    expect(t.snaps).toHaveLength(8);
    for (const s of t.snaps) expect(['catch', 'incomplete', 'interception', 'touchdown', 'sack', 'run', 'fumble']).toContain(s.outcome);
    expect(t.line).toMatch(/^8 snaps: -?\d+\.\d yards a snap/);
    // Seeded: the same play tests the same way.
    expect(tryProgram(programOf(d)).line).toBe(t.line);
  });

  it('a run: any back carries it on the drawn path through the drawn hole, the direction as drawn', () => {
    const d = newDesign('user.3', 'run');
    d.men[1]!.role = 'RB';
    d.men[1]!.at = { x: -2, y: -4 };
    d.run.carrier = 1;
    d.run.dir = -1;
    d.run.path = [{ x: -3, y: -3 }, { x: -6, y: 0 }, { x: -8, y: 6 }];
    expect(legalityOf(d)).toEqual([]);
    const p = programOf(d);
    // The carrier goes first among the backs (the engine hands it to the first back).
    expect(p.formation.spots![1]).toEqual({ x: -2, y: 4 });
    expect(p.formation.receivers.indexOf('RB')).toBe(1);
    // Left is the weak side of a formation whose tight end is on the right; the hole is where the path crosses the line.
    expect(strongOf(d)).toBe(1);
    expect(p.run).toMatchObject({ side: 'weak', design: { hole: { x: 6, y: 0 } } });
    const { r } = snap(d);
    expect(['run', 'fumbleLost']).toContain(r.state.result?.kind);
    // The drawn carrier (now the first back, o2) takes the handoff.
    const ev = r.log.ticks.flatMap((t) => t.events);
    expect(ev.find((e) => e.type === 'handoff')).toMatchObject({ toId: 'o2' });
  });

  it('a direct snap from a wildcat look (QB split out) is legal for a direct-snap run only', () => {
    const d = newDesign('user.4', 'run');
    d.qb = { x: 12, y: -1 };
    d.run.scheme = 'directPower';
    expect(legalityOf(d)).toEqual([]);
    expect(snap(d).r.state.result?.kind).toBe('run');
    expect(legalityOf({ ...d, kind: 'pass' }).join(' ')).toMatch(/snapped to the QB/);
  });

  it('designs the league never drew keep the old programs exact: a base program compiles with no designed fields', () => {
    const cfg = compileProgram({ id: 'base.x', name: 'x', kind: 'pass', formation: { receivers: ['WR', 'WR', 'TE', 'WR', 'RB'], qbDepthYds: 5 }, pass: { routes: { X: { waypoints: [{ dx: 0, dy: 5 }], end: 'stop' } }, qbSlideId: 'drop', fakeRunId: null, reads: ['X'], depth: 'short' } }, 1, 3) as unknown as { formation: Record<string, unknown>; plays: { entries: Record<string, unknown>[] } };
    expect(Object.keys(cfg.formation).sort()).toEqual(['qbDepthYds', 'receiverRoles']);
    expect(cfg.plays.entries[0]!['routesById']).toBeUndefined();
  });

  it('mutations of a designed play edit one man\'s route and keep it his; a cross goes back to slots', () => {
    const p = programOf(forestersDesign());
    const rand = seeded(4);
    for (let i = 0; i < 30; i++) {
      const q = mutateOnce(p, rand);
      expect(q.pass!.perPlayer).toHaveLength(5);
      expect(q.formation.spots).toEqual(p.formation.spots);
      expect(Object.keys(q.pass!.routes).length).toBeGreaterThan(0);
    }
    expect(cross(p, p, seeded(1)).pass!.perPlayer).toBeUndefined();
  });
});

describe('the play designer: illegal plays say why', () => {
  const reasons = (f: (d: PlayDesign) => void, kind: 'pass' | 'run' = 'pass'): string => { const d = newDesign('user.9', kind); f(d); return legalityOf(d).join(' | '); };

  it('offside, half on the line, too few on the line', () => {
    expect(reasons((d) => { d.men[3]!.at = { x: -8, y: 1 }; })).toMatch(/WR 3 lines up past the ball: offside/);
    expect(reasons((d) => { d.men[3]!.at = { x: -8, y: -0.5 }; })).toMatch(/half on the line/);
    expect(reasons((d) => { d.men[0]!.at = { x: -20, y: -1 }; })).toMatch(/Only 6 on the line: the rules need at least 7.*Put 1 more on the line/);
  });

  it('a man covered up on the line is not an eligible receiver', () => {
    const d = newDesign('user.9', 'pass');
    d.men[1]!.at = { x: 20, y: 0 }; // Z steps up on the line outside the tight end
    expect(coveredMen(d)).toEqual([2]);
    expect(legalityOf(d)).toEqual([]); // covered and blocking: fine
    d.men[2]!.route = { kind: 'library', id: 'curl' };
    expect(legalityOf(d).join(' ')).toMatch(/TE is covered up on the line by WR 2, so he isn't an eligible receiver/);
  });

  it('two men on one spot, a man on a lineman, off the field, the QB too close to the ball', () => {
    expect(reasons((d) => { d.men[3]!.at = { x: 2, y: -5 }; })).toMatch(/WR 3 and RB are standing on each other/);
    expect(reasons((d) => { d.men[2]!.at = { x: 1.6, y: 0 }; })).toMatch(/TE is standing on a lineman/);
    expect(reasons((d) => { d.men[0]!.at = { x: -26, y: 0 }; })).toMatch(/WR 1 is off the field/);
    expect(reasons((d) => { d.qb = { x: 0, y: -0.5 }; })).toMatch(/QB has to be at least 1 yard behind the ball/);
  });

  it('a run needs a back to carry it; routes and paths need points', () => {
    expect(reasons((d) => { d.run.carrier = 0; }, 'run')).toMatch(/ball carrier has to be a back \(RB\): make WR 1 a back/);
    expect(reasons((d) => { d.men[4]!.role = 'WR'; }, 'run')).toMatch(/A run needs a back/);
    expect(reasons((d) => { d.men[0]!.route = { kind: 'drawn', end: 'stop', points: [] }; })).toMatch(/route has no points/);
    expect(reasons((d) => { d.run.path = []; }, 'run')).toMatch(/run path has no points/);
  });

  it('nothing else is rejected: a strange play is still legal', () => {
    const d = newDesign('user.10', 'pass');
    // Everyone blocks but a back running a 2-yard hitch behind the line, the QB holds it: legal, so it ships.
    d.men[4]!.route = { kind: 'drawn', end: 'stop', points: [{ x: 2, y: -7 }] };
    d.pass.action = 'hold';
    d.pass.reads = [4];
    expect(legalityOf(d)).toEqual([]);
    expect(snap(d).r.state.result).not.toBeNull();
  });
});
