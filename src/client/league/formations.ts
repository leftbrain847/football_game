/**
 * Formations (League, Plays): the line-ups the league has played from, who ran each first and who took it up after,
 * and how much of the football it has been. The counting is src/league/insight/formations.ts. DOM only.
 */
import type { PlayProgram } from '../../league/adapt/program';
import type { AlmanacSource } from '../../league/almanac';
import { formationsOf, ruleChanges, unnamedPlays, type Formation, type Formations, type FormationUse, type InsightSource, type Spot } from '../../league/insight';
import { PLAYOFF_WEEK } from '../../league/season';
import { ruleMarkers } from '../insight/story';
import { list } from '../kit';
import { h, mount } from '../teams/svg';
import { el } from '../ui';
import { chartBox } from '../viz/box';
import { lineChart } from '../viz/charts';

export const FORMATIONS_UI = {
  /** Plays listed on a formation's page. */
  plays: 8,
  chart: 170,
  /** The drawing: yards shown to each side, behind the line and past it, and a man's radius. */
  draw: { side: 27, behind: 9, past: 2.5, man: 0.95 },
  words: {
    plays: 'Plays', formations: 'Formations',
    intro: 'Every play lines up in a formation. Most start with one team’s new play and spread as others copy it. The share is of last season’s snaps.',
    standard: 'In the book every team started with',
    none: 'No plays yet',
    unknown: (n: number): string => `${n} old ${n === 1 ? 'play that' : 'plays that'} nobody runs any more could not be read, so a formation may be a little older than it says.`,
    story: 'Who ran it first, and who took it up',
    share: 'Share of the league’s snaps',
    teams: 'Teams running it',
    theirPlays: 'Its plays',
    reading: 'Reading the plays…',
  },
};
const W = FORMATIONS_UI.words;
const plural = (n: number, w: string): string => `${n.toLocaleString('en-US')} ${w}${n === 1 ? '' : 's'}`;
const pct = (v: number): string => (v > 0 && v < 0.005 ? 'under 1%' : `${Math.round(100 * v)}%`);
const pts = (v: number): string => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(2)}`;
const when = (u: FormationUse): string => (u.week < 0 ? String(u.season) : u.week >= PLAYOFF_WEEK ? `the ${u.season} playoffs` : `week ${u.week} of ${u.season}`);

/**
 * The league's formations. Plays the league has forgotten (`lore.forgetAfter`) are read back from the logs of the
 * seasons they were run in, as few seasons as name them all, where this device still has them.
 */
export async function readFormations(src: AlmanacSource, source: InsightSource): Promise<Formations> {
  const programs: Record<string, PlayProgram> = Object.fromEntries(Object.entries(src.adapt?.lore ?? {}).map(([id, l]) => [id, l.program]));
  const input = { history: src.history, rollups: source.rollups(), programs, rules: src.history[src.history.length - 1]?.rules ?? {} };
  const missing = unnamedPlays(input), tried = new Set<number>();
  while (missing.size && source.rows) {
    const cover = new Map<number, number>();
    for (const seasons of missing.values()) for (const s of seasons) if (!tried.has(s)) cover.set(s, (cover.get(s) ?? 0) + 1);
    const next = [...cover.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0];
    if (next === undefined) break;
    tried.add(next);
    for (const p of (await source.rows(next))?.programs ?? []) if (p.kind === 'program' && missing.has(p.program.id)) { programs[p.program.id] = p.program; missing.delete(p.program.id); }
  }
  return formationsOf(input);
}

/** The line-up from behind the offense: the ball's line, the five linemen as squares, everyone else as dots. */
export function lineupDrawing(spots: readonly Spot[], label: string): SVGElement {
  const D = FORMATIONS_UI.draw, r = D.man;
  return mount(h('svg', { class: 'lg-fm', viewBox: `${-D.side} ${-D.past} ${2 * D.side} ${D.past + D.behind}`, role: 'img', 'aria-label': label }, [
    h('line', { class: 'lg-fm-los', x1: -D.side, x2: D.side, y1: 0, y2: 0 }),
    ...spots.map((s) => (s.role === 'OL' ? h('rect', { class: 'lg-fm-line', x: s.across - r * 0.9, y: s.off - r * 0.9 + 0.4, width: r * 1.8, height: r * 1.8, rx: 0.3 })
      : h('circle', { class: `lg-fm-man ${s.role.toLowerCase()}`, cx: s.across, cy: s.off + 0.4, r }))),
  ]));
}

/** The list: a formation a row. */
export function formationList(f: Formations, team: (id: string) => string, open: (x: Formation) => void): HTMLElement {
  if (!f.rows.length) return el('p', { className: 'ui-note', text: W.none });
  return el('div', {}, [
    el('p', { className: 'ui-note lg-intro', text: W.intro }),
    list(f.rows.map((x) => {
      const first = x.users[0], after = x.users.length - 1, chev = el('span', { className: 'fr-chev', text: '›' });
      chev.setAttribute('aria-hidden', 'true');
      return el('button', { className: 'ui-row lg-play lg-fm-row', onClick: () => open(x) }, [
        el('span', { className: 'ui-row-main' }, [
          el('span', { className: 'ui-row-title', text: x.name }),
          el('span', { className: 'ui-row-sub', text: x.standard || !first ? W.standard : `${team(first.team)} first, ${first.season} · ${after ? `${plural(after, 'team')} after` : 'nobody after'}` }),
        ]),
        el('b', { className: 'lg-val', text: pct(x.seasons[x.seasons.length - 1]?.share ?? 0) }),
        chev,
      ]);
    })),
    ...(f.unknown ? [el('p', { className: 'ui-note', text: W.unknown(f.unknown) })] : []),
  ]);
}

/** A formation's page: how it lines up, who had it and when, its share and its plays. */
export function formationBody(x: Formation, o: { team: (id: string) => string; source: InsightSource; section: (title: string, ...kids: Node[]) => HTMLElement; play: (p: { id: string; name: string }) => HTMLElement }): HTMLElement[] {
  const first = x.users[0], marks = ruleMarkers(ruleChanges(o.source.seasonLines()));
  // The teams that took it up, by the season they did.
  const years = new Map<number, string[]>();
  for (const u of x.users.slice(1)) years.set(u.season, [...(years.get(u.season) ?? []), o.team(u.team)]);
  const line = (when: string, text: string): HTMLElement => el('li', {}, [el('span', { className: 'cr-year', text: when }), el('span', { text })]);
  const seasons = x.seasons.map((s) => s.season);
  return [
    o.section('How it lines up', lineupDrawing(x.spots, `${x.name}: where the offense lines up`),
      el('p', { className: 'ui-note', text: `${plural(x.snaps, 'snap')}, ${pts(x.epa)} points a snap. Seen from behind the quarterback (the ring). Squares are the line, orange a back, green a tight end, white a receiver. The same thing mirrored counts as one formation.` })),
    o.section(W.story, x.standard || !first ? el('p', { text: `${W.standard}: nobody had to invent it.` })
      : el('ol', { className: 'cr-memory' }, [line(String(first.season), `${o.team(first.team)} ran it first, in ${when(first)}.`), ...[...years.entries()].map(([y, teams]) => line(String(y), `${teams.join(', ')}`))])),
    o.section(W.share, chartBox((w) => lineChart({ seasons, series: [{ label: 'Share of snaps', slot: 1, values: x.seasons.map((s) => s.share) }], fmt: pct, label: `${x.name}: share of the league’s snaps by season`, min: 0, markers: marks }, w, FORMATIONS_UI.chart)),
      ...(marks.length ? [el('p', { className: 'ui-note', text: 'Dashed lines are rule changes.' })] : [])),
    ...(x.standard ? [] : [o.section(W.teams, chartBox((w) => lineChart({ seasons, series: [{ label: 'Teams', slot: 1, values: x.seasons.map((s) => s.teams) }], fmt: (v) => String(Math.round(v)), label: `${x.name}: teams running it by season`, min: 0, markers: marks }, w, FORMATIONS_UI.chart)))]),
    o.section(W.theirPlays, el('ul', { className: 'lg-notes' }, x.plays.slice(0, FORMATIONS_UI.plays).map((p) => el('li', {}, [o.play(p), document.createTextNode(` · ${plural(p.snaps, 'snap')}`)])))),
  ];
}
