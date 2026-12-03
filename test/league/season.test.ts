import { describe, expect, it } from 'vitest';
import { POSITIONS } from '../../src/franchise';
import { DEFAULT_ROSTER_CONFIG } from '../../src/franchise/config';
import { applyWeek, gameSeed, newSeason, newWorld, nextWeekGames, pairings, playGame, playPlayoffs, playWeek, rankTeams, regularSeasonOver, simYear, type LeagueSeason } from '../../src/league';
import { SMALL, smallFranchise } from './fixtures';

const f = newWorld(smallFranchise()).franchise;
const [home, away] = f.league.teams.map((t) => t.id) as [string, string];

describe('playGame', () => {
  const g = playGame(f, home, away, 5, { config: SMALL.game });
  it('is the same game for the same seed', () => {
    expect(playGame(f, home, away, 5, { config: SMALL.game })).toEqual(g);
  });
  it('names the winner from the score, and every stat line is a player of one of the two teams', () => {
    const [h, a] = g.score;
    expect(g.winner).toBe(h > a ? home : a > h ? away : null);
    const mine = new Set([...f.rosters[home]!.active, ...f.rosters[away]!.active]);
    for (const id of Object.keys(g.box.lines)) expect(mine.has(id)).toBe(true);
  });
  it('tapes every snap once: by play, by defensive call', () => {
    const n = (r: Record<string, number[]>) => Object.values(r).reduce((x, l) => x + l[0]!, 0);
    expect(n(g.tape.plays)).toBe(g.plays);
    expect(n(g.tape.defense)).toBe(g.plays);
    expect(g.calls[0].run + g.calls[0].pass + g.calls[1].run + g.calls[1].pass).toBe(g.plays);
  });
});

describe('season', () => {
  it('a week comes out the same whatever order its results arrive in', () => {
    const s = newSeason(f, SMALL);
    const res = nextWeekGames(s).map((x) => playGame(f, x.home, x.away, gameSeed(f, s.year, x.id), { config: SMALL.game }));
    expect(applyWeek(f, s, [...res].reverse())).toEqual(applyWeek(f, s, res));
    expect(applyWeek(f, s, res)).toEqual(playWeek(f, s, SMALL));
  });
  it('plays every scheduled game, and records add up', () => {
    let s: LeagueSeason = newSeason(f, SMALL);
    while (!regularSeasonOver(s)) s = playWeek(f, s, SMALL);
    expect(s.games).toHaveLength(s.schedule.games.length);
    const r = Object.values(s.records);
    expect(r.reduce((a, x) => a + x.w, 0)).toBe(r.reduce((a, x) => a + x.l, 0));
    expect(r.reduce((a, x) => a + x.pf, 0)).toBe(r.reduce((a, x) => a + x.pa, 0));
    const ranked = rankTeams(f, s, Object.keys(s.records));
    const share = (id: string) => { const x = s.records[id]!; return (x.w + x.t / 2) / Math.max(1, x.w + x.l + x.t); };
    for (let i = 1; i < ranked.length; i++) expect(share(ranked[i - 1]!)).toBeGreaterThanOrEqual(share(ranked[i]!));
    const p = playPlayoffs(f, s, SMALL);
    expect(p.seeds![0]).toHaveLength(4);
    expect(p.playoffs).toHaveLength(3);
    expect(p.seeds![0]).toContain(p.champion);
    for (const g of p.playoffs) expect(g.score[0]).not.toBe(g.score[1]);
  });
});

describe('pairings', () => {
  it('byes sit, the rest play highest against lowest, an odd one out sits', () => {
    expect(pairings(['a', 'b', 'c', 'd', 'e', 'f', 'g'], 1)).toEqual({ games: [['b', 'g'], ['c', 'f'], ['d', 'e']], sit: ['a'] });
    expect(pairings(['a', 'b', 'c'], 0)).toEqual({ games: [['b', 'c']], sit: ['a'] });
  });
});

describe('a year of a league that runs itself', () => {
  const w0 = newWorld(smallFranchise(3));
  const w1 = simYear(w0, SMALL);
  it('writes the season into the history and moves the clock on', () => {
    expect(w1.history).toHaveLength(1);
    expect(w1.history[0]!.champion).not.toBeNull();
    expect(w1.franchise.clock.year).toBe(w0.franchise.clock.year + 1);
  });
  it('drafts a rookie class, ages everyone, and leaves every roster legal', () => {
    const h = w1.history[0]!;
    expect(h.moves.drafted).toBe(7 * 8);
    expect(h.moves.retired).toBeGreaterThan(0);
    for (const t of w1.franchise.league.teams) {
      const r = w1.franchise.rosters[t.id]!;
      expect(r.active.length).toBeLessThanOrEqual(DEFAULT_ROSTER_CONFIG.activeMax);
      expect(r.practice.length).toBeLessThanOrEqual(DEFAULT_ROSTER_CONFIG.practiceMax);
      for (const pos of POSITIONS) expect(r.active.filter((id) => w1.franchise.players[id]!.position === pos).length).toBeGreaterThanOrEqual(DEFAULT_ROSTER_CONFIG.positionMins[pos] ?? 0);
      for (const id of [...r.active, ...r.practice]) expect(w1.franchise.players[id]).toBeDefined();
    }
    const kept = w0.franchise.players[Object.keys(w0.franchise.players).find((id) => w1.franchise.players[id])!]!;
    expect(w1.franchise.players[kept.id]!.experience).toBe(kept.experience + 1);
  });
});
