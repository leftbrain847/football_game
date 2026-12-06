/**
 * Milestones for a franchise game (src/franchise/career/milestones.ts): careers as the game begins, the hub's games and
 * the simmed league's seasons together (each game once, as the career page sums them), a season in progress included.
 */
import { addLines, careerOf, gameMilestones, inLeagueCareers, type FranchiseState, type GameMilestones } from '../../franchise';
import { usableCheckpoint } from '../../league';
import { leagueOf } from '../../league/saved';

export function franchiseMilestones(state: FranchiseState): GameMilestones {
  const league = leagueOf(state);
  if (!league) return gameMilestones(state);
  const through = league.history.at(-1)?.year ?? null, cp = usableCheckpoint(state);
  // The season being played, when its weeks aren't in the careers yet.
  const season = cp && (through === null || cp.year > through) ? cp.season : null;
  const folded = inLeagueCareers(state, through), games = careerOf(state).games;
  return gameMilestones(state, {
    line: (id) => {
      const c = league.careers[id], s = season?.players[id];
      if (!c && !s) return null;
      return { gp: (c?.gp ?? 0) + (s?.gp ?? 0), line: addLines(c?.line ?? {}, s?.line ?? {}) };
    },
    skip: (i) => folded(i) || (!!season && !!games[i]?.k && games[i]!.y === season.year),
  });
}
