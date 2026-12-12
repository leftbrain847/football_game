/**
 * Your staff's book in your play picker (Q4, J 2026-12-12: "your playbook when playing a game seasons into a
 * franchise is the one your staff has tuned over the years"). In a franchise game the plays you can call are your
 * staff's book, the same book its caller calls from in a simmed game (`callProgram`): the standard plays it still
 * keeps, the plays it invented and kept (with their lineage), the plays it copied from other teams and the designs you
 * gave it. Ordered by its own odds in this situation (`playWeights`: its tendencies and what its film says has worked).
 * Quick play and the other modes have no staff and keep the engine's list. Pure.
 */
import type { GameConfig } from '../../engine/src';
import type { PlayProgram } from '../league/adapt/program';
import { programLegal } from '../league/adapt/legality/view';
import { playWeights, type BookEntry, type TeamStaff } from '../league/adapt/staff';
import type { GameState } from './session';
import { situationOfGame } from './staff_calls';

export interface StaffBookConfig {
  /** The line under a card, by where the play came from in the book (none for the standard plays). */
  words: {
    /** A play you drew in the play designer and gave your team. */
    design: string;
    /** A play your staff invented, from the play it grew from (its parent's name). */
    from: (parent: string) => string;
    /** A play your staff invented whose parent is no longer known here. */
    invented: string;
    /** A play your staff copied from another team. */
    copied: (team: string) => string;
  };
  /** The mark before a design's name (as the picker has always drawn your designs). */
  designMark: string;
}

export const DEFAULT_STAFF_BOOK: StaffBookConfig = {
  words: { design: 'Your design', from: (p) => `Staff’s, from ${p}`, invented: 'Staff’s own', copied: (t) => `Copied from ${t}` },
  designMark: '✎',
};

/** One play in your picker from your staff's book. */
export interface BookPlay {
  /** What the picker calls it: an engine play's id for a standard play the engine has, else the program's id. */
  pickerId: string;
  entry: BookEntry;
  kind: 'run' | 'pass';
  /** The card's name. */
  label: string;
  /** Where it came from (empty for a standard play). */
  note: string;
  /** Your staff's share of its calls in this situation (0–1): the picker's order. */
  share: number;
}

/**
 * Which book entries the staff can call under the league's rules (`base`): a play the formation rules make illegal is
 * benched (kept, never called), as the sim's caller does (`playPriors`); a book with no legal play calls them all.
 */
export function callableEntries(staff: TeamStaff, base: GameConfig): boolean[] {
  const legal = staff.book.map((e) => programLegal(e.program, base));
  return legal.some(Boolean) ? legal : legal.map(() => true);
}

/** The picker's id for a book entry: a standard play the engine has is its engine id (`base.<id>` → `<id>`), else the program's. */
export function bookPickerId(p: PlayProgram, enginePlays: ReadonlySet<string>): string {
  const id = p.id.startsWith('base.') ? p.id.slice(5) : null;
  return id !== null && enginePlays.has(id) ? id : p.id;
}

/** The book entries the picker draws from their program (not an engine play): your designs, the staff's own and copied plays. */
export function bookPrograms(staff: TeamStaff, base: GameConfig, enginePlays: ReadonlySet<string>): { program: PlayProgram; mastery: number }[] {
  const ok = callableEntries(staff, base);
  return staff.book.filter((e, i) => ok[i] && bookPickerId(e.program, enginePlays) === e.program.id).map((e) => ({ program: e.program, mastery: e.mastery }));
}

/** A team id in words (`harbor_otters` → "Harbor Otters"): the screen knows only its two teams' names. */
export const teamWords = (id: string): string => id.split(/[_\s]+/).filter(Boolean).map((w) => w[0]!.toUpperCase() + w.slice(1)).join(' ');

/** A program's name for a card (an invented play not yet named: its id). */
const nameOf = (p: PlayProgram, labels: (id: string) => string | undefined): string =>
  (p.id.startsWith('base.') ? labels(p.id.slice(5)) : undefined) ?? (p.name || p.id);

/**
 * Your staff's book as the picker's plays, highest share first in this situation (ties in book order); a benched play (illegal under the league's rules, `callableEntries`) is left out, as the sim never calls it. `labels`: the
 * engine play's label by id (standard plays keep the engine's names); `teamName`: a team's short name for a copy.
 */
export function staffBookPlays(
  staff: TeamStaff, g: Pick<GameState, 'series' | 'try'>, base: GameConfig, enginePlays: ReadonlySet<string>,
  labels: (id: string) => string | undefined, teamName: (id: string) => string = teamWords, cfg: StaffBookConfig = DEFAULT_STAFF_BOOK,
): BookPlay[] {
  const { sit, sk } = situationOfGame(g);
  const w = staff.book.length ? playWeights(staff, sit, base, undefined, sk) : [];
  const ok = callableEntries(staff, base);
  const byId = new Map(staff.book.map((e) => [e.program.id, e.program] as const));
  const noteOf = (e: BookEntry): string => {
    if (e.origin === 'user') return cfg.words.design;
    if (e.origin === 'copied') return cfg.words.copied(e.from ? teamName(e.from) : '?');
    if (e.origin === 'invented') {
      const parent = e.parent ? byId.get(e.parent) : undefined;
      if (parent) return cfg.words.from(nameOf(parent, labels));
      if (e.parent?.startsWith('base.')) return cfg.words.from(labels(e.parent.slice(5)) ?? e.parent.slice(5));
      return cfg.words.invented;
    }
    return '';
  };
  return staff.book
    .map((e, i) => ({ e, i, share: w[i] ?? 0 }))
    .filter(({ i }) => ok[i])
    .sort((a, b) => b.share - a.share || a.i - b.i)
    .map(({ e, share }) => ({
      pickerId: bookPickerId(e.program, enginePlays),
      entry: e,
      kind: e.program.kind,
      label: e.origin === 'user' ? `${cfg.designMark} ${e.program.name || e.program.id}` : nameOf(e.program, labels),
      note: noteOf(e),
      share,
    }));
}
