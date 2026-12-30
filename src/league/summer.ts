/**
 * What an offseason did to one team (pure): who stayed on a new deal, who came, who left and where each went, read
 * from the league's own ledger of moves (./transactions.ts) and the rosters after it. Every staff runs its team's
 * offseason, the user's too, so this is where he finds out. Counted, never guessed: a move the ledger doesn't hold
 * isn't told.
 */
import { capSpace, deadMoney, DEFAULT_CONTRACT_CONFIG, type ContractConfig } from '../franchise/contracts';
import { overall } from '../franchise/player';
import type { FranchiseState, PlayerId, TeamId } from '../franchise/types';
import { leagueOf } from './saved';
import { transactionsOf, type Transaction } from './transactions';

/** A man who stayed on a new deal, or came. `apy` (thousands a season) and `years` of the deal, when he signed one. */
export interface Joined { id: PlayerId; how: 'resign' | 'draft' | 'sign' | 'trade'; from?: TeamId | null; apy?: number; years?: number; round?: number }
/** A man who left: `to` the team that has him now (null: nobody), `dead` cap charged for cutting him (thousands). */
export interface Left { id: PlayerId; how: 'expire' | 'release' | 'retire' | 'trade'; to: TeamId | null; dead?: number }

export interface Summer {
  /** The season this offseason led to. */
  year: number;
  kept: Joined[];
  came: Joined[];
  left: Left[];
  /** Cap room for the season (thousands), and what this team pays players it no longer has. */
  cap: { room: number; dead: number };
}

/** The last offseason `team` went through, or null: none yet, or its moves are no longer kept. */
export function summerOf(state: FranchiseState, team: TeamId, cfg: ContractConfig = DEFAULT_CONTRACT_CONFIG): Summer | null {
  const league = leagueOf(state), year = state.clock.year;
  if (!league?.ledger || !league.history.length) return null;
  const moves = transactionsOf(league.ledger, year).filter((m) => m.week === 0 && (m.team === team || m.from === team));
  if (!moves.length) return null;
  const by = new Map<PlayerId, Transaction[]>();
  for (const m of moves) by.set(m.player, [...(by.get(m.player) ?? []), m]);
  const now = new Map<PlayerId, TeamId>();
  for (const [t, r] of Object.entries(state.rosters)) for (const id of [...r.active, ...r.practice, ...r.reserve]) now.set(id, t);
  const kept: Joined[] = [], came: Joined[] = [], left: Left[] = [];
  for (const [id, ms] of by) {
    const mine = ms[0]!.from === team, here = now.get(id) === team, p = state.players[id];
    const signed = [...ms].reverse().find((m) => m.team === team), went = [...ms].reverse().find((m) => m.from === team && m.team !== team);
    const deal = signed?.apy ? { apy: signed.apy, ...(signed.years ? { years: signed.years } : {}) } : {};
    if (here && mine) kept.push({ id, how: 'resign', ...deal });
    else if (here && signed) {
      const how = signed.kind === 'trade' ? 'trade' : signed.kind === 'draft' ? 'draft' : 'sign';
      came.push({ id, how, ...(how === 'trade' ? { from: signed.from ?? null } : deal), ...(how === 'draft' && p?.draft ? { round: p.draft.round } : {}) });
    } else if (mine && !here && went) {
      const how = went.kind === 'trade' ? 'trade' : went.kind === 'retire' ? 'retire' : went.kind === 'expire' ? 'expire' : 'release';
      left.push({ id, how, to: now.get(id) ?? null, ...(went.dead ? { dead: went.dead } : {}) });
    }
    // Came and went again the same summer: neither here before nor now.
  }
  const worth = (id: PlayerId): number => { const p = state.players[id]; return p ? overall(p) : 0; };
  const best = <T extends { id: PlayerId }>(xs: T[]): T[] => xs.sort((a, b) => worth(b.id) - worth(a.id) || (a.id < b.id ? -1 : 1));
  return { year, kept: best(kept), came: best(came), left: best(left), cap: { room: capSpace(state, team, year, cfg), dead: deadMoney(state, team, year) } };
}
