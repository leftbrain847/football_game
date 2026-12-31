/**
 * "What teams found": after the league's teams practice a house rule or a physics change, what it made worth having
 * (src/league/usage/found.ts works it out from the saved practice). On Team until dismissed, back when they find
 * something new; always under Design › Rules. DOM and localStorage only.
 */
import type { FranchiseState } from '../../franchise';
import { findingWords, foundIn, houseRulesOf, positionWords, sizeWords, type Found } from '../../league/usage/found';
import { card } from '../ds/components';
import { el } from '../ui';
import './league.css';

export const TEAMS_FOUND_UI = {
  /** What was dismissed, per league (league world key → what it said). */
  key: 'football-game.teams-found.v1',
  maxLeagues: 8,
  /** Lines on Team; the rest are under Design › Rules. */
  lines: 4,
};

type Store = Pick<Storage, 'getItem' | 'setItem'> | null;
const storage = (): Store => { try { return typeof localStorage === 'undefined' ? null : localStorage; } catch { return null; } };
function readAll(s: Store): [string, string][] {
  try {
    const v = JSON.parse(s?.getItem(TEAMS_FOUND_UI.key) ?? '[]') as unknown;
    return Array.isArray(v) ? v.filter((x): x is [string, string] => Array.isArray(x) && typeof x[0] === 'string' && typeof x[1] === 'string') : [];
  } catch { return []; }
}

/** What a practice says, sizes aside: a season that finds the same again has nothing new to tell. */
export const foundKey = (f: Found): string => [f.what, f.key, ...f.list.map((x) => `${x.pos}.${x.key}${x.size > 0 ? '+' : '-'}`).sort(), ...f.positions.map((x) => `${x.pos}${x.times > 1 ? '+' : '-'}`).sort()].join(' ');
const allKeys = (list: readonly Found[]): string => list.map(foundKey).join(' / ');
export const foundDismissed = (world: string, list: readonly Found[], s: Store = storage()): boolean => readAll(s).some(([w, k]) => w === world && k === allKeys(list));
export function dismissFound(world: string, list: readonly Found[], s: Store = storage()): void {
  try { s?.setItem(TEAMS_FOUND_UI.key, JSON.stringify([...readAll(s).filter(([w]) => w !== world), [world, allKeys(list)]].slice(-TEAMS_FOUND_UI.maxLeagues))); } catch { /* not kept: it shows again */ }
}

/** One practice in words: its title, what it was about, a line a finding. */
function foundBody(f: Found, rules: readonly string[], most: number, name = true): { title: string; nodes: HTMLElement[] } {
  const about = f.what === 'rules' ? (rules.length === 1 ? 'your house rule' : 'your house rules') : 'your physics changes';
  const lines = [...f.list.map((x) => [findingWords(x), sizeWords(x)] as const), ...f.positions.map((p) => [positionWords(p), 'when your staff weighs one position against another'] as const)];
  const more = lines.length - most, from = `From ${f.snaps.toLocaleString('en-US')} new practice snaps under ${about} for the ${f.year} season.`;
  return {
    title: lines.length ? 'What teams found' : f.gaveUp ? 'It hardly came up in practice' : 'Teams found nothing clear',
    nodes: [
      ...(name && f.what === 'rules' && rules.length ? [el('ul', { className: 'tf-rules' }, rules.map((r) => el('li', { text: r })))] : []),
      ...(lines.length ? [
        el('ul', { className: 'tf-lines' }, lines.slice(0, most).map(([a, b]) => el('li', {}, [el('b', { text: a }), el('span', { text: b })]))),
        ...(more > 0 ? [el('p', { className: 'wc-sub', text: `${more} more under Design › Rules.` })] : []),
        el('p', { className: 'wc-sub', text: `${from} Your staff counts this when it drafts, signs, trades and picks starters.` }),
      ] : [el('p', { className: 'wc-sub', text: f.gaveUp ? `Teams stopped after ${f.snaps.toLocaleString('en-US')} practice snaps for the ${f.year} season: it came up too seldom to show who it suits. They try again next season.` : `${from} No size or skill clearly earned more. They practice again every season and add it to what they know.` })]),
    ],
  };
}

/** Team's card, until dismissed; null with nothing practiced. */
export function teamsFoundCard(world: string, state: FranchiseState): HTMLElement | null {
  const all = foundIn(state);
  if (!all.length || foundDismissed(world, all)) return null;
  const rules = houseRulesOf(state), box = el('div', { className: 'wc-box' });
  const x = el('button', { className: 'ghost wc-x', text: '✕', onClick: () => { dismissFound(world, all); box.remove(); } });
  x.setAttribute('aria-label', 'Dismiss what teams found');
  const parts = all.map((f) => foundBody(f, rules, TEAMS_FOUND_UI.lines));
  box.appendChild(card(parts.flatMap((p, i) => [
    el('div', { className: 'wc-head' }, [el('h3', { className: 'wc-title wc-txt', text: p.title }), ...(i ? [] : [x])]),
    ...p.nodes,
  ]), { className: 'wc-card' }));
  return box;
}

/** Every finding of one kind, for the page the change is made on; null with none. */
export function teamsFoundSection(state: FranchiseState, what: Found['what']): HTMLElement | null {
  const f = foundIn(state).find((x) => x.what === what);
  if (!f) return null;
  const p = foundBody(f, houseRulesOf(state), Infinity, false);
  return card([el('h3', { className: 'wc-title', text: p.title }), ...p.nodes], { className: 'wc-card tf-all' });
}
