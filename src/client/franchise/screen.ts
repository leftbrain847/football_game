/**
 * Franchise screens: the save slots, a new franchise (whose team, how it starts, its rules; saved as soon as it's made), the team hub (./hub.ts),
 * and export / import as copy-paste text. Logic lives in src/franchise; storage in ./store.ts.
 */
import { deriveSeed, draftOf, readSave, startFranchise, writeSave, type FranchiseState, type StartMode } from '../../franchise';
import { generateLeague, teamName, withTeamIn, type LeagueSpec, type TeamSpec } from '../../teams';
import { openEditor } from '../teams/editor';
import { loadTeams } from '../teams/store';
import { showChallenge } from '../challenge/screen';
import { CHALLENGE_UI } from '../challenge/history';
import { teamButton } from '../game/pick';
import { appBar, emptyState, hero, page, tile, toast } from '../kit';
import { el, render } from '../ui';
import { openDraftRoom } from './draft';
import { draftRoomReport, openLeagueSetup } from '../lab/setup';
import { phaseWord, showHub } from './hub';
import { deleteSlot, exportSlot, freeSlot, listSlots, loadFranchise, openSaves, saveFranchise, type SaveBackend, type SlotEntry } from './store';
import { markRoute, setShellFranchise } from '../shell/shell';
import { pageHeader, section, skeleton } from '../ds/components';
import { withNewDecides } from '../../league/decide';
import { dropAhead, learnAhead } from '../league/learn';
import { learningNow } from '../league/learn_first';
import { leagueSim } from '../league/job_app';
import { lookAhead, lookOnFile } from '../league/look_app';
import { worldKey } from '../../league/store/chunks';
import { tipBox } from '../tips/wait';
import './franchise.css';

const randomSeed = (): number => crypto.getRandomValues(new Uint32Array(1))[0] ?? 1;
const nowIso = (): string => new Date().toISOString();

let backend: SaveBackend | null = null;
const saves = async (): Promise<SaveBackend> => (backend ??= await openSaves());

/** A franchise page: the app bar (back, the "Franchise" kicker, a title), then the content. */
function show(back: () => void, backLabel: string, title: string, ...children: (Node | null)[]): void {
  render(page(appBar({ kicker: 'Franchise', title, back: { label: backLabel, onClick: back } }), children, 'fr'));
  window.scrollTo(0, 0);
}

/** A loading page while a franchise is built or read (both can take a few seconds on a phone): painted before the work starts. */
function loading(title: string, sub: string): Promise<void> {
  render(page(null, [pageHeader({ kicker: 'Franchise', title, sub }), skeleton(5, title), tipBox()], 'fr fr-loading'));
  return new Promise((done) => requestAnimationFrame(() => setTimeout(done, 0)));
}

/** Where a saved franchise is: "2027 Preseason", or the week a season part played is at, as its own page says. */
export const slotWhen = (e: SlotEntry): string => (e.next ? `${e.meta.year} season · ${e.next}` : `${e.meta.year} ${phaseWord(e.meta.phase)}`);

/** A franchise about to be deleted takes its Look ahead with it, copies and all. */
async function dropLookOf(b: SaveBackend, slot: string): Promise<void> {
  const look = lookOnFile();
  if (!look) return;
  const r = await loadFranchise(b, slot).catch(() => null);
  if (r?.ok && worldKey(r.state) === look.world) await lookAhead().drop().catch(() => undefined);
}

