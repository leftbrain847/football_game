/**
 * Deals ending (docs/decisions/he_has_a_say.md): each man of your team whose deal is up after this season, what he is
 * weighing, what he would ask and what your staff would do, while there is still time to act; and what each man said
 * last summer, with his reasons. A sheet from Roster, there only while the switch is on. The facts and the words are
 * the league's (src/league/mind/stay*.ts); this file only lays them out.
 */
import { fullName, type FranchiseState, type PlayerId, type TeamId } from '../../franchise';
import type { Estimate } from '../../franchise/scouting/types';
import { seasonView } from '../../league/myseason';
import { characterIn } from '../../league/mind/know';
import { answersOf, stayBookOf, type KnownMind, type Range } from '../../league/mind/stay';
import { stayPreview, type StayPreview } from '../../league/mind/stay_before';
import { BEFORE_NOTE, afterWords, beforeWords, type StayLine } from '../../league/mind/stay_words';
import { sheet } from '../kit';
import { el } from '../ui';

export const DEALS_WORDS = {
  tool: 'Deals ending',
  title: (year: number): string => `Deals ending after ${year}`,
  wanted: 'Your staff wants them back', gone: 'Will be let go', last: (year: number): string => `What they said before ${year}`,
  none: 'No deals end this season.',
};

/** What you know of him, as the range his score is likely in (one sd either side). */
const likely = (e: Estimate): Range => ({ lo: Math.max(0, e.mean - e.sd), hi: Math.min(100, e.mean + e.sd) });
export function knownMind(state: FranchiseState, id: PlayerId): KnownMind {
  const c = characterIn(state, id)?.character;
  return c ? { loyalty: likely(c.loyalty), ambition: likely(c.ambition) } : {};
}

export function openDeals(state: FranchiseState, team: TeamId): void {
  const { season } = seasonView(state, team), rows = stayPreview(state, team, season, (id) => knownMind(state, id));
  const man = (id: PlayerId, headline: string, inside: (HTMLElement | null)[]): HTMLElement => {
    const p = state.players[id], body = inside.filter((x): x is HTMLElement => !!x);
    const top = [el('span', { className: 'dl-pos', text: p?.position ?? '' }), el('span', { className: 'dl-who' }, [el('b', { text: p ? fullName(p) : 'A player no longer in the league' }), el('span', { text: headline })])];
    return body.length ? el('li', {}, [el('details', {}, [el('summary', { className: 'dl-row' }, top), el('div', { className: 'dl-why' }, body)])]) : el('li', { className: 'dl-row' }, top);
  };
  const reasons = (lines: readonly StayLine[]): HTMLElement | null => (lines.length ? el('ul', {}, lines.map((l) => el('li', { text: l.text }))) : null);
  const before = (r: StayPreview): HTMLElement => {
    const w = beforeWords(r);
    return man(r.player, w.headline, [reasons(w.lines), w.act ? el('p', { className: 'dl-act', text: w.act }) : null, el('p', { text: w.staff })]);
  };
  const part = (title: string, items: HTMLElement[]): HTMLElement | null => (items.length ? el('section', { className: 'dl-part' }, [el('h3', { text: `${title} (${items.length})` }), el('ul', { className: 'dl-list' }, items)]) : null);
  const wanted = rows.filter((r) => r.staff === 'wants' || r.staff === 'noRoom'), gone = rows.filter((r) => !wanted.includes(r)), book = stayBookOf(state);
  const said = answersOf(state, team).map((a) => { const w = afterWords(a); return man(a.player, w.headline, [reasons(w.lines)]); });
  const parts = [
    rows.length ? el('p', { className: 'ui-note', text: BEFORE_NOTE }) : el('p', { className: 'ui-note', text: DEALS_WORDS.none }),
    part(DEALS_WORDS.wanted, wanted.map(before)), part(DEALS_WORDS.gone, gone.map(before)), book ? part(DEALS_WORDS.last(book.year), said) : null,
  ];
  sheet(DEALS_WORDS.title(season.year)).body.replaceChildren(el('div', { className: 'dl' }, parts.filter((x): x is HTMLElement => !!x)));
}
