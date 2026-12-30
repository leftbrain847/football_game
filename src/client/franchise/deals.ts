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
import { beforeNote, afterWords, beforeWords, type StayLine } from '../../league/mind/stay_words';
import { sheet } from '../kit';
import { el } from '../ui';

export const DEALS_WORDS = {
  tool: 'Deals ending',
  title: (year: number): string => `Deals ending after ${year}`,
  wanted: 'More likely wanted back than not', gone: 'More likely gone than not',
  playing: (share: number): string => `Playing out the summer: ${Math.round(100 * share)}%`, last: (year: number): string => `What they said before ${year}`,
  none: 'No deals end this season.', failed: 'The summer could not be played out. Close this and open it again.',
};

/** The page works at least this long before it lets the screen draw; half a summer is the least it does at a time. */
const SLICE_MS = 12;

/** What you know of him, as the range his score is likely in (one sd either side). */
const likely = (e: Estimate): Range => ({ lo: Math.max(0, e.mean - e.sd), hi: Math.min(100, e.mean + e.sd) });
export function knownMind(state: FranchiseState, id: PlayerId): KnownMind {
  const c = characterIn(state, id)?.character;
  return c ? { workEthic: likely(c.workEthic), loyalty: likely(c.loyalty), ambition: likely(c.ambition) } : {};
}

export function openDeals(state: FranchiseState, team: TeamId): void {
  const { season } = seasonView(state, team);
  const man = (id: PlayerId, headline: string, inside: (HTMLElement | null)[]): HTMLElement => {
    const p = state.players[id], body = inside.filter((x): x is HTMLElement => !!x);
    const top = [el('span', { className: 'dl-pos', text: p?.position ?? '' }), el('span', { className: 'dl-who' }, [el('b', { text: p ? fullName(p) : 'A player no longer in the league' }), el('span', { text: headline })])];
    return body.length ? el('li', {}, [el('details', {}, [el('summary', { className: 'dl-row' }, top), el('div', { className: 'dl-why' }, body)])]) : el('li', { className: 'dl-row' }, top);
  };
  const reasons = (lines: readonly StayLine[]): HTMLElement | null => (lines.length ? el('ul', {}, lines.map((l) => el('li', { text: l.text }))) : null);
  const before = (r: StayPreview): HTMLElement => {
    const w = beforeWords(r);
    return man(r.player, w.headline, [w.else ? el('p', { text: w.else }) : null, reasons(w.lines), w.act ? el('p', { className: 'dl-act', text: w.act }) : null, el('p', { text: w.staff })]);
  };
  const part = (title: string, items: HTMLElement[]): HTMLElement | null => (items.length ? el('section', { className: 'dl-part' }, [el('h3', { text: `${title} (${items.length})` }), el('ul', { className: 'dl-list' }, items)]) : null);
  const root = el('div', { className: 'dl' }), book = stayBookOf(state);
  const draw = (rows: readonly StayPreview[]): void => {
    const wanted = rows.filter((r) => r.summers.gone + r.summers.retired < 0.5), gone = rows.filter((r) => !wanted.includes(r));
    const said = answersOf(state, team).map((a) => { const w = afterWords(a); return man(a.player, w.headline, [reasons(w.lines)]); });
    const parts = [
      rows.length ? el('p', { className: 'ui-note', text: beforeNote(season.week > 0) }) : el('p', { className: 'ui-note', text: DEALS_WORDS.none }),
      part(DEALS_WORDS.wanted, wanted.map(before)), part(DEALS_WORDS.gone, gone.map(before)), book ? part(DEALS_WORDS.last(book.year), said) : null,
    ];
    root.replaceChildren(...parts.filter((x): x is HTMLElement => !!x));
  };
  // The summers take a phone a few seconds, so they are played a slice at a time and the page stays alive.
  const run = previewing(state, team, season, (id) => knownMind(state, id)), note = el('p', { className: 'ui-note', text: DEALS_WORDS.playing(0) });
  const step = (): void => {
    if (!root.isConnected) return;
    for (const until = performance.now() + SLICE_MS; ;) {
      let r: ReturnType<typeof run.next>;
      try { r = run.next(); } catch (e) { console.error(e); note.textContent = DEALS_WORDS.failed; return; }
      if (r.done) { draw(r.value); return; }
      if (performance.now() >= until) { note.textContent = DEALS_WORDS.playing(r.value); break; }
    }
    setTimeout(step, 0);
  };
  root.replaceChildren(note);
  sheet(DEALS_WORDS.title(season.year)).body.replaceChildren(root);
  setTimeout(step, 0);
}