/** The save slots. */
export async function showFranchises(onExit: () => void): Promise<void> {
  // No franchise open: the first bar (shell/routes.ts), where League is this list.
  setShellFranchise(null);
  clearTimeout(aheadTimer);
  dropAhead();
  markRoute('league');
  const b = await saves(), list = await listSlots(b);
  const where = b.kind === 'memory' ? 'This browser can’t keep saves. Export your franchise to keep it.' : b.kind === 'localstorage' ? 'Saved in this browser, which has room for a slot or two.' : 'Saved on this device.';
  const slots = list.map((e) => {
    const sub = [e.meta.teamName && e.meta.teamName !== e.meta.name ? e.meta.teamName : '', slotWhen(e)].filter(Boolean).join(' · ');
    const load = el('button', { className: 'fr-slot-load', onClick: () => void (async () => { await loading(`Opening ${e.meta.name}`, 'Reading the save: rosters, history and the league.'); const r = await loadFranchise(b, e.slot); if (r.ok) showHome(r.state, e.slot, onExit, r.notes); else { await showFranchises(onExit); toast(r.error, 'bad', 5000); } })() }, [
      el('span', { className: 'ui-row-main' }, [el('span', { className: 'ui-row-title', text: e.meta.name }), el('span', { className: 'ui-row-sub', text: sub })]),
      el('span', { className: 'fr-slot-go', text: 'Continue ›' }),
    ]);
    return el('div', { className: 'fr-slot' }, [
      load,
      el('div', { className: 'fr-slot-tools' }, [
        el('button', { text: 'Export', className: 'ghost', onClick: () => void (async () => { const t = await exportSlot(b, e.slot); if (t) showExport(t, () => void showFranchises(onExit)); })() }),
        el('button', { text: 'Delete', className: 'ghost fr-danger', onClick: () => void (async () => { if (confirm(`Delete “${e.meta.name}”? This can’t be undone.`)) { await dropLookOf(b, e.slot); await deleteSlot(b, e.slot); toast('Franchise deleted.'); await showFranchises(onExit); } })() }),
      ]),
    ]);
  });
  show(onExit, 'Back to the menu', 'Your franchises',
    hero('Franchise', 'Run one team for as many seasons as you like. Draft, trade, set the depth chart, play the games.'),
    list.length ? el('div', { className: 'fr-slots' }, slots) : emptyState('+', 'No franchises yet', 'Start one and it’s saved here, ready to pick up any time.'),
    el('p', { className: 'ui-note fr-where', text: where }),
    el('div', { className: 'ui-actionbar' }, [
      el('button', { text: 'Import', className: 'ghost', onClick: () => showImport(onExit) }),
      el('button', { text: 'New franchise', onClick: () => showStart(onExit) }),
    ]),
  );
}

/** The three ways to start a franchise (src/franchise/draft/start.ts). */
const STARTS: readonly { mode: StartMode; title: string; blurb: string }[] = [
  { mode: 'post_draft', title: 'Preseason', blurb: 'Full rosters, straight into the preseason. The draft has already happened.' },
  { mode: 'pre_draft', title: 'Before the draft', blurb: 'Full rosters and a new rookie class. Seven rounds, weakest team first.' },
  { mode: 'full_draft', title: 'Full draft', blurb: 'Nobody has a team yet. Every player is in one pool and every team drafts a whole roster, snake order.' },
];

/** Words of the new-franchise steps. */
const NEW_WORDS = {
  title: 'New franchise',
  who: { title: 'Whose team?', sub: 'Every league is new: fresh teams, fresh players, nothing written in advance.' },
  takeOver: ['Take over a team', 'Pick one of the 32 in a freshly made league.'],
  create: ['Create a team', 'Name, colours, uniforms and stadium. It’s saved, then joins the league you start.'],
  yours: 'Your teams',
  yoursSub: 'Made by you. One takes the place of a team in the league.',
  start: { title: 'How do you want to start?', sub: 'You set the league’s rules next, whichever you pick.' },
} as const;

const storage = (): Storage | null => { try { return window.localStorage; } catch { return null; } };

