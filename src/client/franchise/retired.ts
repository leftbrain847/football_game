/** A retired man you followed: who he was, his career in numbers, his honours and everything the league remembers of him. Pure drawing. */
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
}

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
        el('p', { text: `Played ${r.years} · ${e.gp} game${e.gp === 1 ? '' : 's'}${e.jersey === undefined ? '' : ` · #${e.jersey}`}` }),
        el('p', { text: r.teams.map((t) => t.name).join(', then ') }),
      ]),
    ]),
    sec('Career', ...(words.length ? words.map((x) => el('p', { text: x })) : [el('p', { className: 'muted', text: e.gp ? 'No numbers: he did his work where stats don’t reach.' : 'He never played a league game.' })])),
    ...(r.honours.length ? [sec('Honours', el('ul', { className: 'lg-notes' }, r.honours.map((x) => el('li', { text: x }))))] : []),
    sec('Memory', r.moments.length
      ? el('ol', { className: 'cr-memory' }, r.moments.map((m) => el('li', {}, [el('span', { className: 'cr-year', text: String(m.year) }), el('span', { text: m.text })])))
      : el('p', { className: 'muted', text: 'Nothing on record.' })),
  ], 'cr');
}
