/**
 * Engine-run defenders play the ball as a person can, in league games (docs/decisions/ai_defender_moves.md; engine
 * `next.du.ai`, on as shipped since 2026-12-29). On, a game still replays bit for bit, stepping it equals playing it, and every jump is on
 * the film: the snap's `jump` event and the man's own `ballPlay` record. `LONG=1` prints the measured numbers
 * (`GAMES`, `QUARTER` change the batch).
 */
import { describe, expect, it, vi } from 'vitest';
import { DECISIONS, DEFAULT_GAME_CONFIG, duAiValues, createPlay, deepMerge, expectedPoints, step, type DeepPartial, type GameConfig, type PlayState, type PlayerInput, type ResolvedConfig, type SimEvent } from '../../engine/src';
import { COL, PLAY_KINDS, DEFAULT_LEAGUE_SIM_CONFIG, finishGame, isKickRow, kickCheck, playGame, recomputeKick, replayPlay, snapOf, startGame, stateCheck, stepSnap, type GameResult, type GameSimConfig, type Warehouse, newWorld, simYear, type LeagueWorld } from '../../src/league';
import { fingerprint } from './stepper_fixtures';
import { SMALL, smallFranchise } from './fixtures';

vi.setConfig({ testTimeout: 3_600_000 });

const LONG = process.env.LONG === '1';
/** The league's own game (every Next gameplay feature on), `quarterSeconds` long, with the defenders' ball play on or off. */
const gameOf = (on: boolean, quarterSeconds: number, more: DeepPartial<GameConfig> = {}): GameSimConfig => ({
  ...DEFAULT_LEAGUE_SIM_CONFIG.game,
  engine: deepMerge(deepMerge(DEFAULT_LEAGUE_SIM_CONFIG.game.engine as GameConfig, { clock: { quarterSeconds }, next: { du: { ai: { enabled: on } } } } as DeepPartial<GameConfig>) as GameConfig, more),
});
const f = smallFranchise(11), t = f.league.teams.map((x) => x.id);

/** Every scrimmage row's events, replayed from the log (each row checked against what it was logged with). */
function film(wh: Warehouse, diag?: Diag): SimEvent[][] {
  const out: SimEvent[][] = [];
  for (let i = 0; i < wh.plays.length; i++) {
    if (isKickRow(wh.plays[i]!)) { const k = recomputeKick(wh, i); expect(kickCheck(k.kick, k.after), `row ${i}`).toBe(wh.plays[i]![COL.check]); continue; }
    const seen = new Set<string>();
    let thrown = false;
    const r = replayPlay(wh, i, diag ? { each: (s, config) => {
      if (s.ball.status !== 'inFlight' || s.ball.lateral) return;
      if (!thrown) { thrown = true; diag.throws++; }
      for (const [id, c] of Object.entries(s.duAi ?? {})) {
        if (c.atMs === undefined || seen.has(id)) continue;
        seen.add(id);
        const d = s.disks.find((x) => x.id === id)!;
        const k = c.how ?? 'play', o = (diag.calls[k] ??= { n: 0, dist: 0, lead: 0, values: [0, 0, 0] });
        o.n++; o.dist += Math.hypot(d.pos.x - s.ball.to.x, d.pos.y - s.ball.to.y); o.lead += s.ball.arriveMs - c.atMs;
        duAiValues({ ...s, timeMs: c.atMs }, d, config).forEach((v, j) => (o.values[j]! += v));
      }
    } } : {});
    expect(stateCheck(r.state), `row ${i}`).toBe(wh.plays[i]![COL.check]);
    if (diag && thrown) {
      diag.byCalls[Math.min(4, seen.size)]!++;
      const res = r.state.result;
      if (res?.reason === 'arrival' && (res.kind === 'tipped' || res.kind === 'defenderWins')) diag.defended++;
      if (r.events.some((e) => e.type === 'bat')) diag.defended++;
    }
    out.push(r.events);
  }
  return out;
}
/** What the defenders near each throw did: throws, how many men weighed each (0…4+), per call how far off and how soon, what each way was worth to him, and passes a defender got a hand on. */
interface Diag { throws: number; byCalls: number[]; defended: number; calls: Record<string, { n: number; dist: number; lead: number; values: number[] }> }
const count = (rows: SimEvent[][], is: (e: SimEvent) => boolean): number => rows.reduce((n, r) => n + r.filter(is).length, 0);
/** Tries and EPA (points) of each `ballPlay` option over a game's players. */
function ballPlays(r: GameResult): [number, number][] {
  const out = DECISIONS.ballPlay.map((): [number, number] => [0, 0]);
  for (const rec of Object.values(r.learned ?? {})) (rec.ballPlay ?? []).forEach((v, i) => { const o = out[i >> 1]; if (o) o[(i & 1) as 0 | 1] += i & 1 ? v / 100 : v; });
  return out;
}

