/**
 * The League section, off the franchise hub: the seasons (each with its standings, bracket, leaders, injuries and
 * notes), the playbook lore, how the staffs differ, the hall of fame and the commissioner's rules, plus Sim a season / 5 / 10. Everything on
 * screen comes from src/league/almanac.ts (the Rules tab: rules.ts over src/league/rulebook.ts); this file only lays it out. Text goes in as text; charts are SVG trees
 * (draw.ts) with classes for colour (league.css).
 */
import { leagueOf, seasonRows, seasonPage, loreRows, playsOfTheYear, copycats, styleRows, diversity, hallRows, num, type AlmanacSource, type LeaderTag, type LoreRow, type HallRow } from '../../league';
import type { FranchiseState, PlayerId } from '../../franchise';
import { facePortrait } from '../faces';
import { statWords } from '../franchise/career';
import { mount } from '../teams/svg';
import { el, render } from '../ui';
import { barChart, lineChart } from './draw';
import { rulesTab } from './rules';
import { simSeasons, timeLeftWords, type SimProgress, type SimRun } from './sim';
import './league.css';

export interface LeagueScreenOptions {
  /** The franchise as it is now (the hub's). */
  state: () => FranchiseState;
  /** A season finished: the franchise with it in (the hub saves it). */
  onChange: (next: FranchiseState) => Promise<void>;
  /** Back to the hub. */
  onBack: () => void;
  backLabel: string;
  /** A player still in the league: his page. */
  openPlayer: (id: PlayerId, back: () => void) => void;
}

type Tab = 'seasons' | 'plays' | 'styles' | 'hall' | 'rules';
const TABS: readonly { id: Tab; label: string }[] = [
  { id: 'seasons', label: 'Seasons' },
  { id: 'plays', label: 'Plays' },
  { id: 'styles', label: 'Styles' },
  { id: 'hall', label: 'Hall' },
  { id: 'rules', label: 'Rules' },
];

export const LEAGUE_UI = {
  /** The sim buttons: seasons per run. */
  runs: [1, 5, 10],
  /** Hall of famers listed at a time (Show more adds as many again). */
  hallPage: 40,
};

let tab: Tab = 'seasons';
let run: SimRun | null = null;
let last: SimProgress | null = null;
let simNote = '';
let hallShown = LEAGUE_UI.hallPage;

