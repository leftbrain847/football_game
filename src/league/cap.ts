/**
 * The cap in the league's offseason (pure). Every roster move a step makes is read off the rosters before and after it
 * (`settle`): a player who left a roster for no other is released (what's owed of his guarantee and his unpaid bonus
 * goes into his old team's dead money and his deal ends), one who moved to another team was traded (his deal goes
 * with him), one who joined from nowhere was signed or drafted. Each move is a transaction (transactions.ts).
 *
 * The steps: expiring deals are re-signed (valued, young enough, and he fits) or he walks (`expireContracts`); the
 * draft class signs the rookie scale; free agency signs within the cap (offseason.ts); AI trades must leave both
 * teams under it; a team still over cuts until it isn't (`capCuts`).
 */
import { DEFAULT_ROSTER_CONFIG, type RosterConfig } from '../franchise/config';
import {
  DEFAULT_CONTRACT_CONFIG, addDead, apyOf, capBookOf, capHit, capSpace, contractYears, cutSavings, deadIfCut, fillContracts, lastYearOf, marketOf, marketValue,
  minSalary, payroll, percentileOf, teamOfAll, veteranContract, withCapBook, type ContractConfig, type Market, type WorthFn,
} from '../franchise/contracts';
import { pinTable } from '../franchise/pins';
import { ageOf, overall } from '../franchise/player';
import type { FranchiseState, Player, PlayerId, TeamId } from '../franchise/types';
import type { TradeSides } from '../franchise/trade';
import { answerFor, type StayAnswer, type StayRules } from './mind/stay';
import type { TxKind, Transaction } from './transactions';
import { mayStaff, type Hand } from './decide/hand';
import type { SummerHand } from './decide/types';

/** The person's word on a man whose deal ends: bring him back at his price, or let him go. */
export type DealCall = 'keep' | 'go';

/** What the person said about a summer (kept and carried by src/league/myseason/summer.ts). */
export interface SummerCalls extends SummerHand {
  /** The season just ending (his team, and what he said about the rest of the summer: `SummerHand`, ./decide). */
  year: number;
  /** What he said about each man whose deal ends. */
  deals: Record<PlayerId, DealCall>;
  /** The men he said nothing about: his staff decides (absent), or they go. */
  rest?: 'go';
}

/** What a step is, to name the moves it makes. */
export type Step = 'draft' | 'freeAgency' | 'trade' | 'cuts' | 'expire' | 'other';

const joined: Record<Step, TxKind> = { draft: 'draft', freeAgency: 'sign', trade: 'trade', cuts: 'sign', expire: 'sign', other: 'sign' };
const left: Record<Step, TxKind> = { draft: 'release', freeAgency: 'release', trade: 'release', cuts: 'release', expire: 'expire', other: 'release' };

/**
 * Settle the moves between `before` and `after` in `year`: releases end the deal and charge dead money; trades keep
 * it; new players get a deal (`fillContracts`). Returns the settled state and its transactions, in a stable order.
 */
export function settle(before: FranchiseState, after: FranchiseState, year: number, step: Step, cfg: ContractConfig = DEFAULT_CONTRACT_CONFIG, week = 0): { state: FranchiseState; moves: Transaction[] } {
  const was = teamOfAll(before), now = teamOfAll(after);
  let book = capBookOf(after);
  const players = { ...after.players }, moves: Transaction[] = [];
  const ids = [...new Set([...was.keys(), ...now.keys()])].sort();
  for (const id of ids) {
    const from = was.get(id) ?? null, to = now.get(id) ?? null;
    if (from === to) continue;
    const p = players[id];
    if (!p) { moves.push({ year, week, kind: 'retire', player: id, team: null, from }); continue; }
    if (from && to && step === 'trade') { moves.push({ year, week, kind: 'trade', player: id, team: to, from }); continue; }
    // Leaving a team any other way is a release (a player cut and signed elsewhere in the same step is both):
    // the dead money comes from the deal he had before the step.
    if (from) {
      const had = before.players[id]?.contract ?? null;
      // An expired deal owes nothing; a live one charges what's left.
      const live = !!had && lastYearOf(had) >= year, dead = live ? deadIfCut(had, year) : 0;
      if (live) book = addDead(book, from, year, dead, cfg);
      moves.push({ year, week, kind: step === 'expire' || !live ? 'expire' : left[step], player: id, team: null, from, ...(dead ? { dead } : {}) });
      // His old deal ends (a new team's deal, if the step gave him one, stands).
      if (!to || p.contract === had) players[id] = { ...p, contract: null };
    }
    if (to) moves.push({ year, week, kind: joined[step], player: id, team: to, from: null });
  }
  let s = withCapBook({ ...after, players }, book);
  // Only the players who joined a team get a deal here (an expiring one is expireContracts' to settle).
  s = fillContracts(s, year, cfg, { only: new Set(moves.filter((m) => m.team && m.kind !== 'trade').map((m) => m.player)) });
  // The deal each signing got (a trade keeps his).
  for (const m of moves) if (m.team && m.kind !== 'trade') { const c = s.players[m.player]?.contract; if (c) { m.apy = apyOf(c); m.years = contractYears(c); } }
  return { state: s, moves };
}

