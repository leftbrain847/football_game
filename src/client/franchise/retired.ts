/** A retired man you followed: who he was, his career in numbers, his honours and everything the league remembers of him. Pure drawing. */
import { fullName, type FranchiseState } from '../../franchise';
import type { HallRow } from '../../league';
import type { TeamSpec } from '../../teams';
import { facePortrait } from '../faces';
import { appBar, page, teamBandEl } from '../kit';
import { el } from '../ui';
import { statWords } from './career';

export interface RetiredPageOptions {
  back: () => void;
  backLabel: string;
  /** The last team he played for; null when it is not known. */
  team: TeamSpec | null;
  /** He went into the hall of fame. */
  hall: boolean;
  /** Who wears his number now (`numberNow`). */
  number?: string | null;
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

export function retiredPage(r: HallRow, o: RetiredPageOptions): HTMLElement {
  const e = r.entry, words = statWords(e.line);
  const sec = (title: string, ...kids: Node[]): HTMLElement => el('section', { className: 'cr-sec ui-card' }, [el('h3', { text: title }), ...kids]);
  return page(appBar({ kicker: 'Retired', title: e.name, back: { label: o.backLabel, onClick: o.back } }), [
    el('div', { className: 'cr-head' }, [
      ...(o.team ? [teamBandEl(o.team, `cr-${e.id}`)] : []),
      facePortrait(e.id, 'card'),
      el('div', { className: 'cr-id' }, [
        el('span', { className: 'ui-kicker', text: `${e.pos} · ${o.hall ? 'Hall of fame' : 'Retired'}` }),
        el('h1', { text: e.name }),
        el('p', { text: `${playedWords(r)}${e.jersey === undefined ? '' : ` · #${e.jersey}`}` }),
        el('p', { text: r.teams.map((t) => t.name).join(', then ') }),
        ...(o.number ? [el('p', { text: o.number })] : []),
      ]),
    ]),
    sec('Career', ...(words.length ? words.map((x) => el('p', { text: x })) : [el('p', { className: 'muted', text: e.gp ? 'No numbers: he did his work where stats don’t reach.' : 'None on record. Seasons before this league began are not known.' })])),
    ...(r.honours.length ? [sec('Honours', el('ul', { className: 'lg-notes' }, r.honours.map((x) => el('li', { text: x }))))] : []),
    sec('Memory', r.moments.length
      ? el('ol', { className: 'cr-memory' }, r.moments.map((m) => el('li', {}, [el('span', { className: 'cr-year', text: String(m.year) }), el('span', { text: m.text })])))
      : el('p', { className: 'muted', text: 'Nothing on record.' })),
  ], 'cr');
}
