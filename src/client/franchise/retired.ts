/** A retired man you followed: who he was, his career in numbers, his honours and everything the league remembers of him. Pure drawing. */
import { fullName, POSITION_SPECS, type FranchiseState } from '../../franchise';
import type { HallRow } from '../../league';
import type { TaughtRow } from '../../league/mind/mentor';
import { coachingStory } from '../../league/mind/coaching_words';
import { coachingNow, taughtMost, taughtSummary } from '../../league/mind/passing';
import type { TeamSpec } from '../../teams';
import { facePortrait } from '../faces';
import { appBar, page, teamBandEl } from '../kit';
import { el } from '../ui';
import { careerWords } from './career';

export interface RetiredPageOptions {
  back: () => void;
  backLabel: string;
  /** The last team he played for; null when it is not known. */
  team: TeamSpec | null;
  /** He went into the hall of fame. */
  hall: boolean;
  /** When this league began counting kicks, for a man who kicked before it (`kicksNote`). */
  kicks?: string | null;
  /** Who wears his number now (`numberNow`). */
  number?: string | null;
  /** His life as a coach, in lines (`coachLines`). */
  coaches?: readonly string[];
  /** Who he taught (`taughtBy`). */
  taught?: readonly TaughtRow[];
}

/** "Coaches Syracuse's linebackers now, through 2034", or that he did; null when he never took a job. */
export function coachWords(state: FranchiseState, r: HallRow): string | null {
  const team = state.league.teams.find((t) => t.id === r.entry.coach);
  if (!team) return null;
  const now = coachingNow(state, r.entry.id), job = `${team.city} at ${POSITION_SPECS[r.entry.pos].label.toLowerCase()}`;
  return now ? `Stayed on as a coach: he teaches the young men in ${job} through the ${now.until + 1} offseason.` : `Stayed on as a coach for a time, in ${job}.`;
}

/** His life as a coach: every job on the league's record, the latest first; else the one line of a man who only taught at his position. */
export function coachLines(state: FranchiseState, r: HallRow): string[] {
  const story = coachingStory(state, r.entry.id), one = story.length ? null : coachWords(state, r);
  return one ? [one] : story;
}

/** Who wears a retired man's number on his last team now; null when his number or team is not known. */
export function numberNow(state: FranchiseState, r: HallRow): string | null {
  const id = r.teams.at(-1)?.id, team = state.league.teams.find((t) => t.id === id), roster = team && state.rosters[team.id], no = r.entry.jersey;
  if (!team || !roster || no === undefined) return null;
  const now = [...roster.active, ...roster.reserve, ...roster.practice].map((x) => state.players[x]).filter((p) => p?.jersey === no).map((p) => `${p!.position} ${fullName(p!)}`);
  return now.length ? `${now.join(' and ')} wear${now.length === 1 ? 's' : ''} #${no} in ${team.city} now.` : `Nobody in ${team.city} wears #${no} now.`;
}

/** The years and games this league has on record for him; seasons before its first are not known. */
export const playedWords = (r: HallRow): string => (r.entry.gp ? `Played ${r.years} · ${r.entry.gp} game${r.entry.gp === 1 ? '' : 's'}` : 'No league games on record');

/** Everything his page says, without the bar above it: a coach's sheet shows the same (./coach.ts). */
export function retiredParts(r: HallRow, o: Omit<RetiredPageOptions, 'back' | 'backLabel'>): HTMLElement[] {
  const e = r.entry, words = careerWords(e.line), kicks = o.kicks ? [el('p', { className: 'muted', text: o.kicks })] : [];
  const sec = (title: string, ...kids: Node[]): HTMLElement => el('section', { className: 'cr-sec ui-card' }, [el('h3', { text: title }), ...kids]);
  return [
    el('div', { className: 'cr-head' }, [
      ...(o.team ? [teamBandEl(o.team, `cr-${e.id}`)] : []),
      facePortrait(e.id, 'card'),
      el('div', { className: 'cr-id' }, [
        el('span', { className: 'ui-kicker', text: `${e.pos} · ${o.hall ? 'Hall of fame' : 'Retired'}` }),
        el('h1', { text: e.name }),
        el('p', { text: `${!e.gp && o.kicks ? 'His games weren’t counted' : playedWords(r)}${e.jersey === undefined ? '' : ` · #${e.jersey}`}` }),
        el('p', { text: r.teams.map((t) => t.name).join(', then ') }),
        ...(o.number ? [el('p', { text: o.number })] : []),
      ]),
    ]),
    sec('Career', ...(words.length ? [...words.map((x) => el('p', { text: x })), ...kicks] : kicks.length ? kicks : [el('p', { className: 'muted', text: e.gp ? 'No numbers: he did his work where stats don’t reach.' : 'None on record. Seasons before this league began are not known.' })])),
    ...(r.honours.length ? [sec('Honours', el('ul', { className: 'lg-notes' }, r.honours.map((x) => el('li', { text: x }))))] : []),
    ...(o.taught?.length || o.coaches?.length ? [sec('What he left',
      ...(o.coaches ?? []).map((text) => el('p', { text })),
      ...((t) => (t ? [el('p', { text: t })] : []))(taughtSummary(o.taught ?? [])),
      el('ul', { className: 'lg-notes' }, taughtMost(o.taught ?? []).map((t) => el('li', { text: t }))))] : []),
    sec('Memory', r.moments.length
      ? el('ol', { className: 'cr-memory' }, r.moments.map((m) => el('li', {}, [el('span', { className: 'cr-year', text: String(m.year) }), el('span', { text: m.text })])))
      : el('p', { className: 'muted', text: 'Nothing on record.' })),
  ];
}

export const retiredPage = (r: HallRow, o: RetiredPageOptions): HTMLElement =>
  page(appBar({ kicker: 'Retired', title: r.entry.name, back: { label: o.backLabel, onClick: o.back } }), retiredParts(r, o), 'cr');
