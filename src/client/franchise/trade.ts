/**
 * "Trade for him": one sheet. Pick what you send (your picks and players), see the other team's verdict with its
 * reasons as you go and what it does to yours (who starts, unit ratings, the cap), and accept when they would. Valuation and the verdict come from src/franchise/trade (pure);
 * the AI never proposes trades itself.
 */
import {
  assetKey, CHART_SLOTS, cutsFor, DEFAULT_CHART_CONFIG, DEFAULT_ROSTER_CONFIG, DEFAULT_TRADE_CONFIG, evaluateTrade, executeTrade, fullName, gapsLine, moveOutlook, outlookLine, lineupAfter, overall, pickAsset,
  picksOwnedBy, playerAsset, playerValueTo, POSITIONS, repsOf, startsIn, teamImpact, tradeContext, UNIT_IDS, type MoveOutlook, type Asset, type FranchiseState, type PackageId, type SpotChange, type TradeImpact, type TradeSides,
} from '../../franchise';
import { lastYearOf } from '../../franchise/contracts';
import { teamName } from '../../teams';
import { hurtNow } from '../../league/myseason/hurt';
import { vowsOf, wordRules } from '../../league/mind/word';
import { breakWords } from '../../league/mind/word_words';
import { atSeasonClock, sheetTradeModels, tradeDeadline } from '../../league/trade_rules';
import { add, chip, openSheet } from '../explore/dom';
import { toast } from '../kit';
import { el } from '../ui';

export interface TradeSheetOptions {
  state: FranchiseState;
  playerId: string;
  host: HTMLElement;
  /** The franchise after an accepted trade. */
  /** The franchise after the trade, and the trade as agreed (for the players' memories). */
  onAccept: (next: FranchiseState, sides: TradeSides) => void;
}

/** Sheet settings: other positions shown under "If you move him" (2); how long the result stays up after a trade (ms). */
export const TRADE_SHEET = { moves: 2, toastMs: 5000 };

const ROLE: Record<string, string> = { starter: 'a starter', backup: 'a backup', depth: 'buried on the depth chart' };
const DECISION: Record<string, string> = { accept: 'They accept', counter: 'They want more', decline: 'They decline' };