describe('a league game with the defenders\' ball play on', () => {
  const on = gameOf(true, 120), off = gameOf(false, 120);
  const a = playGame(f, t[0]!, t[1]!, 77, { config: on, log: true });

  it('on is the league\'s own game: the switch ships on; off, nobody goes up', () => {
    expect(DEFAULT_GAME_CONFIG.next.du.ai.enabled).toBe(true);
    const { log: l1, ...r1 } = a, { log: l0 } = playGame(f, t[0]!, t[1]!, 77, { config: off, log: true });
    const { log: l2, ...r2 } = playGame(f, t[0]!, t[1]!, 77, { config: { ...DEFAULT_LEAGUE_SIM_CONFIG.game, engine: deepMerge(DEFAULT_LEAGUE_SIM_CONFIG.game.engine as GameConfig, { clock: { quarterSeconds: 120 } }) }, log: true });
    expect(fingerprint(r1)).toBe(fingerprint(r2));
    expect(count(film(l0!), (e) => e.type === 'jump')).toBe(0);
    expect(l2!.plays.length).toBe(l1!.plays.length);
  });

  it('plays a different game, and the same one every time: seeded and replayable', () => {
    const b = playGame(f, t[0]!, t[1]!, 77, { config: on, log: true });
    expect(fingerprint(b)).toBe(fingerprint(a));
    expect(fingerprint(a)).not.toBe(fingerprint(playGame(f, t[0]!, t[1]!, 77, { config: off, log: true })));
  });

  it('stepped snap by snap it is the game played straight through', () => {
    const run = startGame(f, t[0]!, t[1]!, 77, { config: on, log: true });
    while (!stepSnap(run).done);
    expect(fingerprint(finishGame(run))).toBe(fingerprint(a));
  });

  it('every jump is on the film: each row replays to its check, with the jump events and each man\'s ballPlay record', () => {
    const rows = film(a.log!);
    const jumps = rows.flatMap((r) => r.filter((e): e is Extract<SimEvent, { type: 'jump' }> => e.type === 'jump'));
    expect(jumps.length).toBeGreaterThan(0);
    expect(jumps.every((j) => (j.how === 'pick' || j.how === 'swat') && j.defenderId.startsWith('d'))).toBe(true);
    const [, pick, swat] = ballPlays(a);
    expect(pick![0] + swat![0]).toBe(jumps.length);
    expect(pick![0]).toBe(jumps.filter((j) => j.how === 'pick').length);
  });
  it('tries are marked as tries and still replay: an XFL-tries game, every row to its check', () => {
    // The first of these short games with a touchdown to try after.
    const game = (seed: number) => playGame(f, t[2]!, t[3]!, seed, { config: gameOf(true, 240, { specialTeams: { tries: { mode: 'xfl' } } }), log: true });
    const triesOf = (g: ReturnType<typeof game>) => g.log!.plays.map((r, i) => i).filter((i) => PLAY_KINDS[g.log!.plays[i]![COL.kind]!] === 'twoPoint');
    let xfl = game(91);
    for (let seed = 92; seed < 96 && !triesOf(xfl).length; seed++) xfl = game(seed);
    const tries = triesOf(xfl);
    expect(tries.length).toBeGreaterThan(0);
    for (const i of tries) expect(snapOf(xfl.log!, i).setup.tryPoints, `row ${i}`).toBeGreaterThan(0);
    film(xfl.log!);
  });
});

