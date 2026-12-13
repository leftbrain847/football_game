/**
 * Film Room pickers for where players lined up and for packages (#241 Q8b; docs/decisions/film_room.md). Pure
 * helpers over the league's existing queries: the area chips come from `DEFAULT_ALIGNMENT_CONFIG`, the package
 * list from a `PackageBook` folded from the seasons' rows here in the client (`addSeason`, deterministic, nothing
 * stored). No DOM.
 */
import { PLAYOFF_WEEK } from '../../league/season';
import { addSeason, DEFAULT_ALIGNMENT_CONFIG, DEFAULT_PACKAGE_CONFIG, isEstablished, newPackageBook, type AlignmentConfig, type PackageBook, type PackageConfig, type PackageDate, type PackageRecord } from '../../league/filmroom';
import type { Warehouse } from '../../league/playlog';

/** The area chips: id and plain-language label, in the config's order. */
export const areaChoices = (cfg: AlignmentConfig = DEFAULT_ALIGNMENT_CONFIG): { v: string; label: string }[] => cfg.areas.map((a) => ({ v: a.id, label: a.label }));

/** A tapped chip as the next state's area: the same chip again clears it. */
export const toggled = (now: string | null, tapped: string): string | null => (now === tapped ? null : tapped);

/** The seasons a package list covers: the state's range clipped to the league's seasons, none picked = the latest `span`. Both ends or one, as the Film Room reads them (`seasonsOf`). */
export function lookSeasons(range: { from: number; to: number } | null, all: readonly number[], span: number): number[] {
  const sorted = [...all].sort((a, b) => a - b);
  if (!range) return sorted.slice(-span);
  return sorted.filter((y) => y >= range.from && y <= range.to);
}

/** One line of the package list. */
export interface PackageRow { id: string; name: string; side: 'off' | 'def'; born: string; inventor: string; snaps: number }

/** When a package was first seen, in words: "2031 · wk 4", "2031 · playoffs 2", or just the season. */
export function bornWords(d: PackageDate): string {
  const wk = d.week < 0 ? null : d.week >= PLAYOFF_WEEK ? `playoffs ${d.week - PLAYOFF_WEEK}` : `wk ${d.week}`;
  return wk ? `${d.season} · ${wk}` : String(d.season);
}

/**
 * The established packages (at least `minSnaps` snaps in one of `seasons`), most snaps first (ties by id), with the
 * snaps counted in those seasons only. `team` names an inventor from its key.
 */
export function packageRows(book: PackageBook, seasons: readonly number[], team: (key: string) => string, cfg: PackageConfig = DEFAULT_PACKAGE_CONFIG): PackageRow[] {
  const rows: PackageRow[] = [];
  for (const r of Object.values(book.records) as PackageRecord[]) {
    if (!seasons.some((s) => isEstablished(r, s, cfg))) continue;
    rows.push({ id: r.id, name: r.name, side: r.side, born: bornWords(r.birth), inventor: team(r.inventor), snaps: seasons.reduce((n, s) => n + (r.bySeason[s] ?? 0), 0) });
  }
  return rows.sort((a, b) => b.snaps - a.snaps || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/** Why a package list is empty, in words (null: it isn't). `missing`: seasons whose rows are gone. */
export function packagesEmpty(rows: readonly PackageRow[], seasons: readonly number[], missing: readonly number[]): string | null {
  if (rows.length) return null;
  if (!seasons.length) return 'No seasons to read.';
  if (missing.length >= seasons.length) return 'These seasons\' plays were cleared to make room, so their packages can\'t be read. Making a season again brings its plays back.';
  return 'No package has been run often enough yet (20 snaps in a season) in these seasons.';
}

/**
 * The book over `seasons`, folded one season at a time from their rows (`rows` may be missing for a season: it's
 * named in `missing`, not guessed). `pause` is awaited between seasons so the page can paint.
 */
export async function buildBook(
  seasons: readonly number[], rows: (season: number) => Promise<Warehouse | null>,
  o: { cfg?: PackageConfig; pause?: () => Promise<void>; signal?: { readonly aborted: boolean }; onProgress?: (share: number) => void } = {},
): Promise<{ book: PackageBook; missing: number[] }> {
  const book = newPackageBook(), missing: number[] = [];
  for (let i = 0; i < seasons.length; i++) {
    if (o.signal?.aborted) break;
    await o.pause?.();
    const s = seasons[i]!, wh = await rows(s);
    if (!wh || !wh.plays.length) missing.push(s); else { addSeason(book, s, wh, o.cfg); }
    o.onProgress?.((i + 1) / seasons.length);
  }
  return { book, missing };
}
