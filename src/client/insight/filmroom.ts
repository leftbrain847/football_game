/**
 * The Film Room (#241 item 4, docs/decisions/film_room.md): find any snap the league has played. Filters (seasons,
 * a team on offense, defense or either, down, distance, concept, result), a sort (grade, points added, yards,
 * newest), and the snaps as a list, each with its address (season · week · drive) and opening its film (the snap
 * page: the play replayed, Watch in 3D). The query is `findSnaps` (src/league/filmroom, pure, tested) over the
 * section's `InsightSource`; seasons that can't answer (rows cleared, never graded) get a Rebuild link to the host's
 * Make again. DOM only. Text goes in as text.
 */
import { PLAYOFF_WEEK } from '../../league/season';
import { findSnaps, type FilmHit, type FilmQuery, type FilmResult, type Rebuild } from '../../league/filmroom';
import { LIST_SORTS, listRows, type ListSort, type ResultKind } from '../../league/warehouse';
import { chip } from '../kit';
import { areaChoices, buildBook, lookSeasons, packageRows, packagesEmpty, toggled, type PackageRow } from './film_looks';
import type { PackageBook } from '../../league/filmroom';
import { keepState, sameState } from '../nav/keep';
import { el } from '../ui';
import type { FilmFilter } from './film_links';
import { head, link, section, table, type Nav } from './shell';
import { DIST_WORDS, DOWN_WORDS, epa, int } from './words';

export const FILM_UI = {
  /** Snaps listed. */
  limit: 50,
  /** Seasons read when only one end of the range is picked: this many from that end (none picked: the query layer's latest decade). */
  span: 10,
  /** Packages listed in the picker. */
  packages: 12,
};

export interface FilmState {
  from: number | null;
  to: number | null;
  /** A team's key (the dictionary's), and which side of the ball. */
  team: string | null;
  side: 'off' | 'def' | 'either';
  down: number | null;
  dist: number | null;
  /** A play family's key. */
  family: string | null;
  result: ResultKind | null;
  /** Where players lined up (an `AlignmentConfig` area id). */
  area: string | null;
  /** A package (`PackageRecord.id`) either side ran. */
  pkg: string | null;
  sort: ListSort;
}

const fresh = (): FilmState => ({ from: null, to: null, team: null, side: 'either', down: null, dist: null, family: null, result: null, area: null, pkg: null, sort: 'grade' });

export const RESULT_WORDS: Record<ResultKind, string> = { td: 'Touchdown', turnover: 'Turnover', sack: 'Sack', explosive: 'Explosive' };
export const SORT_WORDS: Record<ListSort, string> = { grade: 'Grade', epa: 'Points added', yards: 'Yards', newest: 'Newest' };

/** The seasons the state picks: both ends as picked; one end, `FILM_UI.span` seasons from it; none, null (the default). */
export function seasonsOf(s: Pick<FilmState, 'from' | 'to'>, span = FILM_UI.span): { from: number; to: number } | null {
  if (s.from !== null && s.to !== null) return { from: s.from, to: s.to };
  if (s.from !== null) return { from: s.from, to: s.from + span - 1 };
  if (s.to !== null) return { from: s.to - span + 1, to: s.to };
  return null;
}

/** From after To: the range is backwards (nothing to read). */
export const backwards = (s: Pick<FilmState, 'from' | 'to'>): boolean => s.from !== null && s.to !== null && s.from > s.to;

/** The query the state asks (pure; no seasons: `findSnaps`' default, the latest decade). */
export function filmQueryOf(s: FilmState, limit = FILM_UI.limit): FilmQuery {
  const seasons = seasonsOf(s);
  return {
    ...(seasons ? { seasons } : {}),
    ...(s.team !== null ? { team: { team: s.team, side: s.side } } : {}),
    ...(s.down !== null ? { downs: [s.down] } : {}),
    ...(s.dist !== null ? { distances: [s.dist] } : {}),
    ...(s.family !== null ? { families: [s.family] } : {}),
    ...(s.result !== null ? { results: [s.result] } : {}),
    ...(s.area !== null ? { area: s.area } : {}),
    ...(s.pkg !== null ? { package: s.pkg } : {}),
    sort: s.sort, limit,
  };
}

