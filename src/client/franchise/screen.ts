/**
 * Franchise screens: the save slots, a new franchise (pick your team, saved at once), the team hub (./hub.ts),
 * and export / import as copy-paste text. Logic lives in src/franchise; storage in ./store.ts.
 */
import { deriveSeed, draftOf, readSave, startFranchise, writeSave, type FranchiseState, type StartMode } from '../../franchise';
import { generateLeague, teamName, type TeamSpec } from '../../teams';
import { el, render } from '../ui';
import { openDraftRoom } from './draft';
import { phaseWord, showHub } from './hub';
import { deleteSlot, exportSlot, freeSlot, listSlots, loadFranchise, openSaves, saveFranchise, type SaveBackend } from './store';
import './franchise.css';

const randomSeed = (): number => crypto.getRandomValues(new Uint32Array(1))[0] ?? 1;
const nowIso = (): string => new Date().toISOString();

let backend: SaveBackend | null = null;
const saves = async (): Promise<SaveBackend> => (backend ??= await openSaves());

function page(back: () => void, backLabel: string, ...children: Node[]): void {
  render(el('main', { className: 'menu' }, [el('div', { className: 'row' }, [el('button', { text: `‹ ${backLabel}`, className: 'ghost', onClick: back })]), ...children]));
}

/** The save slots. */
export async function showFranchises(onExit: () => void): Promise<void> {
  const b = await saves(), list = await listSlots(b);
  const where = b.kind === 'memory' ? 'This browser keeps no saves: export to keep your franchise.' : b.kind === 'localstorage' ? 'Saved in this browser (limited room: a slot or two).' : 'Saved on this device.';
  const err = el('p', { className: 'fr-error' });
  const slots = list.map((e) => el('div', { className: 'fr-slot' }, [
    el('span', { className: 'fr-slot-name', text: e.meta.name }),
    el('span', { className: 'fr-slot-sub', text: `${e.meta.teamName || 'No team'} · ${e.meta.year} ${phaseWord(e.meta.phase)}` }),
    el('div', { className: 'row' }, [
      el('button', { text: 'Load', onClick: () => void (async () => { const r = await loadFranchise(b, e.slot); if (r.ok) showHome(r.state, e.slot, onExit, r.notes); else err.textContent = r.error; })() }),
      el('button', { text: 'Export', className: 'ghost', onClick: () => void (async () => { const t = await exportSlot(b, e.slot); if (t) showExport(t, () => void showFranchises(onExit)); })() }),
      el('button', { text: 'Delete', className: 'ghost', onClick: () => void (async () => { if (confirm(`Delete "${e.meta.name}"?`)) { await deleteSlot(b, e.slot); await showFranchises(onExit); } })() }),
    ]),
  ]));
  page(onExit, 'Menu',
    el('h1', { text: 'Franchise' }),
    el('p', { className: 'fr-note', text: where }),
    el('div', { className: 'row' }, [
      el('button', { text: 'New franchise', onClick: () => showStart(onExit) }),
      el('button', { text: 'Import', className: 'ghost', onClick: () => showImport(onExit) }),
    ]),
    list.length ? el('div', { className: 'fr-slots' }, slots) : el('p', { className: 'muted', text: 'No saved franchises yet.' }),
    err,
  );
}

/** The three ways to start a franchise (src/franchise/draft/start.ts). */
const STARTS: readonly { mode: StartMode; title: string; blurb: string }[] = [
  { mode: 'post_draft', title: 'Preseason', blurb: 'Full rosters, straight into the preseason. The draft has already happened.' },
  { mode: 'pre_draft', title: 'Before the draft', blurb: 'Full rosters and a new rookie class. Seven rounds, weakest team first.' },
  { mode: 'full_draft', title: 'Full draft', blurb: 'Nobody has a team yet. Every player is in one pool and every team drafts a whole roster, snake order.' },
];

/** How the new franchise starts. */
function showStart(onExit: () => void): void {
  page(() => void showFranchises(onExit), 'Back',
    el('h1', { text: 'New franchise' }),
    el('p', { className: 'muted', text: 'How do you want to start?' }),
    el('div', { className: 'fr-starts' }, STARTS.map((s) => el('button', { className: 'fr-tile ghost', onClick: () => showNew(onExit, s.mode) }, [el('b', { text: s.title }), el('span', { text: s.blurb })]))),
  );
}

