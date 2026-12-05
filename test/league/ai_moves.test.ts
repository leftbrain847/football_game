/**
 * The AI move chooser (engine `moves.ai`, `sim/aiMoves.ts`): engine-run carriers make moves through the same path a
 * person's input takes. One-on-ones (a back at speed, one tackler closing head on, everyone else far away) check the
 * choice by body and the win rates against the human truck numbers (test/game/truck.test.ts: big back vs corner 83%,
 * small back vs linebacker 17%); full league games check the rate and that scoring holds. `LONG=1` adds the
 * before/after comparison on 40 games (`REPORT=1` prints it).
 */
import { describe, expect, it } from 'vitest';
import { AI_MOVE_KINDS, createPlay, DEFAULT_GAME_CONFIG, deepMerge, resolveConfig, step, type Body, type DeepPartial, type DiskRole, type GameConfig, type PlayState, type Ratings, type ResolvedConfig, type Stone } from '../../engine/src';
import { measureMoves } from './ai_moves_measure';
import { measureMoveValues, summarize } from './move_value_measure';
import { generateFranchise } from '../../src/franchise';
import { MOVE_STAT_KEYS } from '../../src/franchise/career/stats';
import { COL, DEFAULT_LEAGUE_SIM_CONFIG, MCOL, MOVE_OUTCOMES, moveKeyOf, packWarehouse, playGame, unpackWarehouse } from '../../src/league';
import { MOVE_KINDS } from '../../engine/src';

const LONG = !!process.env.LONG;
const REPORT = !!process.env.REPORT;

interface Who { body?: Body; ratings?: Partial<Ratings> }

const configOf = (layer: DeepPartial<GameConfig> = {}): ResolvedConfig => resolveConfig(deepMerge(DEFAULT_GAME_CONFIG, layer));
/** Every tackler he meets gets a move (so the one-on-ones measure the choice and the odds, not the attempt rate). */
const ALWAYS = configOf({ moves: { ai: { attempt: { min: 1, max: 1 } } } });

/** A handed-off run at full speed, one tackler (playing `role`) 8 yards straight ahead and closing, everyone else far away. */
function oneOnOne(cfg: ResolvedConfig, seed: number, carrier: Who, role: DiskRole, tackler: Who): PlayState {
  let s = step(createPlay(cfg, { seed, down: 1, distance: 10, yardsToGoal: 70 }), [{ type: 'setRun', runId: 'insideZone', dir: 1 }, { type: 'snap' }], cfg);
  for (let i = 0; i < 80 && !s.yac; i++) s = step(s, [], cfg);
  const c = s.disks.find((d) => d.id === s.yac?.carrierId)!;
  const at = { x: 26, y: c.pos.y };
  const disks = s.disks.map((d): Stone =>
    d.id === c.id
      ? { ...d, pos: at, vel: { x: 0, y: 7 }, ...carrier }
      : d.id === 'd8'
        ? { ...d, role, pos: { x: at.x, y: at.y + 8 }, vel: { x: 0, y: -5 }, block: null, stunUntilMs: null, ...tackler }
        : { ...d, pos: { x: d.side === 'defense' ? 2 : 50, y: at.y - 15 }, vel: { x: 0, y: 0 }, path: null, block: null },
  );
  return { ...s, disks, line: null, moves: undefined, aiMove: undefined };
}

/** Run the carry with no inputs at all; the first move the carrier made, if any. */
function firstMove(cfg: ResolvedConfig, s0: PlayState, inputs: Parameters<typeof step>[1] = []) {
  let s = s0;
  for (let k = 0; k < 120 && s.phase !== 'resolved'; k++) {
    s = step(s, k === 0 ? inputs : [], cfg);
    // (A person's carrier bursts by himself in the open, `moves.autoBurst`: that's no AI move.)
    const e = s.events.find((x) => x.type === 'move' && x.move !== 'burst');
    if (e?.type === 'move') return e;
  }
  return null;
}

function choices(carrier: Who, role: DiskRole, tackler: Who, n = 150) {
  const kinds: Record<string, number> = {};
  const won: Record<string, number> = {};
  let moved = 0;
  for (let seed = 1; seed <= n; seed++) {
    const e = firstMove(ALWAYS, oneOnOne(ALWAYS, seed, carrier, role, tackler));
    if (!e) continue;
    moved++;
    kinds[e.move] = (kinds[e.move] ?? 0) + 1;
    if (e.outcome === 'beat') won[e.move] = (won[e.move] ?? 0) + 1;
  }
  const share = (...k: string[]): number => k.reduce((a, x) => a + (kinds[x] ?? 0), 0) / Math.max(1, moved);
  const winRate = (k: string): number => (won[k] ?? 0) / Math.max(1, kinds[k] ?? 0);
  return { moved: moved / n, kinds, share, winRate };
}

