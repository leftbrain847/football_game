/** The person's word on the men whose deals end: kept in the file, priced as the summer will, and carried out by it. */
import { beforeAll, describe, expect, it } from 'vitest';
import { lastYearOf, teamIds } from '../../src/franchise/contracts';
import { releasePlayer, whereIs, type FranchiseState } from '../../src/franchise';
import { checkpointIn } from '../../src/league';
import { dealsRoomOf, dealsSettled, summerOf, withDealCall, withSummer } from '../../src/league/myseason';
import { answersOf } from '../../src/league/mind/stay';
import { checkMove, cutsThatFit } from '../../src/league/my_moves';
import { carryYear, usableCheckpoint } from '../../src/league/store/rewind';
import { openPool } from '../../src/client/league/pool';
import { simSeasons, type SimOptions } from '../../src/client/league/sim';
import { mine, standIn, TINY } from './sim_fixtures';

async function leg(state: FranchiseState, stop: boolean, o: SimOptions = {}): Promise<FranchiseState> {
  let cur = state;
  await simSeasons(state, 1, () => {}, async (f) => { cur = f; }, { config: TINY, workers: 0, onWeek: async (f) => { cur = f; }, ...(stop ? { stop: { year: state.clock.year, team: state.userTeamId!, draft: true } } : {}), ...o }).done;
  return cur;
}
const ours = (s: FranchiseState): Set<string> => new Set(teamIds(s, s.userTeamId!));

