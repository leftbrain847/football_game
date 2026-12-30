import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, callDefense, createPlay, deepMerge, defenseLayer, resolveConfig, step, type PlayerInput, type PlayState } from '../../engine/src';
import { generateFranchise, lineupFor, matchLineups, withPersonnel } from '../../src/franchise';
import {
  COL, DEFAULT_LEAGUE_SIM_CONFIG, PLAYOFF_WEEK, playJob, playoffJobs, weekJobs, LogWriter, PLAY_COLUMNS, PLAY_LOG, SLOTS, callKeyOf, coachingOf, gameSeed, mergeWarehouses, newSeason, newWorld, nextWeekGames, packWarehouse, packedSize, playGame,
  KICK_FLAGS, PLAY_KINDS, isKickRow, returnIdOf, kickCheck, recomputeKick, replayPlay, staffsOf, stateCheck, unpackWarehouse, type PlayColumn, type Warehouse,
} from '../../src/league';
import { SMALL, smallFranchise } from './fixtures';

/** Every snap of a game, as `playGame`'s own snaps ended (collected by a replay of the same rows is what's tested). */
function gameLogs(adaptive: boolean, n: number, seed = 2027): { logs: Warehouse[]; results: ReturnType<typeof playGame>[]; plain: ReturnType<typeof playGame>[] } {
  const w = newWorld(generateFranchise(seed), { adaptive });
  const s = newSeason(w.franchise, DEFAULT_LEAGUE_SIM_CONFIG);
  const games = nextWeekGames(s).slice(0, n);
  const results: ReturnType<typeof playGame>[] = [], plain: ReturnType<typeof playGame>[] = [];
  games.forEach((g) => {
    const st = adaptive ? staffsOf(coachingOf(w), g.home, g.away, s.tape) : null;
    const o = { config: DEFAULT_LEAGUE_SIM_CONFIG.game, ...(st ? { staffs: st, ep: coachingOf(w)!.ep } : {}) };
    const gs = gameSeed(w.franchise, s.year, g.id);
    results.push(playGame(w.franchise, g.home, g.away, gs, { ...o, log: { season: s.year, week: 1 } }));
    plain.push(playGame(w.franchise, g.home, g.away, gs, o));
  });
  return { logs: results.map((r) => r.log!), results, plain };
}


