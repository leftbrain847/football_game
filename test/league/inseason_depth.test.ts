/**
 * In-season depth charts (src/league/usage/inseason.ts; J, 2026-12-06): after each regular-season week an adaptive
 * staff reads its film (career plus the season so far) and may promote a backup or move a man across positions for
 * the next week, held to `UsageConfig.inSeason`: enough film, a margin, at most one change a team a week, a change
 * stands `holdWeeks`, pins always win, the hurt never get the job. The season carries the charts, the games play them,
 * the ledger and careers keep them; a standard league never changes a chart in season. The worker path and a resumed
 * year are held to `simYear` in test/league/runner.test.ts. `LONG=1` adds the report: an 8-team adaptive league with
 * full-length games, 14 games a season, 3 seasons: changes a team a season by kind.
 */
import { describe, expect, it } from 'vitest';
import { pinPlayer, type FranchiseState, type PlayerId, type TeamId } from '../../src/franchise';
import { DEPTH_SLOT_SPECS, type DepthSlot } from '../../src/franchise/depth';
import { DEFAULT_LEAGUE_SIM_CONFIG, emptyTape, newSeason, newWorld, playJob, weekJobs, weekStep, type LeagueSeason } from '../../src/league';
import { chartInWeek, transactionsOf } from '../../src/league/transactions';
import { DEFAULT_USAGE_CONFIG } from '../../src/league/usage/config';
import { usageScore } from '../../src/league/usage/depth';
import { inSeasonDepth, teamWeek, weekModel, withCharts } from '../../src/league/usage/inseason';
import { depthNote, depthText } from '../../src/league/almanac';
import { depthNotes } from '../../src/league/history';
import { depthMoments, depthMoves } from '../../src/league/usage/notes';
import { emptyUsage, type UsageTape } from '../../src/league/usage/record';
import type { SeasonInjury } from '../../src/league/injury';
import { SMALL, smallFranchise } from './fixtures';
import { inSeasonReport } from './usage_measure';

const LONG = !!process.env.LONG;

const f0 = smallFranchise(31), team = f0.league.teams[0]!.id;
const chart = f0.depthCharts[team]!.slots;
const startsOnSide = (id: PlayerId, side: string, but: DepthSlot): boolean => (Object.keys(chart) as DepthSlot[]).some((s) => s !== but && DEPTH_SLOT_SPECS[s].side === side && chart[s][0] === id);

// The slot whose backup is closest to its starter on ratings (and starts nowhere else on that side): the job in play.
const none = weekModel({ franchise: f0, usage: undefined }, undefined);
const [slot, a, b] = (['RB', 'X', 'Z', 'Y', 'LT', 'LG', 'C', 'RG', 'RT', 'LE', 'RE', 'LDT', 'RDT', 'MLB', 'WLB', 'CB1', 'CB2', 'FS', 'SS'] as DepthSlot[])
  .map((s) => [s, chart[s][0]!, chart[s].slice(1).find((id) => !startsOnSide(id, DEPTH_SLOT_SPECS[s].side, s))] as const)
  .filter((x): x is readonly [DepthSlot, PlayerId, PlayerId] => x[2] !== undefined)
  .sort((x, y) => (usageScore(none, team, f0.players[x[1]]!, x[0]) - usageScore(none, team, f0.players[x[2]]!, x[0])) - (usageScore(none, team, f0.players[y[1]]!, y[0]) - usageScore(none, team, f0.players[y[2]]!, y[0])))[0]!;
const side = DEPTH_SLOT_SPECS[slot].side === 'defense' ? 'd' : 'o';

/**
 * A season after `week` weeks in which the backup keeps outplaying the starter: each week the starter is on for 70
 * of the side's snaps at −0.10 a snap, the backup for 50 at +0.30 (his side's EPA with him on).
 */
function seasonAt(week: number, state: FranchiseState = f0, injuries: SeasonInjury[] = []): LeagueSeason {
  const film: UsageTape = { ...emptyUsage(), p: { [`${team}|${a}|${slot}`]: [70 * week, -700 * week], [`${team}|${b}|${slot}`]: [50 * week, 1500 * week] }, side: { [`${team}|${side}`]: [120 * week, 800 * week] } };
  return { ...newSeason(state, SMALL), week, tape: { ...emptyTape(), usage: film }, injuries };
}
const input = (state: FranchiseState = f0) => ({ franchise: state, usage: undefined });

