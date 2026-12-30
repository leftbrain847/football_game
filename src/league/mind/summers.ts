/**
 * What a summer might bring for the men whose deals are ending: the coming summer played out many times over, each with
 * its own luck, up to the re-signing (growth and decline, retirements, the market that follows, the staff's choices and
 * each man's answer, all by the summer's own code). A price quoted from today's ratings holds for hardly anybody by
 * then: the market is steep, and a year moves a man and everyone he is measured against.
 *
 * It gives nothing away. The luck is drawn from seeds of its own, never the league's; who a man is comes from what you
 * know of him (`KnownMind`), and everyone else grows as an average worker. Pure.
 */
import { DEFAULT_CHARACTER_CONFIG } from '../../franchise/mind/character';
import type { PersonalityKey } from '../../franchise/config';
import type { ContractConfig, WorthFn } from '../../franchise/contracts';
import { deriveSeed } from '../../franchise/seeds';
import { hashUnit } from '../../franchise/trade/noise';
import type { Position } from '../../franchise/positions';
import type { FranchiseState, Player, PlayerId, TeamId } from '../../franchise/types';
import { expireContracts } from '../cap';
import type { LeagueSimConfig } from '../config';
import { developAll, retirements } from '../offseason';
import type { KnownMind, Range, StayOutcome, StayRules } from './stay';

export interface SummersConfig {
  /** Summers played out. */
  draws: number;
  /** The share of them a price range covers (the rest fall half below, half above). */
  covers: number;
  /** Asked in fewer summers than this, his prices are too few to say a range from. */
  least: number;
}

export const DEFAULT_SUMMERS_CONFIG: SummersConfig = { draws: 25, covers: 0.8, least: 9 };

/** How it went for one man, in shares of the summers played out. */
export interface Summers {
  signed: number;
  left: number;
  noRoom: number;
  /** Not wanted back. */
  gone: number;
  retired: number;
  /**
   * What he asked, over the summers he was asked: the middle `covers` of them (thousands a season). Null: hardly ever
   * asked, or no game played yet (a season's film moves prices most, and there is none to go by).
   */
  asked: Range | null;
}

/** The rest of a season: his team's results so far with the games left, and what film has done to men's worth so far. */
export interface ToCome {
  won: number; lost: number; tied: number;
  games: number;
  /** By position: how far this season's film has moved each man who has played, in overall points. */
  moved: Readonly<Partial<Record<Position, readonly number[]>>>;
  /** Who has played this season; the rest have no film to come. */
  playing: ReadonlySet<PlayerId>;
}

export interface SummersInput {
  franchise: FranchiseState;
  team: TeamId;
  /** The season the new deals would start. */
  year: number;
  known: (id: PlayerId) => KnownMind;
  unsigned: Readonly<Record<PlayerId, number>>;
  worth?: WorthFn | undefined;
  worthTo?: ((t: TeamId, p: Player) => number) | undefined;
  rules: StayRules;
  /** What is still to be played, when the season isn't over. */
  toCome?: ToCome | undefined;
  /** Can prices be told yet? */
  priced: boolean;
  contracts: ContractConfig;
  cfg: LeagueSimConfig;
}

const PRIOR = DEFAULT_CHARACTER_CONFIG.prior;

/** A score he might have, by what you know of it. */
function maybeScore(known: Range | undefined, ...key: (string | number)[]): number {
  const mean = known ? (known.lo + known.hi) / 2 : PRIOR.mean, sd = known ? (known.hi - known.lo) / 2 : PRIOR.sd;
  const u = Math.max(1e-9, hashUnit(0, 'maybe-a', ...key)), v = hashUnit(0, 'maybe-b', ...key);
  return Math.min(100, Math.max(0, mean + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v)));
}

/** The middle `covers` of some numbers. */
export function middle(xs: readonly number[], covers: number): Range {
  // The next one falls below the kth of n with chance k / (n + 1), so that is where the cut goes.
  const s = [...xs].sort((a, b) => a - b), cut = (1 - covers) / 2;
  const at = (q: number): number => { const i = Math.min(s.length - 1, Math.max(0, q * (s.length + 1) - 1)), k = Math.floor(i); return s[k]! + (s[Math.min(k + 1, s.length - 1)]! - s[k]!) * (i - k); };
  return { lo: at(cut), hi: at(1 - cut) };
}

