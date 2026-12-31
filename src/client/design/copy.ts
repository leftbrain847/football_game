/**
 * Copies between the device library and a franchise, always by value: an edit on one side never reaches the other, so a
 * later change never alters a league's past. A copy gets a fresh id where it lands. No DOM.
 */
import type { FranchiseState } from '../../franchise';
import { DEFAULT_ADAPT_CONFIG } from '../../league/adapt/learn';
import { DEFAULT_DEFENSE_BOOK, DEFAULT_DEFENSE_USE } from '../../league/adapt/defense_book';
import { giveDefenseDesign, newDefenseDesignId } from '../../league/defense_designs';
import type { DefenseDesign } from '../../league/adapt/defense_design';
import type { PlayDesign } from '../../league/adapt/design';
import { designOf, newDesignId, saveDesign } from '../../league/designs';
import type { KeyValue } from '../teams/store';
import { loadLibrary, nextDefenseId, nextPlayId, saveLibraryDefense, saveLibraryPlay } from './library';

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/**
 * The franchise with a copy of this play among its designs (a new franchise id). It's in no playbook yet: giving it to a
 * team checks it against the league's rules, as for any design. The same state back when the franchise's list is full.
 */
export function copyToFranchise(state: FranchiseState, design: PlayDesign): FranchiseState {
  const n = newDesignId(state);
  const next = saveDesign(n.state, { ...clone(design), id: n.id });
  return designOf(next, n.id) ? next : state;
}

/** A copy of this play in the device library, under a new id. Null when the library couldn't keep it. */
export function copyToLibrary(store: KeyValue | null, design: PlayDesign): PlayDesign | null {
  const copy = { ...clone(design), id: nextPlayId(loadLibrary(store)) };
  return saveLibraryPlay(store, copy) ? copy : null;
}

export type CopyDefenseResult = { ok: true; state: FranchiseState } | { ok: false; reasons: string[] };

/**
 * A franchise keeps defenses only in a team's book, so a copy goes into your team's, and only if the league's rules
 * allow it (`giveDefenseDesign`).
 */
export function copyDefenseToFranchise(state: FranchiseState, design: DefenseDesign): CopyDefenseResult {
  const team = state.userTeamId;
  if (!team) return { ok: false, reasons: ['Pick a team first.'] };
  const n = newDefenseDesignId(state);
  if ('reasons' in n) return { ok: false, reasons: n.reasons };
  const r = giveDefenseDesign(n.state, { ...clone(design), id: n.id, rev: 0 }, [team], DEFAULT_ADAPT_CONFIG, DEFAULT_DEFENSE_BOOK, DEFAULT_DEFENSE_USE.fresh);
  return r.ok ? { ok: true, state: r.state } : { ok: false, reasons: r.reasons };
}

export function copyDefenseToLibrary(store: KeyValue | null, design: DefenseDesign): DefenseDesign | null {
  const copy = { ...clone(design), id: nextDefenseId(loadLibrary(store)), rev: 0 };
  return saveLibraryDefense(store, copy) ? copy : null;
}
