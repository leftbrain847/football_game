import { describe, expect, it } from 'vitest';
import { MOVE_KINDS } from '../../engine/src/config/moves';
import { generateFranchise, movesOf, moveWords, MOVE_LINE_CONFIG, type StatLine } from '../../src/franchise';
import { moveStatsProvider } from '../../src/franchise/explore';
import { COL, DEFAULT_LEAGUE_SIM_CONFIG, MCOL, MOVE_OUTCOMES, mergeWarehouses, moveNote, playGame, returnIdOf, type Warehouse } from '../../src/league';
import {
  memorySource, moveCareerLeaders, moveDecades, moveLeaders, movePeaks, moveSeries, moveSpan, MOVES_INSIGHT, playerMoves, surpriseCandidates, type PlayerSeasonRow,
} from '../../src/league/insight';

/** A few games a season of the standard league, logged, tagged by season. */
function seasons(n: number, games = 3): Warehouse[] {
  const f = generateFranchise(2027), t = f.league.teams;
  return Array.from({ length: n }, (_, s) => mergeWarehouses(Array.from({ length: games }, (_, g) => {
    const home = t[(2 * g) % t.length]!, away = t[(2 * g + 1) % t.length]!;
    return playGame(f, home.id, away.id, 9000 + s * 97 + g, { config: DEFAULT_LEAGUE_SIM_CONFIG.game, log: { season: 2030 + s, week: g } }).log!;
  })));
}

/** Brute force: tackles broken by each move on scrimmage snaps, and team games, from fact_move. */
function brute(whs: readonly Warehouse[], team?: string): { won: Record<string, number>; tries: Record<string, number>; games: number } {
  const won: Record<string, number> = {}, tries: Record<string, number> = {};
  let games = 0;
  for (const wh of whs) {
    games += team ? wh.games.filter((g) => g.home === team || g.away === team).length : wh.games.length * 2;
    for (const m of wh.moves) {
      const kind = MOVE_KINDS[m[MCOL.move]!]!, r = wh.plays[m[MCOL.play]!]!;
      if (m[MCOL.defender]! < 0 || !MOVES_INSIGHT.kinds.includes(kind) || r[COL.kind] !== 0) continue;
      const g = wh.games[r[COL.game]!]!, off = r[COL.offense] === 0 ? g.home : g.away;
      if (team && off !== team) continue;
      tries[kind] = (tries[kind] ?? 0) + 1;
      if (MOVE_OUTCOMES[m[MCOL.outcome]!] === 'beat') won[kind] = (won[kind] ?? 0) + 1;
    }
  }
  return { won, tries, games };
}

describe('insight: moves league and team, from the rollups', () => {
  const logs = seasons(3), src = memorySource({ almanac: null, logs }), rs = src.rollups();

  it('a span sums the seasons and matches fact_move, per team game', () => {
    const s = moveSpan(rs, 2030, 2032)!, b = brute(logs);
    expect(s.games).toBe(b.games);
    for (const k of s.kinds) {
      expect(k.won).toBe(b.won[k.move] ?? 0);
      expect(k.tries).toBe(b.tries[k.move] ?? 0);
      expect(k.perGame).toBeCloseTo((b.won[k.move] ?? 0) / b.games, 10);
    }
    expect(s.won).toBeGreaterThan(0);
    const team = logs[0]!.games[0]!.home, tb = brute(logs, team), ts = moveSpan(rs, 2030, 2032, { team })!;
    expect(ts.games).toBe(tb.games);
    expect(ts.kinds.map((k) => k.won)).toEqual(ts.kinds.map((k) => tb.won[k.move] ?? 0));
  });

  it('series and decades sum the same seasons', () => {
    const s = moveSeries(rs), d = moveDecades(rs, {}, { ...MOVES_INSIGHT, decade: 2 });
    expect(s.seasons).toEqual([2030, 2031, 2032]);
    expect(d.map((x) => [x.from, x.to])).toEqual([[2030, 2031], [2032, 2032]]);
    expect(d[0]!.won).toBe(moveSpan(rs, 2030, 2031)!.won);
    for (let i = 0; i < 3; i++) expect(s.total[i]).toBeCloseTo(moveSpan(rs, 2030 + i, 2030 + i)!.won / moveSpan(rs, 2030 + i, 2030 + i)!.games, 10);
    // A rollup from before moves were indexed reads as nothing, not zero.
    expect(moveSeries([{ ...rs[0]!, moves: undefined }]).total).toEqual([null]);
  });

  it('peaks are counted facts: the season with the most a game, against the median', () => {
    const s = moveSeries(rs);
    for (const f of movePeaks(rs)) {
      const k = s.kinds.find((x) => x.move === f.move)!, vals = k.perGame.filter((v): v is number => v !== null);
      expect(f.season).toBe(s.seasons[k.perGame.indexOf(Math.max(...vals))]);
      expect(f.text).toContain(String(f.season));
    }
  });
});