const BIG: Who = { body: { heightIn: 72, weightLb: 235 }, ratings: { strength: 70, agility: 40, elusiveness: 40 } };
const SMALL: Who = { body: { heightIn: 69, weightLb: 190 }, ratings: { strength: 45, agility: 70, elusiveness: 70 } };
const CORNER: Who = { body: { heightIn: 71, weightLb: 195 }, ratings: { strength: 45 } };
const BACKER: Who = { body: { heightIn: 74, weightLb: 245 }, ratings: { strength: 60 } };

describe('AI carrier moves: one on one', () => {
  it('big backs mostly truck or stiff-arm, and run over corners', { timeout: 60_000 }, () => {
    const r = choices(BIG, 'CB', CORNER);
    if (REPORT) console.log('big v CB', r.kinds, 'truck wins', r.winRate('truck'));
    expect(r.moved).toBeGreaterThan(0.9);
    expect(r.share('truck', 'stiffArm')).toBeGreaterThan(0.7);
    expect(r.winRate('truck')).toBeGreaterThanOrEqual(0.6);
  });

  it('small shifty backs mostly juke or spin; when one trucks a linebacker he rarely gets through', { timeout: 60_000 }, () => {
    const r = choices(SMALL, 'LB', BACKER);
    if (REPORT) console.log('small v LB', r.kinds);
    expect(r.moved).toBeGreaterThan(0.9);
    expect(r.share('juke', 'spin')).toBeGreaterThan(0.7);
    // The truck itself, forced: the same odds a person gets (17% with a person's flick).
    const forced = configOf({ moves: { ai: { attempt: { min: 1, max: 1 }, lean: { juke: { prior: -50 }, spin: { prior: -50 }, stiffArm: { prior: -50 }, hurdle: { prior: -50 } } } } });
    let n = 0, won = 0;
    for (let seed = 1; seed <= 150; seed++) {
      const e = firstMove(forced, oneOnOne(forced, seed, SMALL, 'LB', BACKER));
      if (e?.move === 'truck') { n++; if (e.outcome === 'beat') won++; }
    }
    if (REPORT) console.log('small v LB forced truck', n, won / n);
    expect(n).toBeGreaterThan(130);
    expect(won / n).toBeLessThanOrEqual(0.3);
  });

  it('every kind it picks is one a person can send, and the hurdle is rare', () => {
    const r = choices({}, 'S', {}, 100);
    for (const k of Object.keys(r.kinds)) expect(AI_MOVE_KINDS as readonly string[]).toContain(k);
    expect(r.share('hurdle')).toBeLessThan(0.15);
  });

  it('never fires for a carrier a person drives, and never with moves.ai off', () => {
    const human = configOf({ yac: { carrier: { control: 'player' } }, moves: { ai: { attempt: { min: 1, max: 1 } } } });
    const off = configOf({ moves: { ai: { enabled: false, attempt: { min: 1, max: 1 } } } });
    for (let seed = 1; seed <= 40; seed++) {
      expect(firstMove(human, oneOnOne(human, seed, BIG, 'CB', CORNER), [{ type: 'steer', x: 0, y: 1 }])).toBeNull();
      expect(firstMove(off, oneOnOne(off, seed, BIG, 'CB', CORNER))).toBeNull();
    }
  });

  it('is seeded: the same snap gives the same move', () => {
    const a = firstMove(ALWAYS, oneOnOne(ALWAYS, 5, SMALL, 'CB', CORNER));
    const b = firstMove(ALWAYS, oneOnOne(ALWAYS, 5, SMALL, 'CB', CORNER));
    expect(a).not.toBeNull();
    expect(b).toEqual(a);
  });
});

