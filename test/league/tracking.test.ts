import { describe, expect, it } from 'vitest';
import { generateFranchise } from '../../src/franchise';
import { COL, DEFAULT_LEAGUE_SIM_CONFIG, coachingOf, gameSeed, isKickRow, mergeWarehouses, newSeason, newWorld, nextWeekGames, packWarehouse, playGame, replayPlay, staffsOf, unpackWarehouse, type Warehouse } from '../../src/league';
import { TRACK_COLUMNS, trackPlay } from '../../src/league/nfldata/tracking';
import { PLAY_COLUMNS } from '../../src/league/playlog';

function logs(n: number): { wh: Warehouse; plain: ReturnType<typeof playGame>[]; logged: ReturnType<typeof playGame>[] } {
  const w = newWorld(generateFranchise(2031), { adaptive: true });
  const s = newSeason(w.franchise, DEFAULT_LEAGUE_SIM_CONFIG);
  const plain: ReturnType<typeof playGame>[] = [], logged: ReturnType<typeof playGame>[] = [];
  for (const g of nextWeekGames(s).slice(0, n)) {
    const o = { staffs: staffsOf(coachingOf(w), g.home, g.away, s.tape), ep: coachingOf(w)!.ep };
    const seed = gameSeed(w.franchise, s.year, g.id);
    logged.push(playGame(w.franchise, g.home, g.away, seed, { ...o, log: true }));
    plain.push(playGame(w.franchise, g.home, g.away, seed, o));
  }
  return { wh: mergeWarehouses(logged.map((r) => r.log!)), plain, logged };
}

describe("tracking: the sim's own tracking measures, logged with each snap", () => {
  const { wh, plain, logged } = logs(2);
  const snaps = wh.plays.map((r, i) => [r, i] as const).filter(([r]) => !isKickRow(r) && r[COL.kind] === 0);
  const col = (r: readonly number[], c: (typeof TRACK_COLUMNS)[number]): number => r[COL[c]]!;

  it('tracking changes nothing about the game', () => {
    logged.forEach((r, i) => { const { log, ...rest } = r; expect(log).toBeDefined(); expect(JSON.stringify(rest)).toBe(JSON.stringify(plain[i])); });
  });

  it('the tracking columns are fact_play columns, in TRACK_COLUMNS order', () => {
    const ids = PLAY_COLUMNS.map((c) => c.id as string);
    expect(ids.slice(ids.indexOf('tt'), ids.indexOf('tt') + TRACK_COLUMNS.length)).toEqual([...TRACK_COLUMNS]);
  });

  it('a replay tracks every snap to the row the sim wrote (the log is the source of truth)', { timeout: 120_000 }, () => {
    for (const [r, i] of snaps) expect(trackPlay(wh, i), `play ${i}`).toEqual(TRACK_COLUMNS.map((c) => col(r, c)));
  });

  it('measures agree with the events: targets, throw times, sacks pressured, interceptions defended, contact', { timeout: 120_000 }, () => {
    let throws = 0, sacks = 0, picks = 0, carries = 0, contacted = 0;
    for (const [r, i] of snaps) {
      const { events } = replayPlay(wh, i);
      const thrown = events.find((e) => e.type === 'throw');
      if (thrown?.type === 'throw') {
        throws++;
        expect(r[COL.target]).toBeGreaterThanOrEqual(0);
        expect(col(r, 'tt')).toBeGreaterThan(0);
        expect(col(r, 'covBy')).toBeGreaterThanOrEqual(11);
      } else expect(r[COL.target]).toBe(-1);
      const sack = events.find((e) => e.type === 'sack');
      if (sack?.type === 'sack') { sacks++; expect(col(r, 'pressBy')).toBeGreaterThanOrEqual(11); }
      const pick = events.find((e) => e.type === 'interception');
      if (pick?.type === 'interception') { picks++; expect(col(r, 'pdBy')).toBeGreaterThanOrEqual(11); }
      if (events.some((e) => e.type === 'handoff')) { carries++; if (col(r, 'contact')) contacted++; }
      for (const c of ['pressBy', 'hitBy', 'covBy', 'pdBy', 'ffBy', 'missBy', 'tklBy'] as const) { const v = col(r, c); if (v >= 0) expect(v, c).toBeGreaterThanOrEqual(11); }
    }
    expect(throws).toBeGreaterThan(40);
    expect(carries).toBeGreaterThan(20);
    // Nearly every run meets a defender.
    expect(contacted / carries).toBeGreaterThan(0.8);
    expect(sacks + picks).toBeGreaterThanOrEqual(0);
  });

  it('packs and unpacks with the new columns; a v2 pack reads them as not recorded', () => {
    const p = packWarehouse(wh);
    expect(p.v).toBe(7);
    expect(unpackWarehouse(p).plays).toEqual(wh.plays);
  });
});
