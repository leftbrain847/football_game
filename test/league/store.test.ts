import { DEFAULT_FREAK_CLASS_CONFIG } from '../../src/franchise';
import { DEFAULT_MENTOR_CONFIG } from '../../src/league/mind/mentor';
import { DEFAULT_STAY_CONFIG } from '../../src/league/mind/stay';
import { describe, expect, it } from 'vitest';
import { generateFranchise } from '../../src/franchise';
import {
  budgetFor, chunkId, exportName, newWorld, packWarehouse, parseChunkId, pendingJobs, planEviction, playsCsv, readSeasonExport,
  regenerateSeason, seasonExport, seasonsOf, simYear, snapshotOf, startYear, stepYear, STORE_CONFIG, unpackWarehouse, withResults, yearLog,
  CSV_COLUMNS, PLAY_LOG, finishYear, playJob, snapshotKept, thinnedSnapshots, type ChunkMeta, type GameResult, type LeagueWorld, type PackedWarehouse, type Warehouse, type YearJob,
} from '../../src/league';
import { deepMerge, DEFAULT_GAME_CONFIG, NEXT_ALL_ON } from '../../engine/src';
import { DEFAULT_DEFENSE_EVO } from '../../src/league/adapt/defense_evo_config';
import { DEFAULT_INGAME_CONFIG, ingameOfRow } from '../../src/league/adapt/ingame';
import { DEFAULT_LATE_CONFIG } from '../../src/league/adapt/late';
import { DEFAULT_LINE_CHECK_CONFIG } from '../../src/league/adapt/line';
import { DEFAULT_ONE_EP } from '../../src/league/adapt/ep_table';
import { DEFAULT_CONDITIONS_CONFIG, DEFAULT_KICKING_CONFIG } from '../../src/league/config';
import { configOfSnapshot } from '../../src/league/store/season_log';
import { DEFAULT_USAGE_CONFIG } from '../../src/league/usage/config';
import { SMALL } from './fixtures';
import { quickLearn } from './quick_learn';

const MB = 1024 * 1024;
/** Says nothing of the one table, as the shipped config: for what a snapshot writes when a config does not say. */
const UNSAID = { ...SMALL, calendar: { ...SMALL.calendar, regularSeasonWeeks: 4 }, schedule: { ...SMALL.schedule, gamesPerSeason: 3, byeWindow: { first: 2, last: 3 } }, playoffs: { ...SMALL.playoffs, perConference: 2 } };
const TINY = quickLearn(UNSAID);
const start = (seed = 21): LeagueWorld => newWorld(generateFranchise(seed, { league: { conferences: 1, divisionsPerConference: 2, teamsPerDivision: 2 } }), { adaptive: true });

const meta = (kind: ChunkMeta['kind'], season: number, mb: number, written = season): ChunkMeta => ({ world: 'league-1', kind, season, bytes: mb * MB, raw: mb * 3 * MB, gzip: true, written });

