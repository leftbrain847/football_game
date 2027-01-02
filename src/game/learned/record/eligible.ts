/** Who can be thrown to, and why. The rule is the league's own (`src/league/adapt/legality/`), read from where they stand. */
import { isReceiver, type PlayState, type Stone } from '../../../../engine/src';
import { eligibilityOf } from '../../../league/adapt/legality/rules';
import type { FormationView, LinedUp, LegalRole } from '../../../league/adapt/legality/types';
import { RECORD, type RecordConfig } from './config';
import type { Eligible } from './types';

/** Typical numbers by position: only 50 to 79 matters to the rule, and that is the line's. */
const NUMBER: Record<LegalRole, number> = { QB: 1, WR: 11, TE: 85, RB: 22, OL: 65 };
const WORDS: Record<Eligible['why'], string> = {
  back: 'in the backfield', end_of_line: 'on the end of the line', off_line: 'off the line', reported: 'a lineman who reported',
  lineman: 'a lineman', covered_up: 'covered up on the line', passer: 'the passer',
};

/** Every offense man, by id, from where they lined up (`home`). */
export function eligibleOf(s: Pick<PlayState, 'disks' | 'spotX'>, c: RecordConfig = RECORD): Record<string, Eligible> {
  const men = s.disks.filter((d) => d.side === 'offense'), line = men.filter((d) => d.role === 'OL');
  const front = line.length ? Math.max(...line.map((d) => d.home.y)) : Math.max(...men.map((d) => d.home.y));
  const on = (d: Stone): boolean => front - d.home.y <= c.onLineYds;
  const view: FormationView = {
    kind: 'pass',
    men: men.map((d): LinedUp => ({ key: d.role === 'QB' ? 'qb' : d.id, label: d.id, role: d.role as LegalRole, number: NUMBER[d.role as LegalRole], reported: d.eligible === true, at: { x: d.home.x - s.spotX, y: on(d) ? 0 : d.home.y - front }, catches: isReceiver(d) })),
  };
  // The engine draws both wide men on the line. As the league's own rule check does, the outside one is read a step off it when that frees the man inside him.
  // A small play leaves the five linemen out; the rule is read as if they were there.
  const missing = Math.max(0, 5 - line.length);
  for (const left of [true, false]) {
    const row = view.men.filter((m) => m.at.y === 0).sort((a, b) => a.at.x - b.at.x), outer = left ? row[0] : row[row.length - 1];
    if (row.length + missing > 7 && outer?.role === 'WR' && row.slice(1, -1).some((m) => m.catches && m.at.x < 0 === left)) outer.at = { x: outer.at.x, y: -1 };
  }
  const rule = eligibilityOf(view), out: Record<string, Eligible> = {};
  for (const d of men) {
    const m = view.men.find((x) => x.label === d.id)!;
    const r = d.role === 'QB' ? 'ineligible' : rule[m.key]!;
    const why: Eligible['why'] = d.role === 'QB' ? 'passer' : r === 'reported' ? 'reported' : d.role === 'OL' ? 'lineman' : r === 'ineligible' ? 'covered_up' : m.at.y === 0 ? 'end_of_line' : d.role === 'RB' ? 'back' : 'off_line';
    out[d.id] = { engine: isReceiver(d), rule: r, why, words: WORDS[why] };
  }
  return out;
}
