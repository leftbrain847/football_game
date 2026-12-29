/**
 * Changes made while a franchise year is in progress apply from the next game and never move games already played
 * (J, 2026-12-11: "any rule change/ any change can be implemented at any time ... and it just impacts going forward -
 * never history"). A depth chart or a rule changed between weeks, then the sim picks the year up: played and simmed
 * games stay as recorded and replay under their own rules; the change plays from the next game; the same save with
 * the same change gives the same future.
 */
import { describe, expect, it } from 'vitest';
import { emptyBox, setDepthSlot, toggleFollow, type FranchiseState } from '../../src/franchise';
import { bracketAhead, checkOf, checkpointIn, resumeYear, withAhead, COL, isKickRow, leagueOf, pauseCheckpoint, replayPlay, rulesLog, startYear, stateCheck, stepYear, usableCheckpoint, withCheckpoint, yearWorld, type WeekPart } from '../../src/league';
import { leagueFor, withLeague } from '../../src/league/saved';
import { withRules } from '../../src/league/rulebook';
import { carryYear, CHECKPOINT_KEY, gameCheckOf } from '../../src/league/store/rewind';
import { seasonView, withPlayed } from '../../src/league/myseason';
import { simSeasons, type SimOptions, type SimSink } from '../../src/client/league/sim';
import { playedGameOf } from '../../src/client/franchise/season';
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
function depthEdit(s: FranchiseState, team = s.userTeamId!): FranchiseState {
  const me = team, slots = s.depthCharts[me]!.slots as Record<string, string[]>;
  const slot = Object.keys(slots).find((k) => (slots[k]?.length ?? 0) > 1)!;
  return setDepthSlot(s, me, slot as Parameters<typeof setDepthSlot>[2], [...slots[slot]!].reverse());
}
/** Three downs, confirmed on the Rules tab (src/client/league/rules.ts). */
const ruleEdit = (s: FranchiseState): FranchiseState => { const l = leagueOf(s)!; return withLeague(s, { ...l, rules: withRules(l.rules, { downs: 3 }) }); };

/** The plays store, in memory; `drop`: a week whose log never got stored. */
function memSink(drop: number | null = null): SimSink & { kept: WeekPart[] } {
  const kept: WeekPart[] = [];
  return {
    kept,
    state: async () => ({ names: {}, seasons: [] }) as never, lastSnapshot: async () => null, snapshot: async () => {},
    week: async (_y, p) => { if (p.week !== drop) kept.push(p); }, parts: async () => [...kept], season: async () => {},
  };
}

/**
 * Every snap row of a week's log replays bit for bit from the log alone; the downs its games were played on, kicks
 * included: a punt or field goal on the last down is that down's decision, and under three downs it comes on 3rd
 * (AW-7, J's OK 2026-12-19: with the spot rule on, week 3's one game has no 3rd-down snap, its four 3rd downs all
 * kicked; with it off, two 3rd-down snaps and three kicks. Week 1, four downs: kicks on 4th, either way).
 */
function replays(p: WeekPart): number[] {
  const downs = new Set<number>();
  p.log.plays.forEach((r, i) => {
    downs.add(r[COL.down]!);
    if (isKickRow(r)) return;
    expect(stateCheck(replayPlay(p.log, i).state), `week ${p.week} row ${i}`).toBe(r[COL.check]);
  });
  return [...downs];
}

/** The first season through, simmed once: every test that starts in the second year starts from it. */
let played: Promise<FranchiseState> | null = null;
const secondYear = (): Promise<FranchiseState> => (played ??= leg(mine(), null));
/** The second year at week 3's start, with its own copy of what a store dropping week `drop` kept on the way. */
const atWeek3 = new Map<number | null, Promise<{ state: FranchiseState; kept: WeekPart[] }>>();
async function week3(drop: number | null = null): Promise<{ state: FranchiseState; sink: ReturnType<typeof memSink> }> {
  if (!atWeek3.has(drop)) atWeek3.set(drop, (async () => { const sink = memSink(drop); return { state: await leg(await secondYear(), 3, { sink }), kept: sink.kept }; })());
  const { state, kept } = await atWeek3.get(drop)!, sink = memSink(drop);
  sink.kept.push(...structuredClone(kept));
  return { state, sink };
}

