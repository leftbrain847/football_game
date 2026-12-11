/**
 * Edits made while a franchise year is in progress never move games already played (J, 2026-12-11): a depth chart
 * or a rule changed between weeks, then the sim picks the year up. Played and simmed weeks stay as recorded; a chart
 * edit plays from the next game; a rule waits for the next season (the rulebook's timing); the same save with the
 * same edit gives the same future.
 */
import { describe, expect, it } from 'vitest';
import { emptyBox, setDepthSlot, type FranchiseState } from '../../src/franchise';
import { checkpointIn, leagueOf, leagueRulesOf, pendingRules, rulesWait, usableCheckpoint, yearRules, yearWorld, type WeekPart } from '../../src/league';
import { carryYear, CHECKPOINT_KEY } from '../../src/league/store/rewind';
import { withLeague } from '../../src/league/saved';
import { withRules } from '../../src/league/rulebook';
import { seasonView, withPlayed } from '../../src/league/myseason';
import { simSeasons, type SimOptions, type SimSink } from '../../src/client/league/sim';
import { playedGameOf } from '../../src/client/franchise/season';
import { jobBase, yearNow } from '../../src/client/franchise/league_run';
import { mine, TINY } from './sim_fixtures';

/** A leg of the sim to `week`'s start (null: the season through), saved after every week, as the sim job runs it. */
async function leg(state: FranchiseState, week: number | null, o: SimOptions = {}): Promise<FranchiseState> {
  let cur = state;
  const stop = week === null ? undefined : { year: state.clock.year, team: state.userTeamId!, week };
  await simSeasons(state, 1, () => {}, async (f) => { cur = f; }, { config: TINY, workers: 0, onWeek: async (f) => { cur = f; }, ...(stop ? { stop } : {}), ...o }).done;
  return cur;
}

const weeks = (s: FranchiseState, f: (w: number) => boolean): string => JSON.stringify(checkpointIn(s)!.season.games.filter((g) => f(g.week ?? 0)));

/** The person's depth chart, one slot turned around (as the depth chart screen saves it). */
function depthEdit(s: FranchiseState): FranchiseState {
  const me = s.userTeamId!, slots = s.depthCharts[me]!.slots as Record<string, string[]>;
  const slot = Object.keys(slots).find((k) => (slots[k]?.length ?? 0) > 1)!;
  return setDepthSlot(s, me, slot as Parameters<typeof setDepthSlot>[2], [...slots[slot]!].reverse());
}
/** Three downs, confirmed on the Rules tab (src/client/league/rules.ts). */
const ruleEdit = (s: FranchiseState): FranchiseState => { const l = leagueOf(s)!; return withLeague(s, { ...l, rules: withRules(l.rules, { downs: 3 }) }); };

/** The plays store, in memory; `drop`: a week whose log never got stored. */
function memSink(drop: number | null): SimSink {
  const parts: WeekPart[] = [];
  return {
    state: async () => ({ names: {}, seasons: [] }) as never, lastSnapshot: async () => null, snapshot: async () => {},
    week: async (_y, p) => { if (p.week !== drop) parts.push(p); }, parts: async () => [...parts], season: async () => {},
  };
}

