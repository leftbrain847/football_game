/** The draft room at the end of a new franchise's first draft: with cuts on Ask me it asks who goes before anything is saved as done. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { draftOf, simRest, startFranchise, type FranchiseState } from '../../src/franchise';
import { withNewDecides } from '../../src/league/decide';
import { openDraftRoom } from '../../src/client/franchise/draft';
import { generateLeague } from '../../src/teams';
import { fakePage } from './fake_dom';

const league = generateLeague(5), team = league.teams[0]!.id, plain = simRest(startFranchise(5, 'pre_draft', { leagueSpec: league, userTeamId: team }));
let page: ReturnType<typeof fakePage>;
beforeEach(() => { vi.stubGlobal('ResizeObserver', class { observe(): void {} disconnect(): void {} }); page = fakePage(); (globalThis as unknown as { window: { scrollTo: () => void } }).window.scrollTo = () => {}; });
afterEach(() => { page.restore(); vi.unstubAllGlobals(); });
const open = (s: FranchiseState) => { const onDone = vi.fn(), save = vi.fn(async () => {}); openDraftRoom(s, { save, onDone, onLeave: () => {} }); return { onDone, save }; };
const settle = (): Promise<void> => new Promise((ok) => setTimeout(ok, 20));

it('asks who goes, and finishes the draft only at his word; a file without the settings goes straight on', async () => {
  const mine = open(withNewDecides(plain));
  await settle();
  expect(mine.onDone).not.toHaveBeenCalled();
  page.body.byClass('dk-bar')[0]!.buttons()[0]!.click();
  await settle();
  const end = mine.onDone.mock.calls[0]![0] as FranchiseState;
  expect(draftOf(end)).toBeNull();
  expect(end.rosters[team]!.active.length).toBe(53);
  const old = open(plain);
  await settle();
  expect(old.onDone).toHaveBeenCalledTimes(1);
});
