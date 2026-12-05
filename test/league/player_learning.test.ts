/**
 * Player learning (engine config/learning.ts, sim/learning.ts): each player's own record of his AI decisions (per
 * option, tries and summed EPA) leans what he picks. Wired first to the carrier's move on a closing tackler. The
 * record's arithmetic; a back whose trucks have paid tries them far more, one whose moves keep failing tries fewer; a
 * league game writes what each decision earned; the record replays exactly from the play log; a season keeps it.
 */
import { describe, expect, it } from 'vitest';
import { addTendency, createPlay, DECISIONS, DEFAULT_GAME_CONFIG, mergeTendencies, resolveConfig, shrunkEpaEdges, step, type Body, type DiskRole, type PlayState, type Ratings, type ResolvedConfig, type Stone, type Tendencies } from '../../engine/src';
import { generateFranchise } from '../../src/franchise';
import { measureMoves } from './ai_moves_measure';
import { COL, DEFAULT_LEAGUE_SIM_CONFIG, isKickRow, moveKeyOf, newWorld, packWarehouse, playGame, replayPlay, simYear, stateCheck, unpackWarehouse } from '../../src/league';

interface Who { body?: Body; ratings?: Partial<Ratings> }
const CFG: ResolvedConfig = resolveConfig(DEFAULT_GAME_CONFIG);
const opt = (name: (typeof DECISIONS.move)[number]): number => DECISIONS.move.indexOf(name);

/** A record of the `move` decision from [option, tries, EPA a play]. */
function record(...xs: [(typeof DECISIONS.move)[number], number, number][]): Tendencies {
  let t: Tendencies = {};
  for (const [o, n, epa] of xs) t = addTendency(t, 'move', opt(o), n, Math.round(n * epa * 100));
  return t;
}

/** A handed-off run at full speed, one tackler 8 yards ahead and closing, everyone else far away (as ai_moves.test.ts). */
function oneOnOne(seed: number, carrier: Who, role: DiskRole, tackler: Who, rec?: Tendencies): PlayState {
  let s = step(createPlay(CFG, { seed, down: 1, distance: 10, yardsToGoal: 70 }), [{ type: 'setRun', runId: 'insideZone', dir: 1 }, { type: 'snap' }], CFG);
  for (let i = 0; i < 80 && !s.yac; i++) s = step(s, [], CFG);
  const c = s.disks.find((d) => d.id === s.yac?.carrierId)!;
  const at = { x: 26, y: c.pos.y };
  const disks = s.disks.map((d): Stone =>
    d.id === c.id
      ? { ...d, pos: at, vel: { x: 0, y: 7 }, ...carrier }
      : d.id === 'd8'
        ? { ...d, role, pos: { x: at.x, y: at.y + 8 }, vel: { x: 0, y: -5 }, block: null, stunUntilMs: null, ...tackler }
        : { ...d, pos: { x: d.side === 'defense' ? 2 : 50, y: at.y - 15 }, vel: { x: 0, y: 0 }, path: null, block: null },
  );
  return { ...s, disks, line: null, moves: undefined, aiMove: undefined, ...(rec ? { tendencies: { [c.id]: rec } } : {}) };
}

/** Over `n` seeds: the share of carries he made a move, and the share that were trucks. */
function tries(carrier: Who, role: DiskRole, tackler: Who, rec?: Tendencies, n = 200): { moved: number; trucks: number; decided: number } {
  let moved = 0, trucks = 0, decided = 0;
  for (let seed = 1; seed <= n; seed++) {
    let s = oneOnOne(seed, carrier, role, tackler, rec);
    for (let k = 0; k < 120 && s.phase !== 'resolved'; k++) {
      s = step(s, [], CFG);
      const e = s.events.find((x) => x.type === 'move');
      if (e?.type === 'move') { moved++; if (e.move === 'truck') trucks++; break; }
    }
    if (s.decisions?.length) decided++;
  }
  return { moved: moved / n, trucks: trucks / n, decided: decided / n };
}

