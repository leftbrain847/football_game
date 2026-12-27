import { describe, expect, it } from 'vitest';
import { generateFranchise, type FranchiseState } from '../../src/franchise';
import { COL, unpackWarehouse, type PackedWarehouse } from '../../src/league';
import { lineageOf } from '../../src/league/store/chunks';
import { memoryChunks, openPlaysStore } from '../../src/client/plays/store';
import { playsSink } from '../../src/client/plays/seasons';
import { simSeasons } from '../../src/client/league/sim';
import { keptAlong, noteSeen, recallFromStore, seenPlays } from '../../src/client/plays/recall';
import { SMALL } from '../league/fixtures';
import { beforeSwitchOn3 } from '../league/before_one_ep';

const TINY = { ...SMALL, calendar: { ...SMALL.calendar, regularSeasonWeeks: 4 }, schedule: { ...SMALL.schedule, gamesPerSeason: 3, byeWindow: { first: 2, last: 3 } }, playoffs: { ...SMALL.playoffs, perConference: 2 } };
const kv = (): Pick<Storage, 'getItem' | 'setItem'> => { const m = new Map<string, string>(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) }; };

describe('recall from the plays store: kept, rows, or re-simmed', () => {
  // States its config (docs/decisions/switch_on_3.md): written against the league before the one expected-points table and the engine before carriers chose by expected points.
  it('a simmed season keeps graded plays; any play comes back exactly, with or without its rows', () => beforeSwitchOn3(async () => {
    // Seed 22 (was 21): once every caller flips (docs/decisions/ai_flip.md), seed 21's season kept no play of your team's
    // whose top reasons name it; 22 to 32 all do.
    const f0 = generateFranchise(22, { league: { conferences: 1, divisionsPerConference: 2, teamsPerDivision: 2 } });
    const f: FranchiseState = { ...f0, userTeamId: f0.league.teams[0]!.id };
    const st = await openPlaysStore({ backend: memoryChunks(), storage: kv(), manager: null });
    const lineage = lineageOf(f);
    await simSeasons(f, 1, () => {}, async () => {}, { config: TINY, workers: 0, sink: playsSink(st, lineage.world) }).done;
    const [keep] = await keptAlong(st, lineage);
    expect(keep?.grades?.length).toBe(keep?.rows.length);
    // Every kept play is graded for your team at least (the people part), so some reason names it.
    expect(keep!.grades!.some((g) => g.reasons.includes('Your team'))).toBe(true);
    const season = keep!.season, kept = keep!.rows[0]!;
    const a = await recallFromStore(st, lineage, { season, row: kept });
    expect([a.from, a.exact]).toEqual(['keep', true]);
    // A play not kept: from the rows, then from the snapshot once the rows are gone.
    const rows = unpackWarehouse((await st.get<PackedWarehouse>({ world: lineage.world, kind: 'rows', season }))!);
    const other = rows.plays.findIndex((r, i) => i > 20 && r[COL.kind] === 0 && !keep!.rows.includes(i));
    const b = await recallFromStore(st, lineage, { season, row: other });
    expect([b.from, b.exact]).toEqual(['rows', true]);
    await st.delete({ world: lineage.world, kind: 'rows', season });
    const c = await recallFromStore(st, lineage, { season, row: other });
    expect([c.from, c.exact]).toEqual(['regenerated', true]);
    expect(c.wh.plays[c.row]![COL.check]).toBe(b.wh.plays[b.row]![COL.check]);
    expect(JSON.stringify(c.events)).toBe(JSON.stringify(b.events));
  }), 120_000);

  it('remembers the plays you opened', () => {
    const s = kv();
    noteSeen({ season: 2030, row: 4 }, s);
    noteSeen({ season: 2030, row: 9 }, s);
    noteSeen({ season: 2030, row: 4 }, s);
    expect(seenPlays(s)).toEqual(['2030:9', '2030:4']);
  });
});
