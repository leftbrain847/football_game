/**
 * The draft room (phone first): who is on the clock, the latest picks, sim controls usable at any moment (to my pick,
 * one round, N picks, the rest), and the players still available in the league explorer's table with its search and
 * position chips. The table lists every attribute (sticky names, scroll sideways, tap a header to sort): for a
 * rookie class what the league knows of each prospect (src/franchise/draft/known.ts: the scouting model's ranges,
 * blank where unknown), never the truth. One tap on a player selects him and opens his card; the card swipes through
 * the table as sorted and filtered, and carries Draft and ☆. Your picks in this draft stay listed (marked as yours);
 * the "Show mine" chip (off when the room opens) adds your roster to the same table (same columns and sort), so each
 * prospect sits next to the players he would compete with (`roomListed`); the My team sheet lists your roster by position with this draft's picks and what is short
 * (src/franchise/draft/needs.ts). ☆ puts a prospect on your watchlist (src/franchise/draft/watch.ts, kept in the
 * save); the Watchlist chip shows only them, and the Watchlist sheet lists every watched player with where he went.
 *
 * Interview on a prospect's card spends one of the year's ten (src/franchise/mind/interviews.ts): his card then says more of
 * who he is and guesses his growth type, and the Interviews sheet lists the men you saw side by side.
 *
 * Every pick and sim is saved at once (the draft lives in the franchise save), so leaving and coming back resumes at
 * the same pick. When the last pick is in, the draft is finished (rosters, cuts, depth charts) and the hub opens.
 * Logic lives in src/franchise/draft; this screen only calls it.
 */
import {
  availablePlayers, changePosition, roomListed, DEFAULT_DRAFT_CONFIG, DEFAULT_ROSTER_CONFIG, draftCuts, draftKnowledge, draftOf, fullName, isDraftDone, makePick, NEED_WORDS, needsLine, onTheClock, rankText, picksLeft, picksOf,
  simPicks, simRest, simRound, simToUserPick, suggestPick, teamNeeds, toggleWatch, watchlistOf, type FranchiseState, type PlayerId, type Position,
} from '../../franchise';
import { attributeColumns, buildTable, display, PRESETS, runView, sourceFromFranchise, type View, type ViewResult } from '../../franchise/explore';
import { decidesOf, finishWith, firstCuts, type SummerMove } from '../../league/decide';
import { askCuts } from './desk';
import { canInterview, interview, interviewsNow } from '../../franchise/mind/interviews';
import { wordsOf } from '../../franchise/mind/character';
import { typeRead } from '../../league/mind/growth_type';
import { characterIn } from '../../league/mind/know';
import { contracted } from '../../league/saved';
import { teamName } from '../../teams';
import { openCard } from '../explore/card';
import { add, chip, input, openSheet } from '../explore/dom';
import { pickedPositions, setSearch, togglePosition } from '../explore/edit';
import { createGrid } from '../explore/grid';
import { exploreHooks, registerExploreHooks, type ExploreHooks } from '../explore/hooks';
import { EXPLORE_UI, nextSort } from '../explore/layout';
import { facePortrait, setFaceSource } from '../faces';
import { el, render } from '../ui';
import { headerFilterSheet } from './header_filter';
import '../explore/explore.css';
import './franchise.css';

/** What a prospect nobody has taken is called on his card: he isn't a free agent, and he hasn't gone undrafted. */
const DRAFT_POOL = 'In the draft';

/** Draft room settings. */
export const DRAFT_UI = {
  /** Default for "Sim N picks". */
  simN: 10,
  /** Most picks one "Sim N" may ask for. */
  simNMax: 2000,
  /**
   * "Show mine" on when the room opens: your roster from before the draft in the table beside the prospects. Off
   * (J, 2026-12-06): the list is the prospects and your own picks only; on, your veterans had read as 27- to
   * 29-year-old prospects. Your picks in this draft are always listed.
   */
  showMine: false,
};

