/**
 * Former players who coach, in words (the rule is ./coaching.ts): a man's jobs one line each, a team's staff, and what
 * happened in a summer, for whoever tells it. Only what is on the league's record. Pure.
 */
import { POSITION_SPECS, type Position } from '../../franchise/positions';
import type { FranchiseState, PlayerId, TeamId } from '../../franchise/types';
import { schemeName } from '../almanac';
import type { HallEntry } from '../history';
import { leagueOf } from '../saved';
import { jobNow, type CoachingLife, type CoachJob, type CoachMan, type Stint } from './coaching';
import { MEN } from './habits';

const own = (name: string): string => (name.endsWith('s') ? `${name}’` : `${name}’s`);
/** A record: "24–10", with ties "24–10–1". */
const recordOf = ([w, l, t]: Stint['wlt']): string => `${w}–${l}${t ? `–${t}` : ''}`;
const span = (s: Stint): string => (s.to === undefined || s.to === s.from ? `${s.from}` : `${s.from} to ${s.to}`);

/** How his side did against the other teams, once it has done anything: "On average it outscored 6 in 10 of the other teams." */
function stood(s: Stint): string | null {
  if (!s.n || s.job === 'position' || s.job === 'head') return null;
  const tenths = Math.round((10 * s.side) / s.n), many = tenths === 0 ? 'almost none' : tenths === 10 ? 'almost all' : `about ${tenths} in 10`;
  return s.job === 'offense' ? `In an average season it outscored ${many} of the other teams.` : `In an average season it held teams to fewer points than ${many} of the other defenses.`;
}

/** What he changed when he came, before film has its say. */
function brought(s: Stint): string | null {
  const b = s.brought, parts = [...(b?.runs ? [`call ${Math.abs(b.runs)} ${b.runs > 0 ? 'more' : 'fewer'} run${Math.abs(b.runs) === 1 ? '' : 's'} in 100`] : []), ...(b?.defense ? [`lean to ${schemeName(b.defense[1])} on defense in place of ${schemeName(b.defense[0])}`] : [])];
  return parts.length ? `When he came he had the team ${parts.join(' and ')}, before film has its say.` : null;
}

/** One job in words: what, where, since when, and how it went. */
export function stintWords(s: Stint, pos: Position, city: string): string {
  const what = s.job === 'position' ? `${own(city)} ${MEN[pos]}` : `${own(city)} ${s.job}`, now = s.to === undefined, began = s.n > 0;
  const lead = s.job === 'head'
    ? now ? (began ? `${own(city)} head coach since ${s.from}: ${recordOf(s.wlt)}.` : `${own(city)} head coach from ${s.from}.`) : `${own(city)} head coach, ${span(s)}: ${recordOf(s.wlt)}.`
    : now ? `${s.job === 'position' ? 'Coaches' : 'Runs'} ${what} ${began ? 'since' : 'from'} ${s.from}.` : `${s.job === 'position' ? 'Coached' : 'Ran'} ${what}, ${span(s)}.`;
  return [lead, stood(s), brought(s), s.end === 'let go' ? 'Let go.' : s.end === 'age' ? 'He stopped there.' : null].filter(Boolean).join(' ');
}

const lifeOf = (state: FranchiseState): CoachingLife | null => leagueOf(state)?.coaching ?? null;
const cityOf = (state: FranchiseState, t: TeamId): string => state.league.teams.find((x) => x.id === t)?.city ?? t;

/** His life as a coach, the latest job first; empty when none is on record. */
export function coachingStory(state: FranchiseState, id: PlayerId): string[] {
  const m = lifeOf(state)?.men[id];
  return m ? [...m.jobs].reverse().map((s) => stintWords(s, m.pos, cityOf(state, s.team))) : [];
}

export interface StaffPerson { id: PlayerId; name: string; job: CoachJob; /** "Head coach", "Offense", "Receivers" (their coach). */ title: string; /** What he was: "QB for Boston and Dayton, 2022–2033". */ was: string }

const TITLES: Readonly<Record<Exclude<CoachJob, 'position'>, string>> = { head: 'Head coach', offense: 'Runs the offense', defense: 'Runs the defense' };
const cap = (s: string): string => `${s.charAt(0).toUpperCase()}${s.slice(1)}`;
const list = (xs: readonly string[]): string => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

/** Who he was as a player, in a line. */
export function wasWords(state: FranchiseState, m: Pick<CoachMan, 'pos' | 'entry'>): string {
  const e = m.entry, label = POSITION_SPECS[m.pos].label.toLowerCase();
  if (!e?.teams.length) return `Once a ${label} in this league`;
  return `Once a ${label} for ${list([...new Set(e.teams)].map((t) => cityOf(state, t)))}${e.gp ? `, ${e.first === e.last ? e.first : `${e.first}–${e.last}`}` : ''}`;
}

const ORDER: readonly CoachJob[] = ['head', 'offense', 'defense', 'position'];
/** The former players on a team's staff now, the biggest job first. The rest of a staff never played in this league, and nothing is said of them. */
export function staffPeople(state: FranchiseState, team: TeamId): StaffPerson[] {
  return Object.values(lifeOf(state)?.men ?? {}).flatMap((m) => {
    const j = jobNow(m);
    return j?.team === team ? [{ id: m.id, name: m.name, job: j.job, title: j.job === 'position' ? cap(MEN[m.pos]) : TITLES[j.job], was: wasWords(state, m) }] : [];
  }).sort((a, b) => ORDER.indexOf(a.job) - ORDER.indexOf(b.job) || (a.title < b.title ? -1 : a.title > b.title ? 1 : a.id < b.id ? -1 : 1));
}

/** Who a coach was as a player, for his page; null when the league didn't keep it. */
export const coachEntry = (state: FranchiseState, id: PlayerId): HallEntry | null => lifeOf(state)?.men[id]?.entry ?? null;

/** Something that happened to a former player's coaching life going into season `year`. */
export interface CoachingNews { kind: 'hired' | 'let go' | 'stopped'; id: PlayerId; name: string; pos: Position; team: TeamId; job: CoachJob; /** Where he came from, for a man hired. */ from?: { team: TeamId; job: CoachJob } }

/** What happened in the summer before season `year` (a hook for whoever writes about the league): bigger jobs taken, and men who lost or left one. */
export function coachingNews(life: CoachingLife, year: number): CoachingNews[] {
  return Object.values(life.men).sort((a, b) => (a.id < b.id ? -1 : 1)).flatMap((m) => m.jobs.flatMap((s, i): CoachingNews[] => {
    const who = { id: m.id, name: m.name, pos: m.pos, team: s.team, job: s.job }, was = m.jobs[i - 1];
    return [
      ...(s.from === year && s.job !== 'position' ? [{ kind: 'hired' as const, ...who, ...(was ? { from: { team: was.team, job: was.job } } : {}) }] : []),
      ...(s.to === year - 1 && s.job !== 'position' && (s.end === 'let go' || s.end === 'age') ? [{ kind: s.end === 'age' ? 'stopped' as const : 'let go' as const, ...who }] : []),
    ];
  }));
}
