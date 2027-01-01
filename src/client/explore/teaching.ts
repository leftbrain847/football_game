/**
 * "Passing it down" on a man's card and page: who he would teach (or learn from) if the offseason came today and what it
 * is worth, who would step in without him, and what he has given so far (src/league/mind/passing.ts). Nothing while the
 * switch is off. Pure drawing.
 */
import type { FranchiseState, PlayerId } from '../../franchise';
import type { LeagueSimConfig } from '../../league/config';
import { passingWords } from '../../league/mind/passing';
import { el } from '../ui';

export function teachingSection(state: FranchiseState, id: PlayerId, className: string, cfg?: LeagueSimConfig): HTMLElement | null {
  const w = passingWords(state, id, cfg);
  if (!w) return null;
  const part = (lead: string, lines: string[]): HTMLElement[] => (lines.length ? [el('p', { className: 'muted', text: lead }), ...lines.map((text) => el('p', { text }))] : []);
  return el('section', { className }, [
    el('h3', { text: 'Passing it down' }),
    ...(w.why ? [el('p', { text: w.why })] : []),
    ...part('If the offseason came today:', [...w.teaches, ...(w.learns ? [w.learns] : [])]),
    ...(w.gave ? [el('p', { text: w.gave }), ...w.pupils.map((text) => el('p', { className: 'muted', text }))] : []),
    ...part('Taught so far by:', w.had),
  ]);
}
