/**
 * What the depth chart screen says about itself (pure): when each group is on the field, which spots no game reads
 * yet, and what your coach changed this season. The numbers come from the settings the games use.
 */
import { DEFAULT_CHART_CONFIG, type ChartConfig, type ChartSlot, type FranchiseState, type PackageId, type TeamId } from '../../franchise';
import { CHART_SLOTS } from '../../franchise/chart/config';
import { DEFAULT_USAGE_CONFIG, type UsageConfig } from '../../league/usage/config';
import { checkpointIn } from '../../league/store/rewind';
import { decidesOf } from '../../league/decide';
import { leagueOf } from '../../league/saved';

/** Spots a game never looks at: kicks are held, snapped and returned without them (src/franchise/bridge.ts). */
export const UNUSED_SLOTS: readonly ChartSlot[] = ['HLD', 'LS', 'KR2'];

/** When a group plays, in one line. */
export function packageWords(pkg: PackageId, cfg: ChartConfig = DEFAULT_CHART_CONFIG): string {
  const s = cfg.situations, goal = `with ${s.goalLineYds} yards or less to the goal line`;
  const downs = s.shortYardageDowns.map((d) => ({ 1: '1st', 2: '2nd', 3: '3rd', 4: '4th' })[d] ?? String(d)).join(' or ');
  switch (pkg) {
    case 'off_base': return 'Plays every down the short yardage and goal line groups don’t.';
    case 'off_short': return `Plays on ${downs} down with ${s.shortYardageDistance} yards or less to go.`;
    case 'off_goal': return `Plays ${goal}.`;
    case 'off_2min': return 'Not used in games yet: Base plays in the last two minutes.';
    case 'def_base': return 'Plays when the base defense is called.';
    case 'def_nickel': return 'Plays when a nickel defense is called: five defensive backs.';
    case 'def_dime': return 'Plays when a dime defense is called: six defensive backs.';
    case 'def_goal': return `Plays in place of Base ${goal}.`;
    case 'st_fg': return 'Your kicker for field goals, extra points and kickoffs.';
    case 'st_punt': return 'Your punter.';
    case 'st_kr': return 'Your man back on kickoffs.';
    case 'st_pr': return 'Your man back on punts.';
  }
}

/** Every group's line, and that a change here stays here. */
export const groupLine = (pkg: PackageId): string => `${packageWords(pkg)}${pkg === 'off_2min' ? '' : ' Changes here stay in this group.'}`;

/**
 * What your coach may do to this chart, and what he did this season (newest first, `most` of them); null when he can't change it (a
 * league whose staffs don't learn, or the changes turned off).
 */
export function coachLines(state: FranchiseState, team: TeamId, most = 3, cfg: UsageConfig = DEFAULT_USAGE_CONFIG): string[] | null {
  const I = cfg.inSeason, l = leagueOf(state);
  if (!cfg.enabled || !I.enabled || (l && !l.adapt)) return null;
  const cp = checkpointIn(state), name = (id: string | null): string => { const p = id ? state.players[id] : undefined; return p ? `${p.firstName.slice(0, 1)}. ${p.lastName}` : ''; };
  const made = cp && cp.year === state.clock.year ? (cp.season.depth ?? []).filter((c) => c.team === team) : [];
  const whose = team === state.userTeamId ? 'your' : 'their';
  const his = team === state.userTeamId ? decidesOf(state).who.depth : 'staff';
  return [
    ...[...made].reverse().slice(0, most).map((c) => `Week ${c.week}: ${whose} coach started ${name(c.id)} at ${CHART_SLOTS[c.slot].label}${c.benched ? ` over ${name(c.benched)}` : ''}${c.trial ? ' to try him out' : ''}.`),
    his !== 'staff' ? `This chart is yours to set. ${his === 'ask' ? `From week ${I.fromWeek + 1}, what your staff would change waits on the Team page.` : 'Your staff leaves it alone.'} To let your staff run it, see Who decides on the Team page.`
      : `From week ${I.fromWeek + 1}, ${whose} coach may change ${I.maxPerWeek === 1 ? 'one starter' : `${I.maxPerWeek} starters`} a week if the film says another man would do better. After the season he sets the whole chart again. A pinned player keeps his spot.`,
  ];
}