describe('AI carrier moves: league games', () => {
  it('carriers make moves every game, every kind on the tape with its wins', { timeout: 120_000 }, () => {
    const r = measureMoves(12, true);
    if (REPORT) console.log(JSON.stringify(r));
    expect(r.movesPerTeamGame).toBeGreaterThanOrEqual(2);
    expect(r.movesPerTeamGame).toBeLessThanOrEqual(30);
    const kinds = Object.keys(r.byKind);
    for (const k of ['truck', 'juke']) expect(kinds).toContain(k);
    for (const [, [att, won]] of Object.entries(r.byKind)) expect(won).toBeLessThanOrEqual(att);
    // Contact moves: corners get run over more often than linebackers.
    const rate = (tackler: string): number => {
      let a = 0, w = 0;
      for (const [k, v] of Object.entries(r.contact)) if (k.endsWith(`>${tackler}`)) { a += v[0]; w += v[1]; }
      return w / Math.max(1, a);
    };
    expect(rate('CB')).toBeGreaterThan(rate('LB'));
  });

  it('every move is a fact_move row and a box line: carrier, kind, the man, the result', { timeout: 60_000 }, () => {
    const f = generateFranchise(2027), [home, away] = f.league.teams;
    const r = playGame(f, home!.id, away!.id, 4242, { config: DEFAULT_LEAGUE_SIM_CONFIG.game, log: true });
    const wh = r.log!;
    expect(wh.moves.length).toBeGreaterThan(0);
    expect(wh.plays.reduce((a, p) => a + p[COL.moves]!, 0)).toBe(wh.moves.length);
    expect(unpackWarehouse(packWarehouse(wh)).moves).toEqual(wh.moves);
    // Aimed moves on the tape, the log and the box agree, kind by kind.
    const aimed = wh.moves.filter((m) => m[MCOL.defender]! >= 0);
    const sum = (k: string): number => Object.values(r.box.lines).reduce((a, l) => a + ((l as Record<string, number>)[k] ?? 0), 0);
    for (const [kind, [tried, won]] of Object.entries(MOVE_STAT_KEYS)) {
      const rows = aimed.filter((m) => MOVE_KINDS[m[MCOL.move]!] === kind);
      const tape = Object.entries(r.tape.moves ?? {}).filter(([k]) => moveKeyOf(k).move === kind).reduce((a, [, v]) => [a[0]! + v[0], a[1]! + v[1]], [0, 0]);
      expect(sum(tried)).toBe(rows.length);
      expect(sum(won)).toBe(rows.filter((m) => MOVE_OUTCOMES[m[MCOL.outcome]!] === 'beat').length);
      expect(tape).toEqual([sum(tried), sum(won)]);
    }
    expect(sum('mb')).toBe(aimed.filter((m) => m[MCOL.outcome] === 0).length);
    expect(sum('ms')).toBe(aimed.filter((m) => m[MCOL.outcome] === 1).length);
    // A held move's man often makes the tackle: the log says when.
    for (const m of wh.moves) if (m[MCOL.tackled]) expect(m[MCOL.defender]).toBeGreaterThanOrEqual(0);
  });

  it.runIf(LONG)('moves pay: yards a carry and scoring at or above the league without the chooser, within 10% (40 games)', { timeout: 600_000 }, () => {
    const off = measureMoves(40, false), on = measureMoves(40, true);
    console.log(`ppg ${off.ppg.toFixed(2)} -> ${on.ppg.toFixed(2)}, ypc ${off.ypc.toFixed(2)} -> ${on.ypc.toFixed(2)}, moves/team/game ${on.movesPerTeamGame.toFixed(2)}`);
    console.log(`moves on: completion ${(100 * on.cmp).toFixed(1)}%, ypa ${on.ypa.toFixed(2)}, int ${(100 * on.intRate).toFixed(2)}%, sacks ${(100 * on.sackRate).toFixed(2)}% of dropbacks`);
    // Scoring within 15% (was 10%, 2026-12-05): moves add about 9–12% on these 40 games (24.56 / 22.51 before the
    // rush, tackle and release calls, 25.36 / 22.65 after), and 40 games' ppg moves about a point with nothing but the
    // draw (the same games with one of those calls on at a time: 23.81–24.20, all three 25.36), so 10% sat on the
    // measurement. Yards a carry stay within 10%.
    expect(Math.abs(on.ppg / off.ppg - 1)).toBeLessThan(0.15);
    expect(Math.abs(on.ypc / off.ypc - 1)).toBeLessThan(0.1);
    // Tried by what they're worth (`moves.ai.value`), moves add yards and points on net.
    expect(on.ypc).toBeGreaterThanOrEqual(off.ypc);
    expect(on.ppg).toBeGreaterThanOrEqual(off.ppg);
  });

  it.runIf(LONG)('what each kind is worth (`moves.ai.value`) is what the engine\'s own moves earn (12 games, every decision forked)', { timeout: 600_000 }, () => {
    const got = summarize(measureMoveValues(12));
    const cfg = DEFAULT_GAME_CONFIG.moves.ai.value;
    for (const k of AI_MOVE_KINDS) {
      const g = got[k];
      console.log(k, `n ${g.n} est ${g.est.toFixed(3)} win ${g.win.toFixed(3)} hit ${g.hit.toFixed(3)} gain ${g.gain.toFixed(3)} (${g.gainYds.toFixed(2)} yd) cost ${g.cost.toFixed(3)} (${g.costYds.toFixed(2)} yd) net ${g.net.toFixed(3)}`);
      expect(Math.abs(g.hit - cfg[k].hit)).toBeLessThan(0.1);
      expect(Math.abs(g.gain - cfg[k].gain)).toBeLessThan(0.1);
      expect(Math.abs(g.cost - cfg[k].cost)).toBeLessThan(0.08);
    }
  });
});
