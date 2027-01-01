/**
 * Play links: wherever a play is named (play of the year, a staff's signature, a season's new plays, the insight
 * pages, the play of the week, the designer), its name opens that play's page in the League section (the Plays tab's
 * page: its diagram, a film of one snap and its history). Screens get an `OpenPlay` from their host the way they get
 * `openPlayer`; this file holds the one resolver and the one way a name is drawn. DOM only for `playName`; text as text.
 */
import { adaptTold, leagueOf, loreRow, type LoreRow } from '../../league';
import type { FranchiseState } from '../../franchise';
import { el } from '../ui';

/** What opens a play's page (null: the league has no page for it, e.g. a play since forgotten). */
export type OpenPlay = (id: string) => (() => void) | null;

/** A play's row for its page, by its lore id, whatever its rank (null: the league doesn't remember it). */
export function playRowOf(state: FranchiseState, id: string): LoreRow | null {
  const l = leagueOf(state);
  if (!l || !l.adapt) return null;
  return loreRow({ franchise: state, history: l.history, hall: l.hall, adapt: adaptTold(state) }, id);
}

/** A play's name: a link-styled button that opens its page, or plain text when nothing opens it. */
export function playName(name: string, open: (() => void) | null, className = 'lg-play-link'): HTMLElement {
  if (!open) return el('span', { text: name });
  const b = el('button', { className, text: name });
  // Inside a row that is itself a button or a link, the name opens the play, not the row.
  b.addEventListener('click', (e) => { e.stopPropagation(); open(); });
  b.setAttribute('aria-label', `${name}: open the play`);
  return b;
}