/** The room's words for what a tap does beyond the obvious. */
export const DRAFT_WORDS = {
  sim: 'Round, Picks and To end make your picks too.',
  cuts: (keep: number): string => `You keep ${keep} when the draft ends. With the picks you have now:`,
  none: (keep: number): string => `You keep ${keep} when the draft ends. Nobody would be cut yet.`,
  picks: (n: number): string => `${n} of your picks`,
  released: 'Released',
  practice: 'To the practice squad',
  yours: (keep: number, over: number): string => `You keep ${keep} when the draft ends. ${over > 0 ? `With the picks you have now that is ${over} too many: you choose who goes.` : 'Nobody has to go yet.'}`,
  interviews: (left: number): string => `${left} interview${left === 1 ? '' : 's'} left`,
  interview: (left: number): string => `Interview (${left} left)`,
  interviewed: 'Interviewed ✓',
  interviewsGone: 'No interviews left',
  interviewsLeft: (left: number): string => (left ? `${left} left this year. What you don’t use is gone when the draft ends.` : 'None left this year. You get new ones for the next draft.'),
  interviewsAbout: 'Sit down with a man before someone takes him. You get a better idea of who he is and how he will grow. It can be wrong, and it can’t be taken back.',
  interviewsNone: 'Nobody yet. Open a prospect’s card and tap Interview.',
};

export interface DraftRoomOptions {
  /** Save the franchise (resolves when it is stored). */
  save: (state: FranchiseState) => Promise<void>;
  /** Leave the room (the draft stays where it is in the save). */
  onLeave: () => void;
  /** The draft is over and finished: open the hub. */
  onDone: (state: FranchiseState) => void;
  /** "What's working": the rules lab's report for this league (src/client/lab), leaving the room as it stands. */
  report?: (state: FranchiseState) => void;
  /**
   * The last pick is in and the caller finishes the draft itself (the offseason's draft room, src/client/franchise/
   * season.ts: the league's offseason runs on from the picks). Absent: the draft is finished here and saved.
   */
  complete?: (state: FranchiseState) => void;
}

/**
 * Register the draft room's explore hooks (its own franchise, faces and Move to…; no trades) and return how to put
 * back the ones they replaced. The room is left through every way out (Back, done, the offseason's finish, the
 * report): each puts the hub's hooks back first, or its cards' Move to… and Trade for him stayed dead (and the
 * explorer read the room's franchise) until the hub was opened again.
 */
export function borrowExploreHooks(room: Partial<ExploreHooks>): () => void {
  const before = { ...exploreHooks() };
  const keys = Object.keys(room) as (keyof ExploreHooks)[];
  registerExploreHooks(room);
  // Once only: a late way out of a room already left (a save's `.finally(onDone)` after Back) must not put back the
  // hooks under a room opened since.
  let back = false;
  return () => {
    if (back) return;
    back = true;
    registerExploreHooks(Object.fromEntries(keys.map((k) => [k, before[k]])) as Partial<ExploreHooks>);
  };
}