describe('edits during a franchise year never move games already played', () => {
  it('a depth chart edit plays from the next game; a rule waits for next season; both the same every time', async () => {
    const y2 = await leg(mine(), null);
    const at2 = await leg(y2, 3), year = at2.clock.year;
    expect(checkpointIn(at2)!.week).toBe(2);
    const control = await leg(at2, 4);

    // The depth chart, saved straight to the file (no host re-stamping its checkpoint first).
    const d = depthEdit(at2);
    expect(usableCheckpoint(d)).toBeNull();
    const d3 = await leg(d, 4);
    expect(checkpointIn(d3)!.week).toBe(3);
    expect(weeks(d3, (w) => w <= 2)).toBe(weeks(control, (w) => w <= 2));
    expect(weeks(d3, (w) => w === 3)).not.toBe(weeks(control, (w) => w === 3));
    expect(JSON.stringify(await leg(depthEdit(at2), 4))).toBe(JSON.stringify(d3));

    // A rule: the year keeps the rules it began with, its checkpoint still fits, and the rule starts next season.
    const r = ruleEdit(at2);
    expect(rulesWait(r)).toBe(true);
    expect(usableCheckpoint(r)).not.toBeNull();
    expect(yearWorld(r).rules).toEqual(leagueOf(at2)!.rules);
    expect(yearNow(r, TINY)!.ruled.game).toEqual(yearNow(at2, TINY)!.ruled.game);
    // Games on the screen (an away game on its own loop, the designer's legality, a rep) play the year's rules too.
    const away = seasonView(at2, at2.userTeamId!, TINY).mine ?? { engine: undefined };
    expect(yearRules(r)).toEqual(leagueOf(at2)!.rules);
    expect(jobBase(r, away, TINY)).toEqual(jobBase(at2, away, TINY));
    expect(jobBase(r, away, TINY).sport.series.downsPerSeries).not.toBe(3);
    expect(leagueRulesOf(r)).toEqual(leagueRulesOf(at2));
    const r3 = await leg(r, 4);
    expect(weeks(r3, (w) => w <= 3)).toBe(weeks(control, (w) => w <= 3));
    expect(JSON.stringify(checkpointIn(r3)!.season.players)).toBe(JSON.stringify(checkpointIn(control)!.season.players));
    expect(pendingRules(r3)).toEqual(leagueOf(r)!.rules);
    const end = await leg(r3, null), endControl = await leg(control, null);
    const h = leagueOf(end)!.history.at(-1)!;
    expect(h.year).toBe(year);
    expect(JSON.stringify(h)).toBe(JSON.stringify(leagueOf(endControl)!.history.at(-1)));
    expect(leagueOf(end)!.rules).toEqual(leagueOf(r)!.rules);
    expect(leagueOf(endControl)!.rules).toEqual(leagueOf(at2)!.rules);
    expect(rulesWait(end)).toBe(false);
  }, 600_000);

  it('a week missing from the plays store: a changed file keeps its games, on every leg; an unchanged one replays to the same games', async () => {
    const y2 = await leg(mine(), null);
    const s2 = await leg(y2, 3, { sink: memSink(1) }), from = checkpointIn(s2)!.from;
    expect(from).toBe(checkpointIn(s2)!.check);
    const edited = await leg(depthEdit(s2), 4, { sink: memSink(1) });
    expect(weeks(edited, (w) => w <= 2)).toBe(weeks(s2, (w) => w <= 2));
    // As the hub does it: the edit stamped into the checkpoint (`carryYear`) before the sim runs, over two legs.
    const sink = memSink(1), stamped = carryYear(depthEdit(s2));
    expect(usableCheckpoint(stamped)).not.toBeNull();
    expect(checkpointIn(stamped)!.from).toBe(from);
    const leg1 = await leg(stamped, 4, { sink });
    expect(checkpointIn(leg1)!.from).toBe(from);
    expect(checkpointIn(leg1)!.check).not.toBe(from);
    const leg2 = await leg(carryYear(leg1), 5, { sink });
    expect(weeks(leg1, (w) => w <= 2)).toBe(weeks(s2, (w) => w <= 2));
    expect(weeks(leg2, (w) => w <= 3)).toBe(weeks(leg1, (w) => w <= 3));
    const same = await leg(s2, 4, { sink: memSink(1) }), plain = await leg(s2, 4);
    expect(weeks(same, (w) => w <= 3)).toBe(weeks(plain, (w) => w <= 3));
  }, 600_000);

  it('a game you played stays as you played it after a depth chart edit', async () => {
    const y2 = await leg(mine(), null);
    let s = await leg(y2, 2);
    const me = s.userTeamId!;
    for (let i = 0; i < 3 && !seasonView(s, me, TINY).mine; i++) s = await leg(s, seasonView(s, me, TINY).season.week + 2);
    const job = seasonView(s, me, TINY).mine!;
    expect(job).toBeTruthy();
    const g = playedGameOf(s, job, me, [41, 3], emptyBox(), 0);
    const after = await leg(depthEdit(withPlayed(s, g)), job.week! + 2);
    const line = checkpointIn(after)!.season.games.find((x) => x.week === job.week && x.home === job.home && x.away === job.away)!;
    expect(line.score).toEqual(g.score);
  }, 600_000);

  it('a checkpoint\'s rulebook or start check that isn\'t one is read as a save from before them', () => {
    const f = mine(), cp = { kind: 'year-checkpoint', v: 1, year: f.clock.year, week: 1, season: {}, check: 1 };
    const at = (extra: object): FranchiseState => ({ ...f, extra: { ...f.extra, [CHECKPOINT_KEY]: { ...cp, ...extra } } });
    expect(checkpointIn(at({ rules: 'x', from: 'y' }))).toEqual(cp);
    expect(checkpointIn(at({ rules: [1], from: 7 }))).toEqual({ ...cp, from: 7 });
    expect(checkpointIn(at({ rules: { a: 1 }, from: null }))).toEqual({ ...cp, rules: { a: 1 } });
    expect(rulesWait(at({ rules: 'x' }))).toBe(false);
  });
});
