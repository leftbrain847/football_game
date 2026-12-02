/**
 * "Trade for him": one sheet. Pick what you send (your picks and players), see the other team's verdict with its
 * reasons as you go, and accept when they would. Valuation and the verdict come from src/franchise/trade (pure);
 * the AI never proposes trades itself.
 */
import {
  assetKey, DEFAULT_TRADE_CONFIG, evaluateTrade, executeTrade, fullName, overall, pickAsset, picksOwnedBy, playerAsset, playerValueTo,
  POSITIONS, tradeContext, type Asset, type FranchiseState, type TradeSides,
} from '../../franchise';
import { teamName } from '../../teams';
import { add, chip, openSheet } from '../explore/dom';
import { el } from '../ui';

export interface TradeSheetOptions {
  state: FranchiseState;
  playerId: string;
  host: HTMLElement;
  /** The franchise after an accepted trade. */
  onAccept: (next: FranchiseState) => void;
}

const ROLE: Record<string, string> = { starter: 'a starter', backup: 'a backup', depth: 'buried on the depth chart' };
const DECISION: Record<string, string> = { accept: 'They accept', counter: 'Close: they want a bit more', decline: 'They decline' };

export function openTradeSheet(o: TradeSheetOptions): void {
  const { state } = o, me = state.userTeamId, p = state.players[o.playerId];
  const them = state.league.teams.find((t) => state.rosters[t.id]?.active.includes(o.playerId) || state.rosters[t.id]?.practice.includes(o.playerId));
  if (!me || !p || !them) return;
  const cfg = DEFAULT_TRADE_CONFIG, ctx = tradeContext(state, cfg), offer = new Map<string, Asset>();
  const s = openSheet(o.host, `Trade for ${fullName(p)}`);
  const worth = playerValueTo(ctx, them.id, p.id);
  const verdict = el('section', { className: 'tr-verdict' });
  const accept = el('button', { className: 'tr-accept', text: 'Accept trade' });
  const sides = (): TradeSides => ({ teamId: them.id, otherTeamId: me, gives: [playerAsset(p.id)], gets: [...offer.values()] });

  const judge = (): void => {
    const v = evaluateTrade(ctx, sides());
    const head = offer.size === 0 ? 'Add picks or players to make an offer.' : `${DECISION[v.decision] ?? v.decision} · interest ${Math.round(v.interest * 100)}%`;
    verdict.className = `tr-verdict ${offer.size === 0 ? '' : v.decision}`;
    verdict.replaceChildren(el('b', { text: head }), ...(offer.size ? [el('ul', {}, [...v.blockers, ...v.reasons].map((r) => el('li', { text: r.text })))] : []));
    accept.disabled = offer.size === 0 || !v.accept;
  };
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
    o.onAccept(executeTrade(state, sides(), cfg));
  });

  add(s.body,
    el('p', { className: 'muted', text: `${p.position} · ${teamName(them)} · OVR ${overall(p)}. To them he is ${ROLE[worth.role] ?? worth.role}. ${worth.reasons.map((r) => r.text).join(' ')}` }),
    verdict,
    el('div', { className: 'tr-row' }, [accept]),
    el('h3', { text: 'Your picks' }), el('div', { className: 'x-chips tr-chips' }, picks),
    el('h3', { text: 'Your players' }), el('div', { className: 'x-chips tr-chips' }, mine),
  );
  judge();
}
