/** Move to… says the depth chart stays as it is only when it does. */
import { afterAll, beforeAll, expect, it } from 'vitest';
import { moveNote, moveTo } from '../../src/client/explore/card';
import { registerExploreHooks } from '../../src/client/explore/hooks';
import { smallFranchise } from '../league/fixtures';
import { fakePage } from './fake_dom';

let page: ReturnType<typeof fakePage>;
beforeAll(() => { page = fakePage(); });
afterAll(() => page.restore());

it('a starter: only what the move does; a man who starts nowhere: the chart stays', () => {
  const s = smallFranchise(31), men = s.rosters[s.league.teams[0]!.id]!.active.map((id) => s.players[id]!);
  registerExploreHooks({ franchise: () => s, moveTo: () => {} } as never);
  const starter = men.find((p) => moveNote(p))!, bench = men.find((p) => !moveNote(p))!, stays = 'The depth chart stays as it is.';
  expect(moveTo(starter, () => {}).textContent).toContain('drops him to 3rd');
  expect(moveTo(starter, () => {}).textContent).not.toContain(stays);
  expect(moveTo(bench, () => {}).textContent).toContain(stays);
});
