/**
 * Settings → This device, on screen: the reload row (a Home Screen app has no reload button) and Move a league (each
 * league out to a file, a league file back in). DOM only; what is read, checked and written is in ./save_move.ts.
 * Loaded on demand from the Settings screen, so the game screen's bundle doesn't carry the franchise code.
 */
import { BUILD_WORDS } from './build_stamp';
import { button, card, section, setting } from './ds/components';
import { sheet, toast } from './kit';
import { el } from './ui';
import { download } from './plays/seasons';
import { openSaves, type SaveBackend, type SlotEntry } from './franchise/store';
import { SAVE_MOVE, fileTooBig, importLeague, leagueFile, listSlots, planImport, readLeagueFile } from './save_move';

const C = SAVE_MOVE.copy;
const phaseWords = (p: string): string => { const w = p.replace(/_/g, ' '); return w.charAt(0).toUpperCase() + w.slice(1); };
const when = (m: SlotEntry['meta']): string => `${m.year} ${phaseWords(m.phase)}`;

/** The section: reload, then the leagues on this device with a file each, and the file input. */
export function deviceSection(): HTMLElement {
  const reload = setting(C.reload, `This page: ${BUILD_WORDS}. Your leagues and settings stay.`, button(C.reloadButton, () => location.reload(), 'secondary', 'sm-reload'));
  const leagues = el('div', { className: 'sm-list' });
  const say = el('p', { className: 'ui-error sm-error' });
  say.setAttribute('role', 'alert');
  const file = el('input', { className: 'sm-file' });
  file.type = 'file'; file.accept = `${SAVE_MOVE.ext},.json,application/json`;
  file.setAttribute('aria-label', C.importButton);
  let backend: SaveBackend | null = null;
  const saves = async (): Promise<SaveBackend> => (backend ??= await openSaves());

  const draw = async (): Promise<void> => {
    const b = await saves(), list = await listSlots(b);
    leagues.replaceChildren(...(list.length ? list.map((e) => el('div', { className: 'sm-row' }, [
      el('span', { className: 'sm-row-main' }, [el('span', { className: 'sm-row-title', text: e.meta.name }), el('span', { className: 'sm-row-sub', text: when(e.meta) })]),
      button(C.exportButton, () => void leagueFile(b, e).then((f) => { if (f) { download(f.name, f.text, SAVE_MOVE.mime); toast('League file saved.'); } else toast('That league is empty on this device.', 'bad'); })),
    ])) : [el('p', { className: 'ui-note', text: C.none })]));
  };

  file.addEventListener('change', () => {
    const f = file.files?.[0];
    file.value = '';
    if (!f) return;
    say.textContent = '';
    if (fileTooBig(f.size)) { say.textContent = `That file is too big to be a league (${Math.round(f.size / 1048576)} MB). ${C.nothingChanged}`; return; }
    void f.text().then(async (text) => {
      const r = readLeagueFile(text);
      if (!r.ok) { say.textContent = r.error; return; }
      const b = await saves(), plan = planImport(await listSlots(b), r.meta);
      if (plan.kind === 'full') { say.textContent = `Every save slot on this device is full. Delete a league under Franchise first. ${C.nothingChanged}`; return; }
      const s = sheet('Open this league?');
      const go = (into: string | null) => () => {
        s.close();
        void importLeague(b, r, into, new Date().toISOString()).then(async () => {
          toast(into ? `“${r.meta.name}” replaced. Open it from Franchise.` : `“${r.meta.name}” is on this device. Open it from Franchise.`, 'plain', 4000);
          await draw();
        }, (e: unknown) => { say.textContent = `${(e as Error).message} ${C.nothingChanged}`; });
      };
      const holds = `The file holds “${r.meta.name}”${r.meta.teamName && r.meta.teamName !== r.meta.name ? ` (${r.meta.teamName})` : ''}, ${when(r.meta)}.`;
      if (plan.kind === 'new') {
        s.body.replaceChildren(el('p', { className: 'sm-ask', text: `${holds} It is added as a new league; nothing here is replaced.` }),
          el('div', { className: 'sm-ask-actions' }, [button('Cancel', s.close, 'quiet'), button('Add it', go(null), 'primary')]));
      } else {
        s.body.replaceChildren(el('p', { className: 'sm-ask', text: `${holds} This device already has “${plan.match.meta.name}”, ${when(plan.match.meta)}. Replace it with the file? The league here is overwritten; this can’t be undone.` }),
          el('div', { className: 'sm-ask-actions' }, [
            button('Cancel', s.close, 'quiet'),
            plan.keepBoth ? button('Keep both', go(null)) : null,
            button('Replace', go(plan.match.slot), 'danger'),
          ].filter((n): n is HTMLButtonElement => !!n)));
      }
    }, () => { say.textContent = `That file couldn’t be read. ${C.nothingChanged}`; });
  });

  const pick = button(C.importButton, () => file.click(), 'secondary', 'sm-pick');
  void draw();
  return section({ title: C.heading, sub: C.sub }, [card([
    reload,
    setting(C.move, C.moveHelp, el('div', { className: 'sm-move' }, [leagues, pick, file, say])),
  ], { className: 'settings-card' })]);
}