describe('a backup who keeps outproducing the starter gets the job mid-season', () => {
  it('not before the film is there (`fromWeek`, `minOwnSnaps`); then promoted, the starter benched, one change', () => {
    expect(slot).toBeDefined();
    const I = DEFAULT_USAGE_CONFIG.inSeason;
    let first: number | null = null;
    for (let wk = 1; wk <= 8 && first === null; wk++) {
      const s = inSeasonDepth(input(), seasonAt(wk));
      if (s.depth?.length) first = wk;
      else expect(s.charts).toBeUndefined();
    }
    // The backup's 50 snaps a week reach `minOwnSnaps` in week 4 (200), and nothing moves before `fromWeek`.
    expect(first).toBe(Math.max(I.fromWeek, Math.ceil(I.minOwnSnaps / 50)));
    const s = inSeasonDepth(input(), seasonAt(first!));
    expect(s.depth).toEqual([expect.objectContaining({ week: first! + 1, team, kind: 'promote', id: b, slot, benched: a })]);
    expect(s.charts![team]!.slots[slot].slice(0, 2)).toEqual([b, a]);
    expect(s.charts![team]!.slots[slot].length).toBe(chart[slot].length);
    // The rest of the chart is as it was; only the slot's list is in the change.
    expect(Object.keys(s.depth![0]!.lists)).toEqual([slot]);
    for (const [k, ids] of Object.entries(chart)) if (k !== slot) expect(s.charts![team]!.slots[k as DepthSlot]).toEqual(ids);
  });

  it('the change stands (`holdWeeks`): the next weeks don\'t undo it or touch its men', () => {
    const wk = 4, s1 = inSeasonDepth(input(), seasonAt(wk));
    expect(s1.depth?.length).toBe(1);
    // A week on, the film now reads the other way (the old starter far better): held, nothing changes.
    const flipped: UsageTape = { ...emptyUsage(), p: { [`${team}|${a}|${slot}`]: [600, 9000], [`${team}|${b}|${slot}`]: [600, -9000] }, side: { [`${team}|${side}`]: [1200, 0] } };
    const s2 = inSeasonDepth(input(), { ...s1, week: wk + 1, tape: { ...emptyTape(), usage: flipped } });
    expect(s2.depth).toEqual(s1.depth);
    expect(s2.charts![team]!.slots[slot][0]).toBe(b);
  });

  it('pins always win: a pinned starter keeps his job; a pinned backup stays where he is', () => {
    expect(inSeasonDepth(input(pinPlayer(f0, team, a, slot, 0)), seasonAt(5, pinPlayer(f0, team, a, slot, 0))).depth ?? []).toEqual([]);
    const pb = pinPlayer(f0, team, b, slot, 1);
    expect(inSeasonDepth(input(pb), seasonAt(5, pb)).depth ?? []).toEqual([]);
  });

  it('the hurt never get the job, and a hurt starter keeps his place (the ledger sits him)', () => {
    const hurt = (id: PlayerId): SeasonInjury => ({ id, team, vs: team, tier: 'mid', kind: 'ankle', weeks: 3, y: f0.clock.year, wk: 4, left: 2, missed: 0 });
    expect(inSeasonDepth(input(), seasonAt(5, f0, [hurt(b)])).depth ?? []).toEqual([]);
    expect(inSeasonDepth(input(), seasonAt(5, f0, [hurt(a)])).depth ?? []).toEqual([]);
  });

  it('off, past the regular season or with no film: the season as it was (the same object)', () => {
    const s = seasonAt(5);
    expect(inSeasonDepth(input(), s, { ...DEFAULT_USAGE_CONFIG, inSeason: { ...DEFAULT_USAGE_CONFIG.inSeason, enabled: false } })).toBe(s);
    const bare = { ...s, tape: emptyTape() };
    expect(inSeasonDepth(input(), bare)).toBe(bare);
    const past = { ...s, week: s.schedule.weeks };
    expect(inSeasonDepth(input(), past)).toBe(past);
  });
});

describe('what a change leaves behind', () => {
  const s = inSeasonDepth(input(), seasonAt(5));
  const c = s.depth![0]!;
  it('the games play the new chart: the promoted man starts in the team\'s next game', () => {
    const ctx = { franchise: f0, game: SMALL.game, charts: s.charts! };
    const job = weekJobs(f0, s).find((j) => j.home === team || j.away === team);
    if (!job) return;
    const withChart = playJob(ctx, job), without = playJob({ franchise: f0, game: SMALL.game }, job);
    expect((withChart.snaps?.[b] ?? 0)).toBeGreaterThan(without.snaps?.[b] ?? 0);
    expect(withCharts(f0, s.charts).depthCharts[team]!.slots[slot][0]).toBe(b);
    expect(withCharts(f0, undefined)).toBe(f0);
  });
  it('transactions (promote, bench, with the week and slot) and career moments (starter, benched)', () => {
    const tx = depthMoves(s.depth, s.year);
    expect(tx).toEqual([
      { year: s.year, week: c.week, kind: 'promote', player: b, team, slot },
      { year: s.year, week: c.week, kind: 'bench', player: a, team, slot },
    ]);
    const pos = (DEPTH_SLOT_SPECS[slot].eligible as readonly string[])[0];
    const ms = depthMoments(s.depth, s.year);
    expect(ms.map(([id, m]) => [id, m.k])).toEqual([[b, 'starter'], [a, 'benched']]);
    expect(ms.every(([, m]) => 'pos' in m && typeof m.pos === 'string')).toBe(true);
    expect(pos).toBeDefined();
  });
  it('the ledger\'s weekly chart: the opening chart before the change, the new one from its week', () => {
    const d = { year: s.year, charts: { [team]: chart }, out: [[], [], [], [], [], [], []], changes: [{ week: c.week, team, lists: c.lists }] };
    expect(chartInWeek(d, team, c.week - 1)[slot]![0]).toBe(a);
    expect(chartInWeek(d, team, c.week)[slot]!.slice(0, 2)).toEqual([b, a]);
  });
});

