/**
 * The drafts a new league had before it began. `generatePlayerCore` makes up each man's round and pick on his own, so two
 * men can share a pick, a rookie can have been drafted by a team he never played for, and the year is a year later than
 * the league's own drafts say it (a draft carries the year of the season before a man's first). This makes one draft of
 * them a year: every pick used once, by the team whose pick it was. His round is kept; a round with no pick left moves
 * him to the next, and past the last round he went undrafted. Pure; from the league's seed.
 *
 * Only for a league that is being made (`FranchiseOptions.pastDrafts`): a saved one keeps the picks it has.
 */
import { seeded } from '../teams';
import { deriveSeed } from './seeds';
import { hashUnit } from './trade/noise';
import type { FranchiseState, Player, PlayerId, TeamId } from './types';

export interface PastDraftsConfig {
  /** Rounds in a draft (7). */
  rounds: number;
  /** A man in his first this many seasons (4, a rookie deal) was drafted by the team he is on, if it had a pick left in his round. */
  sameTeamSeasons: number;
}

export const DEFAULT_PAST_DRAFTS: PastDraftsConfig = { rounds: 7, sameTeamSeasons: 4 };

/** Everyone's picks made one draft a year. `toCome`: this summer's draft is still to come, so nobody was in it yet. */
export function withPastDrafts(state: FranchiseState, toCome: boolean, cfg: PastDraftsConfig = DEFAULT_PAST_DRAFTS): FranchiseState {
  const teams = state.league.teams.map((t) => t.id), size = teams.length, players: Record<PlayerId, Player> = { ...state.players };
  const on = new Map<PlayerId, TeamId>();
  for (const [t, r] of Object.entries(state.rosters)) for (const id of [...r.active, ...r.practice, ...r.reserve]) on.set(id, t);
  // His draft was the summer before his first season; a first-year man when that draft is still to come was in the one before it.
  const classes = new Map<number, Player[]>();
  for (const p of Object.values(state.players)) {
    if (!p.draft) continue;
    const year = state.clock.year - 1 - (toCome ? Math.max(1, p.experience) : p.experience), c = classes.get(year);
    if (c) c.push(p); else classes.set(year, [p]);
  }
  for (const [year, men] of classes) {
    const order = [...teams], rand = seeded(deriveSeed(state.seed, 'past-draft-order', year));
    for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [order[i], order[j]] = [order[j]!, order[i]!]; }
    const used = new Set<number>(), turn = new Map(men.map((p) => [p.id, hashUnit(state.seed, 'past-draft', p.id)] as const));
    men.sort((a, b) => a.draft!.round - b.draft!.round || turn.get(a.id)! - turn.get(b.id)! || (a.id < b.id ? -1 : 1));
    for (const p of men) {
      const own = p.experience < cfg.sameTeamSeasons ? order.indexOf(on.get(p.id) ?? '') : -1;
      let no = 0;
      for (let round = p.draft!.round; round <= cfg.rounds && !no; round++) {
        const first = (round - 1) * size + 1;
        if (own >= 0 && !used.has(first + own)) no = first + own;
        // Else his made-up place in the round, or the next one free.
        else for (let i = 0; i < size && !no; i++) { const at = first + ((p.draft!.pick - 1 + i) % size); if (!used.has(at)) no = at; }
      }
      if (no) used.add(no);
      players[p.id] = { ...p, draft: no ? { year, round: Math.ceil(no / size), pick: no, teamId: order[(no - 1) % size]! } : null };
    }
  }
  return { ...state, players };
}