describe('your word on the summer', () => {
  let over: FranchiseState;
  beforeAll(async () => { over = await leg(mine(), true); }, 300_000);

  it('says what each man answers, and with nothing said that is what the summer does', async () => {
    const room = dealsRoomOf(over, TINY), after = await leg(over, false), left = ours(after);
    expect(room.rows.length).toBeGreaterThan(3);
    expect(new Set(room.rows.map((r) => r.ends)).size).toBeGreaterThan(1);
    for (const r of room.rows) {
      expect(r.call).toBeNull();
      // Signed men can still be cut later in the summer; nobody let go comes back with the deal he was refused.
      if (r.ends === 'signed' && left.has(r.player)) expect(after.players[r.player]!.contract).toEqual(r.contract);
      if (r.ends !== 'signed' && left.has(r.player)) expect(after.players[r.player]!.contract!.startYear).toBe(room.year);
    }
    expect(room.room.after).toBe(room.room.before - room.rows.reduce((a, r) => a + (r.ends === 'signed' ? r.hit : 0), 0));
  }, 300_000);

  it('keeps a man the staff would let go, lets go one it wants, and the summer is the same with workers', async () => {
    const room = dealsRoomOf(over, TINY);
    const go = room.rows.find((r) => r.ends === 'signed')!, keep = room.rows.find((r) => r.ends === 'letGo' && r.contract)!;
    const said = withDealCall(withDealCall(over, go.player, 'go'), keep.player, 'keep'), next = dealsRoomOf(said, TINY);
    expect(next.rows.find((r) => r.player === go.player)).toMatchObject({ call: 'go', ends: 'letGo' });
    expect(next.rows.find((r) => r.player === keep.player)).toMatchObject({ call: 'keep', ends: 'signed', contract: keep.contract });
    const a = await leg(said, false), b = await leg(said, false, { workers: 2, pool: (n) => openPool(n, standIn([])) });
    expect(JSON.stringify(b)).toBe(JSON.stringify(a));
    expect(summerOf(said, over.clock.year)).not.toBeNull();
    expect(a.extra).not.toHaveProperty('seasonSummer');
    const moves = a.extra!['league'] as { ledger: { tx: { year: number; rows: [number, number, string][] }[] } };
    const rows = moves.ledger.tx.find((t) => t.year === room.year)!.rows;
    // 2: re-signed, 4: his deal ran out (transactions.ts TX_KINDS).
    expect(rows.some((r) => r[1] === 2 && r[2] === keep.player)).toBe(true);
    expect(rows.some((r) => r[1] === 4 && r[2] === go.player)).toBe(true);
    expect(rows.some((r) => r[1] === 2 && r[2] === go.player)).toBe(false);
  }, 300_000);

  it('a word given in midseason, and a man cut and one signed there: the season plays on and the summer carries it out', async () => {
    let s = mine();
    await simSeasons(s, 1, () => {}, async (f) => { s = f; }, { config: TINY, workers: 0, onWeek: async (f) => { s = f; }, stop: { year: s.clock.year, team: s.userTeamId!, week: 3 } }).done;
    const year = s.clock.year, team = s.userTeamId!, up = s.rosters[team]!.active.filter((id) => lastYearOf(s.players[id]!.contract!) === year);
    s = up.reduce((x, id) => withDealCall(x, id, 'go'), s);
    // A new league has nobody unsigned: another team's last man goes free first.
    const free = s.rosters[s.league.teams[1]!.id]!.active.at(-1)!;
    s = releasePlayer(s, free);
    const cut = cutsThatFit(s, team, free, TINY).find((id) => !up.includes(id))!;
    const done = checkMove(s, team, { kind: 'sign', player: free, cut }, TINY);
    expect(done).toMatchObject({ ok: true, why: null });
    s = carryYear(done.next!);
    expect(checkpointIn(s)!.week).toBe(2);
    const end = await leg(s, true), room = dealsRoomOf(end, TINY);
    expect(ours(end).has(free)).toBe(true);
    expect(ours(end).has(cut)).toBe(false);
    expect(room.rows.filter((r) => up.includes(r.player)).every((r) => r.ends === 'letGo')).toBe(true);
    expect((await leg(end, false)).clock.year).toBe(year + 1);
  }, 300_000);

  it('a man you cut, or let go though he was wanted, never comes back to you that summer', async () => {
    const room = dealsRoomOf(over, TINY), wanted = room.rows.filter((r) => r.staff === 'wants').map((r) => r.player);
    let s = over;
    for (const id of wanted) s = withDealCall(s, id, 'go');
    const cut: string[] = [];
    for (const id of over.rosters[over.userTeamId!]!.active) { const x = checkMove(s, over.userTeamId!, { kind: 'cut', player: id }, TINY); if (x.ok && cut.length < 10) { s = carryYear(x.next!); cut.push(id); } }
    expect(cut).toHaveLength(10);
    const after = await leg(s, false), left = ours(after);
    for (const id of [...cut, ...wanted]) expect(left.has(id)).toBe(false);
    const book = answersOf(after, after.userTeamId!);
    expect(wanted.every((id) => ['left', 'letGo'].includes(book.find((a) => a.player === id)!.outcome))).toBe(true);
    const free = wanted.find((id) => after.players[id] && !whereIs(after, id));
    if (free) expect(['left', 'letGo']).toContain(checkMove(after, after.userTeamId!, { kind: 'sign', player: free }, TINY).why);
    expect(after.rosters[after.userTeamId!]!.active.length).toBeGreaterThan(45);
  }, 300_000);

  it('Me: whoever he says nothing about goes', () => {
    const room = dealsRoomOf(withSummer(over, { year: over.clock.year, team: over.userTeamId!, deals: {}, rest: 'go' }), TINY);
    expect(room.rows.every((r) => r.ends === 'letGo')).toBe(true);
    expect(room.room.after).toBe(room.room.before);
  });

  it('is no change to the season: the year goes on as it was, and a word taken back leaves the file as it was', () => {
    const id = dealsRoomOf(over, TINY).rows[0]!.player, said = withDealCall(over, id, 'keep');
    expect(usableCheckpoint(said)).not.toBeNull();
    expect(checkpointIn(carryYear(said))).toEqual(checkpointIn(over));
    expect(JSON.stringify(withDealCall(said, id, null))).toBe(JSON.stringify(over));
    expect(dealsSettled(said)).toBe(false);
  });
});