/** What the seasons that can't answer need, in words (null: every season answered). Pure. */
export function rebuildWords(rb: readonly Rebuild[]): { text: string; seasons: number[]; button: boolean } | null {
  if (!rb.length) return null;
  const ss = rb.map((r) => r.season), list = ss.length > 3 ? `${ss.length} seasons (${ss[0]}–${ss[ss.length - 1]})` : ss.join(', ');
  const fixable = rb.filter((r) => r.why !== 'index');
  if (!fixable.length) return { text: `Not on this device: ${list}.`, seasons: ss, button: false };
  const one = ss.length === 1, rows = fixable.some((r) => r.why === 'rows');
  const why = rows ? (one ? 'its plays were cleared to make room' : 'their plays were cleared to make room') : (one ? 'it was never graded and its plays were cleared' : 'they were never graded and their plays were cleared');
  return { text: `Left out: ${list}, because ${why}. Making a season again brings its plays back.`, seasons: fixable.map((r) => r.season), button: true };
}

/** A hit's address in words: "2031 · wk 4 · drive 3", "2031 · playoffs 2 · drive 9" (the log's weeks; -1: unknown). */
export const addressWords = (h: Pick<FilmHit, 'address'>): string => addressParts(h).join(' · ');
/** The address as when (season, week) and where in the game (the drive). */
function addressParts(h: Pick<FilmHit, 'address'>): [string, string] {
  const { season, week, drive } = h.address;
  const wk = week < 0 ? null : week >= PLAYOFF_WEEK ? `playoffs ${week - PLAYOFF_WEEK}` : `wk ${week}`;
  return [wk ? `${season} · ${wk}` : String(season), drive ? `drive ${drive}` : 'kickoff'];
}

/** Kept while the section lives, so coming back from a snap finds the same list. */
const states = new WeakMap<object, FilmState>();
/** The listing in flight per section (a new one cancels it). */
const running = new WeakMap<object, { aborted: boolean }>();
/** The last answer per section and the question it answered: back from a snap, the list draws at once (and the scroll lands). */
const answers = new WeakMap<object, { key: string; r: FilmResult }>();
/** Let the page paint between chunks (progress shows, taps answer): a macrotask, not a resolved promise. */
const yieldToPage = (): Promise<void> => new Promise((ok) => setTimeout(ok, 0));

/** What the page's pickers offer: a link's value outside them is dropped (the pickers never show Any while the query filters). */
export interface FilmOptions { seasons: readonly number[]; teams: readonly string[]; families: readonly string[] }

/**
 * A link's filters over a fresh state, keeping only values the page's pickers offer; `dropped` names the rest in
 * words ("team t9"), so the page can say the link asked for something this league doesn't have. Pure.
 */
export function applyFilter(filter: FilmFilter, o: FilmOptions): { state: FilmState; dropped: string[] } {
  const st = fresh(), dropped: string[] = [];
  const keep = <K extends keyof FilmState>(k: K, ok: boolean, words: string): void => {
    const x = filter[k];
    if (x === undefined || x === null) return;
    if (ok) st[k] = x as FilmState[K]; else dropped.push(words);
  };
  keep('from', o.seasons.includes(filter.from as number), `season ${String(filter.from)}`);
  keep('to', o.seasons.includes(filter.to as number), `season ${String(filter.to)}`);
  keep('team', o.teams.includes(filter.team as string), `team ${String(filter.team)}`);
  keep('side', filter.side === 'off' || filter.side === 'def' || filter.side === 'either', `side ${String(filter.side)}`);
  keep('down', typeof filter.down === 'number' && filter.down >= 1 && filter.down < DOWN_WORDS.length && Number.isInteger(filter.down), `down ${String(filter.down)}`);
  keep('dist', typeof filter.dist === 'number' && filter.dist >= 0 && filter.dist < DIST_WORDS.length && Number.isInteger(filter.dist), `distance ${String(filter.dist)}`);
  keep('family', o.families.includes(filter.family as string), `concept ${String(filter.family)}`);
  keep('result', typeof filter.result === 'string' && filter.result in RESULT_WORDS, `result ${String(filter.result)}`);
  keep('area', typeof filter.area === 'string' && areaChoices().some((a) => a.v === filter.area), `lineup ${String(filter.area)}`);
  keep('pkg', typeof filter.pkg === 'string' && filter.pkg !== '', `package ${String(filter.pkg)}`);
  keep('sort', (LIST_SORTS as readonly string[]).includes(filter.sort as string), `sort ${String(filter.sort)}`);
  return { state: st, dropped };
}

