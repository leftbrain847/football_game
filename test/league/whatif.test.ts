import { describe, expect, it } from 'vitest';
import { branchOf, leaderOf, partsSource, simVocabulary, whatIf, type InsightSource, type PlayerSeasonRow, type SeasonLine } from '../../src/league/insight';
import { emptyDictionary, rollupOf, type SeasonRollup } from '../../src/league/warehouse';
import { baseShape, synthSeason } from './warehouse_fixtures';

const SWEEP = 'pass:slant/short/quick';

/**
 * A league 2040–`to`. `split`: from this season on the history differs (another champion, a family takes over,
 * more points). Seasons before it are the same in both (as a rewound file shares its parent's past).
 */
function league(id: string, to: number, split: number | null): InsightSource {
  const dict = emptyDictionary(), lines: SeasonLine[] = [], rollups: SeasonRollup[] = [];
  for (let y = 2040; y <= to; y++) {
    const shape = baseShape(1500);
    shape.teams = 8;
    const other = split !== null && y >= split;
    if (other) shape.families = { ...shape.families, [SWEEP]: 80 };
    rollups.push(rollupOf(synthSeason(y, dict, shape), dict));
    lines.push({ season: y, champion: other ? 'T5' : 'T1', runnerUp: 'T2', pointsPerGame: 21 + (other ? 3 : 0), records: {}, rules: {} });
  }
  return partsSource({ id, label: id, vocabulary: simVocabulary(null), rollups, dictionary: dict, seasonLines: lines });
}

const row = (season: number, id: string, ppr: number): PlayerSeasonRow => ({ season, player_id: id, player_name: `P${id}`, position: 'RB', recent_team: 'T1', games: 12, fantasy_points_ppr: ppr });

describe('what if: a rewound file against the original', () => {
  it('only a rewound file has an original: its parent lineage and the season it branched on', () => {
    expect(branchOf({ world: 'league-7' })).toBeNull();
    expect(branchOf({ world: 'league-7~2043', parent: { world: 'league-7', from: 2043 } })).toEqual({ parent: { world: 'league-7' }, from: 2043 });
    // A file rewound from a rewound file: its original is that file, with its own lineage.
    const mid = { world: 'league-7~2043', parent: { world: 'league-7', from: 2043 } };
    expect(branchOf({ world: 'league-7~2043~2045', parent: { world: mid.world, from: 2045, lineage: mid } })).toEqual({ parent: mid, from: 2045 });
  });

  it('season by season from the branch: champions, top concept, points, best player, where they first parted', () => {
    const a = league('orig', 2048, null), b = league('branch', 2046, 2045);
    const pa = new Map([[2045, [row(2045, 'x', 300), row(2045, 'y', 200)]]]), pb = new Map([[2045, [row(2045, 'x', 250), row(2045, 'z', 280)]]]);
    const d = whatIf(a, b, 2043, { a: pa, b: pb });
    expect(d.seasons.map((s) => s.season)).toEqual([2043, 2044, 2045, 2046, 2047, 2048]);
    expect(d.shared).toEqual([2043, 2044, 2045, 2046]);
    // The same until 2045.
    expect(d.seasons.slice(0, 2).every((s) => !Object.values(s.differs).some(Boolean))).toBe(true);
    expect(d.firstSplit).toEqual({ season: 2045, what: ['champion', 'family', 'points', 'star'] });
    const s45 = d.seasons.find((s) => s.season === 2045)!;
    expect([s45.a!.champion, s45.b!.champion]).toEqual(['T1', 'T5']);
    expect(s45.b!.family).toBe(SWEEP);
    expect(s45.a!.family).toBe(leaderOf(a.rollups().find((r) => r.season === 2045)!, 'family'));
    expect([s45.a!.points, s45.b!.points]).toEqual([21, 24]);
    expect([s45.a!.star!.id, s45.b!.star!.id]).toEqual(['x', 'z']);
    expect(d.championsDiffer).toBe(2);
    // Seasons only one side has played: shown, never compared.
    const s48 = d.seasons.find((s) => s.season === 2048)!;
    expect(s48.b).toBeNull();
    expect(Object.values(s48.differs).some(Boolean)).toBe(false);
    // The spans' numbers come from the same compare as two eras.
    expect(d.numbers!.a.seasons).toBe('2043–2048');
    expect(d.numbers!.b.seasons).toBe('2043–2046');
    expect(d.numbers!.rows.find((r) => r.id === 'points')!.b).toBe(22.5);
  });

  it('nothing differs yet: no split; a side with no plays from the branch on: no numbers', () => {
    const a = league('orig', 2044, null), b = league('branch', 2044, null);
    const d = whatIf(a, b, 2043);
    expect(d.firstSplit).toBeNull();
    expect(d.championsDiffer).toBe(0);
    expect(whatIf(a, league('young', 2042, null), 2043).numbers).toBeNull();
  });
});
