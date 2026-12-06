/** Shared by the AI moves acceptance test: N full league games on fixed seeds, with the chooser on or off. */
import { generateFranchise, type FranchiseState } from '../../src/franchise';
import type { AiMovesConfig, DeepPartial, Tendencies } from '../../engine/src';
import { weekGames } from '../../src/franchise/season';
import { DEFAULT_LEAGUE_SIM_CONFIG, gameSeed, moveKeyOf, newSeason, playGame, type MoveLine } from '../../src/league';

export interface MoveReport {
  games: number;
  ppg: number;
  ypc: number;
  carries: number;
  /** Passing: completion share, yards an attempt, interceptions an attempt (the box's `pa`/`pc`/`py`/`pi`). */
  cmp: number;
  ypa: number;
  intRate: number;
  /** Sacks a dropback (sacks over attempts plus sacks; the box's `sk`). */
  sackRate: number;
  /** Move attempts a game, per team. */
  movesPerTeamGame: number;
  /** By move kind: [attempts, wins]. */
  byKind: Record<string, MoveLine>;
  /** RB carriers by weight class: kind → [attempts, wins]. */
  byBody: Record<'big' | 'mid' | 'small', Record<string, MoveLine>>;
  /** Contact moves (truck + stiff-arm) by RB weight class (else the carrier's position) and tackler position. */
  contact: Record<string, MoveLine>;
}

const add = (into: Record<string, MoveLine>, k: string, v: MoveLine): void => {
  const o = into[k] ?? [0, 0];
  into[k] = [o[0] + v[0], o[1] + v[1]];
};
/** A back's weight class (by the tape's 5 lb bin). */
export const bodyClass = (lb: number): 'big' | 'mid' | 'small' => (lb >= 225 ? 'big' : lb < 205 ? 'small' : 'mid');

/** The first `games` games of a 32-team league's first season, standard play (no staffs). */
export function measureMoves(games: number, ai: boolean | DeepPartial<AiMovesConfig>, seed = 2027, from?: { franchise: FranchiseState; tendencies?: Record<string, Tendencies>; learn: boolean }, engine: object = {}): MoveReport {
  const f = from?.franchise ?? generateFranchise(seed);
  const s = newSeason(f, DEFAULT_LEAGUE_SIM_CONFIG);
  const list = [];
  for (let w = 1; w <= s.schedule.weeks && list.length < games; w++) list.push(...weekGames(s.schedule, w));
  list.length = Math.min(list.length, games);
  let pts = 0, ry = 0, ra = 0, attempts = 0, pa = 0, pc = 0, py = 0, pi = 0, sk = 0;
  const byKind: Record<string, MoveLine> = {}, contact: Record<string, MoveLine> = {};
  const byBody: MoveReport['byBody'] = { big: {}, mid: {}, small: {} };
  for (const g of list) {
    const r = playGame(f, g.home, g.away, gameSeed(f, s.year, g.id), { config: DEFAULT_LEAGUE_SIM_CONFIG.game, engine: { ...engine, moves: { ai: { ...(typeof ai === 'boolean' ? { enabled: ai } : ai), ...(from ? { learn: { enabled: from.learn } } : {}) } } }, ...(from?.tendencies ? { tendencies: from.tendencies } : {}) });
    pts += r.score[0] + r.score[1];
    for (const l of Object.values(r.box.lines)) {
      ry += l.ry ?? 0;
      ra += l.ra ?? 0;
      pa += l.pa ?? 0;
      pc += l.pc ?? 0;
      py += l.py ?? 0;
      pi += l.pi ?? 0;
      sk += l.sk ?? 0;
    }
    for (const [k, v] of Object.entries(r.tape.moves ?? {})) {
      const m = moveKeyOf(k);
      attempts += v[0];
      add(byKind, m.move, v);
      if (m.carrier === 'RB') add(byBody[bodyClass(m.weightBin)], m.move, v);
      if (m.move === 'truck' || m.move === 'stiffArm') add(contact, `${m.carrier === 'RB' ? bodyClass(m.weightBin) : m.carrier}>${m.tackler}`, v);
    }
  }
  return { games: list.length, ppg: pts / (2 * list.length), ypc: ra ? ry / ra : 0, carries: ra, cmp: pa ? pc / pa : 0, ypa: pa ? py / pa : 0, intRate: pa ? pi / pa : 0, sackRate: pa + sk ? sk / (pa + sk) : 0, movesPerTeamGame: attempts / (2 * list.length), byKind, byBody, contact };
}
