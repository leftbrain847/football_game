/**
 * "Worth a look" on the franchise hub: the top-graded plays the player hasn't opened yet (src/league/store/worth.ts
 * picks them from the keep chunks), each with its grade, the situation, the list that kept it (the season's wildest
 * plays, its biggest moments, a player you follow, your team) and why it's worth a look. A tap recalls the
 * play exactly (src/client/plays/recall.ts: it is kept, so no re-sim) and plays its film; it is then seen and the
 * next one takes its place on the next visit.
 */
import { adaptTold, leagueOf, unpackWarehouse, worthALook, type Warehouse, type WorthPick } from '../../league';
import { simVocabulary, snapFacts, snapFilm } from '../../league/insight';
import { lineageOf } from '../../league/store/chunks';
import type { FranchiseState } from '../../franchise';
import { card, section, skeleton } from '../ds/components';
import { filmPlayer } from '../league/playview';
import { keptAlong, noteSeen, recallFromStore, seenPlays } from '../plays/recall';
import type { PlaysStore } from '../plays/store';
import { weekLabel } from './season';
import { el } from '../ui';
import { franchiseLook, watch3dButton } from '../game/watch3d';

/** One suggestion: grade, teams, situation, reasons; tap to watch. */
function pickCard(state: FranchiseState, store: PlaysStore, p: WorthPick, facts: ReturnType<typeof snapFacts>): HTMLElement {
  const film = el('div', { className: 'fr-worth-film' });
  const open = el('button', { className: 'ui-chip fr-worth-open', text: 'Watch ▸' });
  open.addEventListener('click', () => {
    open.disabled = true;
    film.replaceChildren(el('p', { className: 'ui-note', text: 'Replaying the play…' }));
    recallFromStore(store, lineageOf(state), p).then((r) => {
      noteSeen(p);
      film.replaceChildren(filmPlayer(snapFilm(r.wh, r.row)), watch3dButton(r.wh, r.row, franchiseLook(() => state), facts ? `${facts.offense} against ${facts.defense} · ${facts.situation}` : undefined), ...(r.exact ? [] : [el('p', { className: 'ui-note', text: 'This replay doesn\'t match the record (another engine version?).' })]));
      open.remove();
    }, (e: unknown) => { film.replaceChildren(el('p', { className: 'ui-note', text: `The play couldn't be replayed: ${e instanceof Error ? e.message : String(e)}` })); open.disabled = false; });
  });
  return card([
    el('div', { className: 'fr-worth-head' }, [
      el('span', { className: 'fr-worth-score num', text: String(p.score) }),
      el('div', { className: 'fr-worth-who' }, [
        el('b', { text: facts ? `${facts.offense} against ${facts.defense}` : `Season ${p.season}` }),
        el('span', { className: 'fr-worth-sit', text: facts ? [`${p.season}${facts.week !== null ? ` · ${weekLabel(facts.week).toLowerCase()}` : ''}`, facts.situation, `${facts.outcome}, ${facts.yards.toFixed(1)} yards`].join(' · ') : String(p.season) }),
      ]),
      open,
    ]),
    ...(p.lists.length ? [el('p', { className: 'fr-worth-lists', text: p.lists.join(' · ') })] : []),
    el('ul', { className: 'fr-worth-why' }, p.reasons.map((r) => el('li', { text: r }))),
    film,
  ], { className: 'fr-worth' });
}

/** The hub's section: a placeholder at once, the list when the store has been read; gone when there's nothing. */
export function worthALookSection(state: FranchiseState, store: () => Promise<PlaysStore>): HTMLElement {
  const box = section({ title: 'Worth a look', sub: 'The season\'s wildest plays, biggest moments and your players\' best, not yet seen' }, [skeleton(3, 'Finding plays worth a look')]);
  box.classList.add('fr-worth-sec');
  void store().then(async (s) => {
    const kept = await keptAlong(s, lineageOf(state));
    const picks = worthALook(kept, new Set(seenPlays()));
    if (!picks.length) { box.remove(); return; }
    const l = leagueOf(state), vocab = simVocabulary({ franchise: state, adapt: adaptTold(state) });
    const bySeason = new Map(kept.map((k) => [k.season, k])), unpacked = new Map<number, Warehouse>();
    const whOf = (season: number): Warehouse => { let w = unpacked.get(season); if (!w) { w = unpackWarehouse(bySeason.get(season)!.plays); unpacked.set(season, w); } return w; };
    box.querySelector('.ds-skeleton')?.remove();
    for (const p of picks) {
      const k = bySeason.get(p.season)!, i = k.rows.indexOf(p.row);
      const facts = i >= 0 ? snapFacts(whOf(p.season), i, vocab) : null;
      box.appendChild(pickCard(state, s, p, facts));
    }
  }).catch(() => box.remove());
  return box;
}
