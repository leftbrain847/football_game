/**
 * What-if: a file started by rewind (src/league/store/rewind.ts) against the file it came from, from the season it
 * branched on. Both leagues are insight sources; the original's seasons are read along the plays store's lineage.
 * Season by season: the champion, the concept run most, points a game, the best player (fantasy points, PPR); where
 * they first parted; and the two spans' numbers side by side (`compare`). Counted from both records only. Pure.
 */
import type { PlaysLineage } from '../store/chunks';
import { compare, fantasyPoints, type Comparison } from './compare';
import { leaderOf } from './model';
import type { InsightSource, PlayerSeasonRow } from './source';

export const WHATIF_CONFIG = {
  /** Points a game: closer than this counts as the same. */
  samePoints: 0.05,
};
export type WhatIfConfig = typeof WHATIF_CONFIG;

/** Where a rewound file branched: the file it came from (its lineage) and its first season of its own. Null: not a rewound file. */
export function branchOf(l: PlaysLineage): { parent: PlaysLineage; from: number } | null {
  if (!l.parent) return null;
  return { parent: l.parent.lineage ?? { world: l.parent.world }, from: l.parent.from };
}

/** One side's season. */
export interface WhatIfSide {
  champion: string | null;
  /** The concept run most (null: no plays that season on this side). */
  family: string | null;
  points: number | null;
  /** The season's best player by fantasy points (PPR), when the side has player rows. */
  star: { id: string; name: string; position: string; team: string; points: number } | null;
}

export interface WhatIfSeason {
  season: number;
  a: WhatIfSide | null;
  b: WhatIfSide | null;
  /** What differs (only when both sides have the season). */
  differs: { champion: boolean; family: boolean; points: boolean; star: boolean };
}

export interface WhatIf {
  from: number;
  /** Seasons both sides have played. */
  shared: number[];
  seasons: WhatIfSeason[];
  /** The first season where something counted differs, and what. */
  firstSplit: { season: number; what: ('champion' | 'family' | 'points' | 'star')[] } | null;
  /** Seasons whose champion differs (of the shared ones). */
  championsDiffer: number;
  /** The two spans' numbers (null: a side has no plays from `from` on). */
  numbers: Comparison | null;
}

const star = (rows: readonly PlayerSeasonRow[] | undefined): WhatIfSide['star'] => {
  if (!rows?.length) return null;
  const pts = (r: PlayerSeasonRow): number => r.fantasy_points_ppr ?? fantasyPoints(r);
  const best = [...rows].sort((x, y) => pts(y) - pts(x) || (x.player_id < y.player_id ? -1 : 1))[0]!;
  return { id: best.player_id, name: best.player_name, position: best.position, team: best.recent_team, points: Math.round(pts(best) * 10) / 10 };
};

/**
 * The original (`a`) against the rewound file (`b`) from season `from` on. `players`: each side's player-season rows
 * by season (absent: no stars).
 */
export function whatIf(a: InsightSource, b: InsightSource, from: number, players: { a?: ReadonlyMap<number, readonly PlayerSeasonRow[]>; b?: ReadonlyMap<number, readonly PlayerSeasonRow[]> } = {}, cfg: WhatIfConfig = WHATIF_CONFIG): WhatIf {
  const sideOf = (src: InsightSource, rows: ReadonlyMap<number, readonly PlayerSeasonRow[]> | undefined, season: number): WhatIfSide | null => {
    const line = src.seasonLines().find((l) => l.season === season), r = src.rollups().find((x) => x.season === season);
    if (!line && !r) return null;
    return { champion: line?.champion ?? null, family: r ? leaderOf(r, 'family') : null, points: line?.pointsPerGame ?? null, star: star(rows?.get(season)) };
  };
  const seasonsOf = (src: InsightSource): number[] => [...new Set([...src.seasonLines().map((l) => l.season), ...src.seasons()])].filter((s) => s >= from);
  const all = [...new Set([...seasonsOf(a), ...seasonsOf(b)])].sort((x, y) => x - y);
  const seasons: WhatIfSeason[] = all.map((season) => {
    const x = sideOf(a, players.a, season), y = sideOf(b, players.b, season);
    const both = !!x && !!y;
    return {
      season, a: x, b: y,
      differs: {
        champion: both && x.champion !== y.champion,
        family: both && x.family !== null && y.family !== null && x.family !== y.family,
        points: both && x.points !== null && y.points !== null && Math.abs(x.points - y.points) >= cfg.samePoints,
        star: both && !!x.star && !!y.star && x.star.id !== y.star.id,
      },
    };
  });
  const shared = seasons.filter((s) => s.a && s.b).map((s) => s.season);
  const split = seasons.find((s) => Object.values(s.differs).some(Boolean));
  const span = (src: InsightSource): [number, number] | null => { const ss = src.seasons().filter((s) => s >= from); return ss.length ? [ss[0]!, ss[ss.length - 1]!] : null; };
  const sa = span(a), sb = span(b);
  return {
    from, shared, seasons,
    firstSplit: split ? { season: split.season, what: (Object.keys(split.differs) as (keyof WhatIfSeason['differs'])[]).filter((k) => split.differs[k]) } : null,
    championsDiffer: seasons.filter((s) => s.differs.champion).length,
    numbers: sa && sb ? compare({ source: a, from: sa[0], to: sa[1] }, { source: b, from: sb[0], to: sb[1] }) : null,
  };
}
