/**
 * Player learning (engine config/learning.ts, sim/learning.ts): each player's own record of his AI decisions (per
 * option, tries and summed EPA) leans what he picks. Wired first to the carrier's move on a closing tackler. The
 * record's arithmetic; a back whose trucks have paid tries them far more, one whose moves keep failing tries fewer; a
 * league game writes what each decision earned; the record replays exactly from the play log; a season keeps it.
 */
import { describe, expect, it } from 'vitest';
import { addTendency, catchPointOdds, releaseOdds, rushMoveOdds, tackleStyleOdds, createPlay, creditOf, DECISIONS, deepMerge, DEFAULT_GAME_CONFIG, laneLean, mergeTendencies, pressureOdds, resolveConfig, scrambleChance, shrunkEpaEdges, step, throwStyleOdds, type Body, type DecisionId, type DeepPartial, type DiskRole, type GameConfig, type PlayState, type Ratings, type ResolvedConfig, type Stone, type Tendencies } from '../../engine/src';
import { lateralChance } from '../../engine/src/rules/aiLateral';
import { generateFranchise } from '../../src/franchise';
import { measureMoves } from './ai_moves_measure';
import { SMALL as SMALL_LEAGUE, smallFranchise } from './fixtures';
import { COL, DEFAULT_LEAGUE_SIM_CONFIG, isKickRow, moveKeyOf, newWorld, packWarehouse, playGame, replayPlay, simYear, stateCheck, unpackWarehouse } from '../../src/league';

