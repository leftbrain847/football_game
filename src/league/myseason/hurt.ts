/**
 * Who is hurt right now, for the screens (pure). In season the injuries live with the season (its ledger, in the file's
 * checkpoint), not on the players, so a screen that read `Player.injury` showed only what was left over from last year
 * while the games sat this week's hurt. Nothing here changes the franchise: a chart edit must not store them.
 */
import { teamChart } from '../../franchise/chart/chart';
import { CHART_SLOTS, PACKAGE_IDS, PACKAGES, type ChartSlot } from '../../franchise/chart/config';
import { injuryWords } from '../../franchise/career/memory';
import { overall } from '../../franchise/player';
import type { FranchiseState, PlayerId, TeamId } from '../../franchise/types';
import { isOut, type SeasonInjury } from '../injury';
import { PLAYOFF_WEEK } from '../season';
import { checkpointIn } from '../store/rewind';
import { withCharts } from '../usage/inseason';

export interface HurtNow {
  id: PlayerId;
  /** What it is, in words. */
  what: string;
  /** Weeks he still misses. */
  weeks: number;
  /** He misses everything left of the season, a playoff run included. */
  season: boolean;
}

/** Everyone out of the next game, by player. Between seasons: what the players carry into the next one. */
export function hurtNow(state: FranchiseState): ReadonlyMap<PlayerId, HurtNow> {
  const out = new Map<PlayerId, HurtNow>(), cp = checkpointIn(state);
  if (cp && cp.year === state.clock.year) {
    const s = cp.season, next = cp.bracket?.next;
    if (s.champion !== null) return out;
    // Weeks of football left, the next one included.
    const left = next ? s.rounds - ((next.week ?? PLAYOFF_WEEK + 1) - PLAYOFF_WEEK) + 1 : s.schedule.weeks - s.week + s.rounds;
    const latest = new Map<PlayerId, SeasonInjury>();
    for (const i of next?.injuries ?? s.injuries) latest.set(i.id, i);
    for (const [id, i] of latest) if (isOut(i) && state.players[id]) out.set(id, { id, what: injuryWords(i.kind), weeks: i.left, season: i.left >= left });
    return out;
  }
  for (const [id, p] of Object.entries(state.players)) if (p.injury && p.injury.weeksOut > 0) out.set(id, { id, what: injuryWords(p.injury.kind), weeks: p.injury.weeksOut, season: false });
  return out;
}

/** "out 3 weeks", "out for the season". */
export const outWords = (h: Pick<HurtNow, 'weeks' | 'season'>): string => (h.season ? 'out for the season' : `out ${h.weeks} week${h.weeks === 1 ? '' : 's'}`);
/** The same for a chart row: "out 3w", "out: season". */
export const outShort = (h: Pick<HurtNow, 'weeks' | 'season'>): string => (h.season ? 'out: season' : `out ${h.weeks}w`);

/** One man's, for his card and his page: "Out 3 weeks: hamstring strain". Null: he isn't hurt. */
export function hurtLine(state: FranchiseState, id: PlayerId): string | null {
  const h = hurtNow(state).get(id), w = h ? outWords(h) : '';
  return h ? `${w.charAt(0).toUpperCase()}${w.slice(1)}: ${h.what}` : null;
}

export interface TeamHurt extends HurtNow {
  /**
   * The spot he starts at (his first group's), and who has it while he is out: null when nobody listed there is
   * healthy, absent when the next man already starts somewhere else (who moves over is the game's to settle).
   * No spot: he starts nowhere.
   */
  spot?: { slot: ChartSlot; label: string; by?: PlayerId | null };
}

/** A team's hurt men, starters first, then the better man. The chart is the one the team plays now. */
export function teamHurt(state: FranchiseState, team: TeamId): TeamHurt[] {
  const hurt = hurtNow(state), roster = state.rosters[team];
  if (!roster || !hurt.size) return [];
  const mine = roster.active.filter((id) => hurt.has(id));
  if (!mine.length) return [];
  const cp = checkpointIn(state), season = cp && cp.year === state.clock.year ? cp.season.charts?.[team] : undefined;
  const chart = teamChart(season ? withCharts(state, { [team]: season }) : state, team);
  const spots = new Map<PlayerId, NonNullable<TeamHurt['spot']>>();
  for (const pkg of PACKAGE_IDS) {
    const slots = PACKAGES[pkg].slots, starts = new Set(slots.flatMap((s) => (chart.packages[pkg][s] ?? []).slice(0, 1)));
    for (const slot of slots) {
      const [first, ...rest] = chart.packages[pkg][slot] ?? [];
      if (!first || !hurt.has(first) || spots.has(first)) continue;
      const up = rest.find((id) => !hurt.has(id)) ?? null, by = up && starts.has(up) ? undefined : up;
      if (by) starts.add(by);
      spots.set(first, { slot, label: PACKAGES[pkg].side === 'special' ? CHART_SLOTS[slot].label.toLowerCase() : CHART_SLOTS[slot].short, ...(by === undefined ? {} : { by }) });
    }
  }
  const worth = (id: PlayerId): number => overall(state.players[id]!);
  return mine.map((id): TeamHurt => ({ ...hurt.get(id)!, ...(spots.has(id) ? { spot: spots.get(id)! } : {}) }))
    .sort((a, b) => Number(!!b.spot) - Number(!!a.spot) || worth(b.id) - worth(a.id) || (a.id < b.id ? -1 : 1));
}