describe('the plays store: chunks and budget', () => {
  it('chunk ids round-trip and sort by season', () => {
    const k = { world: 'league-42', kind: 'rows' as const, season: 2031 };
    expect(parseChunkId(chunkId(k))).toEqual(k);
    expect(parseChunkId('league-1/nope/000001')).toBeNull();
    expect([chunkId({ ...k, season: 10000 }), chunkId({ ...k, season: 999 })].sort()[0]).toContain('000999');
  });

  it('the budget is the setting, capped by a share of the quota, never below the floor', () => {
    expect(budgetFor(500 * MB, null)).toBe(500 * MB);
    expect(budgetFor(500 * MB, 400 * MB)).toBe(200 * MB);
    expect(budgetFor(500 * MB, 10 * MB)).toBe(STORE_CONFIG.minBudget);
  });

  it('evicts the oldest seasons\' rows first and never a snapshot, index, rollup or kept play', () => {
    const chunks = [meta('rows', 2027, 2), meta('rows', 2025, 2), meta('rows', 2026, 2), meta('snapshot', 2025, 1), meta('index', 2025, 1), meta('rollup', 2025, 1), meta('keep', 2025, 1)];
    const p = planEviction(chunks, 8 * MB, 2 * MB);
    expect(p.evict.map((c) => c.season)).toEqual([2025, 2026]);
    expect(p.over).toBe(0);
    // Nothing evictable left: the store says how far over it is instead of touching what must stay.
    const all = planEviction(chunks, 3 * MB);
    expect(all.evict.every((c) => c.kind === 'rows')).toBe(true);
    expect(all.over).toBe(1 * MB);
    // The season being written is protected.
    expect(planEviction(chunks, 8 * MB, 2 * MB, [chunkId(meta('rows', 2025, 0))]).evict.map((c) => c.season)).toEqual([2026, 2027]);
  });

  it('snapshots thin with age (every season for the newest 50, every 5th to 250, every 25th past that), and go only after the rows', () => {
    const first = 2027, latest = first + 599;
    const kept = Array.from({ length: 600 }, (_, i) => first + i).filter((s) => snapshotKept(s, first, latest));
    expect(kept.filter((s) => latest - s < 50).length).toBe(50);
    expect(kept.filter((s) => latest - s >= 50 && latest - s < 250).every((s) => (s - first) % 5 === 0)).toBe(true);
    expect(kept.filter((s) => latest - s >= 250).every((s) => (s - first) % 25 === 0)).toBe(true);
    expect(kept).toContain(first);
    expect(kept.length).toBe(50 + 40 + 14);
    const chunks = [...Array.from({ length: 300 }, (_, i) => meta('snapshot', first + i, 0.5)), meta('rows', latest, 2)];
    const thin = thinnedSnapshots(chunks);
    expect(thin.length).toBe(300 - chunks.filter((c) => c.kind === 'snapshot' && snapshotKept(c.season, first, first + 299)).length);
    // Rows go first, then thinned snapshots oldest first; a kept snapshot never goes.
    const p = planEviction(chunks, chunks.reduce((n, c) => n + c.bytes, 0) - 3 * MB);
    expect(p.evict[0]!.kind).toBe('rows');
    expect(p.evict.slice(1).every((c) => c.kind === 'snapshot' && !snapshotKept(c.season, first, first + 299))).toBe(true);
    expect(p.evict[1]!.season).toBe(thin[0]!.season);
  });

  it('under budget, nothing goes', () => {
    expect(planEviction([meta('rows', 1, 1)], 10 * MB, 1 * MB).evict).toEqual([]);
  });

  it('600 seasons of snapshots: every season leaves almost no room for rows in the default budget, every 5th leaves plenty (measured sizes, kept honest here)', () => {
    // Measured on a default 32-team adaptive season (285 games, 36,721 plays): rows 1.51 MB gzipped (41 B a play).
    // Slim (v2) snapshots, 15 seasons of a 32-team adaptive league: 268 KB, 339 KB, 610 KB, then a plateau of
    // 700–745 KB gzipped (the adaptive playbooks are most of it). 800 KB leaves a margin for slow growth.
    const snapshot = 800 * 1024, rows = 1.6 * MB;
    expect(Math.floor((STORE_CONFIG.defaultBudget - 600 * snapshot) / rows)).toBeLessThan(25);
    const left = STORE_CONFIG.defaultBudget - (600 / 5) * snapshot;
    expect(Math.floor(left / rows)).toBeGreaterThan(100);
  });

  it('seasons list which have full rows and which are regenerable', () => {
    const s = seasonsOf([meta('snapshot', 1, 1), meta('rows', 2, 2), meta('snapshot', 2, 1), { ...meta('rows', 3, 1), world: 'other' }], 'league-1');
    expect(s).toEqual([{ season: 1, rows: false, snapshot: true, bytes: MB }, { season: 2, rows: true, snapshot: true, bytes: 3 * MB }]);
  });
});

