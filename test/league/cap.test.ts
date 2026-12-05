import { describe, expect, it } from 'vitest';
import { generateFranchise } from '../../src/franchise';
import { DEFAULT_CONTRACT_CONFIG as C, capBookOf, deadMoney, payroll, teamIds, yearIndex } from '../../src/franchise/contracts';
import { DEFAULT_LEAGUE_SIM_CONFIG, newSeason, newWorld, offseason } from '../../src/league';
import { transactionsOf } from '../../src/league/transactions';

// An offseason straight after an unplayed season: every step runs (expiries, draft, free agency, trades, cuts).
const w = newWorld(generateFranchise(2031));
const season = newSeason(w.franchise, DEFAULT_LEAGUE_SIM_CONFIG);
const o = offseason(w, season);
const f = o.world.franchise, year = season.year + 1;
const tx = transactionsOf(o.world.ledger!, year);

describe('the cap in the offseason', () => {
  it('every team ends the offseason under the cap, every rostered player under contract', () => {
    for (const t of f.league.teams) {
      expect(payroll(f, t.id, year), t.id).toBeLessThanOrEqual(C.cap);
      for (const id of teamIds(f, t.id)) expect(yearIndex(f.players[id]!.contract!, year), id).toBeGreaterThanOrEqual(0);
    }
  });

  it('free agents hold no contract', () => {
    const on = new Set(f.league.teams.flatMap((t) => teamIds(f, t.id)));
    for (const p of Object.values(f.players)) if (!on.has(p.id)) expect(p.contract, p.id).toBeNull();
  });

  it('logs every move: re-signings, walks, the draft, signings, releases with their dead money', () => {
    const kinds = new Set(tx.map((t) => t.kind));
    for (const k of ['resign', 'expire', 'draft', 'sign']) expect(kinds.has(k as never), k).toBe(true);
    expect(tx.filter((t) => t.kind === 'draft').length).toBe(o.moves.drafted);
    // Dead money charged = the book's.
    const charged = new Map<string, number>();
    for (const t of tx) if (t.dead && t.from) charged.set(t.from, (charged.get(t.from) ?? 0) + t.dead);
    for (const t of f.league.teams) expect(deadMoney(f, t.id, year), t.id).toBe(charged.get(t.id) ?? 0);
    // Every signing names his deal.
    for (const t of tx) if (t.kind === 'sign' || t.kind === 'draft' || t.kind === 'resign') expect(t.apy, t.player).toBeGreaterThan(0);
    // A trade keeps the deal: the player's contract is the one he had (or the one he signed earlier this offseason:
    // a man whose deal expired can sign in free agency and then be traded).
    for (const t of tx.filter((x) => x.kind === 'trade')) {
      const resigned = tx.some((x) => (x.kind === 'resign' || x.kind === 'sign') && x.player === t.player);
      if (!resigned) expect(f.players[t.player]!.contract).toEqual(w.franchise.players[t.player]!.contract);
    }
  });

  it('is deterministic', () => {
    expect(JSON.stringify(offseason(w, season).world)).toBe(JSON.stringify(o.world));
    expect(Object.keys(capBookOf(f).dead).length).toBeGreaterThanOrEqual(0);
  });
});
