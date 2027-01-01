/**
 * Whose plays the designers are editing: a franchise's, or the device library's (no league needed). The editors
 * (designer.ts, defense_designer.ts) read and write only through these, so a play is drawn and tested the same way in
 * both. Copies between the two are by value (src/client/design/copy.ts).
 */
import { executionOf } from '../../league/adapt/know';
import type { BookEntry } from '../../league/adapt/staff';
import { knowsLine } from '../league/play_standing';
import { ratesOf } from '../../league/adapt/speed';
import { DEFAULT_GAME_CONFIG, deepMerge, type GameConfig } from '../../../engine/src';
import type { FranchiseState } from '../../franchise';
import {
  benchedDesigns, defenseBookEntries, defenseDesignsOf, defenseViolationsOf, deleteDesign, designsOf, giveDefenseDesign,
  adaptNow, giveDesign, leagueOf, leagueProgramOf, leagueRulesOf, legalityOf, newDefenseDesign, newDefenseDesignId, newDesign,
  newDesignId, programOf, saveDesign, takeBack, takeBackDefenseDesign, teamsBehind, teamsWith, tryProgram, useDefenseDesign,
  DEFAULT_DEFENSE_BOOK, DEFAULT_DEFENSE_USE, callsLeft, defenseTitle, designsUsed, type DefenseDesign, type DefenseUse, type PlayDesign, type Tryout,
} from '../../league';
import { teamName } from '../../teams';
import { copyDefenseToFranchise, copyDefenseToLibrary, copyToFranchise, copyToLibrary } from '../design/copy';
import { DESIGN_LIBRARY, deleteLibraryDefense, deleteLibraryPlay, loadLibrary, nextDefenseId, nextPlayId, saveLibraryDefense, saveLibraryPlay } from '../design/library';
import { QUICK_OWNER } from '../design/quick_rules';
import { chip, emptyState, list, row, sheet, toast } from '../kit';
import { playName } from '../league/play_link';
import { exhibitionLayer } from '../sandbox/store';
import type { KeyValue } from '../teams/store';
import { el } from '../ui';
import { DEFAULT_DEFENSE_EVO } from '../../league/adapt/defense_evo_config';
import { defensesEvolve } from '../../league/learning/defenses';
import { DEFAULT_DEFENSE_IDEAS } from '../../league/adapt/defense_ideas';
import { DEFAULT_ADAPT_CONFIG } from '../../league/adapt/learn';
import { forBook } from './defense';
import { coachs, coachsWords, usedWords } from './defense_use';

/** "In 2 playbooks. They run it as it was before your last change: add it again to update them." */
export function playbookWords(teams: number, behind: number): string {
  if (!teams) return 'In no playbook yet.';
  const it = teams === 1 ? 'That team runs' : behind === teams ? 'They run' : `${behind} of them run${behind === 1 ? 's' : ''}`;
  return `In ${teams} playbook${teams === 1 ? '' : 's'}.${behind ? ` ${it} it as it was before your last change: add it again to update ${behind === 1 ? 'it' : 'them'}.` : ''} Deleting it here leaves it in ${teams === 1 ? 'that playbook' : 'those playbooks'}.`;
}

export const HOST_WORDS = {
  busy: 'The league is simming: stop it on Team to change its designs.',
  addFromLibrary: 'Add from my library',
  saveToLibrary: 'Save to my library',
  savedToLibrary: 'Saved to your library',
  libraryFull: 'Your library couldn’t keep it (full, or this browser blocks storage).',
  libraryEmpty: 'Nothing in your library yet. Draw one in Design outside the franchise, or save one here.',
  legalHere: 'Legal here',
  added: 'A copy is now in this franchise',
  full: 'This franchise can’t keep any more plays.',
  deviceHero: 'Kept on this device, no league needed. Quick games offer your legal plays and defenses, and any franchise can take a copy.',
  franchiseHero: 'If it\'s legal, it goes in a playbook, yours or any team\'s, and the league finds out what it\'s worth. Staffs copy what works and grow their own plays from it, where offenses adapt.',
  devicePlayNote: 'Saved on this device as you draw. Quick games offer it in your play picker when it\'s legal under the rules you pick.',
  deviceDefenseLegal: 'Legal ✓',
  deviceDefenseNote: 'Saved on this device as you go. In quick games it’s a card when you call the defense, when it’s legal under the rules you pick. Any franchise can take a copy.',
};