/**
 * The page. `filter`: a deep link's filters (the route's), set over a fresh state when the page opens; changing any
 * filter then swaps the route for a plain `{ k: 'film' }`, so Back from a snap keeps the changes.
 */
export function filmRoom(nav: Nav, filter?: FilmFilter): HTMLElement {
  const src = nav.src, dict = src.dictionary(), v = src.vocabulary, seasons = src.seasons();
  const byName = (list: readonly string[], words: (k: string) => string): { v: string; label: string }[] =>
    list.map((k) => ({ v: k, label: words(k) })).filter((x) => x.label && x.label !== '–').sort((a, b) => a.label.localeCompare(b.label));
  const scrimmage = dict.families.filter((k) => { const kind = v.familyKind(k); return kind === 'run' || kind === 'pass'; });
  const teamOpts = byName(dict.teams, (k) => v.team(k).name), familyOpts = byName(scrimmage, v.family);
  let dropped: string[] = [];
  if (filter) {
    const a = applyFilter(filter, { seasons, teams: teamOpts.map((x) => x.v), families: familyOpts.map((x) => x.v) });
    states.set(nav, a.state);
    dropped = a.dropped;
  }
  let s = states.get(nav);
  if (!s) { s = fresh(); states.set(nav, s); }
  const st = s;
  const out = el('div', { className: 'ins-ex-out' });
  const redraw = (): void => nav.swap({ k: 'film' });

  const select = (label: string, value: string | number | null, options: { v: string | number | null; label: string }[], set: (x: string) => void): HTMLElement => {
    const sel = el('select', { className: 'ins-select' }, options.map((o) => { const op = el('option', { text: o.label }); op.value = o.v === null ? '' : String(o.v); op.selected = o.v === value; return op; }));
    sel.setAttribute('aria-label', label);
    sel.addEventListener('change', () => { set(sel.value); redraw(); });
    return el('label', { className: 'ins-field' }, [el('span', { text: label }), sel]);
  };
  const chips = <T>(label: string, value: T | null, opts: { v: T; label: string }[], set: (x: T | null) => void, any = true): HTMLElement =>
    el('div', { className: 'ins-field' }, [el('span', { text: label }), el('div', { className: 'ins-chips' }, [
      ...(any ? [chip('Any', value === null, () => { set(null); redraw(); })] : []),
      ...opts.map((o) => chip(o.label, value === o.v, () => { set(o.v); redraw(); })),
    ])]);
  const num = (x: string): number | null => (x === '' ? null : Number(x));
  const any = { v: null, label: 'Any' };

  const filters = el('div', { className: 'ins-ex-filters' }, [
    el('div', { className: 'ins-ex-row' }, [
      select('From', st.from, [{ v: null, label: 'Auto' }, ...seasons.map((y) => ({ v: y, label: String(y) }))], (x) => { st.from = num(x); }),
      select('To', st.to, [{ v: null, label: 'Auto' }, ...seasons.map((y) => ({ v: y, label: String(y) }))], (x) => { st.to = num(x); }),
      select('Team', st.team, [any, ...teamOpts], (x) => { st.team = x === '' ? null : x; }),
      select('Concept', st.family, [any, ...familyOpts], (x) => { st.family = x === '' ? null : x; }),
    ]),
    ...(st.team !== null ? [chips('Team on', st.side, [{ v: 'either' as const, label: 'Either side' }, { v: 'off' as const, label: 'Offense' }, { v: 'def' as const, label: 'Defense' }], (x) => { st.side = x ?? 'either'; }, false)] : []),
    chips('Down', st.down, DOWN_WORDS.map((w, i) => ({ v: i, label: w })).slice(1), (x) => { st.down = x; }),
    chips('Distance', st.dist, DIST_WORDS.map((w, i) => ({ v: i, label: w })), (x) => { st.dist = x; }),
    chips('Where they lined up', st.area, areaChoices(), (x) => { st.area = x === null ? null : toggled(st.area, x); }),
    packagePicker(nav, st, redraw),
    chips('Result', st.result, (Object.keys(RESULT_WORDS) as ResultKind[]).map((k) => ({ v: k, label: RESULT_WORDS[k] })), (x) => { st.result = x; }),
  ]);
  const shape = el('div', { className: 'ins-ex-shape ins-film-shape' }, [
    chips('Sort by', st.sort, LIST_SORTS.map((k) => ({ v: k, label: SORT_WORDS[k] })), (x) => { st.sort = x ?? 'grade'; }, false),
    el('button', { className: 'ghost ins-reset', text: 'Reset', onClick: () => { states.set(nav, fresh()); redraw(); } }),
  ]);

  void run(nav, st, out);
  return keepState(el('div', { className: 'ins-page ins-film-room' }, [
    head(`${src.label} · ${seasons.length} seasons`, 'Film Room', 'Every snap the league has played. Filter, sort, tap one to watch it.'),
    ...(nav.ctx.reels ? [el('div', { className: 'ins-reel-bar' }, [link('Your reels ›', () => nav.go({ k: 'reels' }))])] : []),
    section('Find', [
      ...(dropped.length ? [el('p', { className: 'ins-note ins-film-dropped', text: `The link asked for ${dropped.join(', ')}, which this league doesn't have here; left out.` })] : []),
      filters, shape,
    ]),
    out,
  ]), 'ins-film-room', {
    get: () => ({ ...st }),
    set: (x) => {
      if (!x || typeof x !== 'object' || sameState(x, st)) return true;
      states.set(nav, { ...fresh(), ...(x as Partial<FilmState>) });
      redraw();
      return true;
    },
  });
}

