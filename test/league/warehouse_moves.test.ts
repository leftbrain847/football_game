import { describe, expect, it } from 'vitest';
import { MOVE_KINDS } from '../../engine/src/config/moves';
import { COL, MCOL, MOVE_AFTER_NONE, MOVE_OUTCOMES, coachingOf, gameSeed, mergeWarehouses, newSeason, newWorld, nextWeekGames, packWarehouse, playGame, staffsOf, unpackWarehouse, type Warehouse } from '../../src/league';
import {
  AFTER_NONE, DEFAULT_INDEX_CONFIG, INDEX_MOVES, answer, buildSeasonIndex, cubeFor, emptyDictionary, emptyMoveColumns, moveKeyParts, moveTotals,
  packRollup, packSeasonIndex, query, queryRollups, rollupOf, unpackRollup, unpackSeasonIndex, whatChanged, type Query, type SeasonRollup,
} from '../../src/league/warehouse';
import { SMALL, smallFranchise } from './fixtures';
import { baseShape, synthSeason } from './warehouse_fixtures';

/** Two weeks of a small adaptive league's play log, tagged `season`. */
function realSeason(season: number, seed = 2031): Warehouse {
  const w = newWorld(smallFranchise(seed), { adaptive: true });
  const s = newSeason(w.franchise, SMALL);
  const logs = nextWeekGames(s).flatMap((g) => [0, 1].map((rep) => {
    const st = staffsOf(coachingOf(w), g.home, g.away, s.tape);
    return playGame(w.franchise, g.home, g.away, gameSeed(w.franchise, s.year + season * 10 + rep, g.id), { config: SMALL.game, staffs: st, ep: coachingOf(w)!.ep, log: { season, week: rep } }).log!;
  }));
  return mergeWarehouses(logs);
}

type L = [number, number, number, number];
/** Brute force over fact_move: aimed moves on scrimmage snaps, by (move, offense team, won). [attempts, play EPA, yards after, wins]. */
function brute(wh: Warehouse): Map<string, L> {
  const out = new Map<string, L>();
  for (const m of wh.moves) {
    const kind = MOVE_KINDS[m[MCOL.move]!]!;
    if (m[MCOL.defender]! < 0 || !INDEX_MOVES.includes(kind)) continue;
    const r = wh.plays[m[MCOL.play]!]!;
    if (r[COL.kind] !== 0) continue;
    const g = wh.games[r[COL.game]!]!, team = r[COL.offense] === 0 ? g.home : g.away, won = MOVE_OUTCOMES[m[MCOL.outcome]!] === 'beat' ? 1 : 0;
    const k = `${kind}|${team}|${won}`, l = out.get(k) ?? [0, 0, 0, 0];
    const a = m[MCOL.after]!;
    l[0]++; l[1] += r[COL.epa]!; l[2] += a === MOVE_AFTER_NONE ? 0 : Math.round(a / 100) || 0; l[3] += won;
    out.set(k, l);
  }
  return out;
}