/** Step 1: whose team (take one over, make one, or one you made), or this month's challenge league. */
function showStart(onExit: () => void): void {
  const seed = randomSeed(), league = generateLeague(deriveSeed(seed, 'league')), mine = loadTeams(storage());
  const back = (): void => showStart(onExit);
  show(() => void showFranchises(onExit), 'Back to your franchises', NEW_WORDS.title,
    hero(NEW_WORDS.who.title, NEW_WORDS.who.sub),
    el('div', { className: 'fr-starts' }, [
      tile(NEW_WORDS.takeOver[0], NEW_WORDS.takeOver[1], () => pickTeam(league, 'Pick your team', `${league.name}, ${league.season} season. This is the team you’ll run.`, back, (t) => showModes(onExit, seed, league, t, back)), true),
      tile(NEW_WORDS.create[0], NEW_WORDS.create[1], () => { render(el('main', { className: 'menu' })); openEditor({ storage: storage(), onClose: back }); }),
      tile(CHALLENGE_UI.words.kicker, CHALLENGE_UI.words.tile, () => showChallenge(back, () => void showFranchises(onExit))),
    ]),
    ...(mine.length ? [
      section({ title: NEW_WORDS.yours, sub: NEW_WORDS.yoursSub }, [
        el('div', { className: 'team-list pick-list' }, mine.map((t) => teamButton(t, `own-${t.id}`, () => pickTeam(
          league, 'Whose place do they take?', `The ${teamName(t)} join the ${league.name} in this team’s division, with its schedule.`, back,
          (old) => {
            const r = withTeamIn(league, old.id, t);
            if (r.ok) showModes(onExit, seed, r.league, r.team, back); else toast(r.error, 'bad', 4500);
          },
        )))),
      ]),
    ] : []),
  );
}

/** One of the league's teams, by division. */
function pickTeam(league: LeagueSpec, title: string, sub: string, back: () => void, pick: (t: TeamSpec) => void): void {
  const byId = new Map(league.teams.map((t) => [t.id, t]));
  show(back, 'Back', NEW_WORDS.title, hero(title, sub),
    ...league.conferences.flatMap((c) => c.divisions.flatMap((d) => [
      el('h2', { className: 'fr-div', text: d.name }),
      el('div', { className: 'team-list pick-list' }, d.teams.map((id) => { const t = byId.get(id)!; return teamButton(t, `new-${t.id}`, () => pick(t)); })),
    ])),
  );
}

/** Step 2: preseason, before the draft, or a full draft. */
function showModes(onExit: () => void, seed: number, league: LeagueSpec, team: TeamSpec, back: () => void): void {
  show(back, 'Back', NEW_WORDS.title,
    hero(NEW_WORDS.start.title, NEW_WORDS.start.sub, teamName(team)),
    el('div', { className: 'fr-starts' }, STARTS.map((s, i) => tile(s.title, s.blurb, () => void build(onExit, seed, league, team, s.mode), i === 0))),
  );
}

/** Step 3: the league is made and saved, then its rules (every start), then the draft room or the hub. */
async function build(onExit: () => void, seed: number, league: LeagueSpec, team: TeamSpec, mode: StartMode): Promise<void> {
  await loading(`Building ${teamName(team)}`, 'A new league: every roster, coach and schedule, made fresh.');
  const state = withNewDecides(startFranchise(seed, mode, { leagueSpec: league, userTeamId: team.id, pastDrafts: mode === 'pre_draft' ? 'to_come' : 'held' }));
  // Saved at once, so the rules, the draft and depth chart edits have a slot to land in.
  const b = await saves(), free = freeSlot(await listSlots(b));
  let slot: string | null = null, note = 'Not saved yet: every slot is full. Delete one, then save.';
  if (free) try { slot = await saveFranchise(b, free, state, teamName(team), nowIso()); note = 'Franchise saved.'; } catch (e) { note = (e as Error).message; }
  const save = async (s: FranchiseState): Promise<void> => { if (slot) slot = await saveFranchise(b, slot, s, teamName(team), nowIso()); };
  openLeagueSetup(state, { save, onDone: (s) => showHome(s, slot, onExit, [note]), onLeave: () => void showFranchises(onExit) });
}

/**
 * A franchise built elsewhere (the Monthly Challenge, src/client/challenge): saved at once in a free slot under
 * `name`, then the draft room or the hub, as a new franchise opens.
 */
export async function openBuiltFranchise(built: FranchiseState, name: string, onExit: () => void): Promise<void> {
  const state = withNewDecides(built);
  const b = await saves(), free = freeSlot(await listSlots(b));
  let slot: string | null = null, note = 'Not saved yet: every slot is full. Delete one, then save.';
  if (free) try { slot = await saveFranchise(b, free, state, name, nowIso()); note = 'Franchise saved.'; } catch (e) { note = (e as Error).message; }
  showHome(state, slot, onExit, [note]);
}