/**
 * Deals that ended before `year`: each team, best first, keeps the players it values (percentile ≥ `resignPct`, age ≤
 * `resignMaxAge`) at their market value while it stays `resignRoom` under the cap; the rest walk into free agency.
 * `worth`: what the market prices a man by; `worthTo`: each team's own worth for its men (`UsageConfig.oneWorth`).
 * `stay` (`LeagueSimConfig.stay`, mind/stay.ts): the man has a say, so a team pays what he asks, or he leaves; `answers`
 * are what each wanted man said. Without it a man always takes his market value. `only`: one team's deals alone (a look ahead).
 * `calls`: the person's word on his own men. One he keeps skips the staff's own test (good enough, not too old), and he
 * is signed before the staff's; his say, his price and the room are every team's. A practice squad deal always ends.
 */
export function expireContracts(state: FranchiseState, year: number, cfg: ContractConfig = DEFAULT_CONTRACT_CONFIG, worth?: WorthFn, worthTo?: (t: TeamId, p: Player) => number, stay?: StayRules, only?: TeamId, calls?: Pick<SummerCalls, 'team' | 'deals' | 'rest'>): { state: FranchiseState; moves: Transaction[]; /** What it priced them by. */ market: Market; answers?: StayAnswer[] } {
  const answers: StayAnswer[] = [];
  const market = marketOf(state, worth), players = { ...state.players }, rosters: FranchiseState['rosters'] = {};
  const moves: Transaction[] = [];
  const s0: FranchiseState = { ...state, players };
  for (const [t, r] of Object.entries(state.rosters)) {
    if (only !== undefined && t !== only) { rosters[t] = r; continue; }
    const all = [...r.active, ...r.practice, ...r.reserve];
    const ending = all.filter((id) => { const c = players[id]!.contract; return !c || lastYearOf(c) < year; });
    const out = new Set<PlayerId>();
    // Room from the deals that carry on.
    let room = cfg.cap * (1 - cfg.resignRoom) - payroll({ ...s0, rosters: { ...state.rosters, [t]: { ...r, active: r.active.filter((id) => !ending.includes(id)), practice: r.practice.filter((id) => !ending.includes(id)), reserve: r.reserve.filter((id) => !ending.includes(id)) } } }, t, year);
    const practice = new Set(r.practice);
    // One worth (`worthTo`): the team's own worth for him orders its list and places him in the market; his price is the market's.
    const value = worthTo ? (p: Player): number => worthTo(t, p) : worth ?? overall;
    const mine: typeof market = worthTo ? Object.assign({ ...market }, { worth: (p: Parameters<WorthFn>[0]) => worthTo(t, p as Player) }) : market;
    const called = (id: PlayerId): DealCall | undefined => (calls && t === calls.team && !practice.has(id) ? calls.deals[id] ?? calls.rest : undefined);
    const order = [...ending].sort((a, b) => Number(called(b) === 'keep') - Number(called(a) === 'keep') || value(players[b]!) - value(players[a]!) || (a < b ? -1 : 1));
    for (const id of order) {
      const p = players[id]!, call = called(id), wants = !practice.has(id) && percentileOf(mine, p) >= cfg.resignPct && ageOf(p, year) <= cfg.resignMaxAge;
      // Let go though his staff wanted him: he had his say all the same, so nobody signs him back round it this summer.
      if (call === 'go' && wants && stay) { const say = answerFor(p, t, year, market, stay, cfg, minSalary(p, cfg)); answers.push({ player: id, team: t, outcome: say.ask.leaves ? 'left' : 'letGo', market: say.market, asked: say.asked, years: say.years, points: say.ask.points }); }
      if (call ? call === 'keep' : wants) {
        const say = stay && answerFor(p, t, year, market, stay, cfg, minSalary(p, cfg));
        const c = say ? veteranContract(p, year, market, state.seed, cfg, say.asked) : veteranContract(p, year, market, state.seed, cfg);
        const stays = !say?.ask.leaves && capHit(c, year) <= room;
        if (say) answers.push({ player: id, team: t, outcome: stays ? 'signed' : say.ask.leaves ? 'left' : 'noRoom', market: say.market, asked: say.asked, years: say.years, points: say.ask.points });
        if (stays) {
          room -= capHit(c, year);
          players[id] = { ...p, contract: c };
          moves.push({ year, week: 0, kind: 'resign', player: id, team: t, from: t, apy: apyOf(c), years: contractYears(c) });
          continue;
        }
      }
      out.add(id);
    }
    rosters[t] = { ...r, active: r.active.filter((id) => !out.has(id)), practice: r.practice.filter((id) => !out.has(id)), reserve: r.reserve.filter((id) => !out.has(id)) };
  }
  const settled = settle(s0, { ...s0, rosters }, year, 'expire', cfg);
  return { state: settled.state, moves: [...moves, ...settled.moves], market, ...(stay ? { answers } : {}) };
}

