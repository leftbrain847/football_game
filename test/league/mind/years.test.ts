import { beforeAll, describe, expect, it } from 'vitest';
import { whereIs, type FranchiseState, type PlayerId, type TeamId } from '../../../src/franchise';
import { withCareer, careerOf } from '../../../src/franchise/career';
import { simYear } from '../../../src/league';
import { characterIn, looksAt } from '../../../src/league/mind/know';
import { seasonsWith } from '../../../src/league/mind/years';
import { franchiseOf, worldOf } from '../../../src/league/saved';
import { SMALL, smallFranchise } from '../fixtures';

/** Five simmed seasons, with where everyone was as each season was played. */
const at = new Map<number, Map<PlayerId, TeamId>>();
let state: FranchiseState, start: FranchiseState;
const teamsNow = (s: FranchiseState): Map<PlayerId, TeamId> => new Map(Object.values(s.rosters).flatMap((r) => [...r.active, ...r.practice, ...r.reserve].map((id) => [id, r.teamId] as const)));

beforeAll(() => {
  start = smallFranchise();
  const me = start.league.teams[0]!.id;
  start = { ...start, userTeamId: me };
  let w = worldOf(start);
  w = { ...w, adapt: null };
  for (let i = 0; i < 5; i++) { at.set(w.franchise.clock.year, teamsNow(w.franchise)); w = simYear(w, SMALL); }
  state = franchiseOf(w, me);
}, 120_000);

describe('seasons on a team', () => {
  it('are the ones he really played there, and every one of the newest three', () => {
    const now = state.clock.year;
    let checked = 0, older = 0;
    for (const t of state.league.teams) for (const id of teamsNow(state).keys()) {
      const said = seasonsWith(state, t.id, id), real = [...at].filter(([, m]) => m.get(id) === t.id).map(([y]) => y);
      expect(real).toEqual(expect.arrayContaining(said));
      expect(said.filter((y) => y >= now - 3)).toEqual(real.filter((y) => y >= now - 3));
      checked += said.length; older += said.filter((y) => y < now - 3).length;
    }
    expect(checked).toBeGreaterThan(100);
    expect(older).toBeGreaterThan(0);
  });
  it('are none before the first season, or for a man just drafted', () => {
    const id = start.rosters[start.userTeamId!]!.active[0]!;
    expect(seasonsWith(start, start.userTeamId!, id)).toEqual([]);
    const rookie = state.rosters[state.userTeamId!]!.active.find((x) => state.players[x]!.experience === 0)!;
    expect(looksAt(state, rookie)).toEqual({ seasons: [], own: [] });
  });
  it('follow a trade you made yourself', () => {
    const me = state.userTeamId!, now = state.clock.year, other = state.league.teams[1]!.id;
    const id = state.rosters[me]!.active.find((x) => seasonsWith(state, me, x).length >= 2)!;
    const had = seasonsWith(state, me, id), r = state.rosters;
    const c = careerOf(state);
    const gone = withCareer({ ...state, rosters: { ...r, [me]: { ...r[me]!, active: r[me]!.active.filter((x) => x !== id) }, [other]: { ...r[other]!, active: [...r[other]!.active, id] } } },
      { ...c, players: { ...c.players, [id]: { l: [], sn: {}, m: [...(c.players[id]?.m ?? []), { k: 'traded', y: now, from: me, to: other, for: [] }] } } });
    expect(whereIs(gone, id)?.teamId).toBe(other);
    expect(seasonsWith(gone, me, id).filter((y) => y >= now - 3)).toEqual(had.filter((y) => y >= now - 3));
    expect(seasonsWith(gone, other, id)).toEqual([]);
  });
});

describe('what you know in a franchise', () => {
  it('is surer of your own men than of another team’s with as many seasons', () => {
    const me = state.userTeamId!, mine = state.rosters[me]!.active.find((x) => looksAt(state, x).own.length >= 3)!;
    const k = characterIn(state, mine)!, asOther = characterIn({ ...state, userTeamId: null }, mine)!;
    expect(k.looks.seasons).toHaveLength(state.players[mine]!.experience);
    expect(k.character.loyalty.sd).toBeLessThan(asOther.character.loyalty.sd);
    expect(characterIn(state, 'nobody')).toBeNull();
  });
});
