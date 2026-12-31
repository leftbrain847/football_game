/**
 * "Your offseason": who stayed, came and left, and what it did to your team. Your staff runs the offseason, so this
 * sheet is how you find out: it opens when one ends with the Team page showing, and from the top of Roster after that. The facts
 * are the league's own ledger (src/league/summer.ts); this file only words them.
 */
import { fullName, overall, unitRatings, type FranchiseState, type Player, type PlayerId, type TeamId } from '../../franchise';
import { DEFAULT_CONTRACT_CONFIG } from '../../franchise/contracts';
import { summerOf, type Joined, type Left, type Summer } from '../../league/summer';
import { decidesOf, summerWaits } from '../../league/decide';
import { sheet } from '../kit';
import { el } from '../ui';

/** `shown`: names in each part before "more". */
export const SUMMER_UI = { shown: 6 };

export const SUMMER_WORDS = {
  title: (year: number): string => `Before the ${year} season`,
  /** Why your staff kept who it kept, from the rule it uses. */
  why: (c = DEFAULT_CONTRACT_CONFIG, asks = false): string => `${asks ? 'These are your moves, and your staff’s where you left it to them. When a contract ends and it is theirs to decide, your staff' : 'Apart from what you decided yourself, these are your staff’s moves. When a contract ends and you haven’t said, it'} re-signs a player who is in the top ${Math.round((1 - c.resignPct) * 100)}% at his position, ${c.resignMaxAge} or younger, and fits the cap.`,
  kept: 'Stayed on a new deal', came: 'Came in', left: 'Left', nobody: 'Nobody',
  tool: 'Last offseason',
  more: (n: number): string => `Show ${n} more`,
};

/** "$12.4M" from thousands ("$850K" under a million). */
export const money = (k: number): string => (Math.abs(k) >= 1000 ? `$${(k / 1000).toFixed(1)}M` : `$${Math.round(k)}K`);
const deal = (m: { apy?: number; years?: number }): string => (m.apy ? `${m.years ? `${m.years} ${m.years === 1 ? 'year' : 'years'}, ` : ''}${money(m.apy)} a year` : '');

export function joinedWords(m: Joined, abbr: (t: TeamId) => string): string {
  const how = { resign: '', draft: m.round ? `Drafted in round ${m.round}` : 'Drafted', sign: 'Signed', trade: m.from ? `Trade with ${abbr(m.from)}` : 'Trade' }[m.how];
  return [how, deal(m)].filter(Boolean).join(' · ');
}

export function leftWords(m: Left, abbr: (t: TeamId) => string): string {
  if (m.how === 'retire') return 'Retired';
  if (m.how === 'trade') return m.to ? `Traded to ${abbr(m.to)}` : 'Traded';
  const where = m.to ? `now with ${abbr(m.to)}` : 'no team yet';
  return `${m.how === 'expire' ? 'Contract ended' : 'Cut'}, ${where}${m.dead ? ` · still counts ${money(m.dead)} on your cap` : ''}`;
}

/** "Offense 74 → 77 · Defense 70 (no change)". */
export function summerRatings(before: FranchiseState, after: FranchiseState, team: TeamId): string {
  const a = unitRatings(before, team), b = unitRatings(after, team);
  const one = (label: string, x: number, y: number): string => (x === y ? `${label} still ${y}` : `${label} ${x} → ${y}`);
  return [one('Team', a.team, b.team), one('offense', a.offense, b.offense), one('defense', a.defense, b.defense)].join(', ');
}

/** Open the sheet; false when there is no offseason to tell. `before`: the franchise as it was before it (ratings, retired men's names). */
export function openSummer(state: FranchiseState, team: TeamId, before?: FranchiseState): boolean {
  const s: Summer | null = summerOf(state, team);
  if (!s) return false;
  const abbr = (t: TeamId): string => state.league.teams.find((x) => x.id === t)?.abbreviation ?? t;
  const man = (id: PlayerId): Player | undefined => state.players[id] ?? before?.players[id];
  const item = (id: PlayerId, words: string): HTMLElement => {
    const p = man(id);
    return el('li', {}, [
      el('span', { className: 'so-pos', text: p?.position ?? '' }),
      el('span', { className: 'so-who' }, [el('b', { text: p ? fullName(p) : 'A player no longer in the league' }), el('span', { text: words })]),
      el('span', { className: 'so-ovr', text: p ? String(overall(p)) : '' }),
    ]);
  };
  const part = (title: string, items: HTMLElement[]): HTMLElement => {
    const top = items.slice(0, SUMMER_UI.shown), rest = items.slice(SUMMER_UI.shown);
    return el('section', { className: 'so-part' }, [
      el('h3', { text: `${title} (${items.length})` }),
      ...(top.length ? [el('ul', {}, top)] : [el('p', { className: 'ui-note', text: SUMMER_WORDS.nobody })]),
      ...(rest.length ? [el('details', { className: 'so-more' }, [el('summary', { text: SUMMER_WORDS.more(rest.length) }), el('ul', {}, rest)])] : []),
    ]);
  };
  const cap = `Cap room: ${s.cap.room >= 0 ? money(s.cap.room) : `none, ${money(-s.cap.room)} over`}.${s.cap.dead ? ` ${money(s.cap.dead)} of the cap goes to players you no longer have.` : ''}`;
  const sh = sheet(SUMMER_WORDS.title(s.year));
  sh.body.replaceChildren(el('div', { className: 'so' }, [
    ...(before ? [el('p', { className: 'so-sum', text: `${summerRatings(before, state, team)}.` })] : []),
    el('p', { className: 'ui-note', text: cap }),
    el('p', { className: 'ui-note', text: SUMMER_WORDS.why(undefined, summerWaits(decidesOf(state))) }),
    part(SUMMER_WORDS.kept, s.kept.map((m) => item(m.id, joinedWords(m, abbr)))),
    part(SUMMER_WORDS.came, s.came.map((m) => item(m.id, joinedWords(m, abbr)))),
    part(SUMMER_WORDS.left, s.left.map((m) => item(m.id, leftWords(m, abbr)))),
  ]));
  return true;
}
