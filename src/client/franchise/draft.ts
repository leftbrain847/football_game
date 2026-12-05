/**
 * The draft room (phone first): who is on the clock, the latest picks, sim controls usable at any moment (to my pick,
 * one round, N picks, the rest), and the players still available in the league explorer's table with its search and
 * position chips. Tap a player to select him; Draft takes him when you're on the clock, Card opens his explorer card.
 * The "My team" chip puts your roster and this draft's picks in the same table (marked as yours, same columns and
 * sort), so each prospect sits next to the players he would compete with. ☆ puts the selected prospect on your
 * watchlist (src/franchise/draft/watch.ts, kept in the save); the Watchlist chip shows only them, and the Watchlist
 * sheet lists every watched player with where he went.
 *
 * Every pick and sim is saved at once (the draft lives in the franchise save), so leaving and coming back resumes at
 * the same pick. When the last pick is in, the draft is finished (rosters, cuts, depth charts) and the hub opens.
 * Logic lives in src/franchise/draft; this screen only calls it.
 */
import {
  availablePlayers, DEFAULT_DRAFT_CONFIG, draftOf, finishDraft, fullName, isDraftDone, isWatched, makePick, onTheClock, picksLeft, picksOf, simPicks, simRest,
  simRound, simToUserPick, suggestPick, toggleWatch, watchlistOf, type FranchiseState, type PlayerId,
} from '../../franchise';
import { buildTable, display, PRESETS, runView, sourceFromFranchise, type View, type ViewResult } from '../../franchise/explore';
import { teamName } from '../../teams';
import { openCard } from '../explore/card';
import { add, chip, input, openSheet } from '../explore/dom';
import { pickedPositions, setSearch, togglePosition } from '../explore/edit';
import { createGrid } from '../explore/grid';
import { registerExploreHooks } from '../explore/hooks';
import { EXPLORE_UI, nextSort } from '../explore/layout';
import { facePortrait, setFaceSource } from '../faces';
import { el, render } from '../ui';
import '../explore/explore.css';
import './franchise.css';

/** Draft room settings. */
export const DRAFT_UI = {
  /** Columns of the available-players table. */
  columns: ['pos', 'age', 'ovr', 'pot', 'height', 'weight', 'speed', 'strength', 'bestPos'],
  /** Default for "Sim N picks". */
  simN: 10,
  /** Most picks one "Sim N" may ask for. */
  simNMax: 2000,
  /** "My team" on when the room opens: your roster and picks in the table beside the prospects. */
  showMine: true,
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
}

const BASE_VIEW: View = { ...PRESETS[0]!.view, name: 'Available', columns: DRAFT_UI.columns, filters: [], sort: { by: 'col', col: 'ovr', dir: 'desc' } };

