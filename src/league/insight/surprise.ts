/**
 * "Surprise me": one counted, unusual fact from a league's own record, and the page that shows its evidence. The
 * candidates come only from what the insight layer already counts (eras, rule changes against points a game, play
 * lineages and copies, the season lines' titles and scoring, the rollups' record plays, player-season bodies against
 * their position), each with a score of how unusual it is. The pick is seeded by the league's key and a counter the
 * host bumps per tap: taps vary, the same tap on the same league gives the same fact. Pure (no clock, no Math.random).
 */
import { deriveSeed } from '../../franchise/seeds';
import { erasOf, ruleChanges, ruleChangeWords, rulePage } from './model';
import { moveCareerLeaders, movePeaks } from './moves';
import { lineageTree, staffProfiles, storiesOf } from './people';
import type { InsightSource, PlayerSeasonRow } from './source';

export const SURPRISE_CONFIG = {
  /** The most unusual candidates a pick draws from (each is shown once before any repeats). */
  pool: 8,
  /** Seasons with plays before a league has anything to surprise with. */
  minSeasons: 2,
  /** A reign worth naming: seasons in a row. */
  minReign: 3,
  /** Rule change: points a game moved at least this much (before vs after) to count. */
  minRulePoints: 0.5,
  /** Points a game: the score is the change over this. */
  pointsScale: 4,
  /** A one-season jump in points a game worth naming. */
  minJump: 1,
  /** A play family tree: plays in it to count, and the score's scale. */
  minLineage: 2,
  lineageScale: 6,
  /** Copies a staff's plays earned to count, and the score's scale. */
  minCopies: 2,
  copiesScale: 12,
  /** Titles by one team to count. */
  minTitles: 2,
  /** Ball carriers: carries in the season to count, peers at his position to compare with, and the z-score scale. */
  minCarries: 40,
  minPeers: 4,
  bodyScale: 2.5,
  /** Player seasons read (the newest), or every season while there are no more than `allPlayerSeasons`. */
  playerSeasons: 6,
  allPlayerSeasons: 40,
  /** The biggest play: points added (hundredths) over this. */
  bigPlayScale: 700,
  /** Moves: a peak season's score is (peak / median − 1) over this; a career leader's (lead over the next man − 1) over this. */
  movePeakScale: 1,
  moveLeaderScale: 1,
  /** Tackles broken by a move a career leader needs to count. */
  moveLeaderMin: 5,
};
export type SurpriseConfig = typeof SURPRISE_CONFIG;

/** Where a surprise leads: a page of the insight section. */
export type SurpriseTarget =
  | { k: 'family'; key: string }
  | { k: 'call'; key: string }
  | { k: 'rule'; season: number }
  | { k: 'season'; season: number }
  | { k: 'team'; team: string }
  | { k: 'play'; id: string }
  | { k: 'player'; id: string }
  | { k: 'snap'; season: number; row: number };

export interface Surprise {
  /** Stable id (kind and subject): the same fact keeps its id. */
  id: string;
  kind: 'reign' | 'defense' | 'rule' | 'jump' | 'lineage' | 'copied' | 'titles' | 'bigPlay' | 'body' | 'movePeak' | 'moveLeader';
  /** One line, from the counted numbers only. */
  teaser: string;
  /** How unusual (bigger is rarer); compares candidates of every kind. */
  score: number;
  target: SurpriseTarget;
}

const r1 = (x: number): string => x.toFixed(1);
const r2 = (x: number): number => Math.round(x * 100) / 100;
const plural = (n: number, w: string): string => `${n} ${w}${n === 1 ? '' : 's'}`;