/**
 * One way the rest of the season might go: results at the pace so far, and film that moves men as it has moved men at
 * their position so far. Rough where few have played there; the playoffs' film is left out.
 */
function played(x: SummersInput, c: ToCome, i: number): { film: Map<PlayerId, number>; record: { won: number; lost: number } } {
  const done = c.won + c.lost + c.tied;
  // Each game played, made up ones too, says a little more about how good the team is.
  let won = c.won;
  for (let g = 0; g < c.games; g++) if (hashUnit(x.franchise.seed, 'maybe-game', x.year, i, g) < (won + c.tied / 2 + 1) / (done + g + 2)) won++;
  const film = new Map<PlayerId, number>(), scale = done ? Math.sqrt(c.games / done) : 0;
  if (scale) for (const id of c.playing) {
    const p = x.franchise.players[id], like = p && c.moved[p.position];
    if (!like?.length) continue;
    const mean = like.reduce((a, b) => a + b, 0) / like.length;
    film.set(id, (like[Math.floor(hashUnit(x.franchise.seed, 'maybe-film', x.year, i, id) * like.length)]! - mean) * scale);
  }
  return { film, record: { won, lost: c.lost + c.games - (won - c.won) } };
}

/** Plays the summers out one a step, yielding the share done: a phone takes seconds over them all. */
export function* playSummers(x: SummersInput, ids: readonly PlayerId[], S: SummersConfig = DEFAULT_SUMMERS_CONFIG): Generator<number, Map<PlayerId, Summers>, void> {
  const mine = new Set(ids), n = new Map(ids.map((id) => [id, { signed: 0, left: 0, noRoom: 0, retired: 0, asked: [] as number[] }]));
  for (let i = 0; i < S.draws; i++) {
    yield i / S.draws;
    const players: FranchiseState['players'] = {};
    for (const [id, p] of Object.entries(x.franchise.players)) {
      const k = mine.has(id) ? x.known(id) : null, score = (s: PersonalityKey): number => maybeScore(k?.[s], i, id, s);
      players[id] = { ...p, personality: k ? { ...p.personality, workEthic: score('workEthic'), loyalty: score('loyalty'), ambition: score('ambition') } : { ...p.personality, workEthic: PRIOR.mean } };
    }
    // Its own luck: the league's seed gives the summer that is really coming.
    const rest = x.toCome ? played(x, x.toCome, i) : null, moved = (p: { id?: string }): number => (rest && p.id ? rest.film.get(p.id) ?? 0 : 0);
    const worth: WorthFn | undefined = x.worth && ((p) => x.worth!(p) + moved(p)), worthTo = x.worthTo && ((t: TeamId, p: Player): number => x.worthTo!(t, p) + moved(p));
    const rules: StayRules = rest ? { ...x.rules, facts: (p, t, m) => ({ ...x.rules.facts(p, t, m), ...rest.record }) } : x.rules;
    const seed = deriveSeed(x.franchise.seed, 'maybe-summer', x.year, i);
    let f: FranchiseState = { ...x.franchise, players, seed, clock: { year: x.year, phase: 'offseason', week: 0 } };
    f = retirements(developAll(f, x.cfg), x.unsigned, x.cfg).state;
    for (const id of ids) if (!f.players[id]) n.get(id)!.retired++;
    yield (i + 0.5) / S.draws;
    for (const a of expireContracts(f, x.year, x.contracts, worth, worthTo, rules, x.team).answers ?? []) {
      const m = n.get(a.player);
      if (m) { m[a.outcome as StayOutcome]++; m.asked.push(a.asked); }
    }
  }
  return new Map(ids.map((id) => {
    const m = n.get(id)!, d = S.draws;
    return [id, { signed: m.signed / d, left: m.left / d, noRoom: m.noRoom / d, retired: m.retired / d, gone: (d - m.asked.length - m.retired) / d, asked: x.priced && m.asked.length >= S.least ? middle(m.asked, S.covers) : null }];
  }));
}
