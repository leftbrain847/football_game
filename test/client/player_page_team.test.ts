/** A player's page names the team whose roster he is on, also when he has no place on its depth chart. */
import { afterAll, beforeAll, expect, it } from 'vitest';
import { careerPage } from '../../src/client/franchise/career';
import { roleOf } from '../../src/franchise';
import { smallFranchise } from '../league/fixtures';
import { fakePage } from './fake_dom';

let page: ReturnType<typeof fakePage>;
beforeAll(() => { page = fakePage(); });
afterAll(() => page.restore());

const s0 = smallFranchise(31), team = s0.league.teams[0]!, r = s0.rosters[team.id]!, id = r.active.at(-1)!;
const words = (s: typeof s0): string => careerPage(s, id, { back: () => {}, backLabel: 'Back', following: false, onFollow: () => {} }).textContent!;

it('on the practice squad he is on the team; on no roster he is a free agent', () => {
  const squad = { ...s0, rosters: { ...s0.rosters, [team.id]: { ...r, active: r.active.filter((x) => x !== id), practice: [...r.practice, id] } } };
  expect(roleOf(squad, id)).toBeNull();
  expect(words(squad)).toContain(`${team.city} · #`);
  expect(words(squad)).not.toContain('Free agent');
  const cut = { ...s0, rosters: { ...s0.rosters, [team.id]: { ...r, active: r.active.filter((x) => x !== id) } } };
  expect(words(cut)).toContain('Free agent · #');
});