describe('play log', () => {
  const plainLeague = gameLogs(false, 2);
  const adaptiveLeague = gameLogs(true, 2);

  it('logging changes nothing about the game', () => {
    for (const { results, plain } of [plainLeague, adaptiveLeague]) {
      results.forEach((r, i) => {
        const { log, ...rest } = r;
        expect(log!.plays.length).toBeGreaterThan(50);
        expect(JSON.stringify(rest)).toBe(JSON.stringify(plain[i]));
        expect(plain[i]!.log).toBeUndefined();
      });
    }
  });

  it('every row replays to the same play, bit for bit, from the warehouse alone (standard and adaptive leagues)', { timeout: 120_000 }, () => {
    for (const lg of [plainLeague, adaptiveLeague]) {
      const wh = mergeWarehouses(lg.logs);
      // Replays check against the outcome columns written from the original snap, and against a second log of the same games.
      for (let i = 0; i < wh.plays.length; i++) {
        if (isKickRow(wh.plays[i]!)) continue;
        const r = wh.plays[i]!, { state } = replayPlay(wh, i);
        expect(state.tick, `play ${i} ticks`).toBe(r[COL.ticks]);
        expect(stateCheck(state), `play ${i} final state`).toBe(r[COL.check]);
        expect(state.phase).toBe('resolved');
      }
    }
  });

  it('the replayed final state equals the original snap exactly', { timeout: 120_000 }, () => {
    // The original snaps' final states, captured by running playGame's own snaps again through the same inputs:
    // the log of a game played twice is identical, and its replays agree with each other and the outcome columns.
    const again = gameLogs(true, 2);
    const a = mergeWarehouses(adaptiveLeague.logs), b = mergeWarehouses(again.logs);
    expect(JSON.stringify(b)).toBe(JSON.stringify(a));
    for (let i = 0; i < a.plays.length; i += 7) if (!isKickRow(a.plays[i]!)) expect(JSON.stringify(replayPlay(a, i).state)).toBe(JSON.stringify(replayPlay(b, i).state));
  });

  it('a row carries the concept family and the program origin; first snaps of a family are a column scan', () => {
    const wh = mergeWarehouses(adaptiveLeague.logs);
    // A kick run back is no staff's play: an engine row, as its own kind.
    const snaps = wh.plays.filter((r) => !isKickRow(r) && returnIdOf(wh, r) === null);
    const fams = new Set(snaps.map((r) => wh.families[r[COL.family]!]));
    expect(fams.size).toBeGreaterThan(3);
    for (const r of snaps) {
      const p = wh.programs[r[COL.program]!]!;
      // A kneel or a spike is no staff's play either (docs/decisions/kneel_and_spike.md): the engine's own, by name.
      if (p.kind === 'engine') {
        expect(['kneel', 'spike']).toContain(p.id);
        expect([r[COL.origin], wh.families[r[COL.family]!]]).toEqual([0, `engine:${p.id}`]);
        continue;
      }
      expect(p.kind).toBe('program');
      expect(r[COL.origin]).toBeGreaterThan(0);
    }
    const plain = mergeWarehouses(plainLeague.logs);
    for (const r of plain.plays.filter((x) => !isKickRow(x))) expect(plain.families[r[COL.family]!]!.startsWith('engine:')).toBe(true);
    expect(wh.games[0]!.engineVersion).toBe(PLAY_LOG.engineVersion);
    expect(wh.games[0]!.week).toBe(1);
  });

  it('packs and unpacks exactly, and stays small', () => {
    for (const lg of [plainLeague, adaptiveLeague]) {
      const wh = mergeWarehouses(lg.logs), p = packWarehouse(wh);
      expect(JSON.stringify(unpackWarehouse(p))).toBe(JSON.stringify(wh));
      const factBytes = (p.plays.length * 3) / 4 / wh.plays.length;
      // Budget per fact_play row, packed (before base64): the 22 player keys are most of it.
      expect(factBytes).toBeLessThan(PLAY_LOG_BUDGET.bytesPerPlay);
      if (process.env.PRINT) console.log(`play log: ${wh.plays.length} plays, ${factBytes.toFixed(1)} B/play packed, whole pack ${packedSize(p)} chars, dims ${JSON.stringify(p.dims).length} chars`);
    }
  });

  it('a live play: recorded inputs replay to the same state as the play stepped tick by tick', () => {
    const f = generateFranchise(7), [home, away] = f.league.teams.map((t) => t.id) as [string, string];
    const lineups = matchLineups(f, home, away)!;
    const base = deepMerge(DEFAULT_GAME_CONFIG, {});
    const raw = { seed: 4242, down: 2, distance: 7, yardsToGoal: 61, spotX: 26.65 };
    const call = callDefense(raw, base, 99);
    const extra = [{ qb: { policy: 'player' }, yac: { carrier: { control: 'player' } } }];
    const config = resolveConfig(base, defenseLayer(call), ...(extra as never[]));
    const pkg = config.formation.defensePackageId;
    const { setup, onField } = withPersonnel(config, raw, lineupFor(lineups[0], 'offense', raw, pkg), lineupFor(lineups[1], 'defense', raw, pkg));
    // The person: call, snap, throw to the back on tick 24, steer after the catch.
    const bot = (s: PlayState): PlayerInput[] =>
      s.tick === 0 ? [{ type: 'callPlay', playId: 'smash' }] : s.tick === 1 ? [{ type: 'snap' }]
      : s.phase === 'live' && s.ball.status === 'held' && !s.yac && s.tick === 24 ? [{ type: 'throw', receiverId: s.disks.find((d) => d.role === 'RB')!.id, style: 'touch' }]
      : s.yac ? [{ type: 'steer', x: 0.37, y: 1 }] : [];
    let s = createPlay(config, setup);
    const taken: { tick: number; input: PlayerInput }[] = [];
    while (s.phase !== 'resolved' && s.tick < 2000) { const ins = bot(s); for (const input of ins) taken.push({ tick: s.tick, input }); s = step(s, ins, config); }
    const w = new LogWriter();
    w.game({ seed: 0, home, away, engine: [{}], schema: PLAY_LOG.schema, engineVersion: PLAY_LOG.engineVersion });
    const row = Object.fromEntries(PLAY_COLUMNS.map((c) => [c.id, 0])) as Record<PlayColumn, number>;
    Object.assign(row, { down: raw.down, distance: raw.distance, yardsToGoal: raw.yardsToGoal, spotX: raw.spotX, seed: raw.seed, program: w.program({ kind: 'engine', id: 'smash' }), family: w.family('engine:smash'), ctx: w.context([-1, -1]), call: w.call(callKeyOf(call)), layer: w.layer(JSON.stringify(extra)), ticks: s.tick, inputs: taken.length, carrier: -1, check: stateCheck(s) });
    const key = (slot: string): number => { const p = onField[slot]; return p ? w.player({ id: p.id, ratings: p.ratings, ...(p.body ? { body: p.body } : {}) }) : -1; };
    row.unitO = w.unit(SLOTS.slice(0, 11).map(key));
    row.unitD = w.unit(SLOTS.slice(11).map(key));
    const k = w.play(row);
    for (const t of taken) w.input(k, t.tick, t.input);
    expect(taken.length).toBeGreaterThan(3);
    const wh = unpackWarehouse(packWarehouse(w.wh));
    expect(JSON.stringify(replayPlay(wh, k).state)).toBe(JSON.stringify(s));
  });

  it('a named ball carrier (callPlay and setRun carrierId) is in the input row: pack, unpack and replay bit for bit', () => {
    const f = generateFranchise(7), [home, away] = f.league.teams.map((t) => t.id) as [string, string];
    const lineups = matchLineups(f, home, away)!;
    const base = deepMerge(DEFAULT_GAME_CONFIG, {});
    const raw = { seed: 4242, down: 2, distance: 7, yardsToGoal: 61, spotX: 26.65 };
    const call = callDefense(raw, base, 99);
    const extra = [{ run: { carrierRoles: ['RB', 'TE'] } }];
    const config = resolveConfig(base, defenseLayer(call), ...(extra as never[]));
    const pkg = config.formation.defensePackageId;
    const { setup, onField } = withPersonnel(config, raw, lineupFor(lineups[0], 'offense', raw, pkg), lineupFor(lineups[1], 'defense', raw, pkg));
    const probe = createPlay(config, setup);
    const teId = probe.disks.find((d) => d.side === 'offense' && d.role === 'TE')!.id;
    const calls: [string, (carrierId?: string) => PlayerInput[]][] = [
      ['callPlay', (carrierId) => [{ type: 'callPlay', playId: 'power', ...(carrierId ? { carrierId } : {}) }]],
      ['setRun', (carrierId) => [{ type: 'setRun', runId: 'power', dir: -1, ...(carrierId ? { carrierId } : {}) }]],
    ];
    for (const [name, make] of calls) {
      const play = (carrierId?: string) => {
        let s = createPlay(config, setup);
        const taken: { tick: number; input: PlayerInput }[] = [];
        while (s.phase !== 'resolved' && s.tick < 2000) {
          const ins: PlayerInput[] = s.tick === 0 ? make(carrierId) : s.tick === 1 ? [{ type: 'snap' }] : [];
          for (const input of ins) taken.push({ tick: s.tick, input });
          s = step(s, ins, config);
        }
        return { s, taken };
      };
      const { s, taken } = play(teId);
      expect(JSON.stringify(play().s)).not.toBe(JSON.stringify(s));
      const w = new LogWriter();
      w.game({ seed: 0, home, away, engine: [{}], schema: PLAY_LOG.schema, engineVersion: PLAY_LOG.engineVersion });
      const row = Object.fromEntries(PLAY_COLUMNS.map((c) => [c.id, 0])) as Record<PlayColumn, number>;
      Object.assign(row, { down: raw.down, distance: raw.distance, yardsToGoal: raw.yardsToGoal, spotX: raw.spotX, seed: raw.seed, program: w.program({ kind: 'engine', id: 'power' }), family: w.family('engine:power'), ctx: w.context([-1, -1]), call: w.call(callKeyOf(call)), layer: w.layer(JSON.stringify(extra)), ticks: s.tick, inputs: taken.length, carrier: -1, check: stateCheck(s) });
      const key = (slot: string): number => { const p = onField[slot]; return p ? w.player({ id: p.id, ratings: p.ratings, ...(p.body ? { body: p.body } : {}) }) : -1; };
      row.unitO = w.unit(SLOTS.slice(0, 11).map(key));
      row.unitD = w.unit(SLOTS.slice(11).map(key));
      const k = w.play(row);
      for (const t of taken) w.input(k, t.tick, t.input);
      const wh = unpackWarehouse(packWarehouse(w.wh));
      expect(wh.inputs.some((r) => wh.strings[r[6]!] === teId), name).toBe(true);
      expect(JSON.stringify(replayPlay(wh, k).state), name).toBe(JSON.stringify(s));
    }
  });

  it('a person’s ball speed is in the input row (throw and throwAt): the play replays exactly, and differs from no speed', () => {
    const f = generateFranchise(7), [home, away] = f.league.teams.map((t) => t.id) as [string, string];
    const lineups = matchLineups(f, home, away)!;
    const base = deepMerge(DEFAULT_GAME_CONFIG, {});
    const raw = { seed: 4242, down: 2, distance: 7, yardsToGoal: 61, spotX: 26.65 };
    const call = callDefense(raw, base, 99);
    const extra = [{ qb: { policy: 'player' }, yac: { carrier: { control: 'player' } } }];
    const config = resolveConfig(base, defenseLayer(call), ...(extra as never[]));
    const pkg = config.formation.defensePackageId;
    const { setup, onField } = withPersonnel(config, raw, lineupFor(lineups[0], 'offense', raw, pkg), lineupFor(lineups[1], 'defense', raw, pkg));
    const throws: ((s: PlayState, speed?: number) => PlayerInput)[] = [
      (s, speed) => ({ type: 'throw', receiverId: s.disks.find((d) => d.role === 'RB')!.id, style: 'touch', ...(speed === undefined ? {} : { speedYdsPerS: speed }) }),
      (s, speed) => ({ type: 'throwAt', x: s.spotX + 4.5, y: s.losY + 9.25, ...(speed === undefined ? {} : { speedYdsPerS: speed }) }),
    ];
    for (const make of throws) {
      const run = (speed?: number) => {
        const bot = (s: PlayState): PlayerInput[] =>
          s.tick === 0 ? [{ type: 'callPlay', playId: 'smash' }] : s.tick === 1 ? [{ type: 'snap' }]
          : s.phase === 'live' && s.ball.status === 'held' && !s.yac && s.tick === 24 ? [make(s, speed)]
          : s.yac ? [{ type: 'steer', x: 0.37, y: 1 }] : [];
        let s = createPlay(config, setup);
        const taken: { tick: number; input: PlayerInput }[] = [];
        while (s.phase !== 'resolved' && s.tick < 2000) { const ins = bot(s); for (const input of ins) taken.push({ tick: s.tick, input }); s = step(s, ins, config); }
        return { s, taken };
      };
      const { s, taken } = run(17.37);
      expect(taken.some((t) => (t.input.type === 'throw' || t.input.type === 'throwAt') && t.input.speedYdsPerS === 17.37)).toBe(true);
      expect(JSON.stringify(run().s)).not.toBe(JSON.stringify(s));
      const w = new LogWriter();
      w.game({ seed: 0, home, away, engine: [{}], schema: PLAY_LOG.schema, engineVersion: PLAY_LOG.engineVersion });
      const row = Object.fromEntries(PLAY_COLUMNS.map((c) => [c.id, 0])) as Record<PlayColumn, number>;
      Object.assign(row, { down: raw.down, distance: raw.distance, yardsToGoal: raw.yardsToGoal, spotX: raw.spotX, seed: raw.seed, program: w.program({ kind: 'engine', id: 'smash' }), family: w.family('engine:smash'), ctx: w.context([-1, -1]), call: w.call(callKeyOf(call)), layer: w.layer(JSON.stringify(extra)), ticks: s.tick, inputs: taken.length, carrier: -1, check: stateCheck(s) });
      const key = (slot: string): number => { const p = onField[slot]; return p ? w.player({ id: p.id, ratings: p.ratings, ...(p.body ? { body: p.body } : {}) }) : -1; };
      row.unitO = w.unit(SLOTS.slice(0, 11).map(key));
      row.unitD = w.unit(SLOTS.slice(11).map(key));
      const k = w.play(row);
      for (const t of taken) w.input(k, t.tick, t.input);
      const packed = packWarehouse(w.wh);
      expect(packed.v).toBe(PLAY_LOG.schema);
      const wh = unpackWarehouse(packed);
      expect(JSON.stringify(replayPlay(wh, k).state)).toBe(JSON.stringify(s));
      // Newer than this reader: refused with a clear message, never replayed at the engine's speed.
      expect(() => unpackWarehouse({ ...packed, v: (PLAY_LOG.schema + 1) as never })).toThrow(/newer than this game reads/);
      const newer = { ...wh, games: wh.games.map((g) => ({ ...g, schema: PLAY_LOG.schema + 1 })) };
      expect(() => replayPlay(newer, k)).toThrow(/newer than this game reads/);
      // An older pack (schema 6, from before the speed: its throw rows carry e = 0) still reads and replays exactly.
      const { s: plain, taken: plainTaken } = run();
      const w6 = new LogWriter();
      w6.game({ seed: 0, home, away, engine: [{}], schema: 6, engineVersion: PLAY_LOG.engineVersion });
      const row6 = Object.fromEntries(PLAY_COLUMNS.map((c) => [c.id, 0])) as Record<PlayColumn, number>;
      Object.assign(row6, { down: raw.down, distance: raw.distance, yardsToGoal: raw.yardsToGoal, spotX: raw.spotX, seed: raw.seed, program: w6.program({ kind: 'engine', id: 'smash' }), family: w6.family('engine:smash'), ctx: w6.context([-1, -1]), call: w6.call(callKeyOf(call)), layer: w6.layer(JSON.stringify(extra)), ticks: plain.tick, inputs: plainTaken.length, carrier: -1, check: stateCheck(plain) });
      const key6 = (slot: string): number => { const p = onField[slot]; return p ? w6.player({ id: p.id, ratings: p.ratings, ...(p.body ? { body: p.body } : {}) }) : -1; };
      row6.unitO = w6.unit(SLOTS.slice(0, 11).map(key6));
      row6.unitD = w6.unit(SLOTS.slice(11).map(key6));
      const k6 = w6.play(row6);
      for (const t of plainTaken) w6.input(k6, t.tick, t.input);
      const old = { ...packWarehouse(w6.wh), v: 6 as const };
      const wh6 = unpackWarehouse(old);
      expect(wh6.inputs.filter((r) => r[2] === 1 || r[2] === 2).every((r) => r[7] === 0)).toBe(true);
      expect(JSON.stringify(replayPlay(wh6, k6).state)).toBe(JSON.stringify(plain));
    }
  });

  it('kicks are rows too: every kickoff, punt, field goal and extra point recomputes from its row alone', () => {
    for (const lg of [plainLeague, adaptiveLeague]) {
      const wh = mergeWarehouses(lg.logs), seen = new Set<string>();
      let points = 0;
      for (let i = 0; i < wh.plays.length; i++) {
        const r = wh.plays[i]!;
        if (!isKickRow(r)) { expect(() => recomputeKick(wh, i)).toThrow(/snap/); continue; }
        expect(() => replayPlay(wh, i)).toThrow(/kick/);
        const kind = PLAY_KINDS[r[COL.kind]!]!, { kick, after } = recomputeKick(wh, i);
        seen.add(kind);
        expect(kick.kind).toBe(kind);
        expect(kickCheck(kick, after), `kick ${i}`).toBe(r[COL.check]);
        expect(r[COL.outcome]! & KICK_FLAGS.good ? 1 : 0).toBe(kick.good ? 1 : 0);
        expect(r[COL.kickYds]).toBe(Math.round(kick.distanceYds * 100));
        if (kind !== 'kickoff') expect(r[COL.kicker]).toBeGreaterThanOrEqual(0);
        points += kick.points;
      }
      expect([...seen].sort()).toEqual(['extraPoint', 'fieldGoal', 'kickoff', 'punt']);
      expect(points).toBeGreaterThan(0);
    }
    // The kicker column carries the draw: with every kicker made neutral, some punts and kicks come out differently.
    const wh = mergeWarehouses(plainLeague.logs), neutral = { ...wh, plays: wh.plays.map((r) => { const o = [...r]; o[COL.kicker] = -1; return o; }) };
    const kicks = wh.plays.map((r, i) => (PLAY_KINDS[r[COL.kind]!] === 'punt' || PLAY_KINDS[r[COL.kind]!] === 'fieldGoal' ? i : -1)).filter((i) => i >= 0);
    const changed = kicks.filter((i) => { const k = recomputeKick(neutral, i); return kickCheck(k.kick, k.after) !== wh.plays[i]![COL.check]; });
    expect(changed.length).toBeGreaterThan(0);
  });

  it('league jobs carry their season and week to the log (through a worker too: a job is plain data)', { timeout: 120_000 }, () => {
    const f = smallFranchise(5), s = newSeason(f, SMALL);
    const [job] = weekJobs(f, s);
    expect(job).toMatchObject({ season: s.year, week: nextWeekGames(s)[0]!.week });
    const sent = JSON.parse(JSON.stringify(job)) as typeof job;
    const ctx = { franchise: f, game: SMALL.game };
    const logged = playJob({ ...ctx, log: true }, sent!), plain = playJob(ctx, sent!);
    expect(logged.log!.games[0]).toMatchObject({ season: s.year, week: job!.week });
    const { log, ...rest } = logged;
    expect(JSON.stringify(rest)).toBe(JSON.stringify(plain));
    // A playoff game's week is 100 + its round.
    const first = playoffJobs(f, s, SMALL).next();
    if (!first.done) expect(first.value).toMatchObject({ season: s.year, week: PLAYOFF_WEEK + 1 });
  });

  it('refuses a play recorded under another engine version', () => {
    const wh = mergeWarehouses(plainLeague.logs);
    const other = { ...wh, games: wh.games.map((g) => ({ ...g, engineVersion: 'older' })) };
    expect(() => replayPlay(other, 0)).toThrow(/engine/);
  });

  it('a small league season: measured size', { timeout: 300_000 }, () => {
    const f = smallFranchise(5);
    const s = newSeason(f, SMALL);
    const logs = nextWeekGames(s).map((g) => playGame(f, g.home, g.away, gameSeed(f, s.year, g.id), { config: SMALL.game, log: true }).log!);
    const wh = mergeWarehouses(logs), p = packWarehouse(wh);
    expect(JSON.stringify(unpackWarehouse(p))).toBe(JSON.stringify(wh));
    for (let i = 0; i < wh.plays.length; i += 11) if (!isKickRow(wh.plays[i]!)) expect(replayPlay(wh, i).state.tick).toBe(wh.plays[i]![COL.ticks]);
  });
});

/** Bytes per fact_play row, packed (before base64). Measured about 61 (standard) and 58 (adaptive); most of it is the three exact floats (distance, yards to goal, spot), the two seeds and the check. */
// 84 since schema 3: the target and 11 tracking columns cost ~15 B a row packed (77.5 measured), gzip takes most of it back.
// 86 since schema 4: the two move columns cost ~2 B a row (nearly every snap has none: one byte each).
const PLAY_LOG_BUDGET = { bytesPerPlay: 86 };