describe('a standard league', () => {
  it('has no in-season step: its charts never change in season', () => {
    expect(weekStep(newWorld(f0))).toBeUndefined();
    expect(weekStep(newWorld(f0, { adaptive: true }))).toBeTypeOf('function');
    expect(weekStep(newWorld(f0, { adaptive: true }), { inSeason: { enabled: false } })).toBeUndefined();
    expect(DEFAULT_LEAGUE_SIM_CONFIG.inSeason).toBeUndefined();
  });
  it('transactions round-trip with their slot; rows from before it read as before', async () => {
    const { packTx, unpackTx } = await import('../../src/league/transactions');
    const t = { year: 2030, week: 5, kind: 'move' as const, player: 'p1', team: 't1' as TeamId, from: null, slot: 'RB' as DepthSlot };
    expect(unpackTx(2030, packTx(t))).toEqual(t);
    expect(packTx({ year: 2030, week: 0, kind: 'sign', player: 'p2', team: 't1' }).length).toBe(9);
    expect(transactionsOf({ tx: [], depth: [] }, 2030)).toEqual([]);
  });
});

describe('the League section', () => {
  it('a season\'s note and rows, counted from the history', () => {
    const s = inSeasonDepth(input(), seasonAt(5));
    const notes = depthNotes(f0, s);
    expect(notes).toEqual([expect.objectContaining({ wk: 6, t: team, id: b, k: 'promote', slot })]);
    expect(depthNote(notes)).toBe('In season, 1 staff changed a starter: 1 backup took the starting job.');
    expect(depthText(notes[0]!)).toMatch(new RegExp(`took over at ${slot} from `));
    expect(depthNote([])).toBeNull();
    expect(depthText({ wk: 7, t: team, id: 'x', name: 'Jo Smith', k: 'move', slot: 'RB', from: 'DE', out: 'Al Jones', trial: 1 })).toBe('Jo Smith (DE) moved to RB, ahead of Al Jones, a trial');
  });

  it('a man who lost the job earlier this season needs `undoMargin` to get it back', () => {
    const s = seasonAt(5), model = weekModel(input(), s.tape.usage);
    const r = (lost: Set<string>) => teamWeek(f0, team, model, s.year, 6, DEFAULT_USAGE_CONFIG, new Set(), lost).changes;
    const gain = usageScore(model, team, f0.players[b]!, slot) - usageScore(model, team, f0.players[a]!, slot);
    expect(r(new Set())).toHaveLength(1);
    expect(r(new Set([`${slot}|${b}`])).length).toBe(gain > DEFAULT_USAGE_CONFIG.inSeason.undoMargin ? 1 : 0);
    expect(teamWeek(f0, team, model, s.year, 6, { ...DEFAULT_USAGE_CONFIG, inSeason: { ...DEFAULT_USAGE_CONFIG.inSeason, undoMargin: gain + 1 } }, new Set(), new Set([`${slot}|${b}`])).changes).toEqual([]);
  });
});

describe('the report', () => {
  it.runIf(LONG)('an 8-team adaptive league, full-length games, 14 games, 3 seasons: changes a team a season', { timeout: 3_600_000 }, () => {
    const cfg = { ...SMALL, game: { ...SMALL.game, engine: { clock: { quarterSeconds: 900 } } }, calendar: { ...SMALL.calendar, regularSeasonWeeks: 15 }, schedule: { ...SMALL.schedule, gamesPerSeason: 14, byeWindow: { first: 4, last: 12 } } };
    const lines = inSeasonReport(3, cfg);
    // eslint-disable-next-line no-console
    console.log(lines.map((l) => JSON.stringify(l)).join('\n'));
    for (const l of lines) {
      expect(l.perTeam).toBeLessThanOrEqual(DEFAULT_USAGE_CONFIG.inSeason.maxPerWeek * (cfg.calendar.regularSeasonWeeks - DEFAULT_USAGE_CONFIG.inSeason.fromWeek));
      expect(l.flips).toBeLessThanOrEqual(l.changes / 4);
    }
    expect(lines.reduce((x, l) => x + l.changes, 0)).toBeGreaterThan(0);
  });
});
