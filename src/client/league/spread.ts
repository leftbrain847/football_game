/**
 * "Where it went": the story of a play you drew, at the top of its page (docs/decisions/your_play_spreads.md). Who took
 * it and who was first, what they changed, what it makes for you and for them, and who has stopped it. The counting is
 * src/league/insight/spread.ts; this file only says it. Off unless `DEFAULT_SPREAD_CONFIG.enabled`.
 */
import { DEFAULT_SPREAD_CONFIG, type SpreadConfig } from '../../league/spread_config';
import type { Grown, Held, Made, PlaySpread, SpreadFilm, Taker } from '../../league/insight';
import { PLAYOFF_WEEK } from '../../league/season';
import { list } from '../kit';
import { el } from '../ui';

export const SPREAD_UI = {
  /** Teams and grown plays listed before "and n more" (the family tree has them all). */
  takers: 5,
  grown: 3,
  /** Changes named on one grown play. */
  changes: 3,
  /** Seasons in the table, the latest that had enough snaps (the last row counts every season). */
  seasons: 6,
};

/** How the page's names read: a team's name, a play's name as a link, your own team's id. */
export interface SpreadNames { team: (id: string) => string; play: (id: string, name: string) => HTMLElement; you: string | null; call: (key: string) => string; /** A play's snaps over its life and its points added a play, when it has enough of them. */ worth: (id: string) => { epa: number; snaps: number } | null }