const MID: Who = { body: { heightIn: 71, weightLb: 215 }, ratings: { strength: 55, agility: 50, elusiveness: 50 } };
const SMALL: Who = { body: { heightIn: 69, weightLb: 190 }, ratings: { strength: 45, agility: 70, elusiveness: 70 } };
const BACKER: Who = { body: { heightIn: 74, weightLb: 245 }, ratings: { strength: 60 } };
const CORNER: Who = { body: { heightIn: 71, weightLb: 195 }, ratings: { strength: 45 } };
/** J's report: a 329 lb defensive tackle at running back (his at-RB ratings: no agility or elusiveness, strong). */
const DT_AT_RB: Who = { body: { heightIn: 75, weightLb: 329 }, ratings: { speed: 13, acceleration: 1, agility: 0, elusiveness: 0, strength: 84, awareness: 43 } };

describe('the record', () => {
  it('adds and merges option by option, trailing zeros dropped', () => {
    const a = addTendency({}, 'move', opt('truck'), 2, 150);
    expect(a.move).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 2, 150]);
    expect(mergeTendencies(a, addTendency({}, 'move', 0, 3, -30)).move).toEqual([3, -30, 0, 0, 0, 0, 0, 0, 2, 150]);
  });

  it('shrinks each option toward his own average: a few plays move him a little, a career a lot', () => {
    const prior = CFG.moves.ai.learn;
    expect(shrunkEpaEdges(undefined, 'move', prior)).toEqual([0, 0, 0, 0, 0, 0]);
    const few = shrunkEpaEdges(record(['none', 4, 0], ['truck', 2, 1]), 'move', prior);
    const many = shrunkEpaEdges(record(['none', 200, 0], ['truck', 100, 1]), 'move', prior);
    expect(few[opt('truck')]).toBeGreaterThan(0);
    expect(many[opt('truck')]).toBeGreaterThan(3 * few[opt('truck')]!);
    expect(many[opt('none')]).toBeLessThan(0);
    expect(shrunkEpaEdges(record(['truck', 100, 1]), 'move', { ...prior, enabled: false })).toEqual([0, 0, 0, 0, 0, 0]);
  });
});

describe('carriers lean into what has worked for them', () => {
  it('a 329 lb tackle at back trucks most corners and backers he meets, with no record at all', { timeout: 60_000 }, () => {
    const cb = tries(DT_AT_RB, 'CB', CORNER), lb = tries(DT_AT_RB, 'LB', BACKER);
    if (process.env.REPORT) console.log(`329 lb DT at back: trucks v corner ${cb.trucks}, v backer ${lb.trucks}`);
    expect(cb.trucks).toBeGreaterThan(0.5);
    expect(lb.trucks).toBeGreaterThan(0.5);
  });

  it('a back whose trucks have paid off tries far more trucks than the same back with no record', { timeout: 60_000 }, () => {
    const none = tries(MID, 'LB', BACKER);
    const paid = tries(MID, 'LB', BACKER, record(['none', 300, -0.1], ['truck', 80, 0.6]));
    if (process.env.REPORT) console.log(`215 lb back v backer: trucks ${none.trucks} with no record, ${paid.trucks} with a paying truck record`);
    expect(paid.trucks).toBeGreaterThan(3 * none.trucks);
    expect(paid.trucks).toBeGreaterThan(none.trucks + 0.1);
  });

  it('a back whose moves keep failing tries fewer', { timeout: 60_000 }, () => {
    const none = tries(SMALL, 'CB', CORNER);
    const failing = tries(SMALL, 'CB', CORNER, record(['none', 300, 0.15], ['juke', 60, -0.6], ['spin', 30, -0.6]));
    if (process.env.REPORT) console.log(`190 lb back v corner: moves ${none.moved} with no record, ${failing.moved} with failing jukes and spins`);
    expect(failing.moved).toBeLessThan(0.6 * none.moved);
    // Every carry still decides on the man (a decision is written down whether or not he moves).
    expect(failing.decided).toBe(1);
  });

  it('a small back facing a backer rarely trucks', { timeout: 60_000 }, () => {
    const r = tries(SMALL, 'LB', BACKER);
    if (process.env.REPORT) console.log(`190 lb back v backer: trucks ${r.trucks}, moves ${r.moved}`);
    expect(r.trucks).toBeLessThan(0.05);
  });
});

