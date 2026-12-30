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
import { previewing, type StayPreview } from '../../league/mind/stay_before';
import { BEFORE_NOTE, BLIND_NOTE, afterWords, beforeWords, type StayLine, type StayWords } from '../../league/mind/stay_words';
import { sheet } from '../kit';
import { el } from '../ui';

export const DEALS_WORDS = {
  tool: 'Deals ending',
  title: (year: number): string => `Deals ending after ${year}`,
  wanted: 'Your staff will likely want them back', gone: 'Your staff will likely let them go', last: (year: number): string => `What they said before ${year}`,
  none: 'No deals end this season.', wait: 'Running the summer ahead', failed: 'The look ahead couldn’t be worked out.',
};

/** What you know of him, as the range his score is likely in (one sd either side). */
const likely = (e: Estimate): Range => ({ lo: Math.max(0, e.mean - e.sd), hi: Math.min(100, e.mean + e.sd) });
export function knownMind(state: FranchiseState, id: PlayerId): KnownMind {
  const c = characterIn(state, id)?.character;
  return c ? { workEthic: likely(c.workEthic), loyalty: likely(c.loyalty), ambition: likely(c.ambition) } : {};
}

export function openDeals(state: FranchiseState, team: TeamId): void {
  const { season } = seasonView(state, team), book = stayBookOf(state);
  const man = (id: PlayerId, headline: string, inside: (HTMLElement | null)[]): HTMLElement => {
    const p = state.players[id], body = inside.filter((x): x is HTMLElement => !!x);
    const top = [el('span', { className: 'dl-pos', text: p?.position ?? '' }), el('span', { className: 'dl-who' }, [el('b', { text: p ? fullName(p) : 'A player no longer in the league' }), el('span', { text: headline })])];
    return body.length ? el('li', {}, [el('details', {}, [el('summary', { className: 'dl-row' }, top), el('div', { className: 'dl-why' }, body)])]) : el('li', { className: 'dl-row' }, top);
  };
  const reasons = (lines: readonly StayLine[]): HTMLElement | null => (lines.length ? el('ul', {}, lines.map((l) => el('li', { text: l.text }))) : null);
  const before = ({ r, w }: { r: StayPreview; w: StayWords }): HTMLElement => {
    return man(r.player, w.headline, [reasons(w.lines), w.act ? el('p', { className: 'dl-act', text: w.act }) : null, el('p', { text: w.staff })]);
  };
  const part = (title: string, items: HTMLElement[]): HTMLElement | null => (items.length ? el('section', { className: 'dl-part' }, [el('h3', { text: `${title} (${items.length})` }), el('ul', { className: 'dl-list' }, items)]) : null);
  const said = answersOf(state, team).map((a) => { const w = afterWords(a); return man(a.player, w.headline, [reasons(w.lines)]); });
  let open = true;
  const sh = sheet(DEALS_WORDS.title(season.year), () => { open = false; }), ahead = el('div', {}, [el('p', { className: 'ui-note', text: `${DEALS_WORDS.wait}…` })]), last = book ? part(DEALS_WORDS.last(book.year), said) : null;
  sh.body.replaceChildren(el('div', { className: 'dl' }, [ahead, ...(last ? [last] : [])]));
  const show = (rows: StayPreview[]): void => {
    const all = rows.map((r) => ({ r, w: beforeWords(r) }));
    ahead.replaceChildren(...[
      el('p', { className: 'ui-note', text: rows.length ? `${BEFORE_NOTE}${rows.some((r) => r.blind) ? ` ${BLIND_NOTE}` : ''}` : DEALS_WORDS.none }),
      part(DEALS_WORDS.wanted, all.filter((x) => x.w.likely).map(before)), part(DEALS_WORDS.gone, all.filter((x) => !x.w.likely).map(before)),
    ].filter((x): x is HTMLElement => !!x));
  };
  // A league aged a step, so the sheet is up at once and stays alive; closed, the work stops.
  const run = previewing(state, team, season, (id) => knownMind(state, id));
  const step = (): void => { if (!open) return; try { const x = run.next(); if (x.done) show(x.value); else setTimeout(step); } catch (e) { ahead.replaceChildren(el('p', { className: 'ui-note', text: `${DEALS_WORDS.failed} ${e instanceof Error ? e.message : String(e)}` })); } };
  setTimeout(step);
}