/** "nickel", "nickel and dime", "short yardage, goal line and dime". */
const listed = (xs: string[]): string => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`);

/** The groups a backup can start in, in a sentence. The 2-minute group is left out: no game uses it. */
export const GROUP_WORDS: Partial<Record<PackageId, string>> = {
  off_base: 'the base offense', off_short: 'short yardage', off_goal: 'the goal line offense',
  def_base: 'the base defense', def_nickel: 'nickel', def_dime: 'dime', def_goal: 'the goal line defense',
};

/** The sheet's words for your own team. */
export const TRADE_WORDS = {
  yours: 'For your team',
  start: (spot: string) => `Start him at ${spot}`,
  /** `groups`: the groups the chart starts him in all the same (nickel, goal line). */
  bench: (groups: string[]) => (groups.length ? `He joins as a backup, but starts in ${listed(groups)}.` : 'He joins as a backup.'),
  /** The chart puts him in by itself (he was next in line, or the spot was open). */
  already: (spot: string, fit: number) => `He goes straight in at ${spot}. His fit there is ${fit}.`,
  hurt: (starter: string) => `He’s hurt: ${starter} plays there in your base lineup until he’s back.`,
  noSpot: 'Every spot he plays in your base lineup is pinned or locked.',
  same: 'None of your unit ratings move.',
  over: 'Nothing happens until the season ends. Then your staff releases players until next season fits, backups first.',
};

const short = (state: FranchiseState, id: string | null): string => { const p = id ? state.players[id] : undefined; return p ? `${p.firstName.slice(0, 1)}. ${p.lastName}` : 'nobody'; };
/** "$12.4M" from thousands. */
const money = (k: number): string => `$${(Math.abs(k) / 1000).toFixed(1)}M`;
const spotName = (s: SpotChange): string => { const l = CHART_SLOTS[s.slot].label; return l.charAt(0).toLowerCase() + l.slice(1); };

/** "Passing 71 → 75 · Team 70 → 71": every rating that moves, the units first; none: null. */
export function ratingWords(i: Pick<TradeImpact, 'before' | 'after'>): string | null {
  const out = UNIT_IDS.filter((u) => i.before[u] !== i.after[u]).map((u) => `${DEFAULT_CHART_CONFIG.units[u].label} ${i.before[u]} → ${i.after[u]}`);
  if (i.before.team !== i.after.team) out.push(`Team ${i.before.team} → ${i.after.team}`);
  return out.length ? out.join(' · ') : null;
}

/** What each of your spots that changes hands goes to, the man you're getting aside: "Without J. Doe, T. Roe starts at …". */
export function spotWords(state: FranchiseState, i: TradeImpact, incoming: string): string[] {
  return i.spots.filter((s) => s.to !== incoming && s.from && s.from !== s.to).map((s) => `${s.to ? `${short(state, s.to)} takes over at ${spotName(s)} from ${short(state, s.from)}` : `Nobody is left at ${spotName(s)}`}: fit ${s.toFit ?? 0}, was ${s.fromFit ?? 0}.`);
}

/** What he costs this season and the room it leaves, and what being over means. */
export function capWords(state: FranchiseState, i: TradeImpact, id: string): string {
  const c = state.players[id]?.contract, hit = i.cap.hits[id] ?? 0;
  const his = c ? `He costs ${money(hit)} against the cap this season and is signed through ${lastYearOf(c)}.` : 'He has no contract.';
  return `${his} ${i.cap.after >= 0 ? `That leaves you ${money(i.cap.after)}.` : `That puts you ${money(i.cap.after)} over. ${TRADE_WORDS.over}`}`;
}

export function openTradeSheet(o: TradeSheetOptions): void {
  const { state } = o, me = state.userTeamId, p = state.players[o.playerId];
  const them = state.league.teams.find((t) => state.rosters[t.id]?.active.includes(o.playerId) || state.rosters[t.id]?.practice.includes(o.playerId));
  if (!me || !p || !them) return;
  // The other team weighs the offer as its staff weighs its own trades: with its film's points for each man (one worth). Its style is the one it calls.
  const cfg = DEFAULT_TRADE_CONFIG, ctx = tradeContext(atSeasonClock(state), cfg, sheetTradeModels(state)), offer = new Map<string, Asset>(), deadline = tradeDeadline(state, cfg);
  const s = openSheet(o.host, `Trade for ${fullName(p)}`);
  const worth = playerValueTo(ctx, them.id, p.id);
  const verdict = el('section', { className: 'tr-verdict' });
  // Your side: what the trade does to your team, made on a copy (src/franchise/trade/impact.ts).
  const yours = el('section', { className: 'tr-yours' });
  yours.setAttribute('aria-live', 'polite');
  /** Start him on accept: on when he beats the man there, until you say otherwise. */
  let wantsStart: boolean | null = null;
  const hurt = hurtNow(state).has(p.id);
  const accept = el('button', { className: 'x-btn tr-accept', text: 'Accept trade' });
  // Past the roster limit you release someone on accept: shown and changeable here, never done silently.
  const room = el('div', { className: 'tr-room' }), cut = el('select', { className: 'tr-cut' });
  cut.setAttribute('aria-label', 'Release to make room');
  // A man you gave your word to: said before you break it (docs/decisions/your_word.md).
  const W = wordRules({}), vows = W ? vowsOf(state).filter((v) => v.team === me && v.state === 'open') : [];
  let release: string[] = [];
  const sides = (): TradeSides => ({ teamId: them.id, otherTeamId: me, gives: [playerAsset(p.id)], gets: [...offer.values()] });

  const drawRoom = (): void => {
    const sending = [...offer.values()].flatMap((a) => (a.kind === 'player' ? [a.playerId] : []));
    const stays = state.rosters[me]!.active.filter((id) => !sending.includes(id));
    const over = stays.length + 1 - DEFAULT_ROSTER_CONFIG.activeMax;
    room.hidden = over <= 0;
    if (over <= 0) { release = []; return; }
    const after = { ...state, rosters: { ...state.rosters, [me]: { ...state.rosters[me]!, active: [...stays, p.id] } } };
    if (!release.length || !stays.includes(release[0]!)) release = cutsFor(after, me, [p.id, ...vows.map((v) => v.player)]);
    cut.replaceChildren(...[...stays].sort((a, b) => overall(state.players[a]!) - overall(state.players[b]!)).map((id) => {
      const x = state.players[id]!, op = el('option', { text: `${x.position} ${fullName(x)} (${overall(x)})` });
      op.value = id; op.selected = id === release[0];
      return op;
    }));
    room.replaceChildren(el('span', { text: `That makes ${stays.length + 1} players (the most is ${DEFAULT_ROSTER_CONFIG.activeMax}). Pick one to release:` }), cut);
  };
  const broken = (): HTMLElement[] => {
    const going = new Set([...[...offer.values()].flatMap((a) => (a.kind === 'player' ? [a.playerId] : [])), ...release]);
    return vows.filter((v) => going.has(v.player)).map((v) => el('p', { className: 'tr-word', text: breakWords(fullName(state.players[v.player]!), v, W!) }));
  };
  const word = el('div', {});
  /** The franchise if the offer goes through as it stands, his spot on your depth chart, and what your team becomes. */
  const outcome = () => {
    const { next, spot, start } = lineupAfter(state, executeTrade(state, sides(), cfg, { [me]: release }), me, p.id, wantsStart);
    return { next, spot, start, impact: teamImpact(state, next, me) };
  };
  const groups = (next: FranchiseState): string[] => startsIn(next, me, p.id).flatMap((pkg) => GROUP_WORDS[pkg] ?? []);
  const drawYours = (): void => {
    const { next, spot, start, impact } = outcome(), lines: string[] = [];
    const kids: HTMLElement[] = [el('b', { text: TRADE_WORDS.yours })];
    if (spot?.from === p.id) lines.push(TRADE_WORDS.already(spotName(spot), spot.toFit!));
    else if (spot) {
      const box = el('input');
      box.type = 'checkbox';
      box.checked = start;
      box.addEventListener('change', () => { wantsStart = box.checked; drawYours(); yours.querySelector('input')?.focus({ preventScroll: true }); });
      kids.push(el('label', { className: 'tr-start' }, [box, el('span', { text: TRADE_WORDS.start(spotName(spot)) })]));
      lines.push(spot.from ? `His fit there is ${spot.toFit}. ${short(state, spot.from)}’s is ${spot.fromFit}.` : `His fit there is ${spot.toFit}. Nobody plays there now.`);
      if (!start) lines.push(TRADE_WORDS.bench(groups(next)));
      else if (hurt) lines.push(TRADE_WORDS.hurt(short(state, spot.from)));
    } else lines.push(TRADE_WORDS.noSpot, TRADE_WORDS.bench(groups(next)));
    lines.push(...spotWords(state, impact, p.id), ratingWords(impact) ?? TRADE_WORDS.same, capWords(state, impact, p.id));
    yours.replaceChildren(...kids, el('ul', {}, lines.map((text) => el('li', { text }))));
  };
  const judge = (): void => {
    const v = evaluateTrade(ctx, sides());
    const head = !deadline.open ? deadline.text : offer.size === 0 ? 'Add picks or players to make an offer.' : `${DECISION[v.decision] ?? v.decision}${v.blockers.length || v.accept ? '' : ` · you’re at ${Math.min(99, Math.round(v.interest * 100))}% of their price`}`;
    verdict.className = `tr-verdict ${offer.size === 0 ? '' : v.decision}`;
    verdict.replaceChildren(el('b', { text: head }), ...(offer.size && deadline.open ? [el('ul', {}, v.reasons.map((r) => el('li', { text: r.text })))] : []));
    accept.disabled = offer.size === 0 || !v.accept;
    drawRoom();
    word.replaceChildren(...broken());
    drawYours();
  };
  cut.addEventListener('change', () => { release = [cut.value]; word.replaceChildren(...broken()); drawYours(); });
  const toggle = (a: Asset, b: HTMLButtonElement): void => {
    const k = assetKey(a);
    if (offer.has(k)) offer.delete(k); else offer.set(k, a);
    b.classList.toggle('on', offer.has(k));
    judge();
  };
  const teamAbbr = (id: string): string => state.league.teams.find((t) => t.id === id)?.abbreviation ?? id;
  const picks = picksOwnedBy(state, me, cfg).map((pk) => {
    const a = pickAsset(pk.year, pk.round, pk.originalTeamId);
    const b: HTMLButtonElement = chip(`${pk.year} R${pk.round}${pk.originalTeamId === me ? '' : ` (${teamAbbr(pk.originalTeamId)})`}`, false, () => toggle(a, b));
    return b;
  });
  const mine = [...state.rosters[me]!.active].map((id) => state.players[id]!)
    .sort((a, b) => POSITIONS.indexOf(a.position) - POSITIONS.indexOf(b.position) || overall(b) - overall(a))
    .map((x) => { const a = playerAsset(x.id); const b: HTMLButtonElement = chip(`${x.position} ${x.lastName} ${overall(x)}`, false, () => toggle(a, b)); return b; });
  accept.addEventListener('click', () => {
    if (accept.disabled) return;
    s.close();
    const { next, spot, start, impact } = outcome(), moved = ratingWords(impact);
    o.onAccept(next, sides());
    const bench = TRADE_WORDS.bench(groups(next)).replace(/^He |\.$/g, '');
    toast(`${short(state, p.id)} ${spot && start ? `starts at ${spotName(spot)}${hurt ? ' once he’s healthy' : ''}` : bench}.${moved ? ` ${moved}.` : ''}`, 'plain', TRADE_SHEET.toastMs);
  });

  // The move you might be trading him for: his best other positions once learned, and what the bet costs.
  const moves = POSITIONS.filter((x) => x !== p.position).flatMap((pos) => moveOutlook(p, pos, repsOf(state, p.id)) ?? [])
    .sort((a, b) => b.learned - a.learned || POSITIONS.indexOf(a.position) - POSITIONS.indexOf(b.position)).slice(0, TRADE_SHEET.moves);
  const moveRow = (o: MoveOutlook): HTMLElement => el('li', { text: `${o.position}: ${outlookLine(o)}${o.gaps.length ? `; ${gapsLine(o)}` : ''}` });

  add(s.body,
    el('p', { className: 'muted', text: `${p.position} · ${teamName(them)} · OVR ${overall(p)}. They see him as ${ROLE[worth.role] ?? worth.role}.` }),
    el('section', { className: 'tr-moves' }, [el('b', { text: 'If you move him' }), el('ul', {}, moves.map(moveRow))]),
    ...(deadline.open ? [el('p', { className: 'muted tr-deadline', text: deadline.text })] : []),
    verdict,
    // Past the deadline there is no offer to make.
    ...(deadline.open ? [
      yours,
      room,
      word,
      el('div', { className: 'tr-row' }, [accept]),
      el('h3', { text: 'Your picks' }), el('div', { className: 'x-chips tr-chips' }, picks),
      el('h3', { text: 'Your players' }), el('div', { className: 'x-chips tr-chips' }, mine),
    ] : []),
  );
  judge();
}