/** The hub has drawn and settled by then, ms. */
const AHEAD_AFTER_MS = 600;
let aheadTimer: ReturnType<typeof setTimeout> | undefined;

/** Your team's hub (./hub.ts), or the draft room while a draft is on (it opens the hub when the draft ends). */
function showHome(state: FranchiseState, slot: string | null, onExit: () => void, notes: string[]): void {
  const team = state.league.teams.find((t) => t.id === state.userTeamId) ?? state.league.teams[0]!;
  if (draftOf(state)) {
    let at = slot;
    const save = async (s: FranchiseState): Promise<void> => { at = await saveFranchise(await saves(), at, s, teamName(team), nowIso()); };
    openDraftRoom(state, {
      save, onLeave: () => void showFranchises(onExit), onDone: (s) => showHome(s, at, onExit, ['Draft complete.']),
      // What's working under this league's rules (the rules lab); back into the room where it was.
      report: (s) => void draftRoomReport(s, (next) => showHome(next, at, onExit, notes), save),
    });
    return;
  }
  showHub(state, slot, {
    onBack: () => void showFranchises(onExit), onExport: (s, back) => showExport(writeText(s, team), back), notes,
    // A new file from Go back in time: opened like any saved file.
    openSlot: (to) => void (async () => {
      await loading('Opening the new file', 'Reading the save: rosters, history and the league.');
      const r = await loadFranchise(await saves(), to);
      if (r.ok) showHome(r.state, to, onExit, r.notes); else { await showFranchises(onExit); toast(r.error, 'bad', 5000); }
    })(),
  });
  // A new league's practice games start while you look around, so your first game doesn't wait for them: once the page
  // has drawn, and never beside a sim or a game already learning.
  clearTimeout(aheadTimer);
  aheadTimer = setTimeout(() => { if (!learningNow() && !leagueSim().busy()) learnAhead(state); }, AHEAD_AFTER_MS);
}

/** The franchise as save text: exactly what a slot would hold. */
const writeText = (state: FranchiseState, team: TeamSpec): string => writeSave(state, teamName(team), nowIso());

/** Export: the save as text to copy (downloads can be blocked in some viewers). */
function showExport(text: string, back: () => void): void {
  const area = el('textarea', { className: 'fr-text' });
  area.readOnly = true;
  area.value = text;
  const say = el('p', { className: 'ui-note', text: `${Math.round(text.length / 1024)} KB of save text. Keep it somewhere safe; Import reads it back.` });
  show(back, 'Back', 'Export',
    hero('Export franchise', 'Your whole franchise as text you can copy, keep and import on any device.'),
    say,
    area,
    el('div', { className: 'ui-actionbar' }, [
      el('button', { text: 'Select all', className: 'ghost', onClick: () => { area.focus(); area.select(); } }),
      el('button', { text: 'Copy', onClick: () => void navigator.clipboard?.writeText(text).then(() => { toast('Copied.'); }, () => { area.select(); say.textContent = 'The clipboard is blocked. The text is selected: copy it by hand.'; }) }),
    ]),
  );
}

/** Import: paste save text; it's checked before anything is saved. */
function showImport(onExit: () => void): void {
  const area = el('textarea', { className: 'fr-text' });
  area.placeholder = 'Paste an exported franchise here';
  const say = el('p', { className: 'ui-error', text: '' });
  say.setAttribute('role', 'alert');
  const go = async (): Promise<void> => {
    const r = readSave(area.value);
    if (!r.ok) { say.textContent = r.error; return; }
    const b = await saves();
    if (!freeSlot(await listSlots(b))) { say.textContent = 'Every save slot is full. Delete one first.'; return; }
    try {
      const slot = await saveFranchise(b, null, r.state, r.meta.name, nowIso());
      showHome(r.state, slot, onExit, ['Franchise imported.', ...r.notes]);
    } catch (e) { say.textContent = (e as Error).message; }
  };
  show(() => void showFranchises(onExit), 'Back to your franchises', 'Import',
    hero('Import franchise', 'Paste the text from Export. It’s checked before anything is saved.'),
    area,
    say,
    el('div', { className: 'ui-actionbar' }, [el('button', { text: 'Import', onClick: () => void go() })]),
  );
}