interface Who { body?: Body; ratings?: Partial<Ratings> }
/** Carriers lean on their own records in the chooser by body and lean; the one by expected points (`moves.ai.ev`) does not read them yet. */
const BY_RECORD: DeepPartial<GameConfig> = { moves: { contact: { enabled: false }, ai: { ev: { enabled: false } } }, run: { bodies: { enabled: false } } };
const CFG: ResolvedConfig = resolveConfig(DEFAULT_GAME_CONFIG, BY_RECORD as never);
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
    // (8 s: a slow back the tackler overruns is run down from behind; keeping all his speed on a run, that takes ~6 s.)
    for (let k = 0; k < 160 && s.phase !== 'resolved'; k++) {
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

/**
 * What each league game of `qbShare` earned, by everything that goes into it (the record every player carries, the
 * engine overrides, the game's number g). Many measurements share games (the no-record baseline most of all); each
 * is played once. Read only: qbShare only adds up the tries.
 */
const learnedByGame = new Map<string, Record<string, Tendencies>>();

/** Over `games` league games, the share of a decision's calls that went to `option`, with every player carrying `rec`. */
function qbShare(decision: DecisionId, option: number, rec?: Tendencies, games = 6, engine?: DeepPartial<GameConfig>): { share: number; n: number } {
  let f: ReturnType<typeof generateFranchise> | undefined;
  let hit = 0, n = 0;
  for (let g = 0; g < games; g++) {
    const key = JSON.stringify([rec ?? null, engine ?? null, g]);
    let learned = learnedByGame.get(key);
    if (!learned) {
      f ??= generateFranchise(2027);
      const teams = f.league.teams;
      const recs = rec ? Object.fromEntries(Object.keys(f.players).map((id) => [id, rec])) : undefined;
      const r = playGame(f, teams[2 * g]!.id, teams[2 * g + 1]!.id, 500 + g, { config: DEFAULT_LEAGUE_SIM_CONFIG.game, ...(engine ? { engine } : {}), ...(recs ? { tendencies: recs } : {}) });
      learned = r.learned ?? {};
      learnedByGame.set(key, learned);
    }
    for (const t of Object.values(learned)) {
      const x = t[decision] ?? [];
      for (let i = 0; 2 * i < x.length; i++) { n += x[2 * i]!; if (i === option) hit += x[2 * i]!; }
    }
  }
  return { share: hit / Math.max(1, n), n };
}
const qbRecord = (decision: DecisionId, ...xs: [number, number, number][]): Tendencies => {
  let t: Tendencies = {};
  for (const [o, n, epa] of xs) t = addTendency(t, decision, o, n, Math.round(n * epa * 100));
  return t;
};

describe('quarterbacks lean into what has worked for them', () => {
  it('the record moves the scramble roll and the pressure call, and nothing without one', () => {
    const qb = { id: 'o0', ratings: {} } as unknown as Stone;
    const none = scrambleChance(qb, CFG);
    expect(scrambleChance(qb, CFG, qbRecord('scramble', [0, 60, -0.2], [1, 60, 0.4]))).toBeGreaterThan(none + 0.2);
    expect(scrambleChance(qb, CFG, qbRecord('scramble', [0, 60, 0.2], [1, 60, -0.6]))).toBeLessThan(none - 0.2);
    const model = pressureOdds(0, CFG);
    expect(model[0]).toBeGreaterThan(0.8);
    expect(model[2]).toBeGreaterThan(0.02);
    const costly = pressureOdds(0, CFG, qbRecord('throwaway', [0, 60, -0.3], [2, 30, -1.5]));
    expect(costly[2]).toBeLessThan(model[2]! / 3);
    const paying = pressureOdds(0, CFG, qbRecord('throwaway', [0, 60, -0.6], [2, 30, 0.4]));
    expect(paying[2]).toBeGreaterThan(model[2]! * 3);
  });

  it('a QB whose scrambles pay scrambles more; one whose scrambles cost stays more', { timeout: 300_000 }, () => {
    const none = qbShare('scramble', 1, undefined, 12), paid = qbShare('scramble', 1, qbRecord('scramble', [0, 80, -0.3], [1, 60, 0.5]), 12);
    const cost = qbShare('scramble', 1, qbRecord('scramble', [0, 80, 0.2], [1, 60, -0.6]), 12);
    if (process.env.REPORT) console.log(`scrambles: ${none.share.toFixed(2)} of ${none.n} chances with no record, ${paid.share.toFixed(2)} of ${paid.n} when they've paid, ${cost.share.toFixed(2)} of ${cost.n} when they've cost`);
    expect(none.n).toBeGreaterThan(20);
    expect(paid.share).toBeGreaterThanOrEqual(none.share);
    // The paid QB's share sits clearly above the no-record share (AW-7, J's OK 2026-12-19; was > 0.95, set on one
    // 12-game set). The 12 games here (seeds 500–511) measured with 9 more 12-game sets (seeds +1000, +2000, … +9000),
    // spot rule off | on: paid mean 0.975 | 0.965, min 0.947 | 0.914, max 1 | 1 (sd 0.020 | 0.027); no record mean
    // 0.687 | 0.691, min 0.595 | 0.657, max 0.756 | 0.750. The bound, 0.85, is between the two: 0.064 under the lowest
    // paid set (more than twice its sd), 0.094 over the highest no-record set, so a record that stopped paying fails.
    expect(paid.share).toBeGreaterThan(0.85);
    expect(cost.share).toBeLessThan(none.share - 0.2);
  });

  it('a QB whose forced throws cost throws it away more', { timeout: 120_000 }, () => {
    const burnedRec = qbRecord('throwaway', [0, 80, -0.4], [1, 20, -0.5], [2, 40, -1.6]);
    const none = qbShare('throwaway', 0), burned = qbShare('throwaway', 0, burnedRec), forced = qbShare('throwaway', 2, burnedRec);
    if (process.env.REPORT) console.log(`throwaways: ${none.share.toFixed(2)} of ${none.n} with no record, ${burned.share.toFixed(2)} of ${burned.n} after forced throws cost (forced ${forced.share.toFixed(2)})`);
    expect(none.n).toBeGreaterThan(10);
    expect(burned.share).toBeGreaterThan(none.share);
    expect(forced.share).toBeLessThan(0.03);
  });
});

describe('the next decisions lean the same way (touch or bullet, the back\'s lane, laterals, ball or man)', () => {
  it('each reads the record, and nothing moves without one', () => {
    // Touch or bullet: the model's touch with no record, a little bullet to learn from.
    const none = throwStyleOdds(false, CFG);
    expect(none[0]).toBeGreaterThan(0.9);
    expect(none[1]).toBeGreaterThan(0.02);
    expect(throwStyleOdds(false, CFG, qbRecord('styleShort', [0, 80, 0], [1, 40, 0.5]))[1]).toBeGreaterThan(3 * none[1]!);
    expect(throwStyleOdds(true, CFG, qbRecord('styleDeep', [0, 80, 0.2], [1, 40, -0.8]))[1]).toBeLessThan(none[1]! / 3);
    // Deep and short are separate records.
    expect(throwStyleOdds(true, CFG, qbRecord('styleShort', [0, 80, 0], [1, 40, 0.5]))).toEqual(none);
    // Ball or man: the same shape, the man playing the little part.
    const ball = catchPointOdds(CFG);
    expect(ball[0]).toBeGreaterThan(0.9);
    expect(catchPointOdds(CFG, qbRecord('catchPoint', [0, 80, -0.1], [1, 40, 0.4]))[1]).toBeGreaterThan(3 * ball[1]!);
    // A defender's decisions earn the snap's EPA from his side.
    expect(creditOf('catchPoint', 0.5)).toBe(-0.5);
    expect(creditOf('styleShort', 0.5)).toBe(0.5);
    // Laterals: the chance alone with no record, and none at all while AI laterals are off.
    expect(lateralChance(CFG)).toBe(0);
    const lat = resolveConfig(DEFAULT_GAME_CONFIG, { yac: { lateral: { aiChancePerTick: 0.01 } } } as never);
    expect(lateralChance(lat)).toBe(0.01);
    expect(lateralChance(lat, qbRecord('lateral', [0, 60, 0], [1, 30, 0.5]))).toBeGreaterThan(0.03);
    expect(lateralChance(lat, qbRecord('lateral', [0, 60, 0], [1, 30, -0.5]))).toBeLessThan(0.004);
    // The back's lane: no lean with no record; a lean toward the cutback when it has paid.
    const s = { tendencies: {} } as unknown as PlayState;
    expect(laneLean(s, 'o5', CFG)).toBeNull();
    const lean = laneLean({ tendencies: { o5: qbRecord('runLane', [0, 80, 0], [1, 40, 0.4], [2, 40, -0.2]) } } as unknown as PlayState, 'o5', CFG)!;
    expect(lean[1]).toBeGreaterThan(0);
    expect(lean[2]).toBeLessThan(0);
    expect(laneLean({ tendencies: { o5: qbRecord('runLane', [1, 40, 0.4]) } } as unknown as PlayState, 'o5', resolveConfig(DEFAULT_GAME_CONFIG, { yac: { carrier: { control: 'player' } } } as never))).toBeNull();
  });

  it('a QB whose bullets pay throws more of them; one whose bullets cost throws fewer', { timeout: 180_000 }, () => {
    const none = qbShare('styleShort', 1, undefined, 4);
    const paid = qbShare('styleShort', 1, qbRecord('styleShort', [0, 120, 0], [1, 60, 0.5]), 4);
    const cost = qbShare('styleShort', 1, qbRecord('styleShort', [0, 120, 0.1], [1, 60, -0.8]), 4);
    if (process.env.REPORT) console.log(`short bullets: ${none.share.toFixed(3)} of ${none.n} throws with no record, ${paid.share.toFixed(3)} when they've paid, ${cost.share.toFixed(3)} when they've cost`);
    expect(none.n).toBeGreaterThan(100);
    expect(paid.share).toBeGreaterThan(none.share + 0.1);
    expect(cost.share).toBeLessThan(none.share / 2);
  });

  it('a back whose cutbacks pay cuts back more; one whose cutbacks cost cuts back less', { timeout: 180_000 }, () => {
    const none = qbShare('runLane', 1, undefined, 4);
    const paid = qbShare('runLane', 1, qbRecord('runLane', [0, 120, 0], [1, 60, 0.4], [2, 60, 0]), 4);
    const cost = qbShare('runLane', 1, qbRecord('runLane', [0, 120, 0.1], [1, 60, -0.5], [2, 60, 0.1]), 4);
    if (process.env.REPORT) console.log(`cutbacks: ${none.share.toFixed(3)} of ${none.n} runs with no record, ${paid.share.toFixed(3)} when they've paid, ${cost.share.toFixed(3)} when they've cost`);
    expect(none.n).toBeGreaterThan(50);
    expect(paid.share).toBeGreaterThan(none.share + 0.05);
    // Down by 0.05, or to none at all when there was less than that to lose (0.041 with no record since the run-precision retune).
    expect(cost.share).toBeLessThan(none.share);
    expect(cost.share).toBeLessThanOrEqual(Math.max(0, none.share - 0.05));
  });

  it('with AI laterals on, a carrier whose tosses pay tosses more; one whose tosses cost tosses less', { timeout: 180_000 }, () => {
    const on: DeepPartial<GameConfig> = { yac: { lateral: { aiChancePerTick: 0.01 } } };
    const none = qbShare('lateral', 1, undefined, 4, on);
    const paid = qbShare('lateral', 1, qbRecord('lateral', [0, 120, 0], [1, 40, 0.5]), 4, on);
    const cost = qbShare('lateral', 1, qbRecord('lateral', [0, 120, 0], [1, 40, -0.5]), 4, on);
    if (process.env.REPORT) console.log(`laterals: ${none.share.toFixed(3)} of ${none.n} carries with no record, ${paid.share.toFixed(3)} when they've paid, ${cost.share.toFixed(3)} when they've cost`);
    expect(none.n).toBeGreaterThan(50);
    expect(paid.share).toBeGreaterThan(1.5 * none.share);
    expect(cost.share).toBeLessThan(none.share / 2);
    // Off (the standard): no roll, no decision.
    expect(qbShare('lateral', 1, undefined, 1).n).toBe(0);
  });

  it('a defender whose man play pays plays the man more; one whose man play costs plays it less', { timeout: 300_000 }, () => {
    // Few balls are contested at the catch point (about a dozen calls a game), so more games.
    const none = qbShare('catchPoint', 1, undefined, 12);
    const paid = qbShare('catchPoint', 1, qbRecord('catchPoint', [0, 120, 0], [1, 60, 0.5]), 12);
    const cost = qbShare('catchPoint', 1, qbRecord('catchPoint', [0, 120, 0.1], [1, 60, -0.8]), 12);
    if (process.env.REPORT) console.log(`man at the catch point: ${none.share.toFixed(3)} of ${none.n} with no record, ${paid.share.toFixed(3)} when it's paid, ${cost.share.toFixed(3)} when it's cost`);
    expect(none.n).toBeGreaterThan(50);
    expect(paid.share).toBeGreaterThan(none.share + 0.1);
    expect(cost.share).toBeLessThan(none.share / 2);
  });
});

describe('the defense and the receivers lean the same way (rush moves, tackle styles, releases)', () => {
  it('each reads the record, and the model\'s option alone plays exactly as before there was a call', { timeout: 120_000 }, () => {
    const rush = rushMoveOdds(CFG), tackle = tackleStyleOdds(CFG), release = releaseOdds(CFG);
    for (const o of [rush, tackle, release]) { expect(o[0]).toBeGreaterThan(0.9); expect(o[1]).toBeGreaterThan(0.02); }
    expect(rushMoveOdds(CFG, qbRecord('rush', [0, 120, 0], [1, 40, 0.4]))[1]).toBeGreaterThan(3 * rush[1]!);
    expect(rushMoveOdds(CFG, qbRecord('rush', [0, 120, 0], [2, 40, -0.6]))[2]).toBeLessThan(rush[2]! / 3);
    expect(tackleStyleOdds(CFG, qbRecord('tackle', [0, 120, 0], [1, 40, 0.4]))[1]).toBeGreaterThan(3 * tackle[1]!);
    expect(releaseOdds(CFG, qbRecord('release', [0, 120, 0], [1, 40, -0.6]))[1]).toBeLessThan(release[1]! / 3);
    // The defense's decisions earn the snap's EPA from their side; a receiver's, the offense's.
    expect(creditOf('rush', 0.5)).toBe(-0.5);
    expect(creditOf('tackle', 0.5)).toBe(-0.5);
    expect(creditOf('release', 0.5)).toBe(0.5);
    // Every call the model's option: the same game as with the calls off (the calls spend none of the play's rolls).
    const f = generateFranchise(2027), [home, away] = f.league.teams;
    const only: DeepPartial<GameConfig> = { line: { rushMoves: { otherPrior: -50 } }, yac: { tackleStyle: { otherPrior: -50 } }, routes: { release: { otherPrior: -50 } } };
    const off: DeepPartial<GameConfig> = { line: { rushMoves: { enabled: false } }, yac: { tackleStyle: { enabled: false } }, routes: { release: { enabled: false } } };
    const a = playGame(f, home!.id, away!.id, 77, { config: DEFAULT_LEAGUE_SIM_CONFIG.game, engine: only });
    const b = playGame(f, home!.id, away!.id, 77, { config: DEFAULT_LEAGUE_SIM_CONFIG.game, engine: off });
    expect(a.score).toEqual(b.score);
    expect(a.box).toEqual(b.box);
    const calls = (d: DecisionId): number => Object.values(a.learned ?? {}).reduce((n, t) => n + (t[d]?.[0] ?? 0), 0);
    expect(calls('rush')).toBeGreaterThan(50);
    expect(calls('tackle')).toBeGreaterThan(50);
    expect(calls('release')).toBeGreaterThan(50);
  });

  it('a rusher whose speed rush pays speed-rushes more; one whose bull rush costs bull-rushes less', { timeout: 180_000 }, () => {
    const none = qbShare('rush', 1, undefined, 3), paid = qbShare('rush', 1, qbRecord('rush', [0, 120, 0], [1, 60, 0.6], [2, 40, 0]), 3);
    const bullNone = qbShare('rush', 2, undefined, 3), bullCost = qbShare('rush', 2, qbRecord('rush', [0, 120, 0.05], [1, 40, 0.05], [2, 40, -0.5]), 3);
    if (process.env.REPORT) console.log(`speed rushes: ${none.share.toFixed(3)} of ${none.n} with no record, ${paid.share.toFixed(3)} when they've paid; bull rushes ${bullNone.share.toFixed(3)} -> ${bullCost.share.toFixed(3)} when they've cost`);
    expect(none.n).toBeGreaterThan(200);
    // League games play Pocket and rush (`next.ol`) since 2026-12-25: its rush plan adds the matchup to the same lean, so
    // he starts from a higher share (measured 0.336 -> 0.685, where the plain engine's bar was 2.5 times a smaller one).
    expect(paid.share).toBeGreaterThan(1.75 * none.share);
    expect(paid.share).toBeGreaterThan(0.6);
    expect(bullCost.share).toBeLessThan(bullNone.share / 2);
  });

  it('a tackler whose big hits pay hits more; one whose dives cost dives less', { timeout: 180_000 }, () => {
    const none = qbShare('tackle', 1, undefined, 3), paid = qbShare('tackle', 1, qbRecord('tackle', [0, 120, 0], [1, 60, 0.6], [2, 40, 0]), 3);
    const diveNone = qbShare('tackle', 2, undefined, 3), diveCost = qbShare('tackle', 2, qbRecord('tackle', [0, 120, 0.05], [1, 40, 0.05], [2, 40, -0.5]), 3);
    if (process.env.REPORT) console.log(`big hits: ${none.share.toFixed(3)} of ${none.n} with no record, ${paid.share.toFixed(3)} when they've paid; dives ${diveNone.share.toFixed(3)} -> ${diveCost.share.toFixed(3)} when they've cost`);
    expect(none.n).toBeGreaterThan(200);
    expect(paid.share).toBeGreaterThan(2.5 * none.share);
    expect(diveCost.share).toBeLessThan(diveNone.share / 2);
  });

  it('a receiver whose stutter pays stutters more; one whose stutter costs stutters less', { timeout: 180_000 }, () => {
    const none = qbShare('release', 1, undefined, 3), paid = qbShare('release', 1, qbRecord('release', [0, 120, 0], [1, 40, 0.5]), 3);
    const cost = qbShare('release', 1, qbRecord('release', [0, 120, 0.1], [1, 40, -0.6]), 3);
    if (process.env.REPORT) console.log(`stutters: ${none.share.toFixed(3)} of ${none.n} releases with no record, ${paid.share.toFixed(3)} when they've paid, ${cost.share.toFixed(3)} when they've cost`);
    expect(none.n).toBeGreaterThan(200);
    expect(paid.share).toBeGreaterThan(none.share + 0.1);
    expect(cost.share).toBeLessThan(none.share / 2);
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
    const game = { ...DEFAULT_LEAGUE_SIM_CONFIG.game, engine: deepMerge(DEFAULT_LEAGUE_SIM_CONFIG.game.engine as GameConfig, BY_RECORD) };
    const first = playGame(f, home!.id, away!.id, 99, { config: game });
    // Exaggerate: every move that game counts as a big gain, every no-move a loss.
    const recs: Record<string, Tendencies> = {};
    for (const [id, t] of Object.entries(first.learned ?? {})) {
      let x: Tendencies = {};
      DECISIONS.move.forEach((_, i) => { const n = t.move?.[2 * i] ?? 0; if (n) x = addTendency(x, 'move', i, n * 10, (i ? 80 : -40) * n * 10); });
      recs[id] = x;
    }
    const g = playGame(f, home!.id, away!.id, 4242, { config: game, log: true, tendencies: recs });
    const plain = playGame(f, home!.id, away!.id, 4242, { config: game });
    const tries = (x: typeof g): number => Object.values(x.tape.moves ?? {}).reduce((a, v) => a + v[0], 0);
    expect(tries(g)).toBeGreaterThan(tries(plain));
    const wh = unpackWarehouse(packWarehouse(g.log!));
    expect(wh.players.some((p) => p.tendencies)).toBe(true);
    for (let i = 0; i < wh.plays.length; i++) {
      if (isKickRow(wh.plays[i]!)) continue;
      expect(stateCheck(replayPlay(wh, i).state), `play ${i}`).toBe(wh.plays[i]![COL.check]);
    }
  });

  // The small league (8 teams, 1-minute quarters) checks the record every run in seconds; a full 32-team season took
  // ~135 s on one core and ran past 300 s on CI runners, so the full-size measurement is under LONG.
  it('a season adds each player\'s games to his record, and it stays small', () => {
    const w = simYear(newWorld(smallFranchise(2027)), SMALL_LEAGUE);
    const recs = Object.entries(w.tendencies ?? {});
    expect(recs.length).toBeGreaterThan(100);
    for (const [id] of recs) expect(w.franchise.players[id]).toBeDefined();
    expect(JSON.stringify(w.tendencies).length / recs.length).toBeLessThan(100);
  });

  it.runIf(!!process.env.LONG)('a full 32-team season: each player\'s record stays small', { timeout: 900_000 }, () => {
    const w = simYear(newWorld(generateFranchise(2027)));
    const recs = Object.entries(w.tendencies ?? {});
    expect(recs.length).toBeGreaterThan(100);
    for (const [id] of recs) expect(w.franchise.players[id]).toBeDefined();
    const bytes = JSON.stringify(w.tendencies).length / recs.length;
    if (process.env.REPORT) console.log(`tendencies: ${recs.length} players, ${bytes.toFixed(1)} B each (JSON)`);
    // 100 B (was 80, 2026-12-05): rush moves, tackle styles and releases give the defenders and receivers records too
    // (876 players after a season, 81 B each on average); still ~70–90 KB a league save.
    expect(bytes).toBeLessThan(100);
  });

  it.runIf(!!process.env.LONG)('after a season: 40 games of the next with each player\'s record vs the model alone', { timeout: 900_000 }, () => {
    const w = simYear(newWorld(generateFranchise(2027)));
    const off = measureMoves(40, true, 2027, { franchise: w.franchise, learn: false }), on = measureMoves(40, true, 2027, { franchise: w.franchise, tendencies: w.tendencies ?? {}, learn: true });
    console.log(`records off -> on: moves/team/game ${off.movesPerTeamGame.toFixed(2)} -> ${on.movesPerTeamGame.toFixed(2)}, ppg ${off.ppg.toFixed(2)} -> ${on.ppg.toFixed(2)}, ypc ${off.ypc.toFixed(2)} -> ${on.ypc.toFixed(2)}`);
    for (const [k, r] of [['off', off], ['on', on]] as const) console.log(`records ${k}: completion ${(100 * r.cmp).toFixed(1)}%, ypa ${r.ypa.toFixed(2)}, int ${(100 * r.intRate).toFixed(2)}%, sacks ${(100 * r.sackRate).toFixed(2)}% of dropbacks`);
    console.log('off', JSON.stringify(off.byKind), 'on', JSON.stringify(on.byKind));
    expect(Math.abs(on.ppg / off.ppg - 1)).toBeLessThan(0.1);
  });
});
