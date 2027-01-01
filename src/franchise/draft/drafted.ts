/** The line under a man's name that says how he came into the league (docs/decisions/draft_records.md). Pure. */
import { overallPick } from '../contracts/contracts';
import { homePosition } from '../fit';
import type { Position } from '../positions';
import type { DraftInfo, FranchiseState, Player } from '../types';
import { draftOf } from './draft';

const nth = (n: number): string => { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`; };
/** "a WR", "an OT": said as the word it stands for ("a running back"), so only a vowel takes "an". */
const a = (pos: Position): string => `${/^[AEIOU]/.test(pos) ? 'an' : 'a'} ${pos}`;

/**
 * "2031 · Rd 2, 46th overall · KC · Drafted as a WR, now a RB". The draft that put him on a team is the one told: a
 * full draft's pick before the one he had before the league began, and a pick made in the draft room at once.
 */
export function draftedLine(state: FranchiseState, p: Player): string {
  const d = draftOf(state), at = homePosition(p), now = p.position === at ? '' : `, now ${a(p.position)}`, came = `Undrafted · Came in as ${a(at)}${now}`;
  const said = (x: DraftInfo, full: boolean): string => [
    `${x.year}${full ? ' full draft' : ''}`, `Rd ${x.round}, ${nth(full ? x.pick : overallPick(x, state.league.teams.length))} overall`,
    state.league.teams.find((t) => t.id === x.teamId)?.abbreviation, `Drafted as ${a(at)}${now}`,
  ].filter(Boolean).join(' · ');
  if (d?.pool.includes(p.id)) {
    const k = d.picks.find((x) => x.playerId === p.id), full = d.kind === 'full';
    return k ? said({ year: d.year, round: k.round, pick: k.no, teamId: k.teamId }, full) : `In the ${d.year} ${full ? 'full draft' : 'draft'}, not picked yet`;
  }
  if (p.startup) return said(p.startup, true);
  if (p.startup === null) return `Nobody took him in the full draft · Came in as ${a(at)}${now}`;
  return p.draft ? said(p.draft, false) : came;
}