describe('insight: move leaders and a player\'s moves, from the player lines', () => {
  const row = (season: number, id: string, o: Partial<PlayerSeasonRow>): PlayerSeasonRow => ({ season, player_id: id, player_name: `P ${id}`, position: 'RB', recent_team: 'T1', games: 10, ...o });
  const lines = [
    { season: 1, rows: [row(1, 'a', { trucks: 20, trucks_won: 8, jukes: 4, jukes_won: 1 }), row(1, 'b', { trucks: 10, trucks_won: 6 }), row(1, 'd', { def_beaten_by_move: 3, def_moves_stopped: 5 })] },
    { season: 2, rows: [row(2, 'a', { trucks: 30, trucks_won: 9 }), row(2, 'b', { trucks: 25, trucks_won: 16, spins: 2 })] },
  ];

  it('season and all-time: most broken by a move, best win rate with the minimum tries', () => {
    const cfg = { ...MOVES_INSIGHT, minTriesSeason: 15, minTriesCareer: 30 };
    const s1 = moveLeaders(lines, { season: 1 }, cfg).find((b) => b.move === 'truck')!;
    expect(s1.most.map((x) => [x.player_id, x.won])).toEqual([['a', 8], ['b', 6]]);
    expect(s1.best.map((x) => x.player_id)).toEqual(['a']);
    const all = moveLeaders(lines, {}, cfg);
    const tr = all.find((b) => b.move === 'truck')!;
    expect(tr.most.map((x) => [x.player_id, x.won, x.tries, x.seasons])).toEqual([['b', 22, 35, 2], ['a', 17, 50, 2]]);
    expect(tr.best.map((x) => x.player_id)).toEqual(['b', 'a']);
    expect(all.find((b) => b.move === 'all')!.most[0]).toMatchObject({ player_id: 'b', won: 22, tries: 37 });
    const lead = moveCareerLeaders(lines, cfg).find((f) => f.move === 'truck')!;
    expect(lead.player!.id).toBe('b');
    expect(lead.text).toContain('22 in 35 tries over 2 seasons (next: P a, 17)');
  });

  it('a player\'s seasons: tries and wins by kind, and on defense beaten and stopped', () => {
    expect(playerMoves(lines, 'a').map((s) => [s.season, s.tries, s.won])).toEqual([[1, 24, 9], [2, 30, 9]]);
    expect(playerMoves(lines, 'd')).toMatchObject([{ season: 1, tries: 0, beaten: 3, stopped: 5 }]);
    expect(playerMoves(lines, 'zz')).toEqual([]);
  });

  it('surprise can pick a move fact, each from the counts', () => {
    const logs = seasons(3, 2), src = memorySource({ almanac: null, logs });
    const players = src.seasons().map((s, i) => ({ season: s, rows: lines[i % 2]!.rows.map((r) => ({ ...r, season: s })) }));
    const c = surpriseCandidates(src, players);
    const lead = c.find((x) => x.kind === 'moveLeader');
    expect(lead?.target).toEqual({ k: 'player', id: 'b' });
    for (const x of c.filter((y) => y.kind === 'movePeak')) expect(x.target.k).toBe('season');
    // Lines from only some seasons can't name an all-time leader.
    expect(surpriseCandidates(src, players.slice(1)).some((x) => x.kind === 'moveLeader')).toBe(false);
  });
});

describe('a player\'s move lines (box, season, career) and the explorer\'s Moves set', () => {
  const l: StatLine = { tr: 12, trw: 5, jk: 3, jkw: 3, mb: 2, ms: 9 };

  it('tries, wins and rates from a line; a rate needs the minimum tries', () => {
    const m = movesOf(l);
    expect([m.tries, m.won, m.beaten, m.stopped]).toEqual([15, 8, 2, 9]);
    expect(m.rate).toBeCloseTo(8 / 15);
    expect(m.kinds.find((k) => k.move === 'juke')!.rate).toBeNull();
    expect(m.kinds.find((k) => k.move === 'truck')!.rate).toBeCloseTo(5 / 12);
    expect(m.stopRate).toBeCloseTo(9 / 11);
    expect(moveWords(l)).toEqual(['Moves: 3 of 3 jukes, 5 of 12 trucks', 'Beaten by 2 moves, stopped 9']);
  });

  it('the explorer reads career moves from the hub plus the league', () => {
    const f = generateFranchise(2027), id = Object.keys(f.players)[0]!;
    const p = moveStatsProvider(f, { [id]: { line: l } });
    expect(p.get(id)).toMatchObject({ mvTries: 15, mvBroken: 8, truckWon: 5, mvBeaten: 2, mvStopped: 9 });
    expect(p.get(id)!['mvPct']).toBeCloseTo((8 / 15) * 100);
    expect(p.get(id)!['jukePct']).toBeUndefined();
    expect(p.columns.every((c) => c.group === 'moves')).toBe(true);
    expect(MOVE_LINE_CONFIG.minTries).toBeGreaterThan(0);
  });

  it('a game\'s box carries each move, the same as the log (a return\'s are in the log only)', () => {
    const f = generateFranchise(2027), [h, a] = f.league.teams;
    const r = playGame(f, h!.id, a!.id, 4242, { config: DEFAULT_LEAGUE_SIM_CONFIG.game, log: true }), wh = r.log!;
    const total = Object.values(r.box.lines).reduce((x, ln) => { const m = movesOf(ln); return [x[0]! + m.tries, x[1]! + m.won]; }, [0, 0]);
    const aimed = wh.moves.filter((m) => returnIdOf(wh, wh.plays[m[MCOL.play]!]!) === null && m[MCOL.defender]! >= 0 && MOVES_INSIGHT.kinds.includes(MOVE_KINDS[m[MCOL.move]!]!));
    expect(total).toEqual([aimed.length, aimed.filter((m) => MOVE_OUTCOMES[m[MCOL.outcome]!] === 'beat').length]);
    // The season note from the tape says the same.
    if (total[1]) expect(moveNote(r.tape.moves)).toContain(`broke ${total[1]} tackles with a move in ${total[0]} tries`);
  });
});
