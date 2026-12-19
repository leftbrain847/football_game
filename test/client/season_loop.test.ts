import { describe, expect, it } from 'vitest';
import { draftOf, emptyBox, recordGame, isDraftDone, makePick, simRest, simToUserPick, suggestPick, availablePlayers, type FranchiseState } from '../../src/franchise';
import { moveStatsProvider } from '../../src/franchise/explore';
import { checkpointIn, leagueOf } from '../../src/league';
import { draftRoomOf, gameKey, resultOf, seasonDraftFrom, seasonView, withPlayed, withSeasonDraft, type SeasonStop } from '../../src/league/myseason';
import { openPool } from '../../src/client/league/pool';
import { simSeasons, type SimOptions, type SimResult } from '../../src/client/league/sim';
import { playedGameOf, rowWords, weekLabel } from '../../src/client/franchise/season';
import { doneWords, newSimJob, readPending, SIM_JOB, type JobEvent, type SimHost } from '../../src/client/league/job';
import { mine, standIn, TINY } from './sim_fixtures';

/** One leg of the season loop, as the sim job runs it: saved after every week and where it pauses; the season at its end. */
async function leg(state: FranchiseState, stop: Omit<SeasonStop, 'team' | 'year'> | null, o: SimOptions = {}): Promise<{ state: FranchiseState; result: SimResult }> {
  let cur = state;
  const s: SeasonStop | undefined = stop ? { year: state.clock.year, team: state.userTeamId!, ...stop } : undefined;
  const r = simSeasons(state, 1, () => {}, async (f) => { cur = f; }, { config: TINY, workers: 0, onWeek: async (f) => { cur = f; }, ...(s ? { stop: s } : {}), ...o });
  const result = await r.done;
  return { state: cur, result };
}

/** A season straight through, nothing stopping it (the League section's Sim): the league's own. */
const straight = async (o: SimOptions = {}): Promise<FranchiseState> => (await leg(mine(), null, o)).state;

/** The season loop with every game simmed: a week, to my next game, a week, the playoffs, the draft room auto-drafted. */
async function loop(o: SimOptions = {}): Promise<{ state: FranchiseState; paused: (string | undefined)[] }> {
  let s = mine();
  const paused: (string | undefined)[] = [];
  const step = async (stop: Omit<SeasonStop, 'team' | 'year'> | null): Promise<void> => { const r = await leg(s, stop, o); s = r.state; paused.push(r.result.paused); };
  await step({ week: 2 });
  const v = seasonView(s, s.userTeamId!, TINY);
  await step({ myGame: true, draft: true, ...(v.mine ? { skip: gameKey(v.mine) } : {}) });
  await step({ week: seasonView(s, s.userTeamId!, TINY).season.week + 2 });
  await step({ myGame: true, draft: true, ...(seasonView(s, s.userTeamId!, TINY).mine ? { skip: gameKey(seasonView(s, s.userTeamId!, TINY).mine!) } : {}) });
  await step({ draft: true });
  expect(seasonView(s, s.userTeamId!, TINY).stage).toBe('offseason');
  // The draft room, every pick the AI's ("To end" in the room), then the offseason runs from those picks.
  const room = simRest(draftRoomOf(s, TINY));
  s = withSeasonDraft(s, seasonDraftFrom(room, s.clock.year));
  await step({ draft: true });
  return { state: s, paused };
}