export interface PlayHost {
  /** Whose these are, for the page header: "Quick games" or the league's name. */
  owner: string;
  hero: string;
  plays(): PlayDesign[];
  /** A play's line in the list: legal or not, and (a franchise) who runs it. */
  note(d: PlayDesign): string;
  /** A new play, saved; null when there's no room. */
  create(kind: 'pass' | 'run'): PlayDesign | null;
  save(d: PlayDesign): void;
  remove(id: string): void;
  /** The rules it's judged by. */
  rules(): GameConfig;
  tryOut(d: PlayDesign): Tryout;
  /** A franchise: put it in teams' books (`behind`: how many run it as it was before the last edit). `changed` redraws the editor. Absent: saving is all there is. */
  give?: { teams(id: string): number; behind(d: PlayDesign): number; open(d: PlayDesign, changed: () => void): void };
  /** A franchise: copies to and from the device library. */
  library?: { openAdd(added: () => void): void; keep(d: PlayDesign): void };
  /** A franchise: the play's pages in the League section. */
  links?(d: PlayDesign, back: () => void): HTMLElement[];
}

export interface DefenseHost {
  owner: string;
  rules(): GameConfig;
  /** `title`: what to call one that has no name (absent: a new defense). */
  designs(): { design: DefenseDesign; title?: string; note: string }[];
  /** A new defense's draft, or why there can't be one. */
  create(name: string): DefenseDesign | { reason: string };
  /** After each edit (a franchise keeps drafts in memory until they're put in the book). */
  changed(d: DefenseDesign): void;
  /** The line under the list when it's empty. */
  empty: { title: string; body: string };
  heading: string;
  /** A franchise: your team's defense book. `put` answers the design as kept, or null (it says why itself). */
  book?: {
    team(): boolean; has(id: string): boolean;
    /** The design as the book has it (null: it isn't there). */
    kept(id: string): DefenseDesign | null;
    /** Take it out; false when it couldn't be (it says why itself). */
    take(id: string): boolean;
    /** `use`: when your staff plays it, for one that isn't in the book yet. */
    put(d: DefenseDesign, use?: DefenseUse): DefenseDesign | null;
    /** When your staff plays one in the book (null: nobody has said), and how that comes out beside the others, in words. */
    use(id: string): DefenseUse | null;
    words(id: string): string;
    /** Kept at once; false when it couldn't be (it says why itself). */
    setUse(id: string, use: DefenseUse): boolean;
    /** The package it goes with, changed on the design as the book has it (not on edits you haven't put in yet). Kept at once, as `setUse`. */
    setPackage(id: string, packageId: string | undefined): boolean;
  };
  /** The device: delete it. */
  remove?(id: string): void;
  library?: { openAdd(added: () => void): void; keep(d: DefenseDesign): void };
}

export interface FranchiseHostOptions {
  /** A league sim owns the franchise: nothing here may change it (it would be saved over). */
  busy?: () => boolean;
  state: () => FranchiseState;
  /** The franchise with a design saved or given (the caller keeps it and saves it). */
  save: (next: FranchiseState) => void | Promise<void>;
  /** A play's page in the League section (by its lore id), coming back to `back`; null when the league has none. */
  openPlay?: (id: string, back: () => void) => (() => void) | null;
  /** Where the device library is kept (for the copies). */
  storage?: KeyValue | null;
}

const deviceStorage = (): KeyValue | null => { try { return window.localStorage; } catch { return null; } };
const toFix = (n: number): string => (n ? `Not legal yet (${n} to fix)` : 'Legal');

/** The "Add from my library" sheet: each entry says whether it's legal here or what's wrong. */
function librarySheet<T>(items: T[], title: (x: T) => string, wrong: (x: T) => string[], add: (x: T) => boolean): void {
  const s = sheet(HOST_WORDS.addFromLibrary);
  s.body.replaceChildren(items.length
    ? list(items.map((x) => {
      const bad = wrong(x);
      return row({ title: title(x), sub: bad.length ? bad.join(' ') : HOST_WORDS.legalHere, onClick: () => { if (add(x)) s.close(); } });
    }))
    : emptyState('✎', 'Library is empty', HOST_WORDS.libraryEmpty));
}

/** True, and said, while the sim owns the franchise: ask before every change, so nothing says it was kept when it wasn't. */
const locked = (o: FranchiseHostOptions): boolean => { if (!o.busy?.()) return false; toast(HOST_WORDS.busy, 'bad'); return true; };