describe('changes during a franchise year apply from the next game and never move games already played', () => {
  it('a depth chart edit and a rule change mid-season: the past stays, the next game on plays them, the same every time', async () => {
    const { state: at2, sink } = await week3(), year = at2.clock.year;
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

    // A rule: from the next game, mid-season; the weeks before keep theirs, on record and in their replays.
    const before = leagueOf(at2)!.rules, r = ruleEdit(at2), after = leagueOf(r)!.rules;
    const r3 = await leg(r, 4, { sink });
    expect(weeks(r3, (w) => w <= 2)).toBe(weeks(control, (w) => w <= 2));
    expect(weeks(r3, (w) => w === 3)).not.toBe(weeks(control, (w) => w === 3));
    expect(JSON.stringify(await leg(ruleEdit(at2), 4))).toBe(JSON.stringify(r3));
    expect(checkpointIn(r3)!.eras).toEqual([{ week: 1, rules: before }, { week: 3, rules: after }]);
    const part = (w: number): WeekPart => sink.kept.filter((p) => p.week === w).at(-1)!;
    expect(Math.max(...replays(part(1)))).toBe(4);
    expect(Math.max(...replays(part(3)))).toBe(3);
    // The season's record keeps both stretches, and the rules log says when the change came in.
    const end = await leg(r3, null), h = leagueOf(end)!.history.find((x) => x.year === year)!;
    expect(h.rules).toEqual(after);
    expect(h.eras).toEqual([{ week: 1, rules: before }, { week: 3, rules: after }]);
    expect(rulesLog(leagueOf(end)!.history)[0]).toMatchObject({ year, week: 3 });
    expect(leagueOf(await leg(control, null))!.history.find((x) => x.year === year)!.eras).toBeUndefined();
  }, 900_000);

  it('a week missing from the plays store: a changed file keeps its games, on every leg; an unchanged one replays to the same games', async () => {
    const { state: s2 } = await week3(1), from = checkpointIn(s2)!.from;
    // `from` is the game check of the year's start world (`gameCheckOf`: the world less what no game reads).
    expect(from).toBe(gameCheckOf(yearWorld(s2)));
    const edited = await leg(depthEdit(s2), 4, { sink: memSink(1) });
    expect(weeks(edited, (w) => w <= 2)).toBe(weeks(s2, (w) => w <= 2));
    // As the hub does it: the edit stamped into the checkpoint (`carryYear`) before the sim runs, over two legs.
    const sink = memSink(1), stamped = carryYear(depthEdit(s2));
    expect(usableCheckpoint(stamped)).not.toBeNull();
    // The first edit marks the year changed for good: no `from`.
    expect(checkpointIn(stamped)!.from).toBeUndefined();
    const leg1 = await leg(stamped, 4, { sink });
    expect(checkpointIn(leg1)!.from).toBeUndefined();
    expect(checkpointIn(leg1)!.check).not.toBe(checkpointIn(s2)!.check);
    const leg2 = await leg(carryYear(leg1), 5, { sink });
    expect(weeks(leg1, (w) => w <= 2)).toBe(weeks(s2, (w) => w <= 2));
    expect(weeks(leg2, (w) => w <= 3)).toBe(weeks(leg1, (w) => w <= 3));
    const same = await leg(s2, 4, { sink: memSink(1) }), plain = await leg(s2, 4);
    expect(weeks(same, (w) => w <= 3)).toBe(weeks(plain, (w) => w <= 3));
  }, 900_000);

  it('a follow mid-year changes no game: with a week\'s log missing, the year still replays from week 1 to the same logs', async () => {
    const { state: s2, sink: full } = await week3(), from = checkpointIn(s2)!.from;
    const followed = carryYear(toggleFollow(s2, Object.keys(s2.players)[0]!));
    expect(checkpointIn(followed)!.check).not.toBe(checkpointIn(s2)!.check);
    expect(checkpointIn(followed)!.from).toBe(from);
    // The store as it stands, week 1's log gone.
    const gap = memSink();
    gap.kept.push(...full.kept.filter((p) => p.week !== 1));
    const after = await leg(followed, 4, { sink: gap });
    const week1 = gap.kept.filter((p) => p.week === 1);
    expect(week1).toHaveLength(1);
    expect(JSON.stringify(week1[0])).toBe(JSON.stringify(full.kept.find((p) => p.week === 1)));
    expect(weeks(after, (w) => w <= 2)).toBe(weeks(s2, (w) => w <= 2));
  }, 900_000);

  it('an edit undone after a week played under it, with a week\'s log missing: the week stays as played', async () => {
    const { state: s2 } = await week3(1);
    // Every team's chart turned around, so every game of week 3 is played under the edit.
    const all = (s: FranchiseState) => s.league.teams.reduce((x, t) => depthEdit(x, t.id), s);
    const leg1 = await leg(carryYear(all(s2)), 4, { sink: memSink(1) });
    const undone = carryYear(all(leg1));
    expect(JSON.stringify(yearWorld(undone))).toBe(JSON.stringify(yearWorld(s2)));
    const back = await leg(undone, 5, { sink: memSink(1) });
    expect(weeks(back, (w) => w <= 3)).toBe(weeks(leg1, (w) => w <= 3));
  }, 900_000);

  it('a year paused part-way through the playoffs keeps the playoff games already played after an edit', async () => {
    // Four teams in: two rounds, so the year can stop after the first game.
    const cfg = { ...TINY, playoffs: { ...TINY.playoffs, perConference: 4 } }, f0 = mine(), f = withLeague(f0, leagueFor(f0)), w = yearWorld(f);
    let j = startYear(w, cfg);
    for (let i = 0; i < 10_000 && !(j.stage === 'playoffs' && j.playoffs!.played === 1); i++) j = stepYear(j);
    expect(j.stage).toBe('playoffs');
    const cp = pauseCheckpoint(j, checkOf(w))!;
    expect(cp.bracket!.results!.length).toBe(1);
    const paused = withCheckpoint(f, cp), first = cp.bracket!.games[0]!;
    const firstOf = (s: FranchiseState) => leagueOf(s)!.history.at(-1)!.playoffs[0]!;
    for (const s of [paused, depthEdit(paused), carryYear(depthEdit(paused))]) {
      expect(firstOf(await leg(s, null, { config: cfg }))).toMatchObject({ h: first.home, a: first.away, s: first.score, ot: first.ot });
    }
    // An edit, the next playoff game played under it (paused again, as the sim saves it), then the edit undone: both
    // games stay as played, though the world is the year's start again.
    // A rule (three downs), then the rules put back.
    const downs = (s: FranchiseState, n: number | null): FranchiseState => { const l = leagueFor(s); return withLeague(s, { ...l, rules: n === null ? {} : withRules(l.rules, { downs: n }) }); };
    const edited = carryYear(downs(paused, 3)), we = yearWorld(edited), held = checkpointIn(edited)!;
    let k = withAhead(resumeYear(we, cfg, held.season), bracketAhead(resumeYear(we, cfg, held.season), held.bracket!.results!)).j;
    expect(k.playoffs!.played).toBe(1);
    k = stepYear(k);
    expect(k.playoffs!.played).toBe(2);
    const keep = { ...(held.from !== undefined ? { from: held.from } : {}), ...(held.eras ? { eras: held.eras } : {}) };
    const twice = withCheckpoint(edited, pauseCheckpoint(k, checkOf(we), keep)), second = checkpointIn(twice)!.bracket!.games[1]!;
    const undone = carryYear(downs(twice, null));
    expect(JSON.stringify(yearWorld(undone))).toBe(JSON.stringify(w));
    const end = leagueOf(await leg(undone, null, { config: cfg }))!.history.at(-1)!.playoffs;
    expect(end[0]).toMatchObject({ h: first.home, a: first.away, s: first.score, ot: first.ot });
    expect(end[1]).toMatchObject({ h: second.home, a: second.away, s: second.score, ot: second.ot });
  }, 900_000);

  it('a game you played stays as you played it after a depth chart edit', async () => {
    let s = await leg(await secondYear(), 2);
    const me = s.userTeamId!;
    for (let i = 0; i < 3 && !seasonView(s, me, TINY).mine; i++) s = await leg(s, seasonView(s, me, TINY).season.week + 2);
    const job = seasonView(s, me, TINY).mine!;
    expect(job).toBeTruthy();
    const g = playedGameOf(s, job, me, [41, 3], emptyBox(), 0);
    const after = await leg(depthEdit(withPlayed(s, g)), job.week! + 2);
    const line = checkpointIn(after)!.season.games.find((x) => x.week === job.week && x.home === job.home && x.away === job.away)!;
    expect(line.score).toEqual(g.score);
  }, 900_000);

  it('a checkpoint\'s rules record or start check that isn\'t one is read as a save from before them', () => {
    const f = mine(), cp = { kind: 'year-checkpoint', v: 1, year: f.clock.year, week: 1, season: {}, check: 1 };
    const at = (extra: object): FranchiseState => ({ ...f, extra: { ...f.extra, [CHECKPOINT_KEY]: { ...cp, ...extra } } });
    expect(checkpointIn(at({ eras: 'x', from: 'y' }))).toEqual(cp);
    expect(checkpointIn(at({ eras: [{ week: 1 }], from: 7 }))).toEqual({ ...cp, from: 7 });
    expect(checkpointIn(at({ eras: [], from: 7 }))).toEqual({ ...cp, from: 7 });
    const eras = [{ week: 1, rules: {} }];
    expect(checkpointIn(at({ eras, from: null }))).toEqual({ ...cp, eras });
  });
});
