/**
 * "Trade for him": one sheet. Pick what you send (your picks and players), see the other team's verdict with its
 * reasons as you go, and accept when they would. Valuation and the verdict come from src/franchise/trade (pure);
 * the AI never proposes trades itself.
 */
import {
  assetKey, cutsFor, DEFAULT_ROSTER_CONFIG, DEFAULT_TRADE_CONFIG, evaluateTrade, executeTrade, fullName, gapsLine, moveOutlook, outlookLine, overall, pickAsset,
  picksOwnedBy, playerAsset, playerValueTo, POSITIONS, repsOf, tradeContext, type MoveOutlook, type Asset, type FranchiseState, type TradeSides,
} from '../../franchise';
import { teamName } from '../../teams';
import { leagueTradeModels, worldOf } from '../../league';
import { vowsOf, wordRules } from '../../league/mind/word';
import { breakWords } from '../../league/mind/word_words';
import { add, chip, openSheet } from '../explore/dom';
import { el } from '../ui';

export interface TradeSheetOptions {
  state: FranchiseState;
  playerId: string;
  host: HTMLElement;
  /** The franchise after an accepted trade. */
  /** The franchise after the trade, and the trade as agreed (for the players' memories). */
  onAccept: (next: FranchiseState, sides: TradeSides) => void;
}

/** Sheet settings: other positions shown under "If you move him" (2). */
export const TRADE_SHEET = { moves: 2 };

const ROLE: Record<string, string> = { starter: 'a starter', backup: 'a backup', depth: 'buried on the depth chart' };
const DECISION: Record<string, string> = { accept: 'They accept', counter: 'Close: they want a bit more', decline: 'They decline' };

export function openTradeSheet(o: TradeSheetOptions): void {
  const { state } = o, me = state.userTeamId, p = state.players[o.playerId];
  const them = state.league.teams.find((t) => state.rosters[t.id]?.active.includes(o.playerId) || state.rosters[t.id]?.practice.includes(o.playerId));
  if (!me || !p || !them) return;
  // The other team weighs the offer as its staff weighs its own trades: with its film's points for each man (one worth).
  const cfg = DEFAULT_TRADE_CONFIG, ctx = tradeContext(state, cfg, leagueTradeModels(worldOf(state))), offer = new Map<string, Asset>();
  const s = openSheet(o.host, `Trade for ${fullName(p)}`);
  const worth = playerValueTo(ctx, them.id, p.id);
  const verdict = el('section', { className: 'tr-verdict' });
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
  const judge = (): void => {
    const v = evaluateTrade(ctx, sides());
    const head = offer.size === 0 ? 'Add picks or players to make an offer.' : `${DECISION[v.decision] ?? v.decision} · interest ${Math.round(v.interest * 100)}%`;
    verdict.className = `tr-verdict ${offer.size === 0 ? '' : v.decision}`;
    verdict.replaceChildren(el('b', { text: head }), ...(offer.size ? [el('ul', {}, v.reasons.map((r) => el('li', { text: r.text })))] : []));
    accept.disabled = offer.size === 0 || !v.accept;
    drawRoom();
    word.replaceChildren(...broken());
  };
  cut.addEventListener('change', () => { release = [cut.value]; word.replaceChildren(...broken()); });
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
    const t = sides();
    o.onAccept(executeTrade(state, t, cfg, { [me]: release }), t);
  });

  // The move you might be trading him for: his best other positions once learned, and what the bet costs.
  const moves = POSITIONS.filter((x) => x !== p.position).flatMap((pos) => moveOutlook(p, pos, repsOf(state, p.id)) ?? [])
    .sort((a, b) => b.learned - a.learned || POSITIONS.indexOf(a.position) - POSITIONS.indexOf(b.position)).slice(0, TRADE_SHEET.moves);
  const moveRow = (o: MoveOutlook): HTMLElement => el('li', { text: `${o.position}: ${outlookLine(o)}${o.gaps.length ? `; ${gapsLine(o)}` : ''}` });

  add(s.body,
    el('p', { className: 'muted', text: `${p.position} · ${teamName(them)} · OVR ${overall(p)}. To them he is ${ROLE[worth.role] ?? worth.role}.` }),
    el('section', { className: 'tr-moves' }, [el('b', { text: 'If you move him' }), el('ul', {}, moves.map(moveRow))]),
    verdict,
    room,
    word,
    el('div', { className: 'tr-row' }, [accept]),
    el('h3', { text: 'Your picks' }), el('div', { className: 'x-chips tr-chips' }, picks),
    el('h3', { text: 'Your players' }), el('div', { className: 'x-chips tr-chips' }, mine),
  );
  judge();
}
