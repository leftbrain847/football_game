/**
 * What a man has learned to lean on: the choice he makes clearly more often than other men at his position, counted from
 * the record the league keeps of his own decisions (`LeagueWorld.tendencies`, engine `DECISIONS`), and how it has gone for
 * him. A choice earns more or less by when it is made (a big hit is for the easy chance), so what it earned him is set
 * beside what the same choice earned the others. It says what he does and what came of it, never why: size and ratings lean him too. Pure.
 */
import { DECISIONS, type DecisionId, type Tendencies } from '../../../engine/src';
import type { Position } from '../../franchise/positions';
import type { FranchiseState, PlayerId } from '../../franchise/types';
import { leagueOf } from '../saved';

export interface HabitConfig {
  /** Fewest of his own choices, and of the other men's together, before anything is said. */
  minTries: number;
  peerTries: number;
  /** Fewest times he made this very choice. */
  minChosen: number;
  /** His share must be this many times the others' share… */
  times: number;
  /** …this much more of all his choices… */
  over: number;
  /** …and this many standard errors above it (each man is looked at a few dozen ways, so well past two). */
  sure: number;
  /**
   * How widely one try's result spreads, at the least: expected points a play, and a win or a loss. Where the men at his
   * position differ by more than that (each man's average against theirs, by his tries), their own spread is used.
   */
  spread: { points: number; wins: number };
  /** What it earned is told as better or worse only this many standard errors from the others'; nearer, it could be luck. */
  told: number;
}
export const DEFAULT_HABIT_CONFIG: HabitConfig = { minTries: 60, peerTries: 200, minChosen: 20, times: 1.25, over: 0.05, sure: 4, spread: { points: 1.5, wins: 0.48 }, told: 2 };

/** Each choice worth telling, and what it is out of. A choice nearly everyone makes nearly always is left out. */
const WORDS: Partial<Record<DecisionId, { of: string; does: Readonly<Record<string, string>> }>> = {
  moveWon: { of: 'moves', does: { juke: 'Jukes', spin: 'Spins', stiffArm: 'Stiff-arms', truck: 'Trucks men', hurdle: 'Hurdles' } },
  runLane: { of: 'runs', does: { straight: 'Takes the hole as drawn', cutback: 'Cuts back', bounce: 'Bounces runs outside' } },
  scramble: { of: 'chances to run', does: { scramble: 'Tucks it and runs' } },
  throwaway: { of: 'pressured plays with nobody open', does: { throwaway: 'Throws it away', hold: 'Holds the ball', force: 'Forces a throw' } },
  styleShort: { of: 'short throws', does: { bullet: 'Throws short balls hard' } },
  styleDeep: { of: 'deep throws', does: { bullet: 'Throws deep balls hard' } },
  release: { of: 'routes', does: { stutter: 'Stutters off the line' } },
  rush: { of: 'pass rushes', does: { power: 'Rushes with power', speed: 'Rushes with speed', bull: 'Bull rushes' } },
  tackle: { of: 'tackles tried', does: { wrap: 'Wraps up', hit: 'Goes for the big hit', dive: 'Dives at the runner' } },
  catchPoint: { of: 'throws near him', does: { man: 'Plays the man, not the ball' } },
};

/** The men at a position, as a sentence names them. */
export const MEN: Readonly<Record<Position, string>> = {
  QB: 'quarterbacks', RB: 'backs', WR: 'receivers', TE: 'tight ends', OT: 'tackles', OG: 'guards', C: 'centers', DE: 'ends', DT: 'defensive tackles', LB: 'linebackers', CB: 'corners', S: 'safeties', K: 'kickers', P: 'punters',
};

export interface Habit {
  decision: DecisionId;
  option: string;
  /** How often he chose it, out of how many. */
  chosen: number;
  tries: number;
  /** The other men's share. */
  peers: number;
  /** What it earned him a try beyond what it earned the others: expected points, or for a carrier's moves wins beyond the odds he was given. NaN: too few of them made it. */
  edge: number;
  /** One standard error of `edge`, his tries and the others' both counted. */
  error: number;
  /** Standard errors his share is above theirs. */
  sure: number;
}

const triesOf = (r: readonly number[]): number => { let n = 0; for (let i = 0; i < r.length; i += 2) n += r[i]!; return n; };

