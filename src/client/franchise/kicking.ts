/** Kicking on the player card, for anyone who has kicked, whatever his position; and what to say where a league's older seasons have no kicks on record. */
import { FG_BANDS, KICK_KEYS, type FranchiseState, type PlayerId, type Position, type StatLine } from '../../franchise';
import { DEFAULT_KICK_STATS } from '../../league/config';
import { kicksSince } from '../../league/history';
import { leagueOf } from '../../league/saved';
import { checkpointIn } from '../../league/store/rewind';
import { countsOf } from '../tips/followed';
import { el } from '../ui';

const n = (l: StatLine, k: keyof StatLine): number => l[k] ?? 0;
const kicked = (l: StatLine): boolean => KICK_KEYS.some((k) => n(l, k) > 0);

/** His kicking in words, only what he did: "23/27 field goals, long 54", "41/43 extra points", "62 punts, 2790 yds (45.0 avg), long 61". */
export function kickWords(l: StatLine): string[] {
  const out: string[] = [];
  if (n(l, 'fga')) out.push(`${n(l, 'fgm')}/${n(l, 'fga')} field goals${n(l, 'fgl') ? `, long ${n(l, 'fgl')}` : ''}`);
  if (n(l, 'xpa')) out.push(`${n(l, 'xpm')}/${n(l, 'xpa')} extra points`);
  if (n(l, 'pn')) out.push(`${n(l, 'pn')} punt${n(l, 'pn') === 1 ? '' : 's'}, ${n(l, 'pny')} yds (${(n(l, 'pny') / n(l, 'pn')).toFixed(1)} avg)${n(l, 'pnl') ? `, long ${n(l, 'pnl')}` : ''}`);
  return out;
}

/** His field goals by distance, the distances he tried: "By yards: under 30 8/8 · 30–39 7/8"; none tried: none. */
export function bandWords(l: StatLine): string[] {
  const by = FG_BANDS.filter((b) => n(l, b.tried)).map((b) => `${b.label} ${n(l, b.made)}/${n(l, b.tried)}`);
  return by.length ? [`By yards: ${by.join(' · ')}`] : [];
}

/**
 * For a man who kicks (listed at kicker or punter, or `line` has a kick of his) in a league with games from before kicks
 * were counted: when counting began, so nothing on his page reads as if he never kicked. Null: every kick of his is on
 * record. `from`: the first season he can have kicked in.
 */
export function kicksNote(state: FranchiseState, pos: Position, from: number, line: StatLine = {}): string | null {
  const league = leagueOf(state), year = state.clock.year;
  if (!league || !DEFAULT_KICK_STATS.enabled || !(pos === 'K' || pos === 'P' || kicked(line))) return null;
  const cp = checkpointIn(state), season = cp && cp.year === year && cp.season.week > 0 ? cp.season : null;
  // The season on now began before kicks were counted.
  if (season && !season.kicks) return `This league began counting kicks partway through ${year}. Earlier ones aren’t on record.`;
  const since = kicksSince(league.history, year);
  return since !== null && from <= since ? `This league has counted every kick since ${since}. Earlier ones aren’t all on record.` : null;
}

/** The card's Kicking section: this season and his career, each game once. Null for a man with no kicks and nothing to say about it. */
export function kickingSection(state: FranchiseState, id: PlayerId, className: string): HTMLElement | null {
  const p = state.players[id];
  if (!p) return null;
  const { season, career } = countsOf(state, id);
  const note = kicksNote(state, p.position, state.clock.year - p.experience, career.line);
  if (!kicked(career.line) && !note) return null;
  const muted = (text: string): HTMLElement => el('p', { className: 'muted', text });
  const part = (head: string, l: StatLine): HTMLElement[] => [el('p', { text: `${head}: ${kickWords(l).join(' · ')}` }), ...bandWords(l).map(muted)];
  return el('section', { className }, [
    el('h3', { text: 'Kicking' }),
    ...(season && kicked(season.line) ? part('This season', season.line) : []),
    // His first season: his career is the line above.
    ...(kicked(career.line) && !(season && KICK_KEYS.every((k) => n(season.line, k) === n(career.line, k))) ? part('Career', career.line) : []),
    ...(note ? [muted(note)] : []),
  ]);
}