/** Package books per section and the seasons they cover (a book is folded from rows, never stored). */
const books = new WeakMap<object, { key: string; book: PackageBook; missing: number[] }>();

/**
 * The package picker: established packages in the range, most snaps first. Reading them folds the seasons' rows,
 * so it waits for a tap ("Show packages") instead of running on every visit. Pure helpers in film_looks.ts.
 */
function packagePicker(nav: Nav, st: FilmState, redraw: () => void): HTMLElement {
  const src = nav.src, seasons = lookSeasons(seasonsOf(st), src.seasons(), FILM_UI.span), key = seasons.join(',');
  const box = el('div', { className: 'ins-field ins-film-packages' }, [el('span', { text: 'Package' })]);
  const kept = books.get(nav);
  const pick = (r: PackageRow | null, id: string | null): HTMLElement => el('div', { className: 'ins-chips' }, [
    chip(r ? `${r.name} · selected` : `Package ${id} · selected`, true, () => { st.pkg = null; redraw(); }),
  ]);
  if (st.pkg !== null) box.appendChild(pick(kept?.key === key ? packageRows(kept.book, seasons, (k) => nav.src.vocabulary.team(k).name).find((x) => x.id === st.pkg) ?? null : null, st.pkg));
  if (!src.rows) { box.appendChild(el('p', { className: 'ins-note', text: 'Packages need the plays on this device, which this source doesn\'t keep.' })); return box; }
  const list = el('div', { className: 'ins-film-pkglist' });
  const show = (b: { book: PackageBook; missing: number[] }): void => {
    const rows = packageRows(b.book, seasons, (k) => src.vocabulary.team(k).name), why = packagesEmpty(rows, seasons, b.missing);
    list.replaceChildren(...(why ? [el('p', { className: 'ins-note', text: why })] : rows.slice(0, FILM_UI.packages).map((r) => el('button', {
      className: `ins-snapline${st.pkg === r.id ? ' on' : ''}`, onClick: () => { st.pkg = st.pkg === r.id ? null : r.id; redraw(); },
    }, [el('b', { text: r.name }), el('span', { text: `${r.side === 'off' ? 'Offense' : 'Defense'} · first ${r.born} · ${r.inventor} · ${int(r.snaps)} snaps` })]))));
    if (!why && b.missing.length) list.appendChild(el('p', { className: 'ins-note', text: `Not counted (plays cleared): ${b.missing.join(', ')}.` }));
  };
  if (kept?.key === key) show(kept);
  else {
    const status = el('p', { className: 'ins-note', text: '' });
    status.setAttribute('aria-live', 'polite');
    const go = el('button', { className: 'ghost ins-film-showpk', text: `Show packages (${seasons.length ? `${seasons[0]}–${seasons[seasons.length - 1]}` : 'no seasons'})`, onClick: () => {
      if (!seasons.length) { status.textContent = 'No seasons to read.'; return; }
      go.disabled = true;
      void buildBook(seasons, (y) => src.rows!(y), { pause: yieldToPage, onProgress: (x) => { status.textContent = `Reading seasons… ${Math.round(x * 100)}%`; } })
        .then((b) => { books.set(nav, { key, ...b }); redraw(); })
        .catch((e) => { go.disabled = false; status.textContent = `Couldn't read the packages: ${e instanceof Error ? e.message : String(e)}`; });
    } });
    box.appendChild(go); box.appendChild(status);
  }
  box.appendChild(list);
  return box;
}

