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
export interface SpreadNames { team: (id: string) => string; play: (id: string, name: string) => HTMLElement; you: string | null; call: (key: string) => string; /** A play's points added a play over its life, when it has enough snaps. */ worth: (id: string) => number | null }

const pts = (v: number): string => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(2)}`;
const plural = (n: number, one: string): string => `${n.toLocaleString('en-US')} ${one}${n === 1 ? '' : 's'}`;
const pct = (v: number): string => `${Math.round(v * 100)}%`;
/** The play log's weeks start at 1; the playoffs are past `PLAYOFF_WEEK`; under 0 the log didn't keep it. */
const when = (r: { season: number; week: number }): string => (r.week >= PLAYOFF_WEEK ? `in the ${r.season} playoffs` : r.week < 1 ? `in ${r.season}` : `in week ${r.week} of ${r.season}`);
const whenShort = (r: { season: number; week: number }): string => (r.week >= PLAYOFF_WEEK ? `${r.season} playoffs` : r.week < 1 ? String(r.season) : `Week ${r.week}, ${r.season}`);

/** The first line: who took it first, or that nobody has. */
export function firstWords(s: PlaySpread, n: Pick<SpreadNames, 'team'>): string {
  const first = s.takers[0];
  if (!first) return s.unsure.length ? `${plural(s.unsure.length, 'other team')} ran it once. None has it now.` : 'No other team is on record with it yet.';
  // A team the record is unsure of ran it earlier: this one took it, but may not have been the first.
  if (first.firstRun && !s.firstSure) return `${n.team(first.team)} took it, and first ran it ${when(first.firstRun)}.`;
  return first.firstRun ? `${n.team(first.team)} was the first to take it into a game, ${when(first.firstRun)}.` : `${n.team(first.team)} took it for ${first.season}.`;
}

/** The line under it: how many took it and still have it; with none, how a play gets taken. */
export function spreadWords(s: PlaySpread): string {
  const n = s.takers.length, still = s.takers.filter((t) => t.still).length;
  if (!n) return 'Other staffs take a play in the offseason, after enough film of it shows it beating what they already run.';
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
  ...((w) => (w === null ? [] : [`${pts(w)} a play`]))(n.worth(g.id)),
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

/** The names and dates: everything the story knows before the film is read. */
export function spreadStory(s: PlaySpread, n: SpreadNames): HTMLElement[] {
  const out: HTMLElement[] = [el('p', { className: 'lg-lead', text: firstWords(s, n) }), note(spreadWords(s))];
  if (s.takers.length) {
    out.push(list(s.takers.slice(0, SPREAD_UI.takers).map((t, i) => row([el('span', { className: 'lg-rank', text: String(i + 1) })], el('span', { text: n.team(t.team) }), takerSub(t, n)))));
    if (s.takers.length > SPREAD_UI.takers) out.push(note(`And ${s.takers.length - SPREAD_UI.takers} more, in its family tree below.`));
  }
  if (s.unsure.length && s.takers.length) out.push(note(`Also ran it once: ${s.unsure.map(n.team).join(', ')}. The record doesn't say if they took it or you gave it to them.`));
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

const made = (m: Made): string => (m.epa !== null ? pts(m.epa) : '–');

/** What it makes and who stopped it. `seasons`: every season it was run (a line says when some have no film left). */
export function spreadFilmView(s: PlaySpread, f: SpreadFilm | null, n: SpreadNames, seasons: readonly number[], cfg: SpreadConfig = DEFAULT_SPREAD_CONFIG): HTMLElement[] {
  if (!f) return [note(seasons.length ? 'The plays from the seasons it was run are no longer on this device, so how it did can\'t be counted.' : 'No finished season with it is on this device yet.')];
  const yours = s.gave.length === 1 ? (s.gave[0] === n.you ? 'Your team' : n.team(s.gave[0]!)) : 'Your teams';
  const th = (text: string): HTMLElement => el('th', { className: text ? 'n' : '', text });
  const line = (label: string, a: Made, b: Made): HTMLElement => el('tr', {}, [
    el('td', { className: 'lg-team', text: label }),
    ...[a, b].map((m) => el('td', { className: 'n' }, [el('b', { className: 'lg-wl', text: made(m) }), ...(m.snaps ? [el('span', { className: 'lg-dim', text: ` ${plural(m.snaps, 'snap')}` })] : [])])),
  ]);
  const gone = seasons.length - f.seasons.length, told = f.bySeason.filter((x) => x.yours.epa !== null || x.theirs.epa !== null).slice(-SPREAD_UI.seasons);
  return [
    sub('How it does'),
    el('div', { className: 'ui-table-wrap' }, [el('table', { className: 'ui-table lg-table' }, [
      el('thead', {}, [el('tr', {}, [th(''), th(yours), th('Others')])]),
      el('tbody', {}, [...told.map((x) => line(String(x.season), x.yours, x.theirs)), line('In all', f.yours, f.theirs)]),
    ])]),
    note(`Points added a play. Under ${cfg.minSnaps} snaps is too few to say.${gone > 0 ? ` ${plural(gone, 'season')} it was run in ${gone === 1 ? 'is' : 'are'} no longer on this device.` : ''}`),
    sub('Who found the answer'),
    ...answerWords(f, n, cfg).map((x) => el('p', { text: x })),
  ];
}