export function openDraftRoom(initial: FranchiseState, opts: DraftRoomOptions): void {
  let state = initial, selected: PlayerId | null = null, busy = false, note = '', showMine = DRAFT_UI.showMine, watchOnly = false;
  const d0 = draftOf(state);
  if (!d0) { opts.onDone(state); return; }
  const me = state.userTeamId;
  // Who decides, the draft on Me: his staff names nobody.
  const suggests = decidesOf(state).who.draft !== 'me';
  const abbr = new Map(state.league.teams.map((t) => [t.id, t.abbreviation] as const));
  const nameOf = new Map(state.league.teams.map((t) => [t.id, teamName(t)] as const));

  // One table over the pool and the user's roster, built once; drafted players are filtered out of its rows (the
  // user's own picks stay, shown with the roster). A rookie class shows what the league knows (ranges, blanks),
  // never the truth: src/franchise/draft/known.ts.
  const r0 = me ? state.rosters[me] : undefined;
  const rosterIds = new Set(r0 ? [...r0.active, ...r0.practice, ...r0.reserve] : []);
  const ids = [...d0.pool, ...[...rosterIds].filter((id) => !d0.pool.includes(id))];
  // Built again (same players, same rows) only when a card's Move to… lists one of them at another position.
  const tableOf = (s: FranchiseState): ReturnType<typeof buildTable> => buildTable({ ...sourceFromFranchise(s, { noTeam: DRAFT_POOL, noRound: d0.kind === 'rookie', knowledge: draftKnowledge(s) }), players: ids.map((id) => s.players[id]!) });
  let table = tableOf(state);
  const rowOf = new Map(table.players.map((p, r) => [p.id, r] as const));
  /** The table is built once, and again on a Move to…: a man taken by now says who drafted him on his card. */
  function labelTaken(): void {
    const team = table.text.get('team') as string[];
    for (const p of draftOf(state)?.picks ?? []) {
      const r = rowOf.get(p.playerId);
      if (r !== undefined) team[r] = `Drafted by ${abbr.get(p.teamId) ?? p.teamId}`;
    }
  }
  // Every attribute as a column, best first.
  let view: View = { ...PRESETS[0]!.view, name: 'Available', columns: attributeColumns(table), filters: [], sort: { by: 'col', col: 'ovr', dir: 'desc' } };
  /** The rows as shown (sort, filters, chips): what a card opened from the table swipes through. */
  let shown = new Uint32Array(0);
  /** How to draw each open card again, the top one last (a card opens over another from Players like him). */
  const openCards: { redraw: (() => void) | null }[] = [];
  /** Draws the open cards again (after a pick, a sim, a watch or an interview). */
  const cardRedraw = (): void => { for (const c of [...openCards]) c.redraw?.(); };
  /** What the open card steps through (to open it again after Move to…). */
  let cardList: () => ArrayLike<number> = () => shown;
  setFaceSource(state);
  const restore = borrowExploreHooks({ franchise: () => state, face: (p, size) => facePortrait(p.id, size), tradeFor: undefined, shopHim: undefined, signOrCut: undefined, moveTo });
  // Every way out of the room puts the hub's hooks back first.
  const o: DraftRoomOptions = {
    ...opts,
    onLeave: () => { restore(); opts.onLeave(); },
    onDone: (s) => { restore(); opts.onDone(s); },
    ...(opts.report ? { report: (s: FranchiseState) => { restore(); opts.report!(s); } } : {}),
    ...(opts.complete ? { complete: (s: FranchiseState) => { restore(); opts.complete!(s); } } : {}),
  };

  /**
   * His card's Move to… (one of your players): listed at `pos` as on the hub (src/franchise/chart/relist.ts: no depth
   * chart screen; a starter drops to 3rd), saved at once; the table is built again and his card opens on the new
   * listing once the old one has closed. While a pick or a sim is running the move waits for it (`queued`) and the
   * status line says so; it is done, and saved, with the pick's result.
   */
  let queued: { id: PlayerId; pos: Position }[] = [];
  /** List him at `pos` on the room's state (the table built again when anyone moved); false when nothing changed. */
  function relist(moves: readonly { id: PlayerId; pos: Position }[]): boolean {
    const next = moves.reduce((s, m) => changePosition(s, m.id, m.pos), state);
    if (next === state) return false;
    state = next;
    table = tableOf(state);
    labelTaken();
    return true;
  }
  function moveTo(p: { id: PlayerId }, pos: Position): void {
    if (busy) {
      queued.push({ id: p.id, pos });
      note = `${state.players[p.id]?.lastName ?? 'He'} moves to ${pos} once this finishes.`;
      drawStatus();
      return;
    }
    if (!relist([{ id: p.id, pos }])) return;
    note = '';
    void o.save(state).catch((e: Error) => { note = e.message; drawStatus(); });
    drawRows();
    drawSelection();
    drawStatus();
    const list = cardList;
    queueMicrotask(() => { const r = rowOf.get(p.id); if (r !== undefined) openPlayer(r, list); });
  }

  const root = el('main', { className: 'xp dr' });
  const title = el('span', { className: 'dr-title' });
  const clock = el('div', { className: 'dr-clock' });
  const recent = el('div', { className: 'x-chips dr-recent' });
  const search = input('search', '', 'Search names');
  search.setAttribute('aria-label', 'Search players by name');
  const chips = el('div', { className: 'x-chips xp-quick' });
  const status = el('p', { className: 'dr-status muted' });
  const nInput = input('number', String(DRAFT_UI.simN));
  nInput.min = '1';
  nInput.max = String(DRAFT_UI.simNMax);
  nInput.setAttribute('aria-label', 'Picks to sim');
  const selBox = el('div', { className: 'dr-sel' });
  const grid = createGrid({
    open: (r) => openPlayer(r, () => shown),
    sort: (c) => apply({ ...view, sort: { by: 'col', ...nextSort(view.sort?.by === 'col' ? view.sort : null, c) } }),
    filter: (col) => headerFilterSheet({ host: root, table: () => table, view: () => view, apply }, col),
    face: (r) => { const p = table.players[r]; return p ? facePortrait(p.id, 'row') : null; },
    mine: (r) => { const id = table.players[r]?.id; return id !== undefined && isMine(id); },
    watched: (r) => watching.has(table.players[r]?.id ?? ''),
  });

  const draft = () => draftOf(state)!;
  /** On the user's roster, or taken by the user in this draft. */
  let myTaken = new Set<PlayerId>(), watching = new Set<PlayerId>(watchlistOf(state));
  const isMine = (id: PlayerId): boolean => rosterIds.has(id) || myTaken.has(id);
  const pickText = (no: number, teamId: string, id: PlayerId): string => {
    const p = state.players[id]!;
    return `#${no} ${abbr.get(teamId) ?? teamId} · ${p.position} ${p.firstName[0] ?? ''}. ${p.lastName}`;
  };

  /** The last pick is in, and the draft is finished here (a new franchise's first): rosters, cuts, deals, then the hub. */
  function ended(): void {
    const end = (cuts?: readonly SummerMove[]): void => {
      const done = contracted(finishWith(state, cuts)); // every man drafted gets his deal
      status.textContent = 'Draft complete. Setting rosters…';
      void o.save(done).catch(() => undefined).finally(() => o.onDone(done));
    };
    // Someone to cut, and cuts his to decide (docs/decisions/who_decides.md). Left for now, the file opens on the question again.
    const ask = firstCuts(state);
    if (ask) void o.save(state).catch(() => undefined);
    if (ask) askCuts({ kicker: 'After the draft', onBack: o.onLeave, backLabel: 'Leave for now', staffRest: () => end(), restWords: 'Let my staff choose' }, ask, decidesOf(state).who.cut, end);
    else end();
  }

  /** Run a draft move: save it, then finish and leave when the last pick is in. */
  function act(move: (s: FranchiseState) => FranchiseState, label: string): void {
    if (busy) return;
    busy = true;
    status.textContent = label;
    // Let the label paint before a long sim runs.
    window.setTimeout(() => {
      try {
        state = move(state);
        note = '';
      } catch (e) { note = (e as Error).message; }
      // Moves tapped while it ran (Move to… on a card), saved with its result.
      const waiting = queued;
      queued = [];
      if (waiting.length) try { relist(waiting); } catch (e) { note = (e as Error).message; }
      busy = false;
      if (isDraftDone(draft()) && o.complete) { status.textContent = 'Draft complete.'; o.complete(state); return; }
      if (isDraftDone(draft())) {
        ended();
        return;
      }
      void o.save(state).catch((e: Error) => { note = e.message; drawStatus(); });
      draw();
    }, 0);
  }

  /** One tap: select him and open his card, which steps through `list` (the table as shown, or the My team sheet). */
  function openPlayer(row: number, list: () => ArrayLike<number>): void {
    cardList = list;
    const here: (typeof openCards)[number] = { redraw: null };
    openCards.push(here);
    openCard({
      table, host: root, open: (r) => openPlayer(r, list), inCompare: () => false, toggleCompare: () => undefined, list,
      onShow: (r) => { selected = table.players[r]?.id ?? null; drawSelection(); },
      actions: (r, redraw) => { here.redraw = redraw; return cardActions(r); },
      onClose: () => { openCards.splice(openCards.indexOf(here), 1); },
    }, row);
  }

  /** Draft and ☆ on a card. */
  function cardActions(row: number): Node[] {
    const p = table.players[row]!, d = draft(), c = onTheClock(d), mine = c?.teamId === me;
    const ours = !availablePlayers(d).includes(p.id);
    const label = ours ? (isMine(p.id) ? 'Your team' : 'Taken') : mine ? `Draft ${p.lastName}` : 'Draft';
    const b = chip(label, false, () => act((s) => makePick(s, p.id), `Drafting ${fullName(p)}…`), 'dr-cdraft');
    b.disabled = !mine || ours || busy;
    if (!ours && !mine) b.title = 'Wait for your pick, or sim to it.';
    if (ours) return [b];
    const on = watching.has(p.id);
    const w = chip(on ? '★ Watching' : '☆ Watch', on, () => watch(p.id), 'watch');
    w.setAttribute('aria-label', on ? 'Remove from watchlist' : 'Add to watchlist');
    return [b, w, ...interviewChip(p.id)];
  }

  /** Interview on a prospect's card: one tap spends it, and "Who he is" below says what he told you. */
  function interviewChip(id: PlayerId): Node[] {
    const now = interviewsNow(state);
    if (!now) return [];
    const seen = now.held.includes(id);
    const c = chip(seen ? DRAFT_WORDS.interviewed : now.left ? DRAFT_WORDS.interview(now.left) : DRAFT_WORDS.interviewsGone, seen, () => talkTo(id), 'talk');
    c.disabled = seen || !canInterview(state, id);
    return [c];
  }

  /** Spend an interview; saved at once. */
  function talkTo(id: PlayerId): void {
    // A finished draft is being saved: nothing more goes on the room's own copy.
    if (busy || isDraftDone(draft())) return;
    const next = interview(state, id);
    if (next === state) return;
    state = next;
    note = '';
    void o.save(state).catch((e: Error) => { note = e.message; drawStatus(); });
    drawInterviews();
    drawStatus();
    cardRedraw();
    // What he told you is further down his card: go there.
    root.querySelector('.xs:last-of-type .xc-who')?.scrollIntoView({ block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }

  const talkBtn = el('button', { className: 'dr-ghost dr-talkbtn', onClick: () => interviewSheet() });
  function drawInterviews(): void {
    const now = interviewsNow(state);
    talkBtn.hidden = !now;
    if (now) talkBtn.textContent = DRAFT_WORDS.interviews(now.left);
  }

  /** The men you interviewed in this draft, side by side; tap one for his card. */
  function interviewSheet(): void {
    const now = interviewsNow(state);
    if (!now) return;
    const s = openSheet(root, 'Interviews'), byPlayer = new Map(draft().picks.map((p) => [p.playerId, p] as const));
    const rows = now.held.flatMap((id) => rowOf.get(id) ?? []);
    add(s.body,
      el('p', { className: 'dr-tm-sum', text: DRAFT_WORDS.interviewsLeft(now.left) }),
      el('p', { className: 'dr-tm-sum', text: DRAFT_WORDS.interviewsAbout }),
      now.held.length ? el('div', { className: 'dr-talks' }, now.held.map((id) => {
        const p = state.players[id]!, row = rowOf.get(id), pick = byPlayer.get(id), type = typeRead(state, id), who = characterIn(state, id);
        return el('button', { className: 'dr-talk', onClick: () => { if (row !== undefined) openPlayer(row, () => rows); } }, [
          el('b', { text: `${p.position} ${fullName(p)}` }),
          el('span', { text: [row !== undefined ? `Ovr ${display(table, 'ovr', row)} · Pot ${display(table, 'pot', row)}` : '', pick ? `#${pick.no} ${pick.teamId === me ? 'you' : abbr.get(pick.teamId) ?? pick.teamId}` : ''].filter(Boolean).join(' · ') }),
          el('span', { text: [who ? wordsOf('workEthic', who.character.workEthic) : '', type ? `Probably ${type.words}` : ''].filter(Boolean).map((x) => `${x}.`).join(' ') }),
        ]);
      })) : el('p', { className: 'muted', text: DRAFT_WORDS.interviewsNone }));
  }

  function drawClock(): void {
    const d = draft(), c = onTheClock(d)!, mine = c.teamId === me;
    title.textContent = `${d.year} ${d.kind === 'full' ? 'full draft' : 'draft'} · Round ${c.round}`;
    const next = me ? picksLeft(d, me) : [];
    const sub = mine ? `Pick ${c.no} of ${d.order.length}. Choose a player below.`
      : next.length ? `Pick ${c.no} of ${d.order.length}. Your next pick: #${next[0]} (in ${next[0]! - c.no}).`
      : `Pick ${c.no} of ${d.order.length}. You have no picks left.`;
    clock.className = `dr-clock${mine ? ' mine' : ''}`;
    clock.replaceChildren(el('b', { text: mine ? "You're on the clock" : `${nameOf.get(c.teamId) ?? c.teamId} on the clock` }), el('span', { text: sub }));
    const last = d.picks.slice(-DEFAULT_DRAFT_CONFIG.recentPicks).reverse();
    recent.replaceChildren(...(last.length ? last.map((p) => el('span', { className: `dr-pick${p.teamId === me ? ' mine' : ''}`, text: pickText(p.no, p.teamId, p.playerId) })) : [el('span', { className: 'muted', text: 'No picks yet.' })]));
  }

  function drawChips(): void {
    const picked = pickedPositions(view);
    chips.replaceChildren(
      chip('Show mine', showMine, () => { showMine = !showMine; drawChips(); drawRows(); }, 'mine'),
      chip(`★ Watchlist${watching.size ? ` ${watching.size}` : ''}`, watchOnly, () => { watchOnly = !watchOnly; drawChips(); drawRows(); }, 'watch'),
      chip('All', picked.length === 0, () => apply({ ...view, filters: view.filters.filter((f) => f.col !== 'pos') })),
      ...EXPLORE_UI.quickPositions.map((p) => chip(p, picked.includes(p), () => apply(togglePosition(view, p)))),
    );
  }

  function drawSelection(): void {
    const d = draft(), c = onTheClock(d)!, mine = c.teamId === me;
    const avail = new Set(availablePlayers(d));
    if (selected && !roomListed(d, me, rosterIds, showMine).has(selected)) selected = null;
    if (!selected && mine && suggests) selected = suggestPick(state);
    const p = selected ? state.players[selected] : undefined;
    if (!p) { selBox.replaceChildren(el('span', { className: 'muted', text: 'Tap a player for his card.' })); return; }
    const row = rowOf.get(p.id), ours = !avail.has(p.id);
    const draftBtn = el('button', { className: 'dr-draft', text: mine ? `Draft ${p.lastName}` : 'Draft', onClick: () => act((s) => makePick(s, p.id), `Drafting ${fullName(p)}…`) });
    draftBtn.disabled = !mine || ours;
    if (ours) draftBtn.textContent = 'Your team';
    else if (!mine) draftBtn.title = 'Wait for your pick, or sim to it.';
    const txt = el('button', { className: 'dr-sel-txt', onClick: () => { if (row !== undefined) openPlayer(row, () => shown); } }, [
      el('b', { text: `${p.position} ${fullName(p)}` }),
      el('span', { text: `${state.clock.year - p.birthYear} yrs · ${row !== undefined ? `Ovr ${display(table, 'ovr', row)} · Pot ${display(table, 'pot', row)}` : ''}${mine && suggests && selected === suggestPick(state) ? ' · Suggested' : ''}` }),
    ]);
    txt.setAttribute('aria-label', `${fullName(p)}: open his card`);
    selBox.replaceChildren(
      txt,
      ...(ours ? [] : [el('button', { className: `dr-ghost dr-watch${watching.has(p.id) ? ' on' : ''}`, text: watching.has(p.id) ? '★' : '☆', onClick: () => watch(p.id) })]).map((b) => { b.setAttribute('aria-label', watching.has(p.id) ? 'Remove from watchlist' : 'Add to watchlist'); return b; }),
      draftBtn,
    );
  }

  function drawStatus(): void { status.textContent = note; }

  function apply(v: View): void {
    view = v;
    drawChips();
    drawRows();
  }

  function drawRows(): void {
    const r: ViewResult = runView(table, view), avail = new Set(availablePlayers(draft()));
    myTaken = new Set(me ? picksOf(draft(), me).map((p) => p.playerId) : []);
    const listed = roomListed(draft(), me, rosterIds, showMine);
    shown = Uint32Array.from([...r.rows].filter((i) => {
      const id = table.players[i]!.id;
      return watchOnly ? watching.has(id) && avail.has(id) : listed.has(id);
    }));
    grid.show({ ...r, rows: shown }, view.sort?.by === 'col' ? view.sort : null, view.scope);
  }

  /** Watch or unwatch a prospect; saved at once. */
  function watch(id: PlayerId): void {
    if (isDraftDone(draft())) return;
    const next = toggleWatch(state, id);
    if (next === state) { note = `Your watchlist is full (${DEFAULT_DRAFT_CONFIG.watchMax}).`; drawStatus(); return; }
    state = next;
    watching = new Set(watchlistOf(state));
    note = '';
    void o.save(state).catch((e: Error) => { note = e.message; drawStatus(); });
    drawChips();
    drawRows();
    drawSelection();
    drawStatus();
    cardRedraw();
  }

  /** Every watched player: still available, or the pick that took him. */
  function watchSheet(): void {
    const s = openSheet(root, 'Watchlist');
    const d = draft(), byPlayer = new Map(d.picks.map((p) => [p.playerId, p] as const)), ids = watchlistOf(state);
    add(s.body, ids.length
      ? el('ol', { className: 'dr-mine' }, ids.map((id) => {
        const p = state.players[id]!, pick = byPlayer.get(id);
        const where = pick ? `#${pick.no} ${pick.teamId === me ? 'you' : abbr.get(pick.teamId) ?? pick.teamId}` : d.pool.includes(id) ? 'available' : 'not in this draft';
        return el('li', { className: pick?.teamId === me ? 'mine' : '', text: `${p.position} ${fullName(p)} · ${where}` });
      }))
      : el('p', { className: 'muted', text: 'Nobody yet. Open a prospect\'s card and tap ☆ Watch.' }));
  }

  function myPicks(): void {
    const s = openSheet(root, 'Your picks');
    const mine = me ? picksOf(draft(), me) : [];
    add(s.body, mine.length
      ? el('ol', { className: 'dr-mine' }, mine.map((p) => el('li', { text: `Round ${p.round}, #${p.no}: ${state.players[p.playerId]!.position} ${fullName(state.players[p.playerId]!)}` })))
      : el('p', { className: 'muted', text: 'No picks yet.' }));
  }

  /** Who goes when the draft ends, worked out by the draft's own cut (`draftCuts`). */
  function cutLines(): HTMLElement[] {
    if (!me || draft().kind !== 'rookie') return [];
    const keep = DEFAULT_ROSTER_CONFIG.activeMax;
    // Cuts are his to make: his staff's list isn't what happens.
    if (decidesOf(state).who.cut !== 'staff') return [el('p', { className: 'dr-tm-sum', text: DRAFT_WORDS.yours(keep, (state.rosters[me]?.active.length ?? 0) + picksOf(draft(), me).length - keep) })];
    const c = draftCuts(state, me);
    // Your picks are counted, not named: which of them would go tells more than the league knows of them (known.ts).
    const picked = new Set(picksOf(draft(), me).map((p) => p.playerId));
    const names = (ids: readonly PlayerId[]): string => {
      const mine = ids.filter((id) => picked.has(id)).length;
      return [...ids.filter((id) => !picked.has(id)).map((id) => { const p = state.players[id]!; return `${p.position} ${p.firstName[0] ?? ''}. ${p.lastName}`; }), ...(mine ? [DRAFT_WORDS.picks(mine)] : [])].join(', ');
    };
    if (!c.released.length && !c.practice.length) return [el('p', { className: 'dr-tm-sum', text: DRAFT_WORDS.none(keep) })];
    return [el('p', { className: 'dr-tm-sum', text: DRAFT_WORDS.cuts(keep) }), el('ul', { className: 'dr-cuts' }, [
      ...(c.released.length ? [el('li', { text: `${DRAFT_WORDS.released}: ${names(c.released)}` })] : []),
      ...(c.practice.length ? [el('li', { text: `${DRAFT_WORDS.practice}: ${names(c.practice)}` })] : []),
    ])];
  }

  /**
   * Your team: the active roster by position with this draft's picks, and what is short (the same need marks the AI
   * boards use). Tap a player for his card; it swipes through this list.
   */
  function myTeam(): void {
    const s = openSheet(root, 'My team');
    if (!me) { add(s.body, el('p', { className: 'muted', text: 'You have no team in this league.' })); return; }
    const picked = picksOf(draft(), me).map((p) => p.playerId), needs = teamNeeds(state, me, picked);
    const order: number[] = [];
    const who = (id: PlayerId, pick: boolean): HTMLElement => {
      const p = state.players[id]!, row = rowOf.get(id);
      if (row !== undefined) order.push(row);
      return el('button', { className: `dr-tm-p${pick ? ' pick' : ''}`, onClick: () => { if (row !== undefined) openPlayer(row, () => order); } }, [
        facePortrait(id, 'row'), el('span', { className: 'dr-tm-n', text: `${p.firstName[0] ?? ''}. ${p.lastName}` }),
        el('span', { className: 'dr-tm-t', text: pick ? 'Drafted' : `${state.clock.year - p.birthYear} yrs` }),
        el('b', { text: row !== undefined ? display(table, 'ovr', row) : '' }),
      ]);
    };
    const line = needsLine(needs);
    add(s.body,
      el('p', { className: 'dr-tm-sum', text: `${state.rosters[me]?.active.length ?? 0} on the roster, ${picked.length} drafted. ${line || 'No position short.'}` }),
      ...cutLines(),
      el('div', { className: 'dr-tm' }, needs.map((n) => el('section', { className: `dr-tm-g ${n.level}` }, [
        el('header', {}, [
          el('b', { text: n.position }),
          el('span', { text: `${n.count}${n.picks.length ? ` (${n.picks.length} new)` : ''} of ${n.target}${Number.isNaN(n.starters) ? '' : ` · starters ${Math.round(n.starters)}, ${rankText(n.rank, n.teams)}`}` }),
          el('em', { text: NEED_WORDS[n.level] }),
        ]),
        ...n.picks.map((id) => who(id, true)),
        ...n.roster.map((id) => who(id, false)),
      ]))),
    );
  }

  function draw(): void {
    labelTaken();
    drawClock();
    drawRows();
    drawSelection();
    drawStatus();
    cardRedraw();
  }

  const simN = (): number => Math.max(1, Math.min(DRAFT_UI.simNMax, Math.floor(Number(nInput.value) || 1)));
  let typing = 0;
  search.addEventListener('input', () => { window.clearTimeout(typing); typing = window.setTimeout(() => apply(setSearch(view, search.value)), EXPLORE_UI.searchDelayMs); });

  add(root,
    el('header', { className: 'xp-top' }, [
      el('button', { className: 'x-ib', text: '‹', onClick: () => { if (!busy) o.onLeave(); } }),
      el('div', { className: 'xp-title' }, [el('span', { className: 'muted', text: 'Draft room' }), title]),
      talkBtn,
    ]),
    // Your side of the room: the roster with its needs, your picks, your watchlist (each a sheet).
    el('div', { className: 'dr-mybar' }, [
      el('button', { className: 'dr-ghost', text: 'My team', onClick: myTeam }),
      el('button', { className: 'dr-ghost', text: 'My picks', onClick: myPicks }),
      el('button', { className: 'dr-ghost dr-watch', text: '★ Watchlist', onClick: watchSheet }),
      ...(o.report ? [el('button', { className: 'dr-ghost', text: 'What’s working', onClick: () => { if (!busy) o.report!(state); } })] : []),
    ]),
    clock,
    recent,
    el('div', { className: 'dr-sim' }, [
      el('span', { className: 'dr-sim-label', text: 'Sim' }),
      el('button', { text: 'To my pick', onClick: () => act(simToUserPick, 'Simming to your pick…') }),
      el('button', { text: 'Round', onClick: () => act(simRound, 'Simming the round…') }),
      el('span', { className: 'dr-n' }, [nInput, el('button', { text: 'Picks', onClick: () => act((s) => simPicks(s, simN()), `Simming ${simN()} picks…`) })]),
      el('button', { text: 'To end', onClick: () => act(simRest, 'Simming the rest of the draft…') }),
    ]),
    ...(me ? [el('p', { className: 'dr-simnote', text: DRAFT_WORDS.sim })] : []),
    status,
    el('div', { className: 'xp-search' }, [search]),
    chips,
    grid.root,
    el('footer', { className: 'xp-bar dr-bar' }, [selBox]),
  );
  // Left at the cuts after the last pick: back to them.
  if (isDraftDone(d0) && !o.complete) { ended(); return; }
  render(root);
  drawInterviews();
  apply(view);
  draw();
}
