/** A man you follow retires: his story stays readable, hall of fame or not, and he never takes a follow from a new man. */
import { describe, expect, it } from 'vitest';
import { addMoments, careerOf, DEFAULT_CAREER_CONFIG, fullName, toggleFollow, type FranchiseState } from '../../src/franchise';
import { DEFAULT_LEAGUE_SIM_CONFIG, newSeason, newWorld, offseason, retiredFollows, type LeagueWorld } from '../../src/league';
import { faceJob } from '../../src/client/faces/plan';
import { numberNow, playedWords } from '../../src/client/franchise/retired';
import { franchiseOf, leagueOf, worldOf } from '../../src/league/saved';
import { smallFranchise } from './fixtures';

const w0 = newWorld(smallFranchise(), { adaptive: false });
const team = w0.franchise.league.teams[0]!.id, ids = w0.franchise.rosters[team]!.active;
const over = DEFAULT_LEAGUE_SIM_CONFIG.retirement.unsignedSeasons;
/** The offseason after which these men are certain to be gone. */
const gone = (f: FranchiseState, out: readonly string[], w: Partial<LeagueWorld> = {}): LeagueWorld =>
  offseason({ ...w0, ...w, franchise: f, unsigned: Object.fromEntries(out.map((id) => [id, over])) }, { ...newSeason(f), champion: null }).world;
const starter = (id: string) => [id, { k: 'starter' as const, y: 2027, pos: 'QB' as const }] as const;

describe('a followed man retires', () => {
  const [a, b, c] = ids as [string, string, string], year = w0.franchise.clock.year;
  const career = { gp: 40, seasons: 3, first: year - 2, last: year, line: { tk: 90 }, teams: [team] };
  const f = toggleFollow(toggleFollow(addMoments(w0.franchise, [starter(a), starter(b), starter(c)]), a), c);
  const w = gone(f, [a, b, c], { careers: { [a]: career, [b]: career } });

  it('keeps who he was, his numbers and his moments; one you did not follow leaves nothing', () => {
    const p = f.players[a]!;
    expect(w.franchise.players[a]).toBeUndefined();
    expect(w.kept!.find((e) => e.id === a)).toMatchObject({ name: fullName(p), pos: p.position, jersey: p.jersey, first: year - 2, last: year, gp: 40, line: { tk: 90 }, teams: [team] });
    expect(careerOf(w.franchise).players[a]!.m).toHaveLength(1);
    expect(w.kept!.some((e) => e.id === b)).toBe(false);
    expect(careerOf(w.franchise).players[b]).toBeUndefined();
    expect(w.hall).toEqual([]);
  });

  it('one who never played a league game is kept too, on the team he left', () => {
    expect(w.kept!.find((e) => e.id === c)).toMatchObject({ gp: 0, first: year, last: year, teams: [team] });
  });

  it('goes to the hall and not here when his career earns it', () => {
    const h = gone(f, [a], { careers: { [a]: { ...career, gp: DEFAULT_LEAGUE_SIM_CONFIG.history.notableGames } } });
    expect(h.hall.map((e) => e.id)).toEqual([a]);
    expect(h.kept ?? []).toEqual([]);
  });

  it('stays through a save and the offseasons after', () => {
    const saved = JSON.parse(JSON.stringify(franchiseOf(w, team))) as FranchiseState;
    expect(leagueOf(saved)!.kept).toEqual(w.kept);
    const next = worldOf(saved), later = offseason(next, { ...newSeason(next.franchise), champion: null }).world;
    expect(later.kept).toEqual(w.kept);
    expect(careerOf(later.franchise).players[a]!.m).toHaveLength(1);
  });

  it('is listed among the men you followed, with his moments and his face as he left', () => {
    const s = franchiseOf(w, team), l = leagueOf(s)!, rows = retiredFollows({ franchise: s, history: [], hall: l.hall, kept: l.kept, adapt: null }, careerOf(s).follow);
    expect(rows.map((r) => r.entry.id).sort()).toEqual([a, c].sort());
    const r = rows.find((x) => x.entry.id === a)!;
    expect(r.years).toBe(`${year - 2}–${year}`);
    expect(r.moments).toHaveLength(1);
    expect(playedWords(r)).toBe(`Played ${year - 2}–${year} · 40 games`);
    expect(playedWords(rows.find((x) => x.entry.id === c)!)).toBe('No league games on record');
    const no = f.players[a]!.jersey, now = numberNow(s, r)!, wears = s.rosters[team]!.active.map((id) => s.players[id]!).filter((p) => p.jersey === no);
    expect(now).toContain(`#${no}`);
    expect(now.startsWith('Nobody')).toBe(!wears.length && !s.rosters[team]!.practice.some((id) => s.players[id]!.jersey === no));
    const heir = s.rosters[team]!.active[0]!;
    expect(numberNow({ ...s, players: { ...s.players, [heir]: { ...s.players[heir]!, jersey: no } } }, r)).toContain(fullName(s.players[heir]!));
    expect(faceJob(s, a)!.number).toBe(f.players[a]!.jersey);
    expect(retiredFollows({ franchise: s, history: [], hall: l.hall, kept: l.kept, adapt: null }, [])).toEqual([]);
  });

  it('nobody followed: the world has nothing new in it', () => {
    expect('kept' in gone(w0.franchise, [a, b])).toBe(false);
  });
});

it('retired men you followed do not use up your follows', () => {
  const max = DEFAULT_CAREER_CONFIG.maxFollowed;
  let f = w0.franchise;
  for (const id of ids.slice(0, max)) f = toggleFollow(f, id);
  expect(toggleFollow(f, ids[max]!)).toBe(f);
  const { [ids[0]!]: _gone, ...players } = f.players;
  expect(careerOf(toggleFollow({ ...f, players }, ids[max]!)).follow).toContain(ids[max]);
});
