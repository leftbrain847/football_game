import { describe, expect, it } from 'vitest';
import {
  COVERAGE_TYPES,
  applyPlay,
  callDefense,
  callOffense,
  defenseLayer,
  deepMerge,
  DEFAULT_GAME_CONFIG,
  expandPlay,
  goalLineY,
  newDrive,
  playSetupOf,
  renderView,
  resolveConfig,
  runPlay,
  slotsOf,
  startSeries,
  step,
  strongSideOf,
  type PlayResult,
  type PlayState,
  type SeriesState,
} from '../src';
import { SETUP, disk, feed, fullConfig, idle, play } from './helpers';

const cfg = fullConfig();
const PASSES = ['slants', 'fourVerticals', 'mesh', 'smash', 'paBoot', 'stick', 'curlFlat', 'drive'];
const RUNS = ['insideZone', 'outsideZone', 'power', 'sweep', 'toss', 'counter', 'draw'];

describe('the playbook', () => {
  it('holds eight passes and seven runs, each callable', () => {
    expect(cfg.plays.entries.filter((p) => p.type === 'pass').map((p) => p.id)).toEqual(PASSES);
    expect(cfg.plays.entries.filter((p) => p.type === 'run').map((p) => p.id)).toEqual(RUNS);
    for (const id of [...PASSES, ...RUNS]) expect(expandPlay(play(cfg), id, cfg)).not.toBeNull();
    expect(expandPlay(play(cfg), 'nope', cfg)).toBeNull();
  });

  it('names receivers by where they line up', () => {
    const s = play(cfg);
    const slots = slotsOf(s);
    expect(Object.values(slots).sort()).toEqual(['H', 'RB', 'X', 'Y', 'Z']);
    expect(disk(s, Object.keys(slots).find((id) => slots[id] === 'X')!).pos.x).toBeLessThan(s.spotX);
    expect(strongSideOf(s)).toBe(disk(s, 'o3').pos.x < s.spotX ? -1 : 1);
  });

  it('a called pass sets every route; a called run sets the run to its side', () => {
    let s = feed(play(cfg), [{ type: 'callPlay', playId: 'slants' }], cfg);
    expect(s.playId).toBe('slants');
    expect(s.call.type).toBe('pass');
    const slots = slotsOf(s);
    for (const [id, slot] of Object.entries(slots)) expect(disk(s, id).routeId).toBe({ X: 'slant', Z: 'slant', H: 'slant', Y: 'curl', RB: 'flat' }[slot]);
    s = feed(s, [{ type: 'callPlay', playId: 'counter' }], cfg);
    expect(s.call).toEqual({ type: 'run', runId: 'counter', dir: -strongSideOf(s) });
  });

  it('play action: the back fakes, the QB boots away, the linebackers bite', () => {
    const s = feed(play(cfg), [{ type: 'callPlay', playId: 'paBoot' }, { type: 'snap' }], cfg);
    const strong = strongSideOf(s);
    expect(s.call).toMatchObject({ type: 'pass', fake: { runId: 'outsideZone', dir: strong } });
    expect(s.qb.slideId).toBe(strong === 1 ? 'bootLeft' : 'bootRight');
    expect(disk(s, 'o5').path?.defId).toBe('outsideZone');
    const lbs = s.disks.filter((d) => d.role === 'LB');
    const later = idle(s, 8, cfg);
    for (const lb of lbs) expect(disk(later, lb.id).pos.y).toBeLessThan(lb.pos.y);
  });

  it('every play runs end to end, and replays deep-equal', () => {
    for (const playId of [...PASSES, ...RUNS]) {
      const inputs = [{ tick: 0, input: { type: 'callPlay' as const, playId } }, { tick: 1, input: { type: 'snap' as const } }];
      const a = runPlay({ config: cfg, setup: SETUP, inputs });
      expect(a.state.phase).toBe('resolved');
      expect(runPlay({ config: cfg, setup: SETUP, inputs }).log).toEqual(a.log);
    }
  });
});

/** A finished play with the ball dead at `y` yards past the LOS (across at `x`). */
function finished(base: PlayState, result: Partial<PlayResult>, dy: number, x = base.spotX): PlayState {
  return {
    ...base,
    phase: 'resolved',
    ball: { status: 'dead', pos: { x, y: base.losY + dy } },
    result: { kind: 'receiverWins', outcome: 'catch', reason: 'tackle', points: 0, timeMs: 0, yards: dy, yacYards: 0, targetId: null, winnerId: null, tacklerId: null, odds: null, missYds: null, ...result },
  };
}
const at = (series: SeriesState) => play(cfg, playSetupOf(series, 1));