/** Every candidate the league's record supports, most unusual first (ties by id). `players`: player-season rows. */
export function surpriseCandidates(src: InsightSource, players: readonly { season: number; rows: readonly PlayerSeasonRow[] }[] = [], cfg: SurpriseConfig = SURPRISE_CONFIG): Surprise[] {
  const rs = src.rollups(), lines = src.seasonLines(), v = src.vocabulary;
  if (rs.length < cfg.minSeasons) return [];
  const out: Surprise[] = [];
  const n = rs.length;

  // The longest reigns, offense and defense.
  for (const cube of ['family', 'call'] as const) {
    const reign = erasOf(rs, lines, undefined, undefined, v, cube).filter((e) => e.kind === 'reign' && e.family && e.to - e.from + 1 >= cfg.minReign)
      .sort((a, b) => b.to - b.from - (a.to - a.from) || a.from - b.from)[0];
    if (!reign) continue;
    const len = reign.to - reign.from + 1;
    out.push({
      id: `${cube === 'family' ? 'reign' : 'defense'}:${reign.family}`, kind: cube === 'family' ? 'reign' : 'defense',
      teaser: cube === 'family'
        ? `${reign.label} was the most-run concept ${len} seasons in a row, ${reign.from}–${reign.to}.`
        : `${reign.label} was the most-called defense ${len} seasons in a row, ${reign.from}–${reign.to}.`,
      score: r2(len / Math.max(cfg.minReign, n) + len / 10),
      target: cube === 'family' ? { k: 'family', key: reign.family! } : { k: 'call', key: reign.family! },
    });
  }

  // The rule change that moved points a game the most.
  const rules = ruleChanges(lines).map((c) => {
    const p = rulePage(rs, lines, c.season, undefined, v), pts = p?.rows.find((x) => x.id === 'points');
    return pts && pts.before !== null && pts.after !== null ? { c, before: pts.before, after: pts.after } : null;
  }).filter((x): x is NonNullable<typeof x> => !!x && Math.abs(x.after - x.before) >= cfg.minRulePoints)
    .sort((a, b) => Math.abs(b.after - b.before) - Math.abs(a.after - a.before) || a.c.season - b.c.season);
  if (rules[0]) {
    const { c, before, after } = rules[0];
    out.push({ id: `rule:${c.season}`, kind: 'rule', teaser: `After ${c.season}'s ${c.changes.length ? 'rule change' : 'change of speed'} (${ruleChangeWords(c)}), points a game went from ${r1(before)} to ${r1(after)}.`, score: r2(Math.abs(after - before) / cfg.pointsScale), target: { k: 'rule', season: c.season } });
  }

  // The biggest one-season jump in points a game.
  const pts = lines.filter((l) => l.pointsPerGame !== null).sort((a, b) => a.season - b.season);
  let jump: { from: (typeof pts)[number]; to: (typeof pts)[number]; d: number } | null = null;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]!, b = pts[i]!;
    if (b.season !== a.season + 1) continue;
    const d = b.pointsPerGame! - a.pointsPerGame!;
    if (Math.abs(d) >= cfg.minJump && (!jump || Math.abs(d) > Math.abs(jump.d))) jump = { from: a, to: b, d };
  }
  if (jump) out.push({ id: `jump:${jump.to.season}`, kind: 'jump', teaser: `Points a game ${jump.d > 0 ? 'jumped' : 'fell'} from ${r1(jump.from.pointsPerGame!)} in ${jump.from.season} to ${r1(jump.to.pointsPerGame!)} in ${jump.to.season}, the league's biggest one-season ${jump.d > 0 ? 'rise' : 'drop'}.`, score: r2(Math.abs(jump.d) / cfg.pointsScale), target: { k: 'season', season: jump.to.season } });

  // The most titles by one team.
  const titles = new Map<string, number[]>();
  for (const l of lines) if (l.champion) (titles.get(l.champion) ?? titles.set(l.champion, []).get(l.champion)!).push(l.season);
  const dyn = [...titles.entries()].sort((a, b) => b[1].length - a[1].length || (a[0] < b[0] ? -1 : 1))[0];
  if (dyn && dyn[1].length >= cfg.minTitles) {
    const seasonsWithChamp = lines.filter((l) => l.champion).length;
    out.push({ id: `titles:${dyn[0]}`, kind: 'titles', teaser: `${v.team(dyn[0]).name} won ${plural(dyn[1].length, 'title')} in ${plural(seasonsWithChamp, 'season')} (${dyn[1].join(', ')}).`, score: r2((dyn[1].length / Math.max(1, seasonsWithChamp)) * 2), target: { k: 'team', team: dyn[0] } });
  }

  // The biggest single play on record.
  const big = rs.map((r) => r.records.biggestEpa).filter((x): x is NonNullable<typeof x> => !!x).sort((a, b) => b.epa - a.epa || a.season - b.season || a.row - b.row)[0];
  if (big) out.push({ id: `bigPlay:${big.season}:${big.row}`, kind: 'bigPlay', teaser: `The biggest play on record: ${v.team(big.team).name} added ${(big.epa / 100).toFixed(2)} points on one snap in ${big.season}.`, score: r2(big.epa / cfg.bigPlayScale), target: { k: 'snap', season: big.season, row: big.row } });

  // Plays: the biggest family tree, and the staff whose plays were copied most.
  const almanac = src.almanac?.() ?? null;
  const stories = storiesOf(rs, almanac);
  if (stories.size) {
    let best: { id: string; size: number; copies: number; name: string } | null = null;
    for (const p of stories.values()) {
      if (p.parent && stories.has(p.parent)) continue;
      const t = lineageTree(stories, p.id);
      if (t && t.size >= cfg.minLineage && (!best || t.size > best.size || (t.size === best.size && t.copies > best.copies))) best = { id: p.id, size: t.size, copies: t.copies, name: p.name };
    }
    if (best) out.push({ id: `lineage:${best.id}`, kind: 'lineage', teaser: `${best.name} grew a family of ${best.size} plays${best.copies ? `, copied by other teams ${plural(best.copies, 'time')}` : ''}.`, score: r2(best.size / cfg.lineageScale), target: { k: 'play', id: best.id } });
    const staff = staffProfiles(almanac, stories, v).filter((s) => s.copiesEarned >= cfg.minCopies).sort((a, b) => b.copiesEarned - a.copiesEarned || (a.team < b.team ? -1 : 1))[0];
    if (staff) out.push({ id: `copied:${staff.team}`, kind: 'copied', teaser: `${staff.name}'s staff drew up ${plural(staff.invented.length, 'play')}; other teams copied them ${plural(staff.copiesEarned, 'time')}.`, score: r2(staff.copiesEarned / cfg.copiesScale), target: { k: 'team', team: staff.team } });
  }

  // The oddest-bodied ball carrier: his weight against the other carriers at his position that season.
  let odd: { row: PlayerSeasonRow; z: number; mean: number } | null = null;
  for (const s of [...players].sort((a, b) => b.season - a.season).slice(0, cfg.playerSeasons)) {
    const carriers = s.rows.filter((r) => (r.carries ?? 0) >= cfg.minCarries && typeof r.weight === 'number' && r.weight > 0);
    const byPos = new Map<string, PlayerSeasonRow[]>();
    for (const r of carriers) (byPos.get(r.position) ?? byPos.set(r.position, []).get(r.position)!).push(r);
    for (const group of byPos.values()) {
      if (group.length < cfg.minPeers) continue;
      const mean = group.reduce((a, r) => a + r.weight!, 0) / group.length;
      const sd = Math.sqrt(group.reduce((a, r) => a + (r.weight! - mean) ** 2, 0) / group.length);
      if (sd <= 0) continue;
      for (const r of group) {
        const z = (r.weight! - mean) / sd;
        if (!odd || Math.abs(z) > Math.abs(odd.z) || (Math.abs(z) === Math.abs(odd.z) && (r.season < odd.row.season || (r.season === odd.row.season && r.player_id < odd.row.player_id)))) odd = { row: r, z, mean };
      }
    }
  }
  if (odd) {
    const r = odd.row, d = Math.round(Math.abs(r.weight! - odd.mean));
    out.push({ id: `body:${r.season}:${r.player_id}`, kind: 'body', teaser: `${r.player_name}, a ${Math.round(r.weight!)} lb ${r.position}, carried ${r.carries} times in ${r.season}: ${d} lb ${r.weight! > odd.mean ? 'heavier' : 'lighter'} than the average ${r.position} who carried that much.`, score: r2(Math.abs(odd.z) / cfg.bodyScale), target: { k: 'player', id: r.player_id } });
  }

  // Ball carriers' moves: the move whose best season stands out most, and the career leader furthest ahead.
  const peak = movePeaks(rs).sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : 1))[0];
  if (peak && peak.season !== undefined) out.push({ id: `movePeak:${peak.move}:${peak.season}`, kind: 'movePeak', teaser: peak.text, score: r2(peak.score / cfg.movePeakScale), target: { k: 'season', season: peak.season } });
  // A career leader only from every season's lines (the newest few can't say who leads all-time).
  const covers = src.seasons().every((s) => players.some((p) => p.season === s));
  const lead = (covers ? moveCareerLeaders(players) : []).filter((f) => Number(f.evidence.won) >= cfg.moveLeaderMin).sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : 1))[0];
  if (lead?.player) out.push({ id: `moveLeader:${lead.move}:${lead.player.id}`, kind: 'moveLeader', teaser: lead.text, score: r2(lead.score / cfg.moveLeaderScale), target: { k: 'player', id: lead.player.id } });

  return out.sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : 1));
}

/**
 * One surprise for tap `counter` (0, 1, 2, …) on league `key`: the `pool` most unusual candidates in an order seeded by
 * (key, round), shown one per tap, so every one comes up once before any repeats. Null: nothing to tell yet.
 */
export function pickSurprise(cands: readonly Surprise[], key: string, counter: number, cfg: SurpriseConfig = SURPRISE_CONFIG): Surprise | null {
  const pool = cands.slice(0, Math.max(1, cfg.pool));
  if (!pool.length) return null;
  const c = Math.max(0, Math.floor(counter)), round = Math.floor(c / pool.length);
  // A seeded shuffle (Fisher–Yates on derived seeds), so the round's order is the same on every device.
  const order = pool.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = deriveSeed(0, 'surprise', key, round, i) % (i + 1);
    [order[i], order[j]] = [order[j]!, order[i]!];
  }
  return pool[order[c % pool.length]!]!;
}