describe('the season loop', () => {
  it('a season where you sim every game, through every stop and the draft room, is the league’s own season, bit for bit', async () => {
    const base = await straight();
    const { state, paused } = await loop();
    expect(paused.slice(0, 2)).toEqual(['week', paused[1]]);
    expect(paused.at(-2)).toBe('draft');
    expect(paused.at(-1)).toBeUndefined();
    expect(JSON.stringify(state)).toBe(JSON.stringify(base));
  }, 300_000);

  it('the same with workers (the person’s games never sent to one)', async () => {
    const base = await straight();
    const { state } = await loop({ workers: 2, pool: (n) => openPool(n, standIn([])) });
    expect(JSON.stringify(state)).toBe(JSON.stringify(base));
  }, 300_000);

  it('a game you play replaces only its own result: the rest of its week is the league’s', async () => {
    // Both files to the first week with the person's game in it.
    const first = async (): Promise<FranchiseState> => {
      let s = mine();
      for (let i = 0; i < 4 && !seasonView(s, s.userTeamId!, TINY).mine; i++) s = (await leg(s, { week: seasonView(s, s.userTeamId!, TINY).season.week + 2 })).state;
      return s;
    };
    const a = await first(), v = seasonView(a, a.userTeamId!, TINY), job = v.mine!;
    expect(job).toBeTruthy();
    const me = a.userTeamId!, home = job.home === me;
    // Hurt in it: your starting QB, out three weeks (the game screen's injuries, src/league/myseason/injuries.ts).
    const qb = a.rosters[me]!.active.find((id) => a.players[id]!.position === 'QB')!, opp = home ? job.away : job.home;
    const g = { ...playedGameOf(a, job, me, [41, 3], emptyBox(), 0), injuries: [{ id: qb, team: me, vs: opp, tier: 'mid' as const, kind: 'sprained_ankle', weeks: 3, play: 10 }] };
    expect(g.score).toEqual(home ? [41, 3] : [3, 41]);
    const week = job.week!;
    const played = (await leg(withPlayed(a, g), { week: week + 1 })).state, simmed = (await leg(a, { week: week + 1 })).state;
    const lines = (s: FranchiseState) => checkpointIn(s)!.season.games.filter((x) => x.week === week);
    const mineLine = lines(played).find((x) => x.home === job.home && x.away === job.away)!;
    expect(mineLine.score).toEqual(g.score);
    const others = (s: FranchiseState) => lines(s).filter((x) => x !== undefined && !(x.home === job.home && x.away === job.away));
    expect(others(played)).toEqual(others(simmed));
    expect(others(played).length).toBeGreaterThan(0);
    // His injury is in the season's ledger, as a simmed game's would be.
    const ledger = checkpointIn(played)!.season.injuries.find((i) => i.id === qb && i.wk === week);
    expect(ledger).toMatchObject({ team: me, vs: opp, weeks: 3, kind: 'sprained_ankle' });
    expect(checkpointIn(simmed)!.season.injuries.some((i) => i.id === qb && i.wk === week && i.kind === 'sprained_ankle')).toBe(false);
    // The standings count it: a 41–3 win for you.
    expect(checkpointIn(played)!.season.records[me]!.w).toBe(v.season.records[me]!.w + 1);
  }, 300_000);

  it('a game played on the screen keeps its overtime (the screen\u2019s final says whether it went to overtime)', async () => {
    let s = mine();
    for (let i = 0; i < 4 && !seasonView(s, s.userTeamId!, TINY).mine; i++) s = (await leg(s, { week: seasonView(s, s.userTeamId!, TINY).season.week + 2 })).state;
    const me = s.userTeamId!, job = seasonView(s, me, TINY).mine!;
    expect(resultOf(playedGameOf(s, job, me, [20, 17], emptyBox(), 0, true)).overtime).toBe(true);
    expect(resultOf(playedGameOf(s, job, me, [20, 17], emptyBox(), 0)).overtime).toBe(false);
  }, 900_000);

  it('playoffs: a four-team bracket, stopping before each of your games, is still the league’s own', async () => {
    const cfg = { ...TINY, playoffs: { ...TINY.playoffs, perConference: 4, byes: 0 } };
    const base = (await leg(mine(), null, { config: cfg })).state;
    let s = mine();
    for (let i = 0; i < 20; i++) {
      const v = seasonView(s, s.userTeamId!, cfg);
      if (v.stage === 'offseason') break;
      const r = await leg(s, { myGame: true, draft: true, ...(v.mine ? { skip: gameKey(v.mine) } : {}) }, { config: cfg });
      s = r.state;
      expect(r.result.paused).toBeDefined();
    }
    expect(seasonView(s, s.userTeamId!, cfg).stage).toBe('offseason');
    // Auto-draft for me: the offseason with the AI picking for you too.
    s = (await leg(s, {}, { config: cfg })).state;
    expect(JSON.stringify(s)).toBe(JSON.stringify(base));
  }, 300_000);

  it('a run that stops at your game never plays it; the draft room’s own picks are kept', async () => {
    let s = mine();
    const r = await leg(s, { myGame: true, draft: true });
    s = r.state;
    const v = seasonView(s, s.userTeamId!, TINY);
    expect(r.result.paused).toBe('game');
    expect(v.mine).toBeTruthy();
    expect(checkpointIn(s)?.season.games.some((x) => x.home === v.mine!.home && x.away === v.mine!.away && x.week === v.mine!.week) ?? false).toBe(false);
    s = (await leg(s, { draft: true })).state;
    // In the draft room: at your first pick, take the AI's last choice for it instead of its first.
    let room = simToUserPick(draftRoomOf(s, TINY));
    const d = draftOf(room)!, avail = availablePlayers(d), ai = suggestPick(room)!;
    const yours = avail.filter((id) => id !== ai).at(-1)!;
    room = makePick(room, yours);
    s = withSeasonDraft(s, seasonDraftFrom(room, s.clock.year));
    // Leave and come back: the room opens where it was left.
    expect(draftOf(draftRoomOf(s, TINY))!.picks).toEqual(draftOf(room)!.picks);
    room = simRest(room);
    expect(isDraftDone(draftOf(room)!)).toBe(true);
    s = withSeasonDraft(s, seasonDraftFrom(room, s.clock.year));
    s = (await leg(s, { draft: true })).state;
    expect(s.players[yours]?.draft?.teamId).toBe(s.userTeamId);
  }, 300_000);
});