async function run(nav: Nav, st: FilmState, out: HTMLElement): Promise<void> {
  const prev = running.get(nav);
  if (prev) prev.aborted = true;
  const signal = { aborted: false };
  running.set(nav, signal);
  const src = nav.src, v = src.vocabulary;
  const status = el('p', { className: 'ins-ex-status', text: 'Reading the film…' });
  status.setAttribute('aria-live', 'polite');
  out.replaceChildren(status);
  if (backwards(st)) { status.textContent = `The range is backwards: From (${st.from}) is after To (${st.to}). Swap them.`; return; }
  const q = filmQueryOf(st), key = JSON.stringify(q), kept = answers.get(nav);
  let r: FilmResult;
  if (kept?.key === key) r = kept.r;
  else {
    try {
      r = await findSnaps(src, q, {
        signal,
        onProgress: (share) => { status.textContent = `Reading seasons… ${Math.round(share * 100)}%`; },
        // Each chunk's scan after a yield to the page: the progress paints and the page never freezes.
        scan: async (idxs, lq, cfg) => { await yieldToPage(); return listRows(idxs, lq, cfg); },
      });
    } catch (e) {
      status.textContent = `Couldn't read the film: ${e instanceof Error ? e.message : String(e)}`;
      return;
    }
    if (signal.aborted) return;
    if (!r.cancelled) answers.set(nav, { key, r });
  }
  const first = r.seasons[0], last = r.seasons[r.seasons.length - 1];
  const range = first === undefined ? '' : first === last ? ` (${first})` : ` (${first}–${last})`;
  status.textContent = `${int(r.matched)} of ${int(r.scanned)} snaps matched in ${r.seasons.length} season${r.seasons.length === 1 ? '' : 's'}${range}.`;
  const rb = rebuildWords(r.rebuild);
  if (rb) {
    const kids: Node[] = [el('p', { className: 'ins-note', text: rb.text })];
    if (rb.button && nav.ctx.rebuild) { const go = nav.ctx.rebuild; kids.push(el('button', { className: 'ghost ins-film-rebuild', text: 'Rows cleared · Rebuild', onClick: () => go(rb.seasons) })); }
    out.appendChild(el('div', { className: 'ins-film-rebuild-box' }, kids));
  }
  if (!r.hits.length) { out.appendChild(el('p', { className: 'ins-note', text: 'No snaps matched. Loosen a filter.' })); return; }
  out.appendChild(table(
    [{ label: 'Snap' }, { label: 'Play' }, { label: 'Yds', num: true }, { label: 'Pts', num: true, wide: true }, { label: 'Grade', num: true }],
    r.hits.map((h) => ({
      cells: [((): HTMLElement => { const [when, where] = addressParts(h); return el('span', { className: 'ins-film-addr' }, [el('span', { text: when }), el('span', { text: where })]); })(), `${v.team(h.off).abbr} v ${v.team(h.def).abbr} · ${v.family(h.family)}`, String(h.yards), epa(h.epa), h.grade === null ? '–' : String(h.grade)],
      go: () => nav.go({ k: 'snap', season: h.address.season, row: h.address.row }),
    })),
    `The ${r.hits.length === 1 ? 'snap' : `${r.hits.length} snaps`} by ${SORT_WORDS[st.sort].toLowerCase()}, best first. Tap one to watch it.`,
  ));
}
