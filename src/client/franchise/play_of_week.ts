/**
 * Play of the week on the franchise hub: the latest simmed week's snap that added the most expected points (a year in
 * progress: its newest finished week; else the newest stored season's last week), as a compact card with the teams,
 * the ball carrier and his face, the situation and the snap's film, replayed from its logged row. When the season's
 * rows have been evicted the pick comes from its index and the film from its kept plays, if the snap was kept; else
 * the card says the film is gone. The pick is pure (src/league/playweek.ts); this file reads the store and draws.
 */
import { carrierOf, COL, adaptTold, leagueOf, partOf, playOfWeek, playOfWeekIndexed, unpackWarehouse, weekWords, type KeptPlays, type PackedWarehouse, type Warehouse, type WeekPlay } from '../../league';
import { simVocabulary, snapFacts, snapFilm } from '../../league/insight';
import { lineageOf, worldForSeason } from '../../league/store/chunks';
import type { FranchiseState } from '../../franchise';
import { fullName } from '../../franchise';
import { card, section, skeleton } from '../ds/components';
import { facePortrait } from '../faces';
import { filmPlayer } from '../league/playview';
import '../league/league.css';
import { storeParts } from '../plays/source';
import type { PlaysStore } from '../plays/store';
import { el } from '../ui';
import { playName, type OpenPlay } from '../league/play_link';
import { franchiseLook, watch3dButton } from '../game/watch3d';

/** The week's play and where its film comes from (`wh` row `row`; null: no film left on this device). */
export interface WeekFind { pick: WeekPlay; wh: Warehouse | null; row: number; from: 'part' | 'rows' | 'keep' | 'index' }

/** The latest simmed week's play for a file (null: nothing simmed with plays on this device). */
export async function findPlayOfWeek(store: PlaysStore, state: FranchiseState): Promise<WeekFind | null> {
  const lineage = lineageOf(state);
  // A year in progress: its newest finished week.
  const parts = (await store.list(lineage.world)).filter((c) => c.kind === 'part').sort((a, b) => b.season - a.season);
  for (const c of parts) {
    const p = await store.get<{ week: number; log: PackedWarehouse }>({ world: lineage.world, kind: 'part', season: c.season });
    if (!p) continue;
    const wh = unpackWarehouse(p.log), pick = playOfWeek(wh, p.week);
    if (pick) return { pick: { ...pick, season: pick.season || partOf(c.season).year }, wh, row: pick.row, from: 'part' };
  }
  // The newest stored season: its rows, else its index (and the kept plays for the film).
  const sp = await storeParts(store, lineage);
  const latest = sp.rollups[sp.rollups.length - 1]?.season;
  if (latest === undefined) return null;
  const wh = await sp.rows(latest);
  if (wh) { const pick = playOfWeek(wh); return pick ? { pick, wh, row: pick.row, from: 'rows' } : null; }
  const idx = await sp.index(latest);
  const pick = idx ? playOfWeekIndexed(idx, sp.dictionary) : null;
  if (!pick) return null;
  const keep = await store.get<KeptPlays>({ world: worldForSeason(lineage, latest), kind: 'keep', season: latest });
  const k = keep ? keep.rows.indexOf(pick.row) : -1;
  if (keep && k >= 0) { const kw = unpackWarehouse(keep.plays); return { pick: { ...pick, carrier: carrierOf(kw, k) }, wh: kw, row: k, from: 'keep' }; }
  return { pick, wh: null, row: -1, from: 'index' };
}

const sign = (x: number): string => `${x >= 0 ? '+' : '−'}${Math.abs(x).toFixed(2)}`;

/** The card for a found play. */
export function playOfWeekCard(state: FranchiseState, f: WeekFind, openPlay?: OpenPlay): HTMLElement {
  const l = leagueOf(state), vocab = simVocabulary({ franchise: state, adapt: adaptTold(state) });
  const p = f.pick, facts = f.wh ? snapFacts(f.wh, f.row, vocab) : null;
  const who = p.carrier ? state.players[p.carrier] : undefined;
  const yards = f.wh ? f.wh.plays[f.row]![COL.yards]! / 100 : p.yards;
  const film = (() => {
    if (!f.wh) return el('p', { className: 'ui-note', text: 'This snap\'s film isn\'t on this device any more (League › Data › Make again brings the season\'s plays back).' });
    const title = facts ? `${facts.offense} against ${facts.defense} · ${facts.situation}` : undefined;
    try { return el('div', {}, [filmPlayer(snapFilm(f.wh, f.row)), watch3dButton(f.wh, f.row, franchiseLook(() => state), title)]); } catch (e) { return el('p', { className: 'ui-note', text: `The film couldn't be rebuilt: ${e instanceof Error ? e.message : String(e)}` }); }
  })();
  return card([
    el('div', { className: 'fr-potw-head' }, [
      who ? facePortrait(who.id, 'thumb') : el('span', { className: 'fr-potw-noface', text: '★' }),
      el('div', { className: 'fr-potw-who' }, [
        el('b', { className: 'fr-potw-name', text: who ? `${who.position} ${fullName(who)}` : p.carrier ? 'A player no longer in the league' : 'No ball carrier' }),
        el('span', { className: 'fr-potw-teams', text: `${vocab.team(p.offense).name} against ${vocab.team(p.defense).name}` }),
      ]),
      el('span', { className: 'fr-potw-epa num', text: sign(p.epa / 100) }),
    ]),
    el('p', { className: 'fr-potw-sit', text: [facts?.situation, facts ? `${facts.outcome}, ${yards.toFixed(1)} yards` : `${yards} yards`, `${sign(p.epa / 100)} points added`].filter(Boolean).join(' · ') }),
    // The play it was, by name: its page when the league remembers it.
    ...(facts && facts.program !== '–' ? [el('p', { className: 'fr-potw-play' }, [
      el('span', { className: 'lg-dim', text: 'The play: ' }),
      playName(facts.program, facts.playId && openPlay ? openPlay(facts.playId) : null),
    ])] : []),
    el('div', { className: 'fr-potw-film' }, [film]),
  ], { className: 'fr-potw' });
}

/** The hub's section: a placeholder at once, the card when the store has been read; gone when there's nothing. */
export function playOfWeekSection(state: FranchiseState, store: () => Promise<PlaysStore>, openPlay?: OpenPlay): HTMLElement {
  const box = section({ title: 'Play of the week', sub: 'The snap that added the most points in the latest simmed week' }, [skeleton(3, 'Finding the play of the week')]);
  box.classList.add('fr-potw-sec');
  void store().then((s) => findPlayOfWeek(s, state)).then((f) => {
    if (!f) { box.remove(); return; }
    const sub = box.querySelector('.ds-section-sub');
    if (sub) sub.textContent = `${f.pick.season} · ${weekWords(f.pick.week)}: the snap that added the most points`;
    box.querySelector('.ds-skeleton')?.remove();
    box.appendChild(playOfWeekCard(state, f, openPlay));
  }, () => box.remove());
  return box;
}