const pts = (v: number): string => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(2)}`;
const plural = (n: number, one: string): string => `${n.toLocaleString('en-US')} ${one}${n === 1 ? '' : 's'}`;
const pct = (v: number): string => `${Math.round(v * 100)}%`;
/** The play log's weeks start at 1; the playoffs are past `PLAYOFF_WEEK`; under 0 the log didn't keep it. */
const when = (r: { season: number; week: number }): string => (r.week >= PLAYOFF_WEEK ? `in the ${r.season} playoffs` : r.week < 1 ? `in ${r.season}` : `in week ${r.week} of ${r.season}`);
const whenShort = (r: { season: number; week: number }): string => (r.week >= PLAYOFF_WEEK ? `${r.season} playoffs` : r.week < 1 ? String(r.season) : `Week ${r.week}, ${r.season}`);

/** Two takers in one week (their first game with it), or, with no game yet, in one offseason: neither was before the other. */
const together = (a: Taker, b: Taker): boolean =>
  a.firstRun && b.firstRun ? a.firstRun.season === b.firstRun.season && a.firstRun.week === b.firstRun.week : !a.firstRun && !b.firstRun && a.season === b.season;

/** The first line: who took it first, or that nobody has. */
export function firstWords(s: PlaySpread, n: Pick<SpreadNames, 'team'>): string {
  const first = s.takers[0];
  if (!first) return s.unsure.length ? `${plural(s.unsure.length, 'other team')} used to run it. None has it now.` : 'No other team is on record with it yet.';
  // Teams that ran it first in the same week were first together: the week is as fine as "first" goes.
  const same = s.takers.filter((t) => together(t, first));
  const names = same.length > 2 ? `${same.length} teams` : same.map((t) => n.team(t.team)).join(' and ');
  // A team the record is unsure of ran it by then: these took it, but may not have been the first.
  if (first.firstRun && !s.firstSure) return `${names} took it, and first ran it ${when(first.firstRun)}.`;
  if (first.firstRun && same.length > 1) return `${names} were the first to take it into a game, ${same.length > 2 ? 'all' : 'both'} ${when(first.firstRun)}.`;
  return first.firstRun ? `${n.team(first.team)} was the first to take it into a game, ${when(first.firstRun)}.` : `${names} took it for ${first.season}.`;
}

/** The line under it: how many took it and still have it; with none, how a play gets taken. */
export function spreadWords(s: PlaySpread): string {
  const n = s.takers.length, still = s.takers.filter((t) => t.still).length;
  if (!n) return 'Other staffs take a play in the offseason, where offenses adapt, after enough film of it shows it beating what they already run.';
  const held = still === n ? (n === 1 ? 'It still has it.' : 'All still have it.') : still ? `${still} still ${still === 1 ? 'has' : 'have'} it.` : n === 1 ? 'It has since dropped it.' : 'None has it now.';
  return `${plural(n, 'team')} on record took it. ${held}`;
}

const takerSub = (t: Taker, n: SpreadNames): string => [
  t.firstRun ? whenShort(t.firstRun) : `Took it for ${t.season}`,
  ...(t.from ? [`from ${n.team(t.from)}`] : []),
  ...(t.still ? [] : ['since dropped']),
].join(' · ');

const grownSub = (g: Grown, n: SpreadNames): string => [
  `${g.by === null ? 'A staff' : n.team(g.by)}, ${g.born}`,
  g.died !== null ? `gone since ${g.died}` : `${plural(g.teams, 'team')} now`,
  ...((w) => (w === null ? [] : [`${pts(w.epa)} a play over ${plural(w.snaps, 'snap')}`]))(n.worth(g.id)),
].join(' · ');

/** Who has stopped it, in words: an answer only when the gap is more than luck. */
export function answerWords(f: SpreadFilm, n: Pick<SpreadNames, 'team' | 'call'>, cfg: SpreadConfig = DEFAULT_SPREAD_CONFIG): string[] {
  const out: string[] = [];
  const beside = (h: Held): string => `${pts(h.epa)} a play over ${plural(h.snaps, 'snap')}, against ${pts(h.rest)} otherwise`;
  const d = f.defense, c = f.call;
  if (d?.sure) out.push(d.epa <= 0 ? `${n.team(d.key)} found the answer: ${beside(d)}.` : `${n.team(d.key)} holds it down best: ${beside(d)}. It still gains.`);
  else if (d) out.push(`Nobody has clearly stopped it. ${n.team(d.key)} has done best so far, ${beside(d)}. That could still be luck.`);
  else out.push(`Too early to say. A defense has to face it ${cfg.minSnaps} times first.`);
  if (c?.sure) out.push(c.epa <= 0 ? `The call that stops it is ${n.call(c.key)}: ${beside(c)}.` : `The call that slows it most is ${n.call(c.key)}: ${beside(c)}.`);
  if (f.turnedTo) out.push(`Defenses turned to ${n.call(f.turnedTo.call)} against it: ${pct(f.turnedTo.from)} of snaps in ${f.turnedTo.first}, ${pct(f.turnedTo.to)} in ${f.turnedTo.last}. Against other ${f.turnedTo.others.kind === 'run' ? 'runs' : 'passes'} it went from ${pct(f.turnedTo.others.from)} to ${pct(f.turnedTo.others.to)}.`);
  return out;
}

const sub = (text: string): HTMLElement => el('h4', { className: 'lg-sub-label', text });
const note = (text: string): HTMLElement => el('p', { className: 'ui-note', text });
const row = (lead: Node[], title: Node, line: string, more: string[] = []): HTMLElement => el('div', { className: 'ui-row lg-leader' }, [
  ...lead,
  el('span', { className: 'ui-row-main' }, [el('span', { className: 'ui-row-title' }, [title]), el('span', { className: 'ui-row-sub', text: line }), ...more.map((x) => el('span', { className: 'lg-change', text: x }))]),
]);

/** A taker's place: teams that came to it together share one. */
const rankOf = (all: readonly Taker[], t: Taker): number => 1 + all.findIndex((x) => together(x, t));

/** Years in words: "2027, 2029 and 2032–2036". */
export function yearWords(years: readonly number[]): string {
  const runs: [number, number][] = [];
  for (const y of [...years].sort((a, b) => a - b)) { const l = runs[runs.length - 1]; if (l && y === l[1] + 1) l[1] = y; else runs.push([y, y]); }
  const w = runs.map(([a, b]) => (a === b ? String(a) : b === a + 1 ? `${a}, ${b}` : `${a}–${b}`));
  return w.length > 1 ? `${w.slice(0, -1).join(', ')} and ${w[w.length - 1]}` : (w[0] ?? '');
}

/** The names and dates: everything the story knows before the film is read. */
export function spreadStory(s: PlaySpread, n: SpreadNames): HTMLElement[] {
  const out: HTMLElement[] = [el('p', { className: 'lg-lead', text: firstWords(s, n) }), note(spreadWords(s))];
  if (s.takers.length) {
    out.push(list(s.takers.slice(0, SPREAD_UI.takers).map((t) => row([el('span', { className: 'lg-rank', text: String(rankOf(s.takers, t)) })], el('span', { text: n.team(t.team) }), takerSub(t, n)))));
    if (s.takers.length > SPREAD_UI.takers) out.push(note(`And ${s.takers.length - SPREAD_UI.takers} more, in its family tree below.`));
  }
  if (s.unsure.length && s.takers.length) out.push(note(`Also used to run it: ${s.unsure.map(n.team).join(', ')}. The record doesn't say if they took it or you gave it to them.`));
  if (s.grown.length) {
    // The most widely run first: that is the one that matters.
    const grown = [...s.grown].sort((a, b) => b.peakTeams - a.peakTeams || a.steps - b.steps || a.born - b.born);
    out.push(sub('What they changed'), list(grown.slice(0, SPREAD_UI.grown).map((g) => {
      const parent = g.steps > 1 ? s.grown.find((x) => x.id === g.parent) : undefined;
      const more = g.changes.length - SPREAD_UI.changes;
      return row([], n.play(g.id, g.name), `${grownSub(g, n)}${parent ? ` · grew from ${parent.name}` : ''}`, g.changes.length ? [...g.changes.slice(0, SPREAD_UI.changes), ...(more > 0 ? [`and ${more} more`] : [])] : ['Nothing changed but the name']);
    })));
    if (s.grown.length > SPREAD_UI.grown) out.push(note(`And ${s.grown.length - SPREAD_UI.grown} more, in its family tree below.`));
  }
  return out;
}