export function openDraftRoom(initial: FranchiseState, o: DraftRoomOptions): void {
  let state = initial, view = BASE_VIEW, selected: PlayerId | null = null, busy = false, note = '', showMine = DRAFT_UI.showMine, watchOnly = false;
  const d0 = draftOf(state);
  if (!d0) { o.onDone(state); return; }
  const me = state.userTeamId;
  const abbr = new Map(state.league.teams.map((t) => [t.id, t.abbreviation] as const));
  const nameOf = new Map(state.league.teams.map((t) => [t.id, teamName(t)] as const));

  // One table over the pool and the user's roster, built once; drafted players are filtered out of its rows (the
  // user's own picks stay, shown with the roster).
  const r0 = me ? state.rosters[me] : undefined;
  const rosterIds = new Set(r0 ? [...r0.active, ...r0.practice, ...r0.reserve] : []);
  const table = buildTable({ ...sourceFromFranchise(state), players: [...d0.pool, ...[...rosterIds].filter((id) => !d0.pool.includes(id))].map((id) => state.players[id]!) });
  const rowOf = new Map(table.players.map((p, r) => [p.id, r] as const));
  setFaceSource(state);
  registerExploreHooks({ franchise: () => state, face: (p, size) => facePortrait(p.id, size), tradeFor: undefined, moveTo: undefined });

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
    open: (r) => { selected = table.players[r]?.id ?? null; drawSelection(); },
    sort: (c) => apply({ ...view, sort: { by: 'col', ...nextSort(view.sort?.by === 'col' ? view.sort : null, c) } }),
    filter: () => undefined,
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
      busy = false;
      if (isDraftDone(draft())) {
        const done = finishDraft(state);
        status.textContent = 'Draft complete. Setting rosters…';
        void o.save(done).catch(() => undefined).finally(() => o.onDone(done));
        return;
      }
      void o.save(state).catch((e: Error) => { note = e.message; drawStatus(); });
      draw();
    }, 0);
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
      chip('My team', showMine, () => { showMine = !showMine; drawChips(); drawRows(); }, 'mine'),
      chip(`★ Watchlist${watching.size ? ` ${watching.size}` : ''}`, watchOnly, () => { watchOnly = !watchOnly; drawChips(); drawRows(); }, 'watch'),
      chip('All', picked.length === 0, () => apply({ ...view, filters: view.filters.filter((f) => f.col !== 'pos') })),
      ...EXPLORE_UI.quickPositions.map((p) => chip(p, picked.includes(p), () => apply(togglePosition(view, p)))),
    );
  }

  function drawSelection(): void {
    const d = draft(), c = onTheClock(d)!, mine = c.teamId === me;
    const avail = new Set(availablePlayers(d));
    if (selected && !avail.has(selected) && !(showMine && isMine(selected))) selected = null;
    if (!selected && mine) selected = suggestPick(state);
    const p = selected ? state.players[selected] : undefined;
    if (!p) { selBox.replaceChildren(el('span', { className: 'muted', text: 'Tap a player to select him.' })); return; }
    const row = rowOf.get(p.id), ours = !avail.has(p.id);
    const draftBtn = el('button', { className: 'dr-draft', text: mine ? `Draft ${p.lastName}` : 'Draft', onClick: () => act((s) => makePick(s, p.id), `Drafting ${fullName(p)}…`) });
    draftBtn.disabled = !mine || ours;
    if (ours) draftBtn.textContent = 'Your team';
    else if (!mine) draftBtn.title = 'Wait for your pick, or sim to it.';
    selBox.replaceChildren(
      el('div', { className: 'dr-sel-txt' }, [
        el('b', { text: `${p.position} ${fullName(p)}` }),
        el('span', { text: `${state.clock.year - p.birthYear} yrs · ${row !== undefined ? `Ovr ${display(table, 'ovr', row)} · Pot ${display(table, 'pot', row)}` : ''}${mine && selected === suggestPick(state) ? ' · Suggested' : ''}` }),
      ]),
      ...(ours ? [] : [el('button', { className: `dr-ghost dr-watch${watching.has(p.id) ? ' on' : ''}`, text: watching.has(p.id) ? '★' : '☆', onClick: () => watch(p.id) })]).map((b) => { b.setAttribute('aria-label', watching.has(p.id) ? 'Remove from watchlist' : 'Add to watchlist'); return b; }),
      el('button', { className: 'dr-ghost', text: 'Card', onClick: () => { if (row !== undefined) openCard({ table, host: root, open: () => undefined, inCompare: () => false, toggleCompare: () => undefined }, row); } }),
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
    const rows = Uint32Array.from([...r.rows].filter((i) => {
      const id = table.players[i]!.id;
      return watchOnly ? watching.has(id) && avail.has(id) : avail.has(id) || (showMine && isMine(id));
    }));
    grid.show({ ...r, rows }, view.sort?.by === 'col' ? view.sort : null, view.scope);
  }

  /** Watch or unwatch a prospect; saved at once. */
  function watch(id: PlayerId): void {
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
      : el('p', { className: 'muted', text: 'Nobody yet. Select a prospect and tap ☆.' }));
  }

  function myPicks(): void {
    const s = openSheet(root, 'Your picks');
    const mine = me ? picksOf(draft(), me) : [];
    add(s.body, mine.length
      ? el('ol', { className: 'dr-mine' }, mine.map((p) => el('li', { text: `Round ${p.round}, #${p.no}: ${state.players[p.playerId]!.position} ${fullName(state.players[p.playerId]!)}` })))
      : el('p', { className: 'muted', text: 'No picks yet.' }));
  }

  function draw(): void {
    drawClock();
    drawRows();
    drawSelection();
    drawStatus();
  }

  const simN = (): number => Math.max(1, Math.min(DRAFT_UI.simNMax, Math.floor(Number(nInput.value) || 1)));
  let typing = 0;
  search.addEventListener('input', () => { window.clearTimeout(typing); typing = window.setTimeout(() => apply(setSearch(view, search.value)), EXPLORE_UI.searchDelayMs); });

  add(root,
    el('header', { className: 'xp-top' }, [
      el('button', { className: 'x-ib', text: '‹', onClick: () => { if (!busy) o.onLeave(); } }),
      el('div', { className: 'xp-title' }, [el('span', { className: 'muted', text: 'Draft room' }), title]),
      el('div', { className: 'dr-top-btns' }, [
        ((b: HTMLButtonElement) => { b.setAttribute('aria-label', 'Watchlist'); return b; })(el('button', { className: 'dr-ghost dr-watch', text: '★', onClick: watchSheet })),
        el('button', { className: 'dr-ghost', text: 'My picks', onClick: myPicks }),
        ...(o.report ? [el('button', { className: 'dr-ghost', text: 'What’s working', onClick: () => { if (!busy) o.report!(state); } })] : []),
      ]),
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
    status,
    el('div', { className: 'xp-search' }, [search]),
    chips,
    grid.root,
    el('footer', { className: 'xp-bar dr-bar' }, [selBox]),
  );
  render(root);
  apply(view);
  draw();
}