export function franchisePlayHost(o: FranchiseHostOptions): PlayHost {
  const persist = (next: FranchiseState): void => { void o.save(next); };
  const storage = (): KeyValue | null => (o.storage !== undefined ? o.storage : deviceStorage());

  function giveSheet(d: PlayDesign, changed: () => void): void {
    const s = o.state(), mine = s.userTeamId, holding = new Set(teamsWith(s, d.id));
    const picked = new Set<string>(holding.size ? holding : mine ? [mine] : []);
    const sh = sheet('Add to playbook');
    const body = (): void => {
      const teams = [...s.league.teams].sort((a, b) => (a.id === mine ? -1 : b.id === mine ? 1 : teamName(a).localeCompare(teamName(b))));
      sh.body.replaceChildren(
        el('p', { className: 'ui-note', text: `Pick the teams whose staffs get it. Yours is first. They'll run it in simmed games${ratesOf(s).offense ? '; everyone sees it on film and can copy it' : ', and nobody copies it, since offenses don’t adapt in this league'}. It stays yours.` }),
        // The button first: thirty-odd team chips run off a phone screen.
        el('div', { className: 'dz-actions' }, [
          el('button', { text: picked.size ? `Put it in ${picked.size} playbook${picked.size === 1 ? '' : 's'}` : holding.size ? 'Take it out of every playbook' : 'Pick a team', onClick: () => {
            const add = [...picked], drop = [...holding].filter((t) => !picked.has(t));
            if ((!add.length && !drop.length) || locked(o)) return;
            let next = drop.length ? takeBack(o.state(), d.id, drop) : o.state();
            if (add.length) {
              const r = giveDesign(next, d.id, add);
              if (!r.ok) { toast(r.reasons[0] ?? 'It can\'t go in yet.', 'bad'); return; }
              next = r.state;
            }
            persist(next);
            sh.close();
            toast(add.length ? `In ${add.length} playbook${add.length === 1 ? '' : 's'}` : 'Taken out of every playbook');
            changed();
          } }),
        ]),
        el('div', { className: 'dz-chips dz-teams' }, teams.map((t) => chip(`${t.id === mine ? '★ ' : ''}${teamName(t)}`, picked.has(t.id), () => { if (picked.has(t.id)) picked.delete(t.id); else picked.add(t.id); body(); }))),
      );
    };
    body();
  }

  /** Your team's own hold on this design (the version in its book), when it has it. */
  const mine = (s: FranchiseState, id: string): BookEntry | undefined => adaptNow(s)?.staffs[s.userTeamId ?? '']?.book.find((e) => e.origin === 'user' && (e.program.id === id || e.program.id.startsWith(`${id}-`)));
  return {
    get owner() { return o.state().league.name; },
    hero: HOST_WORDS.franchiseHero,
    plays: () => designsOf(o.state()).plays,
    note: (d) => {
      const s = o.state(), benched = benchedDesigns(s).map((x) => x.id);
      const n = teamsWith(s, d.id).length, bad = legalityOf(d, leagueRulesOf(s)).length;
      const off = benched.some((id) => id === d.id || id.startsWith(`${d.id}-`));
      return `${off ? 'Benched: the league\'s rules changed' : toFix(bad)} · ${n ? `in ${n} playbook${n === 1 ? '' : 's'}` : 'in no playbook yet'}${mine(s, d.id) ? ` · your team knows it ${Math.round(executionOf(mine(s, d.id)!).known * 100)}%` : ''}`;
    },
    create: (kind) => {
      if (locked(o)) return null;
      const n = newDesignId(o.state());
      const d = newDesign(n.id, kind, kind === 'pass' ? 'My pass' : 'My run');
      persist(saveDesign(n.state, d));
      return d;
    },
    save: (d) => { if (!locked(o)) persist(saveDesign(o.state(), d)); },
    remove: (id) => { if (!locked(o)) persist(deleteDesign(o.state(), id)); },
    rules: () => leagueRulesOf(o.state()),
    tryOut: (d) => { const s = o.state(); return tryProgram(leagueProgramOf(s, d), leagueOf(s)?.rules ?? {}); },
    give: { teams: (id) => teamsWith(o.state(), id).length, behind: (d) => teamsBehind(o.state(), d).length, open: giveSheet },
    library: {
      openAdd: (added) => librarySheet(loadLibrary(storage()).plays, (d) => `${d.kind === 'run' ? 'Run' : 'Pass'} · ${d.name || 'New play'}`, (d) => legalityOf(d, leagueRulesOf(o.state())), (d) => {
        if (locked(o)) return false;
        const s = o.state(), next = copyToFranchise(s, d);
        if (next === s) { toast(HOST_WORDS.full, 'bad'); return false; }
        persist(next);
        toast(HOST_WORDS.added);
        added();
        return true;
      }),
      keep: (d) => { const ok = copyToLibrary(storage(), d); toast(ok ? HOST_WORDS.savedToLibrary : HOST_WORDS.libraryFull, ok ? 'plain' : 'bad'); },
    },
    links: (d, back) => {
      const lore = adaptNow(o.state())?.lore ?? {};
      const ids = Object.keys(lore).filter((id) => id === d.id || id.startsWith(`${d.id}-`)).sort((a, b) => lore[a]!.born - lore[b]!.born || (a < b ? -1 : 1));
      const links = ids.flatMap((id, i) => {
        const go = o.openPlay?.(id, back);
        return go ? [playName(ids.length > 1 ? `${lore[id]!.program.name} (version ${i + 1})` : lore[id]!.program.name, go)] : [];
      });
      const held = mine(o.state(), d.id);
      return links.length ? [...(held ? [knowsLine(executionOf(held))] : []), el('p', { className: 'ui-note dz-league' }, [document.createTextNode('In the league: '), ...links.flatMap((b, i) => (i ? [document.createTextNode(' · '), b] : [b]))])] : [];
    },
  };
}

