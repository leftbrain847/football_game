/**
 * The trade sheet: "Trade for him", and the deal a team offered for one of yours (./shop.ts, or a call). Pick what you
 * send and what you ask for (picks and players both ways), see the other team's verdict with its reasons as you go and
 * what it does to yours (who starts, unit ratings, the cap), and accept when they would. Valuation and the verdict
 * come from src/franchise/trade (pure), with what the season says about the men in it (src/league/deals.ts).
 */
import {
  ageOf, assetKey, CHART_SLOTS, cutsFor, DEFAULT_CHART_CONFIG, DEFAULT_ROSTER_CONFIG, DEFAULT_TRADE_CONFIG, evaluateTrade, executeTrade, fillHoles, fullName, gapsLine, moveOutlook, outlookLine, lineupAfter, ordinal, overall, pickAsset,
  picksOwnedBy, playerAsset, playerValueTo, POSITIONS, rememberPaid, repsOf, startsIn, teamImpact, theirRead, UNIT_IDS, type MoveOutlook, type Asset, type FranchiseState, type PackageId, type SpotChange, type TheirRead, type TradeImpact, type TradeSides,
} from '../../franchise';
import { lastYearOf } from '../../franchise/contracts';
import { teamName } from '../../teams';
import { dealContext } from '../../league';
import { vowsOf, wordRules } from '../../league/mind/word';
import { breakWords } from '../../league/mind/word_words';
import { tradeDeadline } from '../../league/trade_rules';
import { add, chip, openSheet } from '../explore/dom';
import { toast } from '../kit';
import { el } from '../ui';

export interface TradeSheetOptions {
  state: FranchiseState;
  host: HTMLElement;
  /** The man you're after. */
  playerId?: string;
  /** Or a deal already on the table: the other team, what it sends and what you send. */
  deal?: { teamId: string; gets: readonly Asset[]; sends: readonly Asset[] };
  /** The franchise after the trade, and the trade as agreed (for the players' memories). False: it wasn't kept, and you were told why. */
  onAccept: (next: FranchiseState, sides: TradeSides) => boolean;
}

/** Sheet settings: other positions shown under "If you move him" (2); how long the result stays up after a trade (ms); a ceiling
 * read this many points off is worth a line (3). */
export const TRADE_SHEET = { moves: 2, toastMs: 5000, ceilingGap: 3 };

const ROLE: Record<string, string> = { starter: 'a starter', backup: 'a backup', depth: 'buried on the depth chart' };
const DECISION: Record<string, string> = { accept: 'They accept', counter: 'They want more', decline: 'They decline' };