/** What the table counts and what it leaves out, by year. */
function tableNotes(f: SpreadFilm, told: readonly number[], gone: readonly number[], cfg: SpreadConfig): string[] {
  const rest = f.bySeason.filter((x) => !told.includes(x.season));
  const few = rest.filter((x) => x.yours.epa === null && x.theirs.epa === null).map((x) => x.season), older = rest.map((x) => x.season).filter((y) => !few.includes(y));
  return [
    `Points added a play. Playoffs count here, but not in the snaps at the top. Under ${cfg.minSnaps} snaps is too few to say.`,
    ...(rest.length ? [`"In all" ${told.length ? 'also counts' : 'counts'} ${[...(older.length ? [yearWords(older)] : []), ...(few.length ? [`${yearWords(few)} (too few snaps to list)`] : [])].join(', and ')}.`] : []),
    ...(gone.length ? [`Not counted: ${yearWords(gone)}. ${gone.length === 1 ? 'Its' : 'Their'} plays are not on this device.`] : []),
  ];
}

const made = (m: Made): string => (m.epa !== null ? pts(m.epa) : '–');

/** What it makes and who stopped it. `seasons`: every season it was run; `read`: the seasons whose plays are on the device (a line names those left out). */
export function spreadFilmView(s: PlaySpread, f: SpreadFilm | null, n: SpreadNames, seasons: readonly number[], read: readonly number[], cfg: SpreadConfig = DEFAULT_SPREAD_CONFIG): HTMLElement[] {
  if (!f) return [note(seasons.length ? 'The plays from the seasons it was run are no longer on this device, so how it did can\'t be counted.' : 'No finished season with it is on this device yet.')];
  const yours = s.gave.length === 1 ? (s.gave[0] === n.you ? 'Your team' : n.team(s.gave[0]!)) : 'Your teams';
  const th = (text: string): HTMLElement => el('th', { className: text ? 'n' : '', text });
  const line = (label: string, a: Made, b: Made): HTMLElement => el('tr', {}, [
    el('td', { className: 'lg-team', text: label }),
    ...[a, b].map((m) => el('td', { className: 'n' }, [el('b', { className: 'lg-wl', text: made(m) }), ...(m.snaps ? [el('span', { className: 'lg-dim', text: ` ${plural(m.snaps, 'snap')}` })] : [])])),
  ]);
  const gone = seasons.filter((y) => !read.includes(y)), told = f.bySeason.filter((x) => x.yours.epa !== null || x.theirs.epa !== null).slice(-SPREAD_UI.seasons);
  return [
    sub('How it does'),
    el('div', { className: 'ui-table-wrap' }, [el('table', { className: 'ui-table lg-table' }, [
      el('thead', {}, [el('tr', {}, [th(''), th(yours), th('Others')])]),
      el('tbody', {}, [...told.map((x) => line(String(x.season), x.yours, x.theirs)), line('In all', f.yours, f.theirs)]),
    ])]),
    ...tableNotes(f, told.map((x) => x.season), gone, cfg).map(note),
    sub('Who found the answer'),
    ...answerWords(f, n, cfg).map((x) => el('p', { text: x })),
  ];
}