/** The device's library: judged by the rules of quick games (the exhibition layer); saving is all there is. */
export function devicePlayHost(store: KeyValue | null): PlayHost {
  const rules = (): GameConfig => deepMerge(DEFAULT_GAME_CONFIG, exhibitionLayer(store) as GameConfig);
  const save = (d: PlayDesign): boolean => {
    const ok = saveLibraryPlay(store, d);
    if (!ok) toast(HOST_WORDS.libraryFull, 'bad');
    return ok;
  };
  return {
    owner: QUICK_OWNER,
    hero: HOST_WORDS.deviceHero,
    plays: () => loadLibrary(store).plays,
    note: (d) => toFix(legalityOf(d, rules()).length),
    create: (kind) => {
      const d = newDesign(nextPlayId(loadLibrary(store)), kind, kind === 'pass' ? 'My pass' : 'My run');
      return save(d) ? d : null;
    },
    save: (d) => void save(d),
    remove: (id) => deleteLibraryPlay(store, id),
    rules,
    tryOut: (d) => tryProgram(programOf(d), exhibitionLayer(store)),
  };
}

export function franchiseDefenseHost(o: FranchiseHostOptions): DefenseHost {
  const storage = (): KeyValue | null => (o.storage !== undefined ? o.storage : deviceStorage());
  // The staff's own whole defenses (src/league/adapt/defense_evo.ts) aren't the coach's to edit here.
  const book = () => { const s = o.state(); return s.userTeamId ? defenseBookEntries(s, s.userTeamId).filter((e) => e.origin === 'user' || !e.design.call) : []; };
  /** How your staff uses each design in the book as it stands now (worked out once for a whole list). */
  const wordsNow = (): ((id: string) => string) => {
    const rules = leagueRulesOf(o.state()), entries = book(), packs = rules.formation.defensePackages;
    const bad = new Set(entries.filter((e) => defenseViolationsOf(e.design, rules).length).map((e) => e.design.id));
    // With its own ideas on, the staff weighs what it drew up or copied itself, on calls none of yours took.
    const learns = DEFAULT_DEFENSE_IDEAS.enabled || DEFAULT_DEFENSE_EVO.enabled || defensesEvolve(o.state());
    const yours = { defenseBook: entries.filter((e) => !coachs(e, learns)) }, ids = packs.map((p) => p.id), downs = rules.sport.series.downsPerSeries, ok = (d: DefenseDesign): boolean => !bad.has(d.id);
    const used = designsUsed(yours, ids, downs, ok), left = callsLeft(yours, ids, downs, ok);
    return (id) => {
      const e = entries.find((x) => x.design.id === id);
      return !e ? '' : bad.has(id) ? 'Not legal under today’s rules, so it isn’t played' : coachs(e, learns) ? coachsWords(left.some((p) => e.design.packageId === undefined || e.design.packageId === p)) : usedWords(e, used[id]!, packs);
    };
  };
  return {
    get owner() { return o.state().league.name; },
    heading: 'Your defenses',
    empty: { title: 'No defense in your book', body: 'Place the eleven and give them jobs. In your book, it’s a card when you call the defense, and you say when your staff plays it.' },
    rules: () => leagueRulesOf(o.state()),
    designs: () => {
      const words = wordsNow();
      return book().map((e, _i, all) => ({ design: e.design, title: defenseTitle(e, all), note: words(e.design.id) }));
    },
    create: (name) => {
      if (o.busy?.()) return { reason: HOST_WORDS.busy };
      const n = newDefenseDesignId(o.state());
      if ('reasons' in n) return { reason: n.reasons[0] ?? 'The league can\'t keep defenses yet.' };
      void o.save(n.state);
      return newDefenseDesign(n.id, name);
    },
    changed: () => {},
    book: {
      team: () => !!o.state().userTeamId,
      has: (id) => book().some((e) => e.design.id === id),
      kept: (id) => book().find((e) => e.design.id === id)?.design ?? null,
      put: (d, use) => {
        if (locked(o)) return null;
        const s = o.state(), team = s.userTeamId;
        if (!team) { toast('Pick a team first.', 'bad'); return null; }
        const out = forBook(d, defenseDesignsOf(s).find((x) => x.id === d.id));
        const r = giveDefenseDesign(s, out, [team], DEFAULT_ADAPT_CONFIG, DEFAULT_DEFENSE_BOOK, use);
        if (!r.ok) { toast(r.reasons[0] ?? 'It can\'t go in yet.', 'bad'); return null; }
        void o.save(r.state);
        return out;
      },
      use: (id) => book().find((e) => e.design.id === id)?.use ?? null,
      words: (id) => wordsNow()(id),
      setUse: (id, use) => { if (locked(o)) return false; void o.save(useDefenseDesign(o.state(), id, use)); return true; },
      setPackage: (id, packageId) => {
        if (locked(o)) return false;
        const s = o.state(), team = s.userTeamId, now = book().find((e) => e.design.id === id)?.design;
        if (!team || !now) return false;
        if (now.packageId === packageId) return true;
        const { packageId: _was, ...rest } = now, next = { ...rest, ...(packageId !== undefined ? { packageId } : {}) };
        const r = giveDefenseDesign(s, forBook(next, now), [team]);
        if (!r.ok) { toast(r.reasons[0] ?? 'It can\'t go with that package.', 'bad'); return false; }
        void o.save(r.state);
        return true;
      },
      take: (id) => {
        const team = o.state().userTeamId;
        if (locked(o) || !team) return false;
        void o.save(takeBackDefenseDesign(o.state(), id, [team]));
        return true;
      },
    },
    library: {
      openAdd: (added) => librarySheet(loadLibrary(storage()).defenses, (d) => d.name || 'New defense', (d) => defenseViolationsOf(d, leagueRulesOf(o.state())).map((v) => v.text), (d) => {
        if (locked(o)) return false;
        const r = copyDefenseToFranchise(o.state(), d);
        if (!r.ok) { toast(r.reasons[0] ?? 'It can\'t go in yet.', 'bad'); return false; }
        void o.save(r.state);
        toast('A copy is now in your defense book');
        added();
        return true;
      }),
      keep: (d) => { const ok = copyDefenseToLibrary(storage(), d); toast(ok ? HOST_WORDS.savedToLibrary : HOST_WORDS.libraryFull, ok ? 'plain' : 'bad'); },
    },
  };
}

export function deviceDefenseHost(store: KeyValue | null): DefenseHost {
  const rules = (): GameConfig => deepMerge(DEFAULT_GAME_CONFIG, exhibitionLayer(store) as GameConfig);
  const save = (d: DefenseDesign): boolean => {
    const ok = saveLibraryDefense(store, d);
    if (!ok) toast(HOST_WORDS.libraryFull, 'bad');
    return ok;
  };
  return {
    owner: QUICK_OWNER,
    heading: 'Your defenses',
    empty: { title: 'No defense yet', body: `Place the eleven and give them jobs. ${DESIGN_LIBRARY.maxDefenses} fit on this device.` },
    rules,
    designs: () => loadLibrary(store).defenses.map((design) => ({ design, note: toFix(defenseViolationsOf(design, rules()).length) })),
    create: (name) => {
      const d = newDefenseDesign(nextDefenseId(loadLibrary(store)), name);
      return save(d) ? d : { reason: HOST_WORDS.libraryFull };
    },
    changed: (d) => void save(d),
    remove: (id) => deleteLibraryDefense(store, id),
  };
}
