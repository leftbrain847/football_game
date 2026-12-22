/** Career leaders (pure): the league's running career totals, ranked per stat. */
import type { FranchiseState } from '../../franchise';
import { DEFAULT_ALMANAC_CONFIG, leagueOf } from '../../league';
import { ROSTER_UI } from './config';

export interface Leader { id: string; name: string; pos: string; value: number; active: boolean }
export interface Board { key: string; label: string; unit: string; leaders: Leader[] }

export function careerBoards(state: FranchiseState): Board[] {
  const l = leagueOf(state);
  if (!l) return [];
  const hall = new Map(l.hall.map((h) => [h.id, h] as const)), careers = Object.entries(l.careers);
  return DEFAULT_ALMANAC_CONFIG.leaders.slice(0, ROSTER_UI.leaderStats).map(({ key, label, unit }) => ({
    key, label, unit,
    leaders: careers.map(([id, c]) => [id, c.line[key] ?? 0] as const).filter(([, v]) => v > 0)
      .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, ROSTER_UI.leadersShown)
      .map(([id, value]) => {
        const p = state.players[id], h = hall.get(id);
        // A retiree the league no longer remembers by name keeps his place, so the ranks stay true.
        return { id, value, active: !!p, name: p ? `${p.firstName} ${p.lastName}` : h?.name ?? 'A retired player', pos: p?.position ?? h?.pos ?? '' };
      }),
  })).filter((b) => b.leaders.length > 0);
}