/** Would this trade leave both teams within the cap (or no further over than before)? */
export function tradeFits(state: FranchiseState, sides: TradeSides, year: number, cfg: ContractConfig = DEFAULT_CONTRACT_CONFIG): boolean {
  const hit = (ids: readonly { kind: string; playerId?: PlayerId }[]): number => ids.reduce((a, x) => a + (x.kind === 'player' && x.playerId ? capHit(state.players[x.playerId]?.contract ?? null, year) : 0), 0);
  const give = hit(sides.gives), get = hit(sides.gets);
  const ok = (t: TeamId, inn: number, out: number): boolean => inn <= out || payroll(state, t, year) + inn - out <= cfg.cap;
  return ok(sides.teamId, get, give) && ok(sides.otherTeamId, give, get);
}

/**
 * A team over the cap releases players until it isn't: never a pinned player or one its position can't spare
 * (roster minimums), backups before starters, the most room saved first. Returns the state with them off the
 * rosters (settle the move to charge dead money). `worthTo`: each team's own worth for its men (`UsageConfig.oneWorth`),
 * which then says who the starters are. `hand`: the person's word on his own team's cuts (./decide); if they leave it
 * over the cap, the rule cuts the rest of the way. `vowed`: men their team gave its word to (mind/word.ts), kept like the pinned.
 */
export function capCuts(state: FranchiseState, year: number, starters: Record<string, number>, cfg: ContractConfig = DEFAULT_CONTRACT_CONFIG, roster: RosterConfig = DEFAULT_ROSTER_CONFIG, worthTo?: (t: TeamId, p: Player) => number, hand?: Hand, vowed: ReadonlySet<PlayerId> = new Set()): FranchiseState {
  const pinned = new Set([...Object.values(pinTable(state)).flat().map((p) => p.id), ...vowed]);
  let s = state;
  for (const t of Object.keys(state.rosters).sort()) {
    // Removing him takes his hit off the payroll; his dead money is charged when the move is settled, so count it here.
    let dead = 0;
    const drop = (id: PlayerId): void => {
      const r = s.rosters[t]!, off = (x: PlayerId): boolean => x !== id;
      dead += deadIfCut(s.players[id]!.contract, year);
      s = { ...s, rosters: { ...s.rosters, [t]: { ...r, active: r.active.filter(off), practice: r.practice.filter(off), reserve: r.reserve.filter(off) } } };
    };
    if (t === hand?.team) for (const m of hand.said ?? []) { const r = s.rosters[t]!; if (m.kind === 'cut' && [...r.active, ...r.practice, ...r.reserve].includes(m.player)) drop(m.player); }
    for (let guard = 0; guard < 80 && payroll(s, t, year) + dead > cfg.cap; guard++) {
      const r = s.rosters[t]!, all = [...r.active, ...r.practice, ...r.reserve];
      const byPos = new Map<string, PlayerId[]>();
      for (const id of r.active) { const pos = s.players[id]!.position; byPos.set(pos, [...(byPos.get(pos) ?? []), id]); }
      // Who starts: by overall, or (one worth, `worthTo`) by the team's own worth, as its depth chart ranks them.
      const rank = (id: PlayerId): number => (worthTo ? worthTo(t, s.players[id]!) : overall(s.players[id]!));
      for (const ids of byPos.values()) ids.sort((a, b) => rank(b) - rank(a) || (a < b ? -1 : 1));
      const starter = (id: PlayerId): boolean => { const p = s.players[id]!, list = byPos.get(p.position) ?? []; return list.indexOf(id) >= 0 && list.indexOf(id) < (starters[p.position] ?? 1); };
      const spare = (id: PlayerId): boolean => { const p = s.players[id]!; return !r.active.includes(id) || (byPos.get(p.position)?.length ?? 0) > (roster.positionMins[p.position] ?? 0); };
      const cands = all.filter((id) => !pinned.has(id) && spare(id) && cutSavings(s.players[id]!.contract, year) > 0);
      if (!cands.length) break;
      cands.sort((a, b) => Number(starter(a)) - Number(starter(b)) || cutSavings(s.players[b]!.contract, year) - cutSavings(s.players[a]!.contract, year) || (a < b ? -1 : 1));
      const id = cands[0]!;
      if (t === hand?.team && !hand.said) mayStaff(hand, { kind: 'cut', player: id }, 'cut');
      drop(id);
    }
  }
  return s;
}

/** Cap space a team has in `year` (re-exported for screens). */
export { capSpace, marketValue, payroll };