describe('the series', () => {
  it('starts first and ten; spots the ball where the play ended, between the hashes', () => {
    const g = startSeries(cfg);
    expect(g.drive).toMatchObject({ offense: 0, down: 1, distance: 10, yardsToGoal: 75 });
    const next = applyPlay(g, finished(at(g), {}, 4, 1), cfg);
    expect(next.drive).toMatchObject({ down: 2, distance: 6, yardsToGoal: 71 });
    expect(next.drive.spotX).toBeCloseTo(cfg.sport.field.widthYds / 2 - cfg.sport.field.hashFromCenterYds);
    expect(next.last?.outcome).toBe('continue');
  });

  it('a first down resets the chains; inside the 10 it is goal to go', () => {
    const g = startSeries(cfg);
    expect(applyPlay(g, finished(at(g), {}, 12), cfg).drive).toMatchObject({ down: 1, distance: 10, yardsToGoal: 63 });
    const close = { ...g, drive: { ...g.drive, yardsToGoal: 15 } };
    expect(applyPlay(close, finished(at(close), {}, 10), cfg).drive).toMatchObject({ down: 1, distance: 5, yardsToGoal: 5 });
  });

  it('an incomplete pass goes back to the old spot and costs a down', () => {
    const g = startSeries(cfg);
    const next = applyPlay(g, finished(at(g), { kind: 'noContest', outcome: 'incomplete', reason: 'arrival', yards: 0 }, 20, 40), cfg);
    expect(next.drive).toMatchObject({ down: 2, distance: 10, yardsToGoal: 75, spotX: g.drive.spotX });
  });

  it('fourth down short: turnover on downs, the field flips', () => {
    const g: SeriesState = { ...startSeries(cfg), drive: { ...newDrive(0, 60, cfg), down: 4, distance: 3 } };
    const next = applyPlay(g, finished(at(g), { kind: 'run', outcome: 'run' }, 1), cfg);
    expect(next.last?.outcome).toBe('turnoverOnDowns');
    expect(next.drive).toMatchObject({ offense: 1, down: 1, yardsToGoal: 41 });
  });

  it('a touchdown scores and the other team gets it; an interception flips the field at the spot', () => {
    const g = startSeries(cfg);
    const td = applyPlay(g, finished(at(g), { outcome: 'touchdown', yards: 75 }, 75), cfg);
    expect(td.score).toEqual([6, 0]);
    expect(td.drive).toMatchObject({ offense: 1, yardsToGoal: cfg.sport.series.kickoffYardsToGoal });
    const pick = applyPlay(g, finished(at(g), { kind: 'defenderWins', outcome: 'interception', reason: 'arrival', yards: 0 }, 30), cfg);
    expect(pick.last?.outcome).toBe('interception');
    expect(pick.drive).toMatchObject({ offense: 1, yardsToGoal: 55 });
    const deep = applyPlay(g, finished(at(g), { kind: 'defenderWins', outcome: 'interception', reason: 'arrival', yards: 0 }, 80), cfg);
    expect(deep.drive.yardsToGoal).toBe(cfg.sport.series.touchbackYardsToGoal);
  });

  it('downed in his own end zone: a safety', () => {
    const g: SeriesState = { ...startSeries(cfg), drive: newDrive(0, 98, cfg) };
    const next = applyPlay(g, finished(at(g), { kind: 'sack', outcome: 'sack', reason: 'sack', yards: -4 }, -4), cfg);
    expect(next.last?.outcome).toBe('safety');
    expect(next.score).toEqual([0, cfg.sport.series.safetyPoints]);
  });

  it('a whole game of AI-called plays runs deterministically', () => {
    const game = () => {
      const base = deepMerge(DEFAULT_GAME_CONFIG, {});
      let s = startSeries(resolveConfig(base));
      for (let n = 1; n <= 40; n++) {
        const setup = playSetupOf(s, n);
        const c = resolveConfig(base, defenseLayer(callDefense(setup, base, n)));
        const playId = callOffense(setup, base, n);
        s = applyPlay(s, runPlay({ config: c, setup, inputs: [{ tick: 0, input: { type: 'callPlay', playId } }, { tick: 1, input: { type: 'snap' } }], log: false }).state, c);
      }
      return s;
    };
    const a = game();
    expect(a.plays).toBe(40);
    expect(game()).toEqual(a);
  });
});

