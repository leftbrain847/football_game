/**
 * Their staff on you, before a season game (docs/decisions/scout_report.md): your habits, counted from the snaps you
 * played, and beside each only what their defense does about it. A way in from this week's game on the Team page
 * (./season.ts), while `DEFAULT_SCOUT_CONFIG.enabled` is on (it is). The counting is src/game/scout_report.ts; this is the page.
 */
import { ratesOf } from '../../league/adapt/speed';
import './scout.css';
import { resolveConfig } from '../../../engine/src';
import { fullName, type FranchiseState, type TeamId } from '../../franchise';
import { levelLabel, readsOf } from '../../game/difficulty';
import { nextHas, nextLayers } from '../../game/next';
import { scoutedGames, scoutReport, SCOUT_WORDS, type ScoutItem, type ScoutReport } from '../../game/scout_report';
import type { GameJob } from '../../league/season';
import { leagueOf } from '../../league/saved';
import { loadDifficulty } from '../difficulty';
import { button, card, section } from '../ds/components';
import { loadNext } from '../game/next/panel';
import { appBar, page } from '../kit';
import { el } from '../ui';
import { jobBase } from './league_run';

const storage = (): Storage | null => { try { return window.localStorage; } catch { return null; } };

/** The report for this game (null: too few of your snaps to say anything, or the switch is off). */
export function scoutOf(state: FranchiseState, job: GameJob, me: TeamId): ScoutReport | null {
  const games = scoutedGames(state);
  if (!games.length) return null;
  // The game as you'd play it: the league's rules, and your own switches on top.
  const at = loadDifficulty(storage()), mine = loadNext(storage()), config = resolveConfig(jobBase(state, job), ...nextLayers(mine));
  const book = leagueOf(state)?.adapt?.staffs[me]?.book ?? [];
  return scoutReport(games, config, nextHas(mine, 'ad'), {
    play: (id) => config.plays.entries.find((p) => p.id === (id.startsWith('base.') ? id.slice(5) : id))?.label ?? (book.find((e) => e.program.id === id)?.program.name || 'one play'),
    man: (id) => { const p = state.players[id]; return p ? fullName(p) : null; },
  }, undefined, undefined, ratesOf(state).defense, { names: { run: levelLabel(at.run), pass: levelLabel(at.pass) }, reads: readsOf(at) });
}

/** The way in, on this week's game (null: nothing to read). */
export const scoutButton = (report: ScoutReport | null, open: (r: ScoutReport) => void): HTMLButtonElement | null =>
  (report ? button('Their staff on you', () => open(report), 'quiet') : null);

/** A habit. `off`: Smarter defense is off, said once at the top, so not beside each. */
const item = (i: ScoutItem, off: boolean): HTMLElement => card([
  el('p', { className: 'sc-you', text: i.habit }),
  ...(off ? [] : [el('p', { className: 'sc-they', text: i.does })]),
  ...(i.price ? [el('p', { className: 'sc-price', text: i.price })] : []),
], { className: `sc-item${i.acts ? '' : ' idle'}` });

/** Your calls on a down: a bar, runs then passes, with the counts beside it. */
const downRow = (d: ScoutReport['downs'][number]): HTMLElement => {
  const bar = el('span', { className: 'sc-bar' }, [el('i', {})]);
  (bar.firstChild as HTMLElement).style.width = `${(100 * d.run) / (d.run + d.pass)}%`;
  bar.setAttribute('aria-hidden', 'true');
  return el('li', {}, [el('b', { text: d.label }), el('span', { className: 'num', text: `Run ${d.run}` }), bar, el('span', { className: 'num', text: `Pass ${d.pass}` })]);
};

/** The page. `them`: their name; `week`: this game, in words. */
export function scoutPage(r: ScoutReport, o: { them: string; week: string; back: () => void }): HTMLElement {
  const off = r.notes[0] === SCOUT_WORDS.off || r.notes[0] === SCOUT_WORDS.still, acts = r.items.filter((i) => i.acts), idle = r.items.filter((i) => !i.acts);
  return page(appBar({ kicker: o.week, title: 'Their staff on you', back: { label: 'Team', onClick: o.back } }), [
    el('header', { className: 'sc-head' }, [
      el('h1', { text: `What the ${o.them} could learn about you` }),
      el('p', { className: 'ui-note', text: `Counted from your ${r.snaps} snaps in the last ${r.games === 1 ? 'game' : `${r.games} games`} you played. ${r.notes[0] ?? ''}` }),
      ...(r.level ? [el('p', { className: 'ui-note', text: r.level })] : []),
    ]),
    acts.length ? section({ title: 'What they act on', sub: 'If you play it the same way again' }, acts.map((i) => item(i, off))) : null,
    idle.length ? section({ title: acts.length ? 'What they leave alone' : 'Your habits' }, idle.map((i) => item(i, off))) : null,
    section({ title: 'Your calls by down', ...(off ? {} : { sub: 'What they learn of you goes by yards to go, not by down' }) }, [el('ul', { className: 'sc-downs' }, r.downs.map(downRow))]),
    ...r.notes.slice(1).map((n) => el('p', { className: 'ui-note', text: n })),
  ], 'fr sc');
}