describe('warehouse: carrier moves from the real play log', () => {
  const wh = realSeason(1), wh2 = realSeason(2, 2032);

  it('fact_move carries yards after (pack v5), and a v4 pack reads them as not tracked', () => {
    expect(wh.moves.length).toBeGreaterThan(10);
    expect(wh.moves.every((m) => m.length === 8 && m[MCOL.after] !== MOVE_AFTER_NONE)).toBe(true);
    const p = packWarehouse(wh);
    expect(p.v).toBe(6);
    expect(unpackWarehouse(p).moves).toEqual(wh.moves);
    // A won move gains more after it than a held one, on average (held: he's stopped there).
    const avg = (o: string): number => { const r = wh.moves.filter((m) => MOVE_OUTCOMES[m[MCOL.outcome]!] === o && m[MCOL.defender]! >= 0); return r.reduce((a, m) => a + m[MCOL.after]!, 0) / Math.max(1, r.length); };
    expect(avg('beat')).toBeGreaterThan(avg('held'));
  });

  it('the index keeps every aimed move, points at its play, and round-trips', () => {
    const d = emptyDictionary(), idx = buildSeasonIndex(wh, d), mv = idx.moves!;
    const aimed = wh.moves.filter((m) => m[MCOL.defender]! >= 0 && INDEX_MOVES.includes(MOVE_KINDS[m[MCOL.move]!]!));
    expect(mv.rows).toBe(aimed.length);
    aimed.forEach((m, j) => {
      expect(mv.cols.row[j]).toBe(m[MCOL.play]);
      expect(mv.cols.move[j]).toBe(m[MCOL.move]);
      expect(mv.cols.after[j]).toBe(Math.round(m[MCOL.after]! / 100) || 0);
    });
    // The play columns: its first aimed move and its wins.
    for (let i = 0; i < idx.rows; i++) {
      const mine = aimed.filter((m) => m[MCOL.play] === i);
      expect(idx.cols.move[i]).toBe(mine[0] ? mine[0][MCOL.move]! + 1 : 0);
      expect(idx.cols.moveWins[i]).toBe(mine.filter((m) => MOVE_OUTCOMES[m[MCOL.outcome]!] === 'beat').length);
    }
    const host = emptyDictionary();
    buildSeasonIndex(wh2, host);
    const back = unpackSeasonIndex(packSeasonIndex(idx, d), host);
    expect(back.moves!.rows).toBe(mv.rows);
    for (const c of ['row', 'move', 'won', 'body', 'after'] as const) expect(Array.from(back.moves!.cols[c])).toEqual(Array.from(mv.cols[c]));
  });

  it('a moves query matches brute force over fact_move; the cube gives the same answer', () => {
    const d = emptyDictionary(), idxs = [buildSeasonIndex(wh, d), buildSeasonIndex(wh2, d)];
    const q: Query = { table: 'moves', groupBy: ['move', 'off', 'won'], measures: ['snaps', 'epa', 'yards', 'successes'] };
    const got = new Map(query(idxs, q).rows.map((r) => [`${MOVE_KINDS[r.key[0]! - 1]}|${d.teams[r.key[1]!]}|${r.key[2]}`, r.values.map((v, i) => (i === 1 ? Math.round(v * 100) : v))]));
    const want = brute(mergeWarehouses([wh, wh2]));
    expect(got).toEqual(new Map([...want].map(([k, l]) => [k, l])));
    // By move and season: the rollups' moves cube.
    const rolls = idxs.map((x) => rollupOf(x, d));
    const q2: Query = { table: 'moves', groupBy: ['season', 'move'], measures: ['snaps', 'successes', 'successRate', 'yardsPerPlay', 'epaPerPlay'] };
    expect(cubeFor(q2)).toBe('moves');
    const a = queryRollups(rolls, d, q2), b = query(idxs, q2);
    const round = (rs: typeof a.rows): unknown => rs.map((r) => [r.key, r.values.map((v) => Math.round(v * 1e6))]);
    expect(round(a.rows)).toEqual(round(b.rows));
    expect(answer(q2, { rollups: rolls, dict: d }).via).toBe('cube:moves');
    // A filter outside the cube (down) scans.
    expect(cubeFor({ ...q2, filters: [{ col: 'down', in: [3] }] })).toBeNull();
    // Plays grouped by their first move: the plays table.
    const byMove = query(idxs, { groupBy: ['move'], measures: ['snaps'] });
    expect(byMove.rows.reduce((x, r) => x + r.values[0]!, 0)).toBe(byMove.matched);
  });

  it('rollup moves: totals per kind, games per team, round-trip', () => {
    const d = emptyDictionary(), r = rollupOf(buildSeasonIndex(wh, d), d);
    const tot = moveTotals(r), want = brute(wh);
    for (const k of Object.keys(tot)) {
      const [att, wins] = [...want].filter(([key]) => key.startsWith(`${k}|`)).reduce((a, [, l]) => [a[0] + l[0], a[1] + l[3]], [0, 0]);
      expect(tot[k]).toEqual([att, wins]);
    }
    for (const key of Object.keys(r.moves!)) { const b = moveKeyParts(key).body; expect(b === 'none' || Number(b) % DEFAULT_INDEX_CONFIG.weightBinLb === 0).toBe(true); }
    expect(r.games).toBe(new Set(wh.plays.filter((p) => p[COL.kind] === 0).map((p) => p[COL.game])).size);
    expect(Object.values(r.teamGames!).reduce((a, b) => a + b, 0)).toBe(r.games! * 2);
    expect(unpackRollup(packRollup(r))).toEqual(r);
  });
});

describe('warehouse: the moves influence', () => {
  /** 20 seasons: trucks win 20% until season 10, then 60%; jukes 50% throughout. */
  function rolls(): SeasonRollup[] {
    const d = emptyDictionary(), out: SeasonRollup[] = [];
    for (let s = 1; s <= 20; s++) {
      const idx = synthSeason(s, d, baseShape(1000));
      const n = 400, mc = emptyMoveColumns(n);
      for (let j = 0; j < n; j++) {
        mc.row[j] = j; mc.move[j] = MOVE_KINDS.indexOf(j % 2 ? 'truck' : 'juke'); mc.body[j] = 22; mc.after[j] = j % 2 ? 3 : AFTER_NONE;
        mc.won[j] = j % 2 ? ((j % 10) < (s >= 10 ? 6 : 3) ? 1 : 0) : (j % 4 === 0 ? 1 : 0);
      }
      for (let j = 0; j < n; j++) if (idx.cols.down[j] === 0) idx.cols.down[j] = 1;
      out.push(rollupOf({ ...idx, moves: { rows: n, cols: mc } }, d));
    }
    return out;
  }

  it('a move whose win rate moves 10 points over 5 seasons is a fact, with its numbers', () => {
    const facts = whatChanged(rolls(), { from: 1, to: 20 }).filter((f) => f.influence === 'moves');
    expect(facts.length).toBe(1);
    expect(facts[0]!.season).toBe(10);
    expect(facts[0]!.subject).toContain('truck');
    expect(facts[0]!.evidence.from).toBe(0.2);
    expect(facts[0]!.evidence.to).toBe(0.6);
  });
});
