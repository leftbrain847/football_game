/**
 * Make again on a season changed part-way through (J, 2026-12-11: any change "just impacts going forward - never
 * history"). Make again plays a season from its start snapshot under one world, so a season with a rule change, a depth
 * chart edit or a trade mid-season would come out as other games than the ones on record. It refuses those (nothing is
 * stored) and still makes an unchanged season again exactly.
 */
import { describe, expect, it } from 'vitest';
import { setDepthSlot, type FranchiseState } from '../../src/franchise';
import { leagueOf } from '../../src/league';
import { withLeague } from '../../src/league/saved';
import { withRules } from '../../src/league/rulebook';
import { worldKey } from '../../src/league/store/chunks';
import { memoryChunks, openPlaysStore } from '../../src/client/plays/store';
import { playsSink } from '../../src/client/plays/seasons';
import { simSeasons, type SimOptions } from '../../src/client/league/sim';
import { remakeSeason, REMAKE_WORDS } from '../../src/client/plays/rewind';
import { mine, TINY } from './sim_fixtures';

const kv = (): Pick<Storage, 'getItem' | 'setItem'> => { const m = new Map<string, string>(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) }; };
async function leg(state: FranchiseState, week: number | null, o: SimOptions = {}): Promise<FranchiseState> {
  let cur = state;
  const stop = week === null ? undefined : { year: state.clock.year, team: state.userTeamId!, week };
  await simSeasons(state, 1, () => {}, async (f) => { cur = f; }, { config: TINY, workers: 0, onWeek: async (f) => { cur = f; }, ...(stop ? { stop } : {}), ...o }).done;
  return cur;
}
const ruleEdit = (s: FranchiseState): FranchiseState => { const l = leagueOf(s)!; return withLeague(s, { ...l, rules: withRules(l.rules, { downs: 3 }) }); };
function depthEdit(s: FranchiseState, team = s.userTeamId!): FranchiseState {
  const slots = s.depthCharts[team]!.slots as Record<string, string[]>;
  const slot = Object.keys(slots).find((k) => (slots[k]?.length ?? 0) > 1)!;
  return setDepthSlot(s, team, slot as Parameters<typeof setDepthSlot>[2], [...slots[slot]!].reverse());
}

describe('Make again on a season changed part-way through', () => {
  /** A league whose second season was played to week 3, changed by `edit`, then played out; its rows dropped. */
  async function edited(edit: (s: FranchiseState) => FranchiseState) {
    const f = mine(), world = worldKey(f), st = await openPlaysStore({ backend: memoryChunks(), storage: kv(), manager: null });
    const sink = playsSink(st, world);
    const y2 = await leg(f, null, { sink });
    const at = await leg(y2, 3, { sink }), year = at.clock.year;
    const end = await leg(edit(at), null, { sink });
    const rows = JSON.stringify(await st.get({ world, kind: 'rows', season: year }));
    await st.delete({ world, kind: 'rows', season: year });
    await st.delete({ world, kind: 'weeks', season: year });
    return { st, world, year, end, rows };
  }
  const gone = async (x: Awaited<ReturnType<typeof edited>>): Promise<void> => {
    expect(await x.st.get({ world: x.world, kind: 'rows', season: x.year })).toBeNull();
    expect(await x.st.get({ world: x.world, kind: 'weeks', season: x.year })).toBeNull();
  };

  it('a rule changed from week 3: refused before any sim, with the week, and nothing stored', async () => {
    const x = await edited(ruleEdit);
    await expect(remakeSeason(x.st, x.end, x.year, { sim: { workers: 0 } })).rejects.toThrow(REMAKE_WORDS.rules(x.year, 3));
    await gone(x);
  }, 900_000);

  it('the person\'s depth chart changed from week 3: the season played again doesn\'t match its record, so it is refused and nothing stored', async () => {
    const x = await edited((s) => depthEdit(s));
    await expect(remakeSeason(x.st, x.end, x.year, { sim: { workers: 0 } })).rejects.toThrow(REMAKE_WORDS.changed(x.year));
    await gone(x);
  }, 900_000);

  it('a season paused at week 3 and played on unchanged is made again exactly', async () => {
    const x = await edited((s) => s);
    await remakeSeason(x.st, x.end, x.year, { sim: { workers: 0 } });
    expect(JSON.stringify(await x.st.get({ world: x.world, kind: 'rows', season: x.year }))).toBe(x.rows);
  }, 900_000);
});