/** The offense's expected points after a completion that ended `yards` past the line (the engine's table, as `duAiStakes`). */
function epAfter(s: PlayState, config: ResolvedConfig, yards: number): number {
  const { down, distance, yardsToGoal } = s.situation, at = yardsToGoal - yards, len = config.sport.field.lengthYds, first = config.sport.series.yardsForFirstDown;
  const ep = (d: number, togo: number, ytg: number): number => expectedPoints(config.qb.epa, d, togo, ytg);
  if (at <= 0) return config.sport.scoring[config.sport.outcomeMapping.receiverWinsInGoal] ?? 0;
  if (yards >= distance) return ep(1, Math.min(first, at), at);
  return down >= config.sport.series.downsPerSeries ? -ep(1, Math.min(first, len - at), len - at) : ep(down + 1, distance - yards, at);
}

/**
 * What a beaten jumper costs: every catch in `wh` made over a man who went up, played to the whistle as it was (him on
 * the ground) and again with him on his feet. Per kind of jump: catches, and the summed EPA and yards he gave up.
 */
function beatenCost(wh: Warehouse, into: Record<'pick' | 'swat', { n: number; epa: number; yards: number; skipped: number }>): void {
  for (let i = 0; i < wh.plays.length; i++) {
    if (isKickRow(wh.plays[i]!)) continue;
    const { config, setup, inputs } = snapOf(wh, i);
    const byTick = new Map<number, PlayerInput[]>();
    for (const x of inputs) byTick.set(x.tick, [...(byTick.get(x.tick) ?? []), x.input]);
    const toEnd = (s: PlayState): PlayState => { for (let k = 0; k < 4000 && s.phase !== 'resolved'; k++) s = step(s, byTick.get(s.tick) ?? [], config); return s; };
    let s = createPlay(config, setup);
    for (let k = 0; k < 4000 && s.phase !== 'resolved'; k++) {
      const before = s;
      s = step(s, byTick.get(s.tick) ?? [], config);
      const calls = before.duAi;
      if (!calls || s.duAi || s.phase !== 'live' || s.ball.status !== 'held') continue;
      const beaten = Object.entries(calls).filter(([, c]) => c.how && before.ball.status === 'inFlight' && c.launchMs === before.ball.launchMs);
      if (!beaten.length) break;
      const how = beaten.some(([, c]) => c.how === 'pick') ? 'pick' : 'swat';
      const ids = beaten.map(([id]) => id);
      const down = toEnd(s), up = toEnd({ ...s, disks: s.disks.map((d) => (ids.includes(d.id) ? { ...d, stunUntilMs: before.disks.find((x) => x.id === d.id)!.stunUntilMs } : d)) });
      const o = into[how];
      const plain = (r: PlayState): boolean => !!r.result && !r.events.some((e) => e.type === 'fumble') && !['fumbleLost', 'interception'].includes(r.result.outcome);
      if (!plain(down) || !plain(up)) { o.skipped++; break; }
      o.n++;
      o.yards += down.result!.yards - up.result!.yards;
      o.epa += epAfter(s, config, down.result!.yards) - epAfter(s, config, up.result!.yards);
      break;
    }
  }
}

