/**
 * "Worth a look" (J, 2026-12-06: "some grading system that marks which get indexed for expected retrieval (and
 * suggested)"): the top-graded plays the player hasn't seen yet, newest seasons first among equals, with their
 * reasons. Read from the keep chunks only (every kept play replays without a re-sim). Pure. A play a curated list
 * kept (warehouse/keep.ts: the season's wildest, its biggest moments, your players', your team's) is a candidate
 * whatever its grade, and says which list kept it and why before its grade's reasons.
 */
import type { KeptPlays } from './digest';
import type { KeepList } from '../warehouse/keep';
import { playKeyId, type PlayKey } from './recall';

export interface WorthConfig {
  /** How many to suggest. */
  count: number;
  /** Only plays graded at least this. */
  minScore: number;
  /** At most this many from one season (so one wild year doesn't fill the list). */
  perSeason: number;
  /** localStorage key of the seen plays (the client's), and how many it remembers. */
  seenKey: string;
  seenMax: number;
  /** Reasons shown a play (the list's words first, then the grade's). */
  maxReasons: number;
  /** Each list in words (empty: no tag). */
  listWords: Record<KeepList, string>;
}

export const DEFAULT_WORTH_CONFIG: WorthConfig = {
  count: 5, minScore: 40, perSeason: 3, seenKey: 'football-game.seen-plays.v1', seenMax: 2000, maxReasons: 4,
  listWords: { starred: 'You starred it', importance: 'One of the season\'s biggest moments', insanity: 'One of the season\'s wildest plays', followed: 'A player you follow', team: 'Your team\'s best', grade: '' },
};

/** `lists`: the words of the lists that kept it (none for older chunks or a grade fill). */
export interface WorthPick extends PlayKey { score: number; reasons: string[]; lists: string[]; world?: string }

const CURATED: readonly KeepList[] = ['starred', 'importance', 'insanity', 'followed', 'team'];

/** The suggestions from seasons' kept plays (any order), skipping seen plays (`playKeyId`s). */
export function worthALook(kept: readonly KeptPlays[], seen: ReadonlySet<string>, cfg: WorthConfig = DEFAULT_WORTH_CONFIG): WorthPick[] {
  const all: WorthPick[] = [];
  for (const k of kept) for (const g of k.grades ?? []) {
    const key = { season: k.season, row: g.row };
    const curated = (g.lists ?? []).some((l) => CURATED.includes(l));
    if ((g.score >= cfg.minScore || curated) && !seen.has(playKeyId(key))) {
      const reasons = [...new Set([...(g.why ?? []), ...g.reasons])].slice(0, cfg.maxReasons);
      all.push({ ...key, score: g.score, reasons, lists: (g.lists ?? []).map((l) => cfg.listWords[l]).filter(Boolean) });
    }
  }
  all.sort((a, b) => b.score - a.score || b.season - a.season || a.row - b.row);
  const per = new Map<number, number>(), out: WorthPick[] = [];
  for (const p of all) {
    if (out.length >= cfg.count) break;
    const n = per.get(p.season) ?? 0;
    if (n >= cfg.perSeason) continue;
    per.set(p.season, n + 1);
    out.push(p);
  }
  return out;
}

/** The seen list with one more (newest last, the oldest dropped past `seenMax`). */
export function markSeen(seen: readonly string[], key: PlayKey, cfg: WorthConfig = DEFAULT_WORTH_CONFIG): string[] {
  const id = playKeyId(key);
  return [...seen.filter((x) => x !== id), id].slice(-cfg.seenMax);
}