describe('the plays store: a season logged, regenerated, exported', () => {
  const w0 = start();
  let logged: YearJob = startYear(w0, TINY, { log: true });
  while (logged.stage !== 'done') logged = pendingJobs(logged).length ? stepYear(logged) : finishYear(logged);
  const rows = packWarehouse(yearLog(logged)!);
  /** The year from w0 without a log, and a year from the logged world's, logged: what more than one test compares with, each simmed once (both strings). */
  let plain: string | undefined, allOn: string | undefined;
  const plainYear = (): string => (plain ??= JSON.stringify(simYear(w0, TINY)));
  const rowsOf = (cfg: typeof TINY): string => { let j = startYear(logged.world!, cfg, { log: true }); while (pendingJobs(j).length) j = stepYear(j); return JSON.stringify(packWarehouse(yearLog(j)!)); };
  /** Every Next feature on in the engine (the league's switches as TINY leaves them: the shipped ones). */
  const allOnRows = (): string => (allOn ??= rowsOf({ ...TINY, game: { ...TINY.game, engine: { ...TINY.game.engine, ...NEXT_ALL_ON } } }));

  it('logging the year changes nothing about the world', () => {
    expect(JSON.stringify(logged.world)).toBe(plainYear());
    expect(yearLog(startYear(w0, TINY))).toBeNull();
  }, 120_000);

  it('every game is in the log once, labelled with its season, in season order', () => {
    const wh = yearLog(logged)!;
    expect(wh.games.length).toBe(logged.season.games.length + logged.season.playoffs.length);
    expect(wh.games.every((g) => g.season === logged.season.year)).toBe(true);
    expect(wh.plays.length).toBeGreaterThan(100);
  });

  it('the log is the same whatever order the week\'s games finish in', () => {
    let j = startYear(w0, TINY, { log: true });
    for (let jobs = pendingJobs(j); jobs.length; jobs = pendingJobs(j)) j = withResults(j, jobs.map((x) => structuredClone(playJob(j.context, x))).reverse() as GameResult[]);
    expect(JSON.stringify(packWarehouse(yearLog(j)!))).toBe(JSON.stringify(rows));
  }, 120_000);

  it('a season regenerates from its snapshot byte for byte, after the snapshot went through JSON (as stored)', () => {
    const snap = JSON.parse(JSON.stringify(snapshotOf(w0, TINY)));
    expect(snap.season).toBe(w0.franchise.clock.year);
    expect(JSON.stringify(regenerateSeason(snap))).toBe(JSON.stringify(rows));
  }, 120_000);

  it('a later season (the world has history) regenerates from its snapshot too (history cut to the full-film seasons, no hall)', () => {
    const w1 = logged.world!;
    let j = startYear(w1, TINY, { log: true });
    while (pendingJobs(j).length) j = stepYear(j);
    const snap = JSON.parse(JSON.stringify(snapshotOf(w1, TINY)));
    expect(snap.world.history.length).toBe(Math.min(w1.history.length, TINY.history.tapeSeasons));
    expect(snap.world.hall).toEqual([]);
    expect(JSON.stringify(regenerateSeason(snap))).toBe(JSON.stringify(packWarehouse(yearLog(j)!)));
  }, 120_000);

  it('a snapshot always says whether its games read the game in front of them; one that does not (taken before the read was on by default) plays again with the read off', () => {
    // Written out, whatever the config left to the default.
    expect(TINY.game.ingame).toBeUndefined();
    expect(snapshotOf(w0, TINY).config.game.ingame).toEqual(DEFAULT_INGAME_CONFIG);
    expect(DEFAULT_INGAME_CONFIG.enabled).toBe(true);
    const OFF = { ...DEFAULT_INGAME_CONFIG, enabled: false };
    expect(snapshotOf(w0, { ...TINY, game: { ...TINY.game, ingame: OFF } }).config.game.ingame).toEqual(OFF);
    // A game row that says nothing was not read in: off, never the default.
    expect(ingameOfRow({})).toEqual(OFF);
    expect(ingameOfRow({ ingame: DEFAULT_INGAME_CONFIG })).toBe(DEFAULT_INGAME_CONFIG);
    // A league a season in (its staffs have film), both sides' reads on in the engine: the read moves its games.
    const w1 = logged.world!, READS = { ...TINY, game: { ...TINY.game, engine: { ...TINY.game.engine, ...NEXT_ALL_ON } } };
    const on = allOnRows(), off = rowsOf({ ...READS, game: { ...READS.game, ingame: OFF } });
    expect(on).not.toBe(off);
    const snap = snapshotOf(w1, READS), { ingame: _i, ...game } = snap.config.game, old = JSON.parse(JSON.stringify({ ...snap, config: { ...snap.config, game } }));
    expect(old.config.game.ingame).toBeUndefined();
    expect(configOfSnapshot(old).game.ingame).toEqual(OFF);
    expect(configOfSnapshot(snap)).toBe(snap.config);
    expect(JSON.stringify(regenerateSeason(old))).toBe(off);
    expect(JSON.stringify(regenerateSeason(JSON.parse(JSON.stringify(snap))))).toBe(on);
  }, 240_000);

  it('a snapshot always states every league switch and the engine default it was played under; one that does not (taken before the second switch-on) plays again with them off', () => {
    // Written out, whatever the config left to the default.
    expect([UNSAID.game.lineCheck, UNSAID.game.late, UNSAID.game.conditions, UNSAID.game.kicking]).toEqual([undefined, undefined, undefined, undefined]);
    const said = snapshotOf(w0, UNSAID);
    expect(said.config.game.lineCheck).toEqual(DEFAULT_LINE_CHECK_CONFIG);
    expect(said.config.game.late).toEqual(DEFAULT_LATE_CONFIG);
    expect(said.config.game.conditions).toEqual(DEFAULT_CONDITIONS_CONFIG);
    expect(said.config.game.kicking).toEqual(DEFAULT_KICKING_CONFIG);
    expect(said.engineDefaults).toEqual({ duAi: DEFAULT_GAME_CONFIG.next.du.ai.enabled, contact: DEFAULT_GAME_CONFIG.moves.contact.enabled, moveEv: DEFAULT_GAME_CONFIG.moves.ai.ev.enabled, bodies: DEFAULT_GAME_CONFIG.run.bodies.enabled, legalBlocks: DEFAULT_GAME_CONFIG.next.ki.returns.block.noneInTheBack, ownMoves: DEFAULT_GAME_CONFIG.moves.ai.ev.record.enabled, overtimeTry: DEFAULT_GAME_CONFIG.clock.overtime.tryDecides, noLateKick: DEFAULT_GAME_CONFIG.clock.noKickAfterTime, lastBall: DEFAULT_GAME_CONFIG.specialTeams.fourthDown.overtimeLastBall });
    // The third switch-on (2026-12-27, docs/decisions/switch_on_3.md): the one expected-points table is a league switch, written out too, and on as shipped.
    expect(UNSAID.game.oneEp).toBeUndefined();
    expect(said.config.game.oneEp).toEqual(DEFAULT_ONE_EP);
    expect(said.config.game.oneEp).not.toBe(DEFAULT_ONE_EP);
    expect(DEFAULT_ONE_EP.enabled).toBe(true);
    // As shipped since 2026-12-27: the check, the end of a half and the conditions on; since 2026-12-28 (docs/decisions/switch_on_4.md) contact, moves by expected points and real bodies too; since 2026-12-29 (docs/decisions/kick_returns.md) the kicking, and no block in the back on a return; the engine-run defenders' ball play off.
    expect([DEFAULT_LINE_CHECK_CONFIG.enabled, DEFAULT_LATE_CONFIG.enabled, DEFAULT_CONDITIONS_CONFIG.enabled, DEFAULT_KICKING_CONFIG.enabled, DEFAULT_GAME_CONFIG.next.du.ai.enabled]).toEqual([true, true, true, true, false]);
    expect([DEFAULT_GAME_CONFIG.moves.contact.enabled, DEFAULT_GAME_CONFIG.moves.ai.ev.enabled, DEFAULT_GAME_CONFIG.run.bodies.enabled, DEFAULT_GAME_CONFIG.next.ki.returns.block.noneInTheBack, DEFAULT_GAME_CONFIG.moves.ai.ev.record.enabled]).toEqual([true, true, true, true, true]);
    // Since 2026-12-30: overtime waits for a try that can still tie or win it.
    // No kickoff is run back once a half's time is gone, and a computer team behind in overtime keeps the ball.
    expect([DEFAULT_GAME_CONFIG.clock.overtime.tryDecides, DEFAULT_GAME_CONFIG.clock.noKickAfterTime, DEFAULT_GAME_CONFIG.specialTeams.fourthDown.overtimeLastBall]).toEqual([true, true, true]);
    expect(configOfSnapshot(said)).toBe(said.config);
    // A league a season in, every Next feature on in the engine (the switches read it): each of them moves its games.
    const w1 = logged.world!, FULL = { ...TINY, game: { ...TINY.game, engine: { ...TINY.game.engine, ...NEXT_ALL_ON } } };
    const offOf = <T extends { enabled: boolean }>(d: T): T => ({ ...d, enabled: false });
    const OFF = { lineCheck: offOf(DEFAULT_LINE_CHECK_CONFIG), late: offOf(DEFAULT_LATE_CONFIG), conditions: offOf(DEFAULT_CONDITIONS_CONFIG), kicking: offOf(DEFAULT_KICKING_CONFIG) };
    // The one table was off then as well (a league switch a snapshot from then does not state): the league before states it off.
    const ONE_OFF = offOf(DEFAULT_ONE_EP);
    const on = allOnRows(), ENGINE_OFF = { moves: { contact: { enabled: false }, ai: { ev: { enabled: false, record: { enabled: false } } } }, run: { bodies: { enabled: false } }, next: { ki: { returns: { block: { noneInTheBack: false } } } }, clock: { overtime: { tryDecides: false }, noKickAfterTime: false }, specialTeams: { fourthDown: { overtimeLastBall: false } } };
    const off = rowsOf({ ...FULL, game: { ...FULL.game, ...OFF, oneEp: ONE_OFF, engine: deepMerge(FULL.game.engine as never, ENGINE_OFF as never) } });
    expect(on).not.toBe(off);
    for (const one of [{ lineCheck: OFF.lineCheck }, { late: OFF.late }, { conditions: OFF.conditions }, { kicking: OFF.kicking }, { oneEp: ONE_OFF }]) expect(rowsOf({ ...FULL, game: { ...FULL.game, ...one } }), Object.keys(one)[0]).not.toBe(on);
    // The snapshot as one taken before would be: none of the four stated, no engine defaults (and no one table).
    // Defenses that evolve: written when on, and a snapshot that doesn't state them is never played with them on.
    const evolves = { ...FULL, game: { ...FULL.game, defenseEvo: { ...DEFAULT_DEFENSE_EVO, enabled: true } } };
    expect(configOfSnapshot(snapshotOf(w1, evolves)).game.defenseEvo).toEqual(evolves.game.defenseEvo);
    expect(configOfSnapshot({ ...snapshotOf(w1, FULL), config: { ...FULL, game: { ...FULL.game, defenseEvo: undefined as never } } }).game.defenseEvo?.enabled ?? false).toBe(false);
    const snap = snapshotOf(w1, FULL), { lineCheck: _c, late: _l, conditions: _w, kicking: _k, oneEp: _p, ...game } = snap.config.game, { engineDefaults: _e, ...rest } = snap;
    const old = JSON.parse(JSON.stringify({ ...rest, config: { ...snap.config, game } }));
    const cfg = configOfSnapshot(old);
    expect([cfg.game.lineCheck, cfg.game.late, cfg.game.conditions, cfg.game.kicking]).toEqual([OFF.lineCheck, OFF.late, OFF.conditions, OFF.kicking]);
    expect(cfg.game.oneEp).toEqual(ONE_OFF);
    // One taken between the second switch-on and the third (it says how the defenders stood, nothing of the table) is the same.
    expect(configOfSnapshot({ ...old, engineDefaults: { duAi: false } }).game.oneEp).toEqual(ONE_OFF);
    // Of the engine defaults it does not state, the defenders' ball play was off, as it is today; the contact physics, moves by expected points
    // and real bodies were off and are on today, and so was no block in the back on a return: they are laid over its engine overrides, which stand otherwise.
    expect(cfg.game.engine).toEqual(deepMerge(old.config.game.engine as never, ENGINE_OFF as never));
    // Its in-game read was stated, and stays as it said.
    expect(cfg.game.ingame).toEqual(snap.config.game.ingame);
    expect(JSON.stringify(regenerateSeason(old))).toBe(off);
    expect(JSON.stringify(regenerateSeason(JSON.parse(JSON.stringify(snap))))).toBe(on);
    // A snapshot that says the engine default stood otherwise than today's (the defenders' ball play on) has it laid over
    // its engine overrides; overrides that say for themselves are left as they are.
    type Du = { next: { du: { enabled: boolean; ai?: { enabled: boolean } } } };
    const other = { ...old, engineDefaults: { duAi: !DEFAULT_GAME_CONFIG.next.du.ai.enabled } };
    expect((configOfSnapshot(other).game.engine as Du).next.du).toEqual({ enabled: true, ai: { enabled: !DEFAULT_GAME_CONFIG.next.du.ai.enabled } });
    const own = { ...other, config: { ...old.config, game: { ...old.config.game, engine: { ...old.config.game.engine, next: { ...old.config.game.engine.next, du: { enabled: true, ai: { enabled: DEFAULT_GAME_CONFIG.next.du.ai.enabled } } } } } } };
    expect((configOfSnapshot(own).game.engine as Du).next.du.ai!.enabled).toBe(DEFAULT_GAME_CONFIG.next.du.ai.enabled);
  }, 480_000);

  it('a snapshot always states one worth; one that does not (taken before it was on by default) plays its offseasons again with it off, and the field off is the default off', () => {
    // Written out, whatever the config left to the default (on as shipped).
    expect(TINY.oneWorth).toBeUndefined();
    expect(DEFAULT_USAGE_CONFIG.oneWorth).toEqual({ enabled: true, maxDraftPoints: 7 });
    const said = snapshotOf(w0, TINY), OFF = { ...DEFAULT_USAGE_CONFIG.oneWorth, enabled: false };
    expect(said.config.oneWorth).toEqual(DEFAULT_USAGE_CONFIG.oneWorth);
    expect(said.config.oneWorth).not.toBe(DEFAULT_USAGE_CONFIG.oneWorth);
    expect(snapshotOf(w0, { ...TINY, oneWorth: OFF }).config.oneWorth).toEqual(OFF);
    expect(configOfSnapshot(said)).toBe(said.config);
    // As one taken before the second switch-on would be: no one worth, no say for a man whose deal ends, nobody taught, no rare bodies, no engine defaults (the league's own switches too).
    const { lineCheck: _c, late: _l, conditions: _w, kicking: _k, ...game } = said.config.game, { engineDefaults: _e, ...rest } = said, { oneWorth: _o, stay: _s, mentor: _m, freaks: _f, ...config } = said.config;
    const old = JSON.parse(JSON.stringify({ ...rest, config: { ...config, game } }));
    expect(configOfSnapshot(old).oneWorth).toEqual(OFF);
    // One taken after the switch-on and before snapshots stated it (it carries the engine defaults): on, as shipped then.
    const between = JSON.parse(JSON.stringify({ ...said, config }));
    expect(configOfSnapshot(between).oneWorth).toEqual({ enabled: true, maxDraftPoints: 7 });
    expect(configOfSnapshot(between).game).toEqual(said.config.game);
    // A year of the league (the season's film of who played where is read in its offseason): one worth moves the league it leaves.
    // In a league where it does: in about half of leagues this small it changes nothing, and since overtime waits for its
    // try (2026-12-30) the file's own league (seed 21) is one of those.
    // Its summer is played with no say for a man whose deal ends (`stay`), nobody taught (`mentor`) and no rare bodies drafted (`freaks`): they move the same signings one worth does, and this is about one worth. Defenses that evolve are off for the same reason.
    const ALONE = { ...TINY, game: { ...TINY.game, defenseEvo: { ...DEFAULT_DEFENSE_EVO, enabled: false } }, stay: { ...DEFAULT_STAY_CONFIG, enabled: false }, mentor: { ...DEFAULT_MENTOR_CONFIG, enabled: false }, freaks: { ...DEFAULT_FREAK_CLASS_CONFIG, enabled: false } }, wd = start(22), saidOf = JSON.parse(JSON.stringify(snapshotOf(wd, ALONE)));
    const on = JSON.stringify(simYear(wd, ALONE)), off = JSON.stringify(simYear(wd, { ...ALONE, oneWorth: OFF }));
    expect(off).not.toBe(on);
    expect(JSON.stringify(simYear(wd, { ...ALONE, oneWorth: { ...DEFAULT_USAGE_CONFIG.oneWorth } }))).toBe(on);
    expect(JSON.stringify(simYear(wd, configOfSnapshot(saidOf)))).toBe(on);
    // The field off is exactly the league with the default itself off (how it stood before the switch-on).
    const shipped = DEFAULT_USAGE_CONFIG.oneWorth.enabled;
    try {
      DEFAULT_USAGE_CONFIG.oneWorth.enabled = false;
      expect(JSON.stringify(simYear(wd, ALONE))).toBe(off);
    } finally { DEFAULT_USAGE_CONFIG.oneWorth.enabled = shipped; }
    // So a snapshot that states nothing plays its year on under its own settings: one worth off (its game switches stated as the league's here).
    expect(JSON.stringify(simYear(saidOf.world, { ...configOfSnapshot(old), game: ALONE.game }))).toBe(off);
  }, 480_000);

  it('a season played before the end-of-game fixes replays as it was played, its own expected-points film and all', () => {
    const C = DEFAULT_GAME_CONFIG.clock, O = C.overtime, shipped = O.tryDecides, kicked = C.noKickAfterTime, F = DEFAULT_GAME_CONFIG.specialTeams.fourthDown, last = F.overtimeLastBall, w1 = logged.world!;
    expect(w1.adapt?.epKey).toBeDefined();
    // The plays and the finals (a game's row also states the overrides it was replayed under).
    const said = (wh: Warehouse): string => JSON.stringify([wh.plays, wh.games.map((g) => g.final)]);
    let was: string, snap: ReturnType<typeof snapshotOf>;
    try {
      O.tryDecides = false;
      C.noKickAfterTime = false;
      F.overtimeLastBall = false;
      was = said(unpackWarehouse(JSON.parse(rowsOf(TINY)) as PackedWarehouse));
      snap = snapshotOf(w1, TINY);
    } finally { O.tryDecides = shipped; C.noKickAfterTime = kicked; F.overtimeLastBall = last; }
    // As one taken then: it does not say how the rule stood.
    const { overtimeTry, noLateKick, lastBall, ...then } = snap.engineDefaults!;
    expect([overtimeTry, noLateKick, lastBall]).toEqual([false, false, false]);
    const again = regenerateSeason(JSON.parse(JSON.stringify({ ...snap, engineDefaults: then })));
    expect(said(unpackWarehouse(again))).toBe(was);
  }, 240_000);

  it('a snapshot from another engine is refused', () => {
    expect(() => regenerateSeason({ ...snapshotOf(w0, TINY), engineVersion: 'old' })).toThrow(/engine/);
  });

  it('an export file round-trips and a damaged one is refused', () => {
    const y = w0.franchise.clock.year, e = seasonExport('league-21', y, rows, snapshotOf(w0, TINY));
    expect(e.engineVersion).toBe(PLAY_LOG.engineVersion);
    expect(exportName(e)).toBe(`league-21-season-${y}.plays.json`);
    const back = readSeasonExport(JSON.parse(JSON.stringify(e)));
    expect(back.ok).toBe(true);
    expect(readSeasonExport({ ...e, kind: 'x' }).ok).toBe(false);
    expect(readSeasonExport({ ...e, rows: { ...rows, plays: 'AAAA' } }).ok).toBe(false);
    expect(readSeasonExport({ ...e, rows: null, snapshot: null }).ok).toBe(false);
    expect(readSeasonExport({ ...e, world: '../x' }).ok).toBe(false);
  });

  it('the CSV has a decoded line per play', () => {
    const wh = unpackWarehouse(rows), csv = playsCsv(wh).trimEnd().split('\n');
    expect(csv[0]).toBe(CSV_COLUMNS.join(','));
    expect(csv.length).toBe(wh.plays.length + 1);
    const first = csv[1]!.split(',');
    expect(first.length).toBe(CSV_COLUMNS.length);
    expect(first[CSV_COLUMNS.indexOf('season')]).toBe(String(logged.season.year));
    expect(['scrimmage', 'twoPoint']).toContain(first[CSV_COLUMNS.indexOf('kind')]);
  });
});
