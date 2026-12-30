import { describe, expect, it } from 'vitest';
import { availablePlayers, draftOf, simRest, type FranchiseState } from '../../../src/franchise';
import { interview, interviewsNow, wasInterviewed } from '../../../src/franchise/mind/interviews';
import { draftRoomOf, type SeasonStop } from '../../../src/league/myseason';
import { gameCheckOf } from '../../../src/league/store/rewind';
import { worldOf } from '../../../src/league/saved';
import { characterIn } from '../../../src/league/mind/know';
import { draftRoomKeep } from '../../../src/client/franchise/season';
import { simSeasons } from '../../../src/client/league/sim';
import { mine, TINY } from '../sim_fixtures';

async function leg(state: FranchiseState): Promise<FranchiseState> {
  let cur = state;
  const stop: SeasonStop = { year: state.clock.year, team: state.userTeamId!, draft: true };
  await simSeasons(state, 1, () => {}, async (f) => { cur = f; }, { config: TINY, workers: 0, onWeek: async (f) => { cur = f; }, stop }).done;
  return cur;
}

describe('interviews in the offseason’s draft room', () => {
  it('are kept in the file, there when the room opens again, still yours the next season, and change nobody’s season', async () => {
    const over = await leg(mine());
    const year = over.clock.year, room = draftRoomOf(over, TINY);
    /** The room to its end (the AI's picks) and the offseason after it, from a file, with these men interviewed first. */
    const finish = async (n: number): Promise<{ file: FranchiseState; ids: string[] }> => {
      let file = over;
      const keep = draftRoomKeep(room, year, { state: () => file, save: async (next) => { file = next; } });
      const ids = availablePlayers(draftOf(room)!).slice(0, n);
      const talked = ids.reduce((s, id) => interview(s, id), room);
      if (n) {
        await keep(talked, false);
        // Left and opened again: the same men seen, the rest of the ten still there.
        expect(interviewsNow(draftRoomOf(file, TINY))).toEqual({ held: ids, left: 10 - n });
      }
      await keep(simRest(talked), true);
      expect(gameCheckOf(worldOf(file))).toBe(gameCheckOf(worldOf({ ...file, extra: { ...file.extra, interviews: undefined } } as FranchiseState)));
      return { file: await leg(file), ids };
    };
    const none = await finish(0), some = await finish(4);
    const { interviews, ...extra } = some.file.extra as Record<string, unknown>;
    expect(interviews).toBeDefined();
    expect(JSON.stringify({ ...some.file, extra })).toBe(JSON.stringify(none.file));
    const still = some.ids.filter((id) => some.file.players[id]);
    expect(still.length).toBeGreaterThan(0);
    for (const id of still) {
      expect(wasInterviewed(some.file, id)).toBe(true);
      expect(characterIn(some.file, id)!.character.loyalty.sd).toBeLessThan(characterIn(none.file, id)!.character.loyalty.sd);
    }
  }, 120_000);
});
