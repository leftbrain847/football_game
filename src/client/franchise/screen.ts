/**
 * Franchise screens: the save slots, a new franchise (pick your team), the team home (roster, play a game, save),
 * and export / import as copy-paste text. Logic lives in src/franchise; storage in ./store.ts.
 */
import {
  ageOf, deriveSeed, fullName, generateFranchise, matchLineups, overall, POSITIONS, readSave, writeSave, type FranchiseState,
} from '../../franchise';
import { generateLeague, teamName, type TeamSpec } from '../../teams';
import { runGame } from '../game/screen';
import { el, render } from '../ui';
import { facePortrait, setFaceSource } from '../faces';
import { deleteSlot, exportSlot, freeSlot, listSlots, loadFranchise, openSaves, saveFranchise, type SaveBackend } from './store';
import './franchise.css';

const randomSeed = (): number => crypto.getRandomValues(new Uint32Array(1))[0] ?? 1;
const nowIso = (): string => new Date().toISOString();
const PHASE_WORDS: Record<string, string> = { preseason: 'Preseason', regular_season: 'Regular season', postseason: 'Postseason', offseason: 'Offseason', draft: 'Draft', free_agency: 'Free agency' };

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
    el('span', { className: 'fr-slot-sub', text: `${e.meta.teamName || 'No team'} · ${e.meta.year} ${PHASE_WORDS[e.meta.phase] ?? e.meta.phase}` }),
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
      el('button', { text: 'New franchise', onClick: () => showNew(onExit) }),
      el('button', { text: 'Import', className: 'ghost', onClick: () => showImport(onExit) }),
    ]),
    list.length ? el('div', { className: 'fr-slots' }, slots) : el('p', { className: 'muted', text: 'No saved franchises yet.' }),
    err,
  );
}

/** Pick the team you'll run in a new, freshly generated league. */
function showNew(onExit: () => void): void {
  const seed = randomSeed(), league = generateLeague(deriveSeed(seed, 'league'));
  const pickTeam = (t: TeamSpec) => () => {
    const state = generateFranchise(seed, { leagueSpec: league, userTeamId: t.id });
    showHome(state, null, onExit, []);
  };
  page(() => void showFranchises(onExit), 'Back',
    el('h1', { text: 'New franchise' }),
    el('p', { className: 'muted', text: `${league.name}, ${league.season}. Pick the team you'll run.` }),
    el('div', { className: 'team-list pick-list' }, league.teams.map((t) => el('button', { className: 'team-btn', onClick: pickTeam(t) }, [
      el('span', { className: 'team-btn-name', text: teamName(t) }), el('span', { className: 'team-btn-abbr', text: t.abbreviation }),
    ]))),
  );
}

/** Your team: the roster, play a game, save, export. `slot` null = not saved yet. */
function showHome(state: FranchiseState, slot: string | null, onExit: () => void, notes: string[]): void {
  setFaceSource(state);
  const team = state.league.teams.find((t) => t.id === state.userTeamId) ?? state.league.teams[0]!;
  const status = el('p', { className: 'fr-note', text: notes.join(' ') });
  const roster = state.rosters[team.id]!;
  const rows = roster.active
    .map((id) => state.players[id]!)
    .sort((a, b) => POSITIONS.indexOf(a.position) - POSITIONS.indexOf(b.position) || overall(b) - overall(a))
    .map((p) => el('tr', {}, [
      el('td', { className: 'fr-face' }, [facePortrait(p.id, 'row')]), el('td', { text: p.position }), el('td', { className: 'fr-num', text: String(p.jersey) }), el('td', { text: fullName(p) }),
      el('td', { className: 'fr-num', text: String(ageOf(p, state.clock.year)) }), el('td', { className: 'fr-num', text: String(overall(p)) }),
    ]));
  const save = async (): Promise<void> => {
    try {
      const b = await saves();
      slot = await saveFranchise(b, slot, state, teamName(team), nowIso());
      status.textContent = 'Saved.';
    } catch (e) { status.textContent = (e as Error).message; }
  };
  const play = (): void => {
    const others = state.league.teams.filter((t) => t.id !== team.id);
    page(() => showHome(state, slot, onExit, []), team.abbreviation,
      el('h1', { text: 'Pick the opponent' }),
      el('div', { className: 'team-list pick-list' }, others.map((o) => el('button', {
        className: 'team-btn',
        onClick: () => runGame(team, o, () => showHome(state, slot, onExit, []), { lineups: matchLineups(state, team.id, o.id) }),
      }, [el('span', { className: 'team-btn-name', text: teamName(o) }), el('span', { className: 'team-btn-abbr', text: o.abbreviation })]))),
    );
  };
  page(() => void showFranchises(onExit), 'Franchises',
    el('h1', { text: teamName(team) }),
    el('p', { className: 'muted', text: `${state.league.name} · ${state.clock.year} ${PHASE_WORDS[state.clock.phase] ?? state.clock.phase} · ${roster.active.length} players` }),
    el('div', { className: 'row' }, [
      el('button', { text: 'Play a game', onClick: play }),
      el('button', { text: slot ? 'Save' : 'Save to a slot', className: 'ghost', onClick: () => void save() }),
      el('button', { text: 'Export', className: 'ghost', onClick: () => showExport(writeText(state, team), () => showHome(state, slot, onExit, [])) }),
    ]),
    status,
    el('table', { className: 'fr-roster' }, [
      el('thead', {}, [el('tr', {}, ['', 'Pos', '#', 'Name', 'Age', 'Ovr'].map((h) => el('th', { text: h })))]),
      el('tbody', {}, rows),
    ]),
  );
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