/** His clearest habit against the other rostered men at his position, or null. */
export function habitIn(records: Readonly<Record<PlayerId, Tendencies>>, id: PlayerId, peers: readonly PlayerId[], cfg: HabitConfig = DEFAULT_HABIT_CONFIG): Habit | null {
  const mine = records[id];
  if (!mine) return null;
  let best: Habit | null = null;
  for (const d of Object.keys(WORDS) as DecisionId[]) {
    const r = mine[d], tries = r ? triesOf(r) : 0;
    if (!r || tries < cfg.minTries) continue;
    let all = 0;
    const theirs = new Array<number>(DECISIONS[d].length).fill(0), paid = [...theirs];
    for (const x of peers) { const o = x === id ? undefined : records[x]?.[d]; if (o) for (let i = 0; 2 * i < o.length; i++) { theirs[i]! += o[2 * i]!; paid[i]! += (o[2 * i + 1] ?? 0) / 100; all += o[2 * i]!; } }
    if (all < cfg.peerTries) continue;
    DECISIONS[d].forEach((option, i) => {
      const chosen = r[2 * i] ?? 0, share = chosen / tries, usual = theirs[i]! / all;
      if (!WORDS[d]!.does[option] || chosen < cfg.minChosen || share < cfg.times * usual || share < usual + cfg.over) return;
      // The spread of a share like theirs over his tries and theirs, never below one choice's worth.
      const p = (chosen + theirs[i]!) / (tries + all), sure = (share - usual) / Math.sqrt(p * (1 - p) * (1 / tries + 1 / all));
      if (!(sure >= cfg.sure) || (best && sure <= best.sure)) return;
      const got = (r[2 * i + 1] ?? 0) / 100 / chosen;
      const n = theirs[i]!, own = d === 'moveWon', each = peers.flatMap((x) => { const o = x === id ? undefined : records[x]?.[d], k = o?.[2 * i] ?? 0; return k > 0 ? [[k, (o![2 * i + 1] ?? 0) / 100] as const] : []; });
      const between = each.length > 1 && n ? Math.sqrt(each.reduce((a, [k, e]) => a + k * (e / k - paid[i]! / n) ** 2, 0) / (each.length - 1)) : 0;
      const spread = own ? cfg.spread.wins : Math.max(cfg.spread.points, between);
      best = { error: spread * Math.sqrt(1 / chosen + (own || !n ? 0 : 1 / n)), decision: d, option, chosen, tries, peers: usual, sure, edge: own ? got : n >= cfg.minChosen ? got - paid[i]! / n : NaN };
    });
  }
  return best;
}

export interface HabitWords { head: string; count: string; came: string }

/** In words: what he does, how often against the others, and how it has gone. */
export function habitWords(h: Habit, pos: Position, cfg: HabitConfig = DEFAULT_HABIT_CONFIG): HabitWords {
  const w = WORDS[h.decision]!, of100 = (x: number): string => (x > 0 && x < 0.01 ? 'under 1' : String(Math.round(100 * x)));
  const head = `${w.does[h.option]} more than most ${MEN[pos]}.`, count = `${of100(h.chosen / h.tries)} of every 100 ${w.of}, against their ${of100(h.peers)}.`;
  if (!Number.isFinite(h.edge)) return { head, count, came: '' };
  const moves = h.decision === 'moveWon', noise = cfg.told * h.error, better = h.edge > 0;
  if (Math.abs(h.edge) < noise) return { head, count, came: moves ? 'It beats his man about as often as his odds say.' : 'It has gone about as well for him as it does for them.' };
  return { head, count, came: moves
    ? `It beats his man ${Math.round(100 * Math.abs(h.edge))} times in 100 ${better ? 'more' : 'less'} than his odds say.`
    : `His side does ${Math.abs(h.edge).toFixed(2)} expected points a play ${better ? 'better' : 'worse'} on those than when they do it.` };
}

/** The habit of a man in this franchise, against everyone on a roster at his position; null: none to tell. */
export function habitOf(state: FranchiseState, id: PlayerId): Habit | null {
  const p = state.players[id], records = leagueOf(state)?.tendencies;
  if (!p || !records) return null;
  const peers: PlayerId[] = [];
  for (const r of Object.values(state.rosters)) for (const x of [...r.active, ...r.practice, ...r.reserve]) if (state.players[x]?.position === p.position) peers.push(x);
  return habitIn(records, id, peers);
}