/** Pieces in a line: "a, b and c". */
export const listed = (xs: readonly string[]): string => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`);

/** The groups a backup can start in, in a sentence. The 2-minute group is left out: no game uses it. */
export const GROUP_WORDS: Partial<Record<PackageId, string>> = {
  off_base: 'the base offense', off_short: 'short yardage', off_goal: 'the goal line offense',
  def_base: 'the base defense', def_nickel: 'nickel', def_dime: 'dime', def_goal: 'the goal line defense',
};

/** The sheet's words for your own team. */
export const TRADE_WORDS = {
  youGet: 'You get',
  youSend: 'You send',
  nothing: 'nothing yet',
  yours: 'For your team',
  start: (spot: string, who = 'him') => `Start ${who} at ${spot}`,
  /** `groups`: the groups the chart starts him in all the same (nickel, goal line). */
  bench: (groups: string[], who = 'He') => (groups.length ? `${who} joins as a backup, but starts in ${listed(groups)}.` : `${who} joins as a backup.`),
  /** The chart puts him in by itself (he was next in line, or the spot was open). */
  already: (who: string, spot: string, fit: number) => `${who} goes straight in at ${spot}. His fit there is ${fit}.`,
  hurt: (starter: string) => `He’s hurt: ${starter} plays there in your base lineup until he’s back.`,
  noSpot: (who: string) => `Every spot ${who} plays in your base lineup is pinned or locked.`,
  same: 'None of your unit ratings move.',
  over: 'Nothing happens until the season ends. Then your staff releases players until next season fits, backups first.',
};

export const short = (state: FranchiseState, id: string | null): string => { const p = id ? state.players[id] : undefined; return p ? `${p.firstName.slice(0, 1)}. ${p.lastName}` : 'nobody'; };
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
export function spotWords(state: FranchiseState, i: TradeImpact, incoming: string | readonly string[]): string[] {
  const came = typeof incoming === 'string' ? [incoming] : incoming;
  return i.spots.filter((s) => !(s.to && came.includes(s.to)) && s.from && s.from !== s.to).map((s) => `${s.to ? `${short(state, s.to)} takes over at ${spotName(s)} from ${short(state, s.from)}` : `Nobody is left at ${spotName(s)}`}: fit ${s.toFit ?? 0}, was ${s.fromFit ?? 0}.`);
}

/** The room you're left with this season, and what being over means. */
const roomWords = (i: TradeImpact): string => (i.cap.after >= 0 ? `That leaves you ${money(i.cap.after)}.` : `That puts you ${money(i.cap.after)} over. ${TRADE_WORDS.over}`);

/** What a man you get costs this season, by name when there are several. */
function costWords(state: FranchiseState, i: TradeImpact, id: string, who: string): string {
  const c = state.players[id]?.contract;
  return c ? `${who} costs ${money(i.cap.hits[id] ?? 0)} against the cap this season and is signed through ${lastYearOf(c)}.` : `${who} has no contract.`;
}

/** What he costs this season and the room it leaves, and what being over means. */
export const capWords = (state: FranchiseState, i: TradeImpact, id: string): string => `${costWords(state, i, id, 'He')} ${roomWords(i)}`;

/** "They rate him 71. You know he's 76.", and his ceiling when they have it well wrong. `who`: his name when several are named. */
export function readWords(r: TheirRead, who?: string): string {
  const him = who ?? 'him', out = [r.now === r.trueNow ? `They rate ${him} ${r.now}, and that’s what he is.` : `They rate ${him} ${r.now}. You know he’s ${r.trueNow}.`];
  // A man past his growing has no ceiling to argue about.
  if (r.trueCeiling > r.trueNow && Math.abs(r.ceiling - r.trueCeiling) >= TRADE_SHEET.ceilingGap) out.push(`They think he can reach ${Math.max(r.now, r.ceiling)}. You know it’s ${r.trueCeiling}.`);
  return out.join(' ');
}

/** "2027 2nd-round pick (from TOL)", "WR J. Smith (74, age 26)": age is often why a better man costs less. */
export function assetLabel(state: FranchiseState, a: Asset, holder: string): string {
  if (a.kind === 'player') { const p = state.players[a.playerId]!; return `${p.position} ${short(state, p.id)} (${overall(p)}, age ${ageOf(p, state.clock.year)})`; }
  const from = a.originalTeamId === holder ? '' : ` (from ${state.league.teams.find((t) => t.id === a.originalTeamId)?.abbreviation ?? a.originalTeamId})`;
  return `${a.year} ${ordinal(a.round)}-round pick${from}`;
}

const playersIn = (as: Iterable<Asset>): string[] => [...as].flatMap((a) => (a.kind === 'player' ? [a.playerId] : []));

export function openTradeSheet(o: TradeSheetOptions): void {
  const { state } = o, me = state.userTeamId, p = o.playerId ? state.players[o.playerId] : undefined;
  const them = state.league.teams.find((t) => (o.deal ? t.id === o.deal.teamId : !!o.playerId && (state.rosters[t.id]?.active.includes(o.playerId) || state.rosters[t.id]?.practice.includes(o.playerId))));
  if (!me || !them || (!p && !o.deal)) return;
  // The other team weighs the offer as its staff weighs its own trades, with what the season says about the men in it.
  const ctx = dealContext(state, me), cfg = ctx.cfg, deadline = tradeDeadline(state, cfg);
  const offer = new Map((o.deal?.sends ?? []).map((a) => [assetKey(a), a])), asked = new Map((p ? [playerAsset(p.id)] : o.deal!.gets).map((a) => [assetKey(a), a]));
  const s = openSheet(o.host, p ? `Trade for ${fullName(p)}` : `Trade with ${teamName(them)}`);
  const summary = el('section', { className: 'tr-sides' }), verdict = el('section', { className: 'tr-verdict' });
  // Your side: what the trade does to your team, made on a copy (src/franchise/trade/impact.ts).
  const yours = el('section', { className: 'tr-yours' });
  yours.setAttribute('aria-live', 'polite');
  /** Who starts on accept: a man is in when he beats the man there, until you say otherwise. */
  const wantsStart = new Map<string, boolean>();
  const accept = el('button', { className: 'x-btn tr-accept', text: 'Accept trade' });
  // Past the roster limit you release someone on accept: shown and changeable here, never done silently.
  const room = el('div', { className: 'tr-room' });
  // A man you gave your word to: said before you break it (docs/decisions/your_word.md).
  const W = wordRules({}), vows = W ? vowsOf(state).filter((v) => v.team === me && v.state === 'open') : [], word = el('div', {});
  let release: string[] = [];
  const sides = (): TradeSides => ({ teamId: them.id, otherTeamId: me, gives: [...asked.values()], gets: [...offer.values()] });
  const hurt = (id: string): boolean => (ctx.terms!.hurt[id] ?? 0) > 0;
  const ready = (): boolean => offer.size > 0 && asked.size > 0;
  /** Men coming in, best first: the first to be offered a spot. */
  const incoming = (): string[] => playersIn(asked.values()).sort((a, b) => overall(state.players[b]!) - overall(state.players[a]!) || (a < b ? -1 : 1));

  const drawRoom = (): void => {
    const sending = playersIn(offer.values()), coming = incoming();
    const stays = state.rosters[me]!.active.filter((id) => !sending.includes(id));
    const over = stays.length + coming.length - DEFAULT_ROSTER_CONFIG.activeMax;
    room.hidden = over <= 0;
    if (over <= 0) { release = []; return; }
    const after = { ...state, rosters: { ...state.rosters, [me]: { ...state.rosters[me]!, active: [...stays, ...coming] } } };
    // A man you promised is never put forward to be released; one you picked yourself stays picked.
    const kept = release.filter((id) => stays.includes(id));
    release = cutsFor(after, me, [...coming, ...vows.map((v) => v.player).filter((id) => !kept.includes(id))], kept);
    const cuts = release.map((now, i) => {
      const cut = el('select', { className: 'tr-cut' });
      cut.setAttribute('aria-label', 'Release to make room');
      cut.replaceChildren(...stays.filter((id) => id === now || !release.includes(id)).sort((a, b) => overall(state.players[a]!) - overall(state.players[b]!)).map((id) => {
        const x = state.players[id]!, op = el('option', { text: `${x.position} ${fullName(x)} (${overall(x)})` });
        op.value = id; op.selected = id === now;
        return op;
      }));
      cut.addEventListener('change', () => { release = release.map((id, j) => (j === i ? cut.value : id)); drawRoom(); drawWord(); drawYours(); });
      return cut;
    });
    room.replaceChildren(el('span', { text: `That makes ${stays.length + coming.length} players (the most is ${DEFAULT_ROSTER_CONFIG.activeMax}). Pick ${over === 1 ? 'one' : over} to release:` }), ...cuts);
  };
  const drawWord = (): void => {
    const going = new Set([...playersIn(offer.values()), ...release]);
    word.replaceChildren(...vows.filter((v) => going.has(v.player)).map((v) => el('p', { className: 'tr-word', text: breakWords(fullName(state.players[v.player]!), v, W!) })));
  };
  /** The franchise if the deal goes through as it stands, each man's spot on your depth chart, and what your team becomes. */
  const outcome = () => {
    let next = executeTrade(state, sides(), cfg, { [me]: release });
    const men = incoming().map((id) => { const l = lineupAfter(state, next, me, id, wantsStart.get(id) ?? null); next = l.next; return { id, spot: l.spot, start: l.start }; });
    if (!men.length) next = fillHoles(next, me, state);
    return { next, men, impact: teamImpact(state, next, me) };
  };
  const groups = (next: FranchiseState, id: string): string[] => startsIn(next, me, id).flatMap((pkg) => GROUP_WORDS[pkg] ?? []);
  const drawYours = (): void => {
    yours.hidden = asked.size === 0 && offer.size === 0;
    if (yours.hidden) return;
    const { next, men, impact } = outcome(), one = men.length === 1, kids: HTMLElement[] = [el('b', { text: TRADE_WORDS.yours })];
    const lines = (xs: string[]): HTMLElement => el('ul', {}, xs.map((text) => el('li', { text })));
    for (const { id, spot, start } of men) {
      const who = one ? 'He' : short(state, id), says: string[] = [];
      if (spot?.from === id) says.push(TRADE_WORDS.already(who, spotName(spot), spot.toFit!));
      else if (spot) {
        const box = el('input');
        box.type = 'checkbox';
        box.checked = start;
        box.dataset['man'] = id;
        box.addEventListener('change', () => { wantsStart.set(id, box.checked); drawYours(); [...yours.querySelectorAll('input')].find((x) => x.dataset['man'] === id)?.focus({ preventScroll: true }); });
        kids.push(el('label', { className: 'tr-start' }, [box, el('span', { text: TRADE_WORDS.start(spotName(spot), one ? undefined : who) })]));
        says.push(spot.from ? `His fit there is ${spot.toFit}. ${short(state, spot.from)}’s is ${spot.fromFit}.` : `His fit there is ${spot.toFit}. Nobody plays there now.`);
        if (!start) says.push(TRADE_WORDS.bench(groups(next, id), who));
        else if (hurt(id)) says.push(TRADE_WORDS.hurt(short(state, spot.from)));
      } else says.push(TRADE_WORDS.noSpot(one ? 'he' : who), TRADE_WORDS.bench(groups(next, id), who));
      kids.push(lines([...says, ...(one ? [] : [costWords(state, impact, id, who)])]));
    }
    const cap = one ? capWords(state, impact, men[0]!.id) : impact.cap.after >= 0 ? `You’d have ${money(impact.cap.after)} of cap room this season.` : `You’d be ${money(impact.cap.after)} over the cap. ${TRADE_WORDS.over}`;
    yours.replaceChildren(...kids, lines([...spotWords(state, impact, men.map((m) => m.id)), ratingWords(impact) ?? TRADE_WORDS.same, cap]));
  };
  const drawSides = (): void => {
    const line = (label: string, as: Iterable<Asset>, holder: string): HTMLElement => { const xs = [...as].map((a) => assetLabel(state, a, holder)); return el('p', {}, [el('b', { text: label }), el('span', { text: xs.length ? listed(xs) : TRADE_WORDS.nothing })]); };
    // Every man in the deal as they see him, next to what you know: the price is built on their number.
    const men = [...playersIn(asked.values()), ...playersIn(offer.values())], one = men.length === 1;
    summary.replaceChildren(line(TRADE_WORDS.youGet, asked.values(), them.id), line(TRADE_WORDS.youSend, offer.values(), me),
      ...(men.length ? [el('ul', { className: 'tr-reads' }, men.map((id) => el('li', { text: readWords(theirRead(ctx, them.id, id), one ? undefined : short(state, id)) })))] : []));
  };
  const judge = (): void => {
    const v = evaluateTrade(ctx, sides());
    const head = !deadline.open ? deadline.text : !ready() ? (asked.size === 0 ? 'Pick something to ask for.' : 'Add picks or players to make an offer.') : `${DECISION[v.decision] ?? v.decision}${v.blockers.length || v.accept ? '' : ` · you’re at ${Math.min(99, Math.round(v.interest * 100))}% of their price`}`;
    verdict.className = `tr-verdict ${ready() && deadline.open ? v.decision : ''}`;
    verdict.replaceChildren(el('b', { text: head }), ...(ready() && deadline.open ? [el('ul', {}, v.reasons.map((r) => el('li', { text: r.text })))] : []));
    accept.disabled = !ready() || !v.accept;
    drawSides();
    drawRoom();
    drawWord();
    drawYours();
  };
  const teamAbbr = (id: string): string => state.league.teams.find((t) => t.id === id)?.abbreviation ?? id;
  /** One side's picks and players as chips that go in and out of the deal. The man you came for stays in. */
  const chips = (team: string, into: Map<string, Asset>): { picks: HTMLElement[]; men: HTMLElement[] } => {
    const make = (label: string, a: Asset): HTMLButtonElement => {
      const k = assetKey(a), b: HTMLButtonElement = chip(label, into.has(k), () => {
        if (into.has(k)) into.delete(k); else into.set(k, a);
        b.classList.toggle('on', into.has(k));
        b.setAttribute('aria-pressed', String(into.has(k)));
        judge();
      });
      return b;
    };
    return {
      picks: picksOwnedBy(state, team, cfg).filter((pk) => !(ctx.terms!.draftOpen && pk.year === state.clock.year)).map((pk) => make(`${pk.year} R${pk.round}${pk.originalTeamId === team ? '' : ` (${teamAbbr(pk.originalTeamId)})`}`, pickAsset(pk.year, pk.round, pk.originalTeamId))),
      men: state.rosters[team]!.active.map((id) => state.players[id]!).filter((x) => x.id !== p?.id)
        .sort((a, b) => POSITIONS.indexOf(a.position) - POSITIONS.indexOf(b.position) || overall(b) - overall(a)).map((x) => make(`${x.position} ${x.lastName} ${overall(x)}`, playerAsset(x.id))),
    };
  };
  accept.addEventListener('click', () => {
    const v = evaluateTrade(ctx, sides());
    if (accept.disabled || !v.accept) return;
    s.close();
    const { next, men, impact } = outcome(), moved = ratingWords(impact);
    // What you paid is remembered: nobody buys him from you for more until he has played for you (trade/terms.ts).
    if (!o.onAccept(rememberPaid(next, ctx.terms!, v), sides())) return;
    const said = men.length ? men.map((m) => (m.spot && m.start ? `${short(state, m.id)} starts at ${spotName(m.spot)}${hurt(m.id) ? ' once he’s healthy' : ''}.` : TRADE_WORDS.bench(groups(next, m.id), short(state, m.id)))).join(' ') : `You get ${listed([...asked.values()].map((a) => assetLabel(state, a, them.id)))}.`;
    toast(`${said}${moved ? ` ${moved}.` : ''}`, 'plain', TRADE_SHEET.toastMs);
  });

  const intro: HTMLElement[] = [];
  if (p) {
    // The move you might be trading him for: his best other positions once learned, and what the bet costs.
    const worth = playerValueTo(ctx, them.id, p.id);
    const moves = POSITIONS.filter((x) => x !== p.position).flatMap((pos) => moveOutlook(p, pos, repsOf(state, p.id)) ?? [])
      .sort((a, b) => b.learned - a.learned || POSITIONS.indexOf(a.position) - POSITIONS.indexOf(b.position)).slice(0, TRADE_SHEET.moves);
    const moveRow = (m: MoveOutlook): HTMLElement => el('li', { text: `${m.position}: ${outlookLine(m)}${m.gaps.length ? `; ${gapsLine(m)}` : ''}` });
    intro.push(el('p', { className: 'muted', text: `${p.position} · ${teamName(them)} · OVR ${overall(p)}. They see him as ${ROLE[worth.role] ?? worth.role}.` }),
      el('section', { className: 'tr-moves' }, [el('b', { text: 'If you move him' }), el('ul', {}, moves.map(moveRow))]));
  }
  const own = chips(me, offer), theirs = chips(them.id, asked), more = el('details', { className: 'tr-more' }, [
    el('summary', { text: p ? `Ask ${them.city} for more` : `Ask ${them.city} for something else` }),
    el('h3', { text: 'Their picks' }), el('div', { className: 'x-chips tr-chips' }, theirs.picks),
    el('h3', { text: 'Their players' }), el('div', { className: 'x-chips tr-chips' }, theirs.men),
  ]);
  // Past the deadline there is no deal to make.
  add(s.body, ...intro, ...(deadline.open ? [el('p', { className: 'muted tr-deadline', text: deadline.text }), summary] : []), verdict,
    ...(deadline.open ? [
      yours, room, word, el('div', { className: 'tr-row' }, [accept]),
      ...(p ? [] : [more]),
      el('h3', { text: 'Your picks' }), el('div', { className: 'x-chips tr-chips' }, own.picks),
      el('h3', { text: 'Your players' }), el('div', { className: 'x-chips tr-chips' }, own.men),
      ...(p ? [more] : []),
    ] : []),
  );
  judge();
}