/** Pick the team you'll run in a new, freshly generated league. */
function showNew(onExit: () => void, mode: StartMode): void {
  const seed = randomSeed(), league = generateLeague(deriveSeed(seed, 'league'));
  const pickTeam = (t: TeamSpec) => () => {
    const state = startFranchise(seed, mode, { leagueSpec: league, userTeamId: t.id });
    // Saved at once, so depth chart edits, views and trades have a slot to land in.
    void (async () => {
      const b = await saves(), free = freeSlot(await listSlots(b));
      let slot: string | null = null, note = 'Not saved yet: every slot is full (Save to a slot after deleting one).';
      if (free) try { slot = await saveFranchise(b, free, state, teamName(t), nowIso()); note = 'Saved.'; } catch (e) { note = (e as Error).message; }
      showHome(state, slot, onExit, [note]);
    })();
  };
  page(() => showStart(onExit), 'Back',
    el('h1', { text: 'New franchise' }),
    el('p', { className: 'muted', text: `${league.name}, ${league.season}. Pick the team you'll run.` }),
    el('div', { className: 'team-list pick-list' }, league.teams.map((t) => el('button', { className: 'team-btn', onClick: pickTeam(t) }, [
      el('span', { className: 'team-btn-name', text: teamName(t) }), el('span', { className: 'team-btn-abbr', text: t.abbreviation }),
    ]))),
  );
}

/** Your team's hub (./hub.ts), or the draft room while a draft is on (it opens the hub when the draft ends). */
function showHome(state: FranchiseState, slot: string | null, onExit: () => void, notes: string[]): void {
  const team = state.league.teams.find((t) => t.id === state.userTeamId) ?? state.league.teams[0]!;
  if (draftOf(state)) {
    let at = slot;
    const save = async (s: FranchiseState): Promise<void> => { at = await saveFranchise(await saves(), at, s, teamName(team), nowIso()); };
    openDraftRoom(state, { save, onLeave: () => void showFranchises(onExit), onDone: (s) => showHome(s, at, onExit, ['Draft complete.']) });
    return;
  }
  showHub(state, slot, { onBack: () => void showFranchises(onExit), onExport: (s, back) => showExport(writeText(s, team), back), notes });
}

/** The franchise as save text: exactly what a slot would hold. */
const writeText = (state: FranchiseState, team: TeamSpec): string => writeSave(state, teamName(team), nowIso());

/** Export: the save as text to copy (downloads can be blocked in some viewers). */
function showExport(text: string, back: () => void): void {
  const area = el('textarea', { className: 'fr-text' });
  area.readOnly = true;
  area.value = text;
  const say = el('p', { className: 'fr-note', text: `${Math.round(text.length / 1024)} KB. Copy it somewhere safe; Import reads it back.` });
  page(back, 'Back',
    el('h1', { text: 'Export franchise' }),
    say,
    el('div', { className: 'row' }, [
      el('button', { text: 'Copy', onClick: () => void navigator.clipboard?.writeText(text).then(() => { say.textContent = 'Copied.'; }, () => { area.select(); say.textContent = 'The clipboard is blocked: the text is selected, copy it by hand.'; }) }),
      el('button', { text: 'Select all', className: 'ghost', onClick: () => { area.focus(); area.select(); } }),
    ]),
    area,
  );
}

/** Import: paste save text; it's checked before anything is saved. */
function showImport(onExit: () => void): void {
  const area = el('textarea', { className: 'fr-text' });
  area.placeholder = 'Paste an exported franchise here';
  const say = el('p', { className: 'fr-error' });
  const go = async (): Promise<void> => {
    const r = readSave(area.value);
    if (!r.ok) { say.textContent = r.error; return; }
    const b = await saves();
    if (!freeSlot(await listSlots(b))) { say.textContent = 'All save slots are full: delete one first.'; return; }
    try {
      const slot = await saveFranchise(b, null, r.state, r.meta.name, nowIso());
      showHome(r.state, slot, onExit, ['Imported.', ...r.notes]);
    } catch (e) { say.textContent = (e as Error).message; }
  };
  page(() => void showFranchises(onExit), 'Back',
    el('h1', { text: 'Import franchise' }),
    area,
    el('div', { className: 'row' }, [el('button', { text: 'Import', onClick: () => void go() })]),
    say,
  );
}
