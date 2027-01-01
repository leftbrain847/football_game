/**
 * Coaches on Team: yours introduced when a franchise starts (until dismissed), and the coach you face this week, a tap
 * from the matchup. The words and sizes are src/league/adapt/coach.ts's. DOM and localStorage only.
 */
import { ratesOf } from '../../league/adapt/speed';
import type { FranchiseState, PlayerId, TeamId } from '../../franchise';
import { coachOf, coachTraits, type CoachTrait } from '../../league/adapt/coach';
import type { LearnedCall } from '../../game/coach_learned';
import { coachEntry, coachingStory, staffPeople } from '../../league/mind/coaching_words';
import { taughtBy } from '../../league/mind/passing';
import { hallRows, leagueOf } from '../../league';
import { card } from '../ds/components';
import { sheet } from '../kit';
import { el } from '../ui';
import { coachLines, numberNow, retiredParts } from './retired';
import './franchise.css';

export const COACH_UI = {
  /** Franchises whose coach has been met (league world key and team). */
  key: 'football-game.coach-met.v1',
  maxKept: 24,
};
type Store = Pick<Storage, 'getItem' | 'setItem'> | null;
const storage = (): Store => { try { return typeof localStorage === 'undefined' ? null : localStorage; } catch { return null; } };
const met = (s: Store): string[] => { try { const v = JSON.parse(s?.getItem(COACH_UI.key) ?? '[]') as unknown; return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []; } catch { return []; } };
export const coachMet = (who: string, s: Store = storage()): boolean => met(s).includes(who);
export function meetCoach(who: string, s: Store = storage()): void {
  try { s?.setItem(COACH_UI.key, JSON.stringify([...met(s).filter((x) => x !== who), who].slice(-COACH_UI.maxKept))); } catch { /* not kept: he is introduced again */ }
}

/** A coach's leanings, a line each: the word for it, what it is, what it does. */
export const traitLines = (list: readonly CoachTrait[]): HTMLElement => el('ul', { className: 'co-lines' }, list.map((t) => el('li', {}, [
  el('p', { className: 'co-head' }, [el('b', { text: t.word }), el('span', { text: t.label })]),
  el('p', { className: 'ui-note', text: t.says }),
])));

/** Your coach, before your first season is over and until dismissed; null after, or in a league without staffs. */
export function meetCoachCard(world: string, state: FranchiseState, me: TeamId): HTMLElement | null {
  const style = coachOf(state, me), who = `${world}|${me}`;
  if (!style || leagueOf(state)?.history.length || coachMet(who)) return null;
  const box = el('section', { className: 'co-meet' });
  const go = el('button', { className: 'ghost', text: 'Got it', onClick: () => { meetCoach(who); box.remove(); } });
  box.appendChild(card([
    el('h3', { className: 'co-title', text: 'Meet your coach' }),
    el('p', { className: 'ui-note', text: 'He calls the plays in every game you sim, and suggests them in the ones you play.' }),
    traitLines(coachTraits(style, false, ratesOf(state))),
    go,
  ]));
  return box;
}

/** Who a coach was as a player, and his jobs since, in a sheet over the staff he is on: what his page says. */
export function openCoach(state: FranchiseState, id: PlayerId): void {
  const l = leagueOf(state), e = coachEntry(state, id);
  if (!l || !e) return;
  const r = hallRows({ franchise: state, history: l.history, hall: [e], adapt: l.adapt })[0]!;
  const { body } = sheet(e.name);
  for (const part of retiredParts(r, { team: state.league.teams.find((t) => t.id === e.teams.at(-1)) ?? null, hall: l.hall.some((x) => x.id === id), number: numberNow(state, r), coaches: coachLines(state, r), taught: taughtBy(state, id) })) body.appendChild(part);
}

/** The former players on a team's staff, each a tap from who he was; null when there is none (or nobody's coaching is kept). */
export function staffList(state: FranchiseState, team: TeamId): HTMLElement | null {
  const men = staffPeople(state, team);
  if (!men.length) return null;
  return el('div', { className: 'co-staff' }, [
    el('p', { className: 'ui-note', text: men.length === 1 ? 'On the staff, once a player in this league:' : 'On the staff, once players in this league:' }),
    ...men.map((m) => {
      const kids = [el('span', { className: 'co-staff-who' }, [el('b', { text: m.name }), el('span', { text: m.title })]), el('span', { className: 'ui-note', text: `${m.was}.` })];
      if (!coachEntry(state, m.id)) return el('div', { className: 'co-staff-row' }, [el('span', { className: 'co-staff-txt' }, kids)]);
      const b = el('button', { className: 'co-staff-row', onClick: () => openCoach(state, m.id) }, [el('span', { className: 'co-staff-txt' }, kids), el('span', { className: 'fr-chev', text: '›' })]);
      b.setAttribute('aria-label', `${m.name}, ${m.title}: who he was as a player`);
      return b;
    }),
  ]);
}

/** His coaching in lines, under a hall of famer's career; none when he never coached. */
export const coachedLines = (state: FranchiseState, id: PlayerId): HTMLElement[] => coachingStory(state, id).map((text) => el('p', { text }));

/** The coach across the field, in one line; a tap opens the rest of him. */
export function rivalCoachRow(state: FranchiseState, them: TeamId, name: string): HTMLElement | null {
  const style = coachOf(state, them);
  if (!style) return null;
  const list = coachTraits(style, false, ratesOf(state)), word = (id: CoachTrait['id']): string | undefined => list.find((t) => t.id === id)?.word;
  const d = word('scheme'), line = [word('runLean'), ...(d ? [`${d} defense`] : [])].join(' · ');
  const b = el('button', { className: 'co-rival', onClick: () => { const { body } = sheet(`${name}: coach`); for (const part of [staffList(state, them), traitLines(list)]) if (part) body.appendChild(part); } }, [
    el('span', { className: 'co-rival-k', text: 'Their coach' }), el('span', { className: 'co-rival-v', text: line }), el('span', { className: 'fr-chev', text: '›' }),
  ]);
  b.setAttribute('aria-label', `Their coach: ${line}`);
  return b;
}

/** After a game you played: what your coach will call more and less of because of it. */
export function coachLearnedCard(list: readonly LearnedCall[], dismiss: () => void): HTMLElement {
  const p = (v: number): string => `${Math.round(v * 100)}%`;
  const box = el('section', { className: 'co-meet' });
  box.appendChild(card([
    el('h3', { className: 'co-title', text: 'Your coach learned' }),
    el('p', { className: 'ui-note', text: list.length ? 'What you’ve just played is on his film now. When he calls the plays:' : 'What you’ve just played is on his film now, but it hardly moved his calls.' }),
    ...(list.length ? [el('ul', { className: 'co-lines' }, list.map((x) => el('li', {}, [
      el('p', { className: 'co-head' }, [el('b', { text: `${x.now > x.was ? 'More' : 'Less'} ${x.name}` }), el('span', { className: 'num', text: `${p(x.was)} → ${p(x.now)}` })]),
      el('p', { className: 'ui-note', text: `Of his calls on ${x.where}.` }),
    ])))] : []),
    el('button', { className: 'ghost', text: 'Got it', onClick: () => { dismiss(); box.remove(); } }),
  ]));
  return box;
}