describe('the season loop through the sim job', () => {
  it('a run with a stop ends paused there (written down with its stop, so a reload stops there too)', async () => {
    const m = new Map<string, string>();
    const storage = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
    const job = newSimJob({ now: () => 0, sim: simSeasons, options: async () => ({ config: TINY, workers: 0 }), storage });
    let state = mine();
    const host: SimHost = { world: 'season-test', state: () => state, save: async (next) => { state = next; } };
    const events: JobEvent[] = [];
    job.on((e) => events.push(e));
    const stop = { year: state.clock.year, team: state.userTeamId!, week: 2 };
    expect(job.start(host, 1, stop)).toBe(true);
    expect(readPending(storage)).toEqual({ world: 'season-test', until: 1, stop });
    await job.settled();
    const done = events.find((e) => e.type === 'done');
    expect(done).toMatchObject({ type: 'done', paused: 'week', stopped: false, seasons: 0 });
    expect(job.view().note).toBe(doneWords({ seasons: 0, stopped: false, paused: 'week' }));
    expect(checkpointIn(state)!.week).toBe(1);
    expect(m.has(SIM_JOB.pendingKey)).toBe(false);
  }, 120_000);

  it('words: weeks, playoff rounds, home and away, results', () => {
    expect(weekLabel(5)).toBe('Week 5');
    expect(weekLabel(102)).toBe('Playoffs · round 2');
    const ab = (id: string): string => id.toUpperCase();
    expect(rowWords({ week: 1, kind: 'game', opponent: 'chi', home: false, result: { us: 24, them: 17, outcome: 'W', ot: true }, key: 'k', next: false }, ab)).toEqual({ what: 'at CHI', result: 'W 24–17 OT' });
    expect(rowWords({ week: 2, kind: 'bye', opponent: null, home: false, result: null, key: null, next: true }, ab)).toEqual({ what: 'Bye', result: '' });
  });

  it('a game you play counts once in a player’s career moves: the hub’s record and the league’s seasons never both', async () => {
    let s = mine();
    for (let i = 0; i < 4 && !seasonView(s, s.userTeamId!, TINY).mine; i++) s = (await leg(s, { week: seasonView(s, s.userTeamId!, TINY).season.week + 2 })).state;
    const me = s.userTeamId!, job = seasonView(s, me, TINY).mine!;
    const rb = s.rosters[me]!.active.find((id) => s.players[id]!.position === 'RB')!;
    const box = { ...emptyBox(), lines: { [rb]: { ra: 12, ry: 80, jk: 5, jkw: 3 } } };
    const before = moveStatsProvider(s, leagueOf(s)?.careers ?? {}).get(rb)?.['mvTries'] ?? 0;
    const g = playedGameOf(s, job, me, [21, 14], box, 0);
    s = withPlayed(recordGame(s, { home: job.home, away: job.away, score: g.score, box, key: g.key }), g);
    // In season: the hub's record holds it (the league's careers fold a season in at its end).
    expect(moveStatsProvider(s, leagueOf(s)?.careers ?? {}).get(rb)!['mvTries']).toBe(before + 5);
    // The season over and the offseason run: the league's careers hold it now, and it still counts once.
    s = (await leg(s, { draft: true })).state;
    s = (await leg(s, {})).state;
    expect(seasonView(s, me, TINY).year).toBe(job.season! + 1);
    const lg = leagueOf(s)!, through = lg.history.at(-1)!.year;
    expect(through).toBe(job.season);
    // The league's own count (no hub record at all) holds his 5 jukes from the game you played.
    const leagueOnly = moveStatsProvider({ ...s, extra: { ...s.extra, career: undefined } }, lg.careers).get(rb)!['mvTries']!;
    expect(lg.careers[rb]!.line.jk ?? 0).toBeGreaterThanOrEqual(5);
    // Before the fix the explorer added the hub's copy too (measured: 14 = 9 + 5).
    expect(moveStatsProvider(s, lg.careers).get(rb)!['mvTries']).toBe(leagueOnly + 5);
    expect(moveStatsProvider(s, lg.careers, undefined, through).get(rb)!['mvTries']).toBe(leagueOnly);
  }, 300_000);
});