describe('league games keep the record', () => {
  it('a game writes what each decision earned; aimed moves on the tape are among the decisions', { timeout: 60_000 }, () => {
    const f = generateFranchise(2027), [home, away] = f.league.teams;
    const r = playGame(f, home!.id, away!.id, 4242, { config: DEFAULT_LEAGUE_SIM_CONFIG.game });
    const learned = r.learned ?? {};
    const byOption = DECISIONS.move.map((_, i) => Object.values(learned).reduce((a, t) => a + (t.move?.[2 * i] ?? 0), 0));
    expect(byOption[0]).toBeGreaterThan(0);
    for (const k of ['juke', 'spin', 'stiffArm', 'truck', 'hurdle'] as const) {
      const tape = Object.entries(r.tape.moves ?? {}).filter(([key]) => moveKeyOf(key).move === k).reduce((a, [, v]) => a + v[0], 0);
      expect(byOption[opt(k)]).toBeGreaterThanOrEqual(tape);
    }
  });

  it('a game played with records replays exactly from its play log (the record rides on dim_player)', { timeout: 60_000 }, () => {
    const f = generateFranchise(2027), [home, away] = f.league.teams;
    const first = playGame(f, home!.id, away!.id, 99, { config: DEFAULT_LEAGUE_SIM_CONFIG.game });
    // Exaggerate: every move that game counts as a big gain, every no-move a loss.
    const recs: Record<string, Tendencies> = {};
    for (const [id, t] of Object.entries(first.learned ?? {})) {
      let x: Tendencies = {};
      DECISIONS.move.forEach((_, i) => { const n = t.move?.[2 * i] ?? 0; if (n) x = addTendency(x, 'move', i, n * 10, (i ? 80 : -40) * n * 10); });
      recs[id] = x;
    }
    const g = playGame(f, home!.id, away!.id, 4242, { config: DEFAULT_LEAGUE_SIM_CONFIG.game, log: true, tendencies: recs });
    const plain = playGame(f, home!.id, away!.id, 4242, { config: DEFAULT_LEAGUE_SIM_CONFIG.game });
    const tries = (x: typeof g): number => Object.values(x.tape.moves ?? {}).reduce((a, v) => a + v[0], 0);
    expect(tries(g)).toBeGreaterThan(tries(plain));
    const wh = unpackWarehouse(packWarehouse(g.log!));
    expect(wh.players.some((p) => p.tendencies)).toBe(true);
    for (let i = 0; i < wh.plays.length; i++) {
      if (isKickRow(wh.plays[i]!)) continue;
      expect(stateCheck(replayPlay(wh, i).state), `play ${i}`).toBe(wh.plays[i]![COL.check]);
    }
  });

  it('a season adds each player\'s games to his record, and it stays small', { timeout: 300_000 }, () => {
    const w = simYear(newWorld(generateFranchise(2027)));
    const recs = Object.entries(w.tendencies ?? {});
    expect(recs.length).toBeGreaterThan(100);
    for (const [id] of recs) expect(w.franchise.players[id]).toBeDefined();
    const bytes = JSON.stringify(w.tendencies).length / recs.length;
    if (process.env.REPORT) console.log(`tendencies: ${recs.length} players, ${bytes.toFixed(1)} B each (JSON)`);
    expect(bytes).toBeLessThan(80);
  });

  it.runIf(!!process.env.LONG)('after a season: 40 games of the next with each player\'s record vs the model alone', { timeout: 900_000 }, () => {
    const w = simYear(newWorld(generateFranchise(2027)));
    const off = measureMoves(40, true, 2027, { franchise: w.franchise, learn: false }), on = measureMoves(40, true, 2027, { franchise: w.franchise, tendencies: w.tendencies ?? {}, learn: true });
    console.log(`records off -> on: moves/team/game ${off.movesPerTeamGame.toFixed(2)} -> ${on.movesPerTeamGame.toFixed(2)}, ppg ${off.ppg.toFixed(2)} -> ${on.ppg.toFixed(2)}, ypc ${off.ypc.toFixed(2)} -> ${on.ypc.toFixed(2)}`);
    console.log('off', JSON.stringify(off.byKind), 'on', JSON.stringify(on.byKind));
    expect(Math.abs(on.ppg / off.ppg - 1)).toBeLessThan(0.1);
  });
});