describe.runIf(LONG)('measured: a batch of league games, on against off (same seeds)', () => {
  it('prints forced fumbles, missed tackles, sacks, passes defended, points and time a game', () => {
    const games = Number(process.env.GAMES ?? 16), quarter = Number(process.env.QUARTER ?? 900);
    // `AI='{"timing":{"errMs":300}}'` tries other numbers for the on side; `ONLY=on` skips the off side.
    const more: DeepPartial<GameConfig> = { ...(process.env.EV ? { moves: { ai: { ev: { enabled: true } } } } : {}), next: { du: { ...(process.env.DU ? JSON.parse(process.env.DU) : {}), ...(process.env.AI ? { ai: JSON.parse(process.env.AI) } : {}) } } };
    const beaten = { pick: { n: 0, epa: 0, yards: 0, skipped: 0 }, swat: { n: 0, epa: 0, yards: 0, skipped: 0 } };
    const line = (on: boolean): Record<string, number | string> => {
      let ms = 0, pts = 0, plays = 0;
      const diag: Diag = { throws: 0, byCalls: [0, 0, 0, 0, 0], defended: 0, calls: {} };
      const all: SimEvent[][] = [], bp = DECISIONS.ballPlay.map((): [number, number] => [0, 0]);
      for (let g = 0; g < games; g++) {
        const home = t[g % t.length]!, away = t[(g + 1 + (g >> 2)) % t.length]!;
        if (home === away) continue;
        const t0 = performance.now();
        const r = playGame(f, home, away, Number(process.env.SEED ?? 1000) + g, { config: gameOf(on, quarter, on ? more : {}), log: true });
        ms += performance.now() - t0;
        pts += r.score[0] + r.score[1];
        plays += r.plays;
        all.push(...film(r.log!, diag));
        if (on) beatenCost(r.log!, beaten);
        ballPlays(r).forEach((o, i) => { bp[i]![0] += o[0]; bp[i]![1] += o[1]; });
      }
      const per = (n: number): number => Math.round((n / games) * 100) / 100;
      const throws = count(all, (e) => e.type === 'throw'), catches = count(all, (e) => e.type === 'catch');
      return {
        on: String(on), games, ptsPerGame: per(pts), playsPerGame: per(plays), msPerGame: Math.round(ms / games),
        forcedFumbles: per(count(all, (e) => e.type === 'fumble')), missedTackles: per(count(all, (e) => e.type === 'brokenTackle')), sacks: per(count(all, (e) => e.type === 'sack')),
        passesDefended: per(count(all, (e) => (e.type === 'incomplete' && e.defenderId !== undefined) || e.type === 'interception' || e.type === 'bat')),
        interceptions: per(count(all, (e) => e.type === 'interception')), throws: per(throws), completionPct: Math.round((catches / Math.max(1, throws)) * 1000) / 10,
        jumpsPick: per(count(all, (e) => e.type === 'jump' && e.how === 'pick')), jumpsSwat: per(count(all, (e) => e.type === 'jump' && e.how === 'swat')),
        defendedPct: Math.round((diag.defended / Math.max(1, diag.throws)) * 1000) / 10, interceptedPct: Math.round((count(all, (e) => e.type === 'interception') / Math.max(1, throws)) * 1000) / 10,
        menWeighing: diag.byCalls.join('/'),
        ...Object.fromEntries(Object.entries(diag.calls).map(([k, o]) => [`call_${k}`, `n ${o.n} dist ${(o.dist / o.n).toFixed(2)} lead ${Math.round(o.lead / o.n)} values ${o.values.map((v) => (v / o.n).toFixed(2)).join(' ')}`])),
        ...Object.fromEntries(DECISIONS.ballPlay.flatMap((o, i) => [[`${o}Tries`, bp[i]![0]], [`${o}EpaPerTry`, Math.round((bp[i]![1] / Math.max(1, bp[i]![0])) * 1000) / 1000]])),
      };
    };
    console.log(JSON.stringify(process.env.ONLY === 'on' ? [line(true)] : [line(false), line(true)], null, 1));
    console.log('beaten jumpers (down against on his feet):', JSON.stringify(beaten));
  });
});

describe.runIf(process.env.LONG && process.env.SEASONS)('an adaptive league\'s seasons with it on and off (measured)', () => {
  it('season by season: completions, interceptions, points, run share', { timeout: 7_200_000 }, () => {
    // A small adaptive league (8 teams, 6 games and playoffs a season, `QUARTER` seconds a quarter): staffs and players learn from the film each year.
    const seasons = Number(process.env.SEASONS), quarter = Number(process.env.QUARTER ?? 300);
    const run = (on: boolean): string[] => {
      // The league's own game config (every Next switch on, as league games play), not the fixtures' plain engine.
      const cfg = { ...SMALL, game: gameOf(on, quarter) };
      let w: LeagueWorld = newWorld(smallFranchise(Number(process.env.SEED ?? 11)), { adaptive: true });
      const out: string[] = [];
      for (let i = 0; i < seasons; i++) {
        w = simYear(w, cfg);
        const a = w.history[w.history.length - 1]!.averages;
        out.push(`${on ? 'on ' : 'off'} season ${i + 1}: comp ${a.compPct} ypa ${a.ypa} ints ${a.ints} points ${a.points} runShare ${a.runShare} sacks ${a.sacks}`);
      }
      return out;
    };
    console.log([...run(false), ...run(true)].join('\n'));
  });
});