/** Points added per play, signed: "+0.12". */
const pts = (v: number): string => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(2)}`;
const plural = (n: number, one: string, many = `${one}s`): string => `${num(n)} ${n === 1 ? one : many}`;

export function openLeague(o: LeagueScreenOptions): void {
  const source = (): AlmanacSource | null => {
    const s = o.state(), l = leagueOf(s);
    return l && l.history.length ? { franchise: s, history: l.history, hall: l.hall, adapt: l.adapt } : null;
  };

  // The sim panel is one element kept across redraws, so progress shows wherever in the section you are.
  const simBox = el('section', { className: 'lg-sim' });
  const drawSim = (): void => {
    if (run?.running && last) {
      const p = last, where = p.stage === 'season' ? `week ${p.week} of ${p.weeks}` : p.stage === 'playoffs' ? 'playoffs' : 'offseason';
      const bar = el('progress', { className: 'lg-progress' });
      bar.max = 1; bar.value = p.share;
      simBox.replaceChildren(
        el('p', { className: 'lg-sim-now', text: `${p.year} season · ${where}` }),
        bar,
        el('p', { className: 'muted', text: `${p.seasons > 1 ? `Season ${p.season} of ${p.seasons} · ` : ''}${timeLeftWords(p.secondsLeft)}` }),
        el('div', { className: 'row' }, [el('button', { className: 'ghost', text: 'Stop', onClick: () => run?.stop() })]),
        el('p', { className: 'muted lg-small', text: 'Each season is saved as it ends. Stopping drops the season in progress.' }),
      );
      return;
    }
    if (run?.running) { simBox.replaceChildren(el('p', { className: 'lg-sim-now', text: 'Starting…' })); return; }
    simBox.replaceChildren(
      el('div', { className: 'row' }, LEAGUE_UI.runs.map((n) => el('button', { text: n === 1 ? 'Sim a season' : `Sim ${n}`, onClick: () => start(n) }))),
      el('p', { className: 'muted lg-small', text: simNote || 'Every game is played snap by snap. While the league sims, every team, yours too, is run by its staff: depth chart, draft, free agency and trades.' }),
    );
  };
  const start = (n: number): void => {
    if (run?.running) return;
    last = null;
    run = simSeasons(o.state(), n, (p) => { last = p; drawSim(); }, async (next) => { await o.onChange(next); if (onTop) home(); });
    drawSim();
    void run.done.then((r) => {
      simNote = r.error ? `The sim stopped: ${r.error}` : r.stopped ? `Stopped. ${r.seasons ? `${plural(r.seasons, 'season')} kept.` : 'Nothing was kept.'}` : `Done: ${plural(r.seasons, 'season')} played.`;
      drawSim();
      if (onTop) home();
    });
  };

  // `onTop`: the section's main page is showing (a finished season redraws it; sub-pages are left alone).
  let onTop = false;
  const page = (back: () => void, backLabel: string, ...children: Node[]): void => {
    onTop = false;
    render(el('main', { className: 'menu lg' }, [el('div', { className: 'row' }, [el('button', { text: `‹ ${backLabel}`, className: 'ghost', onClick: back })]), ...children]));
  };
  const leave = (): void => { run?.stop(); o.onBack(); };
  const section = (title: string, ...kids: Node[]): HTMLElement => el('section', { className: 'lg-sec' }, [el('h3', { text: title }), ...kids]);
  const empty = (text: string): HTMLElement => el('p', { className: 'muted lg-empty', text });

  /** A player's name: his page if he's still in the league, his hall page if he's in the hall, else just the name. */
  const who = (id: PlayerId, name: string, back: () => void): HTMLElement => {
    const s = o.state(), src = source();
    if (s.players[id]) return el('button', { className: 'lg-link', text: name, onClick: () => o.openPlayer(id, back) });
    const h = src ? hallRows(src).find((r) => r.entry.id === id) : undefined;
    return h ? el('button', { className: 'lg-link', text: name, onClick: () => hallPage(h, back) }) : el('span', { text: name });
  };

  function home(): void {
    const s = o.state(), src = source(), l = leagueOf(s);
    const tabs = el('div', { className: 'lg-tabs', }, TABS.map((x) => el('button', { className: `lg-tab${x.id === tab ? ' on' : ''}`, text: x.label, onClick: () => { tab = x.id; home(); } })));
    tabs.setAttribute('role', 'tablist');
    const body = tab === 'rules' ? rulesTab({
      state: o.state, busy: () => !!run?.running, onConfirm: o.onChange, redraw: home,
      review: (kids, back) => page(back, 'Rules', ...kids),
    }) : !src ? empty('No seasons yet. Sim a season and the league starts keeping its history: champions, records, the plays that win, the players who last.')
      : tab === 'seasons' ? seasons(src) : tab === 'plays' ? plays(src) : tab === 'styles' ? styles(src) : hall(src);
    page(leave, o.backLabel,
      el('h1', { text: 'League' }),
      el('p', { className: 'muted', text: `${s.league.name} · ${l?.history.length ? `${plural(l.history.length, 'season')} played` : 'no seasons played yet'} · next season ${s.clock.year}` }),
      simBox,
      tabs,
      body,
    );
    onTop = true;
    drawSim();
  }

  // --- seasons ------------------------------------------------------------------------------------------------------
  const leaderLine = (l: LeaderTag): string => `${l.label}: ${l.name} (${l.team.abbr}) ${num(l.value)} ${l.unit}`;

  function seasons(src: AlmanacSource): HTMLElement {
    return el('div', { className: 'lg-list' }, seasonRows(src).map((r) => el('button', { className: 'lg-row ghost', onClick: () => season(r.year) }, [
      el('b', { text: `${r.year}${r.champion ? ` · ${r.champion.name}` : ''}` }),
      ...(r.final ? [el('span', { text: `Champions: ${r.final}` })] : []),
      ...(r.best ? [el('span', { text: `Best record: ${r.best.team.name}, ${r.best.record}` })] : []),
      ...r.leaders.map((l) => el('span', { className: 'lg-lead', text: leaderLine(l) })),
    ])));
  }

  function season(year: number): void {
    const src = source(), p = src ? seasonPage(src, year) : null;
    if (!src || !p) { home(); return; }
    const back = (): void => season(year);
    const a = p.averages;
    page(home, 'League',
      el('h1', { text: `${year} season` }),
      ...(p.champion ? [el('p', { className: 'lg-champ', text: `${p.champion.name} ${p.final}.` })] : []),
      section('Story of the season', el('ul', { className: 'lg-notes' }, p.notes.map((n) => el('li', { text: n })))),
      section('Standings', ...p.standings.map((g) => el('div', { className: 'lg-div' }, [
        el('p', { className: 'lg-div-name', text: `${g.conference} · ${g.division}` }),
        el('table', { className: 'lg-table' }, [
          el('thead', {}, [el('tr', {}, ['Team', 'W–L', 'PF', 'PA', 'Run %'].map((x) => el('th', { text: x })))]),
          el('tbody', {}, g.rows.map((r) => el('tr', { className: r.champion ? 'champ' : r.playoffs ? 'po' : '' }, [
            el('td', { text: `${r.team.name}${r.champion ? ' ★' : ''}` }), el('td', { className: 'n', text: r.record }), el('td', { className: 'n', text: String(r.pf) }),
            el('td', { className: 'n', text: String(r.pa) }), el('td', { className: 'n', text: String(r.runShare) }),
          ]))),
        ]),
      ])), el('p', { className: 'muted lg-small', text: '★ champion. Shaded: made the playoffs. Run %: share of plays called as runs.' })),
      section('Playoffs', ...p.bracket.map((r) => el('div', { className: 'lg-round' }, [
        el('p', { className: 'lg-div-name', text: r.label }),
        ...r.games.map((g) => {
          const hw = g.winner === g.home.id;
          return el('p', { className: 'lg-game' }, [
            el('span', { className: hw ? 'w' : '', text: `${g.home.name} ${g.score[0]}` }), el('span', { className: 'muted', text: ' – ' }),
            el('span', { className: hw ? '' : 'w', text: `${g.score[1]} ${g.away.name}` }), ...(g.ot ? [el('span', { className: 'muted', text: ' (OT)' })] : []),
          ]);
        }),
      ]))),
      section('Leaders', el('div', { className: 'lg-boards' }, p.boards.map((b) => el('div', { className: 'lg-board' }, [
        el('p', { className: 'lg-div-name', text: b.label }),
        el('ol', {}, b.rows.map((l) => el('li', {}, [who(l.id, l.name, back), el('span', { className: 'muted', text: ` ${l.pos}, ${l.team.abbr}` }), el('b', { text: ` ${num(l.value)}` })]))),
      ])))),
      ...(p.injuries ? [section('Injuries',
        el('p', { text: `${plural(p.injuries.league.n, 'injury', 'injuries')}: ${num(p.injuries.league.notable)} kept a player out a game or more, ${num(p.injuries.league.seasonEnding)} ended his season. ${plural(p.injuries.league.gamesLost, 'game')} missed in all.` }),
        el('ul', { className: 'lg-notes' }, p.injuries.hardest.map((x) => el('li', { text: `${x.team.name}: ${plural(x.injuries, 'injury', 'injuries')}, ${plural(x.gamesLost, 'game')} missed${x.seasonEnding ? `, ${x.seasonEnding} season-ending` : ''}` }))),
      )] : []),
      section('The game that season',
        el('p', { className: 'muted', text: `${a.points} points a team per game · ${a.ypc} yards a carry · ${a.compPct}% of passes caught · ${a.runShare}% runs · ${a.sacks} sacks and ${a.brokenTackles} broken tackles a team per game` })),
    );
  }

  // --- plays --------------------------------------------------------------------------------------------------------
  const loreLine = (r: LoreRow): string => [
    r.by ? `Drawn up by ${r.by.name} for ${r.born}` : 'In the standard book',
    r.died !== null ? `gone since ${r.died}` : `${plural(r.teams, 'team')} run it now`,
    `most ever ${r.peakTeams}`,
  ].join(' · ');

  function plays(src: AlmanacSource): HTMLElement {
    if (!src.adapt) return empty('This league plays the standard book only: no team learns or invents.');
    const poy = playsOfTheYear(src), cc = copycats(src), lore = loreRows(src);
    return el('div', {}, [
      el('p', { className: 'muted lg-small', text: 'Every play has a history: who drew it up, how far it spread and when the last team dropped it. Points added per play: how much a snap of it raised the offense\'s expected points, on average. Above zero helps.' }),
      section('Play of the year', el('ul', { className: 'lg-notes' }, poy.map((p) => el('li', {}, [
        el('b', { text: `${p.year} ` }), el('span', { text: `${p.name}: ${pts(p.epa)} points a play over ${plural(p.snaps, 'snap')}, ${plural(p.teams, 'team')}` }),
      ])))),
      section('Copycats', el('p', { text: cc.meanYears === null ? 'No new play has caught on with a second team yet.'
        : `${plural(cc.spread, 'new play')} caught on with other teams. On average they took ${cc.meanYears.toFixed(1)} seasons to reach their widest spread.${cc.fastest ? ` Fastest: ${cc.fastest.name}${cc.fastest.by ? ` (${cc.fastest.by.abbr})` : ''}, ${plural(cc.fastest.teams, 'team')} in ${plural(cc.fastest.years, 'season')}.` : ''}` })),
      section('The plays', el('div', { className: 'lg-list' }, lore.map((r) => el('button', { className: 'lg-row ghost', onClick: () => play(r) }, [
        el('b', { text: `${r.name}` }), el('span', { className: 'lg-kind', text: `${r.kind === 'run' ? 'Run' : 'Pass'}${r.epa !== null ? ` · ${pts(r.epa)} points a play` : ''}` }),
        el('span', { text: loreLine(r) }),
      ])))),
    ]);
  }

  function play(r: LoreRow): void {
    page(() => { tab = 'plays'; home(); }, 'League',
      el('h1', { text: r.name }),
      el('p', { className: 'muted', text: `${r.kind === 'run' ? 'Run' : 'Pass'} · ${loreLine(r)}` }),
      el('p', { text: `${plural(r.snaps, 'snap')} on film${r.epa !== null ? `, ${pts(r.epa)} points added a play` : ''}.` }),
      section('Teams running it', mount(barChart(r.trend.map((p) => ({ x: p.year, y: p.teams })), { label: `Teams running ${r.name} each season` }))),
      section('Points added per play', r.trend.some((p) => p.epa !== null)
        ? mount(lineChart(r.trend.filter((p) => p.epa !== null).map((p) => ({ x: p.year, y: p.epa! })), { label: `Points added per play by ${r.name} each season`, fmt: pts, zero: true }))
        : empty('Too few snaps in any one season to say.')),
    );
  }

  // --- styles -------------------------------------------------------------------------------------------------------
  function styles(src: AlmanacSource): HTMLElement {
    if (!src.adapt) return empty('This league plays the standard book only: every team calls the game the same way.');
    const d = diversity(src);
    return el('div', {}, [
      section('Different plays in use', d.length ? mount(lineChart(d.map((x) => ({ x: x.year, y: x.distinct })), { label: 'Different plays in use across the league, by season', min: 0 })) : empty('After the first season.')),
      section('How alike two teams\' books are', d.length ? mount(lineChart(d.map((x) => ({ x: x.year, y: x.overlap * 100 })), { label: 'How alike two teams\' playbooks are, by season', fmt: (v) => `${Math.round(v)}%`, min: 0, max: 100 })) : empty('After the first season.')),
      el('p', { className: 'muted lg-small', text: 'Lower means teams play more differently from each other.' }),
      section('The staffs', el('div', { className: 'lg-list' }, styleRows(src).map((r) => el('div', { className: 'lg-card' }, [
        el('b', { text: r.team.name }),
        el('div', { className: 'lg-chips' }, r.words.map((w) => el('span', { className: 'lg-chip', text: w }))),
        el('span', { className: 'muted', text: [r.runShare !== null ? `${r.runShare}% runs last season` : '', `${plural(r.book, 'play')} in the book${r.invented || r.copied ? ` (${[r.invented ? `${r.invented} drawn up` : '', r.copied ? `${r.copied} copied` : ''].filter(Boolean).join(', ')})` : ''}`].filter(Boolean).join(' · ') }),
        ...(r.signature ? [el('span', { className: 'muted', text: `Ran most: ${r.signature}` })] : []),
      ])))),
    ]);
  }

  // --- hall of fame -------------------------------------------------------------------------------------------------
  function hall(src: AlmanacSource): HTMLElement {
    const rows = hallRows(src);
    if (!rows.length) return empty('Nobody yet. Players with long careers or big numbers go into the hall when they retire.');
    const more = rows.length > hallShown ? [el('button', { className: 'ghost', text: `Show more (${num(rows.length - hallShown)} left)`, onClick: () => { hallShown += LEAGUE_UI.hallPage; home(); } })] : [];
    return el('div', { className: 'lg-list' }, [...rows.slice(0, hallShown).map((r) => el('button', { className: 'lg-hall ghost', onClick: () => hallPage(r, () => { tab = 'hall'; home(); }) }, [
      facePortrait(r.entry.id, 'thumb'),
      el('span', { className: 'lg-hall-txt' }, [
        el('b', { text: `${r.entry.pos} ${r.entry.name}` }),
        el('span', { text: `${r.years} · ${r.teams.map((t) => t.abbr).join(', ')} · ${plural(r.entry.gp, 'game')}` }),
        ...(statWords(r.entry.line)[0] ? [el('span', { text: statWords(r.entry.line)[0]! })] : []),
      ]),
    ])), ...more]);
  }

  function hallPage(r: HallRow, back: () => void): void {
    page(back, 'Back',
      el('div', { className: 'cr-head' }, [
        facePortrait(r.entry.id, 'card'),
        el('div', { className: 'cr-id' }, [
          el('h1', { text: r.entry.name }),
          el('p', { className: 'muted', text: `${r.entry.pos} · Hall of fame` }),
          el('p', { className: 'muted', text: `Played ${r.years} · ${plural(r.entry.gp, 'game')}` }),
          el('p', { className: 'muted', text: r.teams.map((t) => t.name).join(', then ') }),
        ]),
      ]),
      section('Career', ...(statWords(r.entry.line).length ? statWords(r.entry.line).map((x) => el('p', { text: x })) : [el('p', { className: 'muted', text: 'No numbers: he did his work where stats don\'t reach.' })])),
      ...(r.honours.length ? [section('Honours', el('ul', { className: 'lg-notes' }, r.honours.map((x) => el('li', { text: x }))))] : []),
      // What the league remembers of him, newest first (kept when he went into the hall).
      ...(r.moments.length ? [section('Moments', el('ul', { className: 'lg-notes' }, r.moments.map((m) => el('li', {}, [el('b', { text: `${m.year} ` }), el('span', { text: m.text })]))))] : []),
    );
  }

  home();
}