describe('the defensive coordinator', () => {
  const sit = (distance: number) => ({ down: 3, distance, yardsToGoal: 50 });
  it('matches personnel: base against two receivers, nickel against three, dime against four', () => {
    const two = deepMerge(DEFAULT_GAME_CONFIG, { formation: { receiverRoles: ['WR', 'WR', 'TE', 'TE', 'RB'] } });
    const four = deepMerge(DEFAULT_GAME_CONFIG, { formation: { receiverRoles: ['WR', 'WR', 'WR', 'WR', 'RB'] } });
    expect(callDefense(sit(6), two, 1).packageId).toBe('base43');
    expect(callDefense(sit(6), DEFAULT_GAME_CONFIG, 1).packageId).toBe('nickel');
    expect(callDefense(sit(6), four, 1).packageId).toBe('dime');
    expect(callDefense(sit(1), four, 1).packageId).toBe('base43');
  });

  it('is seeded, varies its coverage, and blitzes more in short yardage', () => {
    expect(callDefense(sit(5), DEFAULT_GAME_CONFIG, 3)).toEqual(callDefense(sit(5), DEFAULT_GAME_CONFIG, 3));
    const calls = (d: number) => Array.from({ length: 300 }, (_, i) => callDefense(sit(d), DEFAULT_GAME_CONFIG, i + 1));
    expect(new Set(calls(5).map((c) => c.coverage)).size).toBe(COVERAGE_TYPES.filter((t) => DEFAULT_GAME_CONFIG.defenseCaller.coverage.medium[t] > 0).length);
    const blitzes = (d: number) => calls(d).filter((c) => c.blitzers > 0).length;
    expect(blitzes(1)).toBeGreaterThan(blitzes(15));
    const s = play(resolveConfig(DEFAULT_GAME_CONFIG, defenseLayer({ packageId: 'dime', coverage: 'man', blitzers: 1 })));
    expect(s.disks.filter((d) => d.role === 'CB')).toHaveLength(4);
  });

  it('the offensive coordinator runs more on short yardage', () => {
    const runs = (d: number) => Array.from({ length: 300 }, (_, i) => callOffense(sit(d), DEFAULT_GAME_CONFIG, i + 1)).filter((id) => RUNS.includes(id)).length;
    expect(runs(1)).toBeGreaterThan(runs(15));
  });
});

describe('what the renderer reads', () => {
  it('every player with pose, facing and action; the ball with height; the play type', () => {
    const s = play(cfg);
    const v = renderView(s, cfg);
    expect(v.players).toHaveLength(22);
    expect(v.players.every((p) => p.action === 'stance')).toBe(true);
    expect(v.players.find((p) => p.id === 'o0')?.facing).toBeCloseTo(Math.PI / 2);
    expect(v.players.find((p) => p.id === 'd0')?.facing).toBeCloseTo(-Math.PI / 2);
    expect(v.ball).toMatchObject({ status: 'held', carrierId: 'o0', height: cfg.view.ball.carryYds });
    expect(v.firstDownY).toBe(s.losY + 10);
    expect(v.playType).toBe('pass');
  });

  it('a pass: linemen engaged, the passer throws, the ball arcs above both ends', () => {
    const c = fullConfig({ qb: { policy: 'player' } });
    let s = idle(feed(play(c), [{ type: 'callPlay', playId: 'fourVerticals' }, { type: 'snap' }], c), 12, c);
    expect(renderView(s, c).players.filter((p) => p.role === 'OL').every((p) => p.action === 'engaged' || p.action === 'block')).toBe(true);
    s = step(s, [{ type: 'throw', receiverId: 'o1' }], c);
    const v = renderView(s, c);
    expect(v.events.map((e) => e.type)).toContain('throw');
    expect(v.players.find((p) => p.id === 'o0')?.action).toBe('throw');
    if (s.ball.status !== 'inFlight') throw new Error('not thrown');
    const mid = { ...s, timeMs: (s.ball.launchMs + s.ball.arriveMs) / 2 };
    expect(renderView(mid, c).ball.height).toBeGreaterThan(c.view.ball.releaseYds);
  });

  it('a run: the play type, the handoff and the carrier, then tackle and down', () => {
    const r = runPlay({ config: cfg, setup: SETUP, inputs: [{ tick: 0, input: { type: 'callPlay', playId: 'power' } }, { tick: 1, input: { type: 'snap' } }] });
    const types = r.log.ticks.flatMap((t) => t.events.map((e) => e.type));
    expect(types).toContain('snap');
    expect(types).toContain('handoff');
    const v = renderView(r.state, cfg);
    expect(v.playType).toBe('run');
    if (r.state.result?.reason === 'tackle') {
      expect(v.players.find((p) => p.id === r.state.result?.tacklerId)?.action).toBe('tackle');
      expect(v.players.find((p) => p.id === 'o5')?.action).toBe('down');
      expect(types).toContain('tackle');
    }
    expect(v.ball.status).toBe('dead');
    expect(goalLineY(cfg.sport)).toBeGreaterThan(v.losY);
  });

  it('a sack and a touchdown are events', () => {
    const sack = fullConfig({ qb: { policy: 'player' }, line: { shed: { basePerS: 50 } }, sim: { pocketTimerMs: 20000, maxPlayDurationMs: 20000 } });
    const r = runPlay({ config: sack, setup: SETUP, inputs: [{ tick: 0, input: { type: 'snap' } }] });
    expect(r.log.ticks.flatMap((t) => t.events.map((e) => e.type))).toContain('sack');
    const v = renderView(r.state, sack);
    expect(v.players.find((p) => p.id === 'o0')?.action).toBe('down');
    const td = runPlay({ config: cfg, setup: { ...SETUP, yardsToGoal: 1 }, inputs: [{ tick: 0, input: { type: 'callPlay', playId: 'power' } }, { tick: 1, input: { type: 'snap' } }] });
    if (td.state.result?.outcome === 'touchdown') expect(td.log.ticks.flatMap((t) => t.events.map((e) => e.type))).toContain('touchdown');
  });
});
