/**
 * What the matrix holds: snaps of a play against a defensive call, added up, and the parts plays and calls are sorted
 * by. Everything about a play is read from the play itself (who is on the field, what it is), never from its name. Pure.
 */
import type { CoverageType } from '../../../../engine/src';
import { familyOf } from '../../adapt/family';
import { playKindOf } from '../../adapt/play_kinds';
import type { PlayProgram } from '../../adapt/program';
import { callKey } from '../../adapt/staff';
import { groupOf } from '../state';
import type { Factor } from './config';

/** A defensive call, named as the film names it (`callKey`). */
export interface MatrixCall { coverage: CoverageType; blitzers: number }
export const callOfKey = (k: string): MatrixCall => { const [coverage, blitzers] = k.split('+'); return { coverage: coverage as CoverageType, blitzers: Number(blitzers) }; };

/** What a snap was, and what it was worth. */
export interface Look { play: PlayProgram; call: MatrixCall; epa: number }

/** One matchup's snaps: how many, their EPA summed and squared. Older ones count for less, so `tries` needn't be whole. */
export interface Cell { play: PlayProgram; call: MatrixCall; tries: number; sum: number; sq: number }

/** Snaps added up by matchup, onto the ones seen `before`; in the order each was first seen. */
export function cellsOf(looks: readonly Look[], before: readonly Cell[] = []): Cell[] {
  const out = new Map(before.map((c) => [`${c.play.id}|${callKey(c.call)}`, { ...c }]));
  for (const l of looks) {
    const k = `${l.play.id}|${callKey(l.call)}`;
    let c = out.get(k);
    if (!c) out.set(k, (c = { play: l.play, call: l.call, tries: 0, sum: 0, sq: 0 }));
    c.tries++; c.sum += l.epa; c.sq += l.epa * l.epa;
  }
  return [...out.values()];
}

/** Which part of each factor a matchup belongs to. */
export function levelOf(f: Factor, p: PlayProgram, c: MatrixCall): string {
  switch (f) {
    case 'kind': return playKindOf(p);
    case 'family': return familyOf(p);
    case 'personnel': return `${p.kind}|${groupOf(p.formation.receivers)}`;
    case 'play': return p.id;
    case 'coverage': return c.coverage;
    case 'rushers': return `${c.blitzers}`;
    case 'kind_coverage': return `${playKindOf(p)}|${c.coverage}`;
    case 'kind_rushers': return `${playKindOf(p)}|${c.blitzers}`;
    case 'men_coverage': return `${p.kind}|${groupOf(p.formation.receivers)}|${c.coverage}`;
    case 'men_rushers': return `${p.kind}|${groupOf(p.formation.receivers)}|${c.blitzers}`;
    case 'play_coverage': return `${p.id}|${c.coverage}`;
    case 'play_rushers': return `${p.id}|${c.blitzers}`;
    case 'play_call': return `${p.id}|${callKey(c)}`;
  }
}

/** Parts of a play a pattern may be made of, as plain facts about it. */
export function playFacts(p: PlayProgram): string[] {
  const n = (role: string): number => p.formation.receivers.filter((r) => r === role).length, qb = p.formation.qbDepthYds;
  return [
    p.kind, `is:${playKindOf(p)}`, `backs:${n('RB')}`, `ends:${n('TE')}`, `wides:${n('WR')}`,
    qb <= 2 ? 'qb:under' : qb <= 5 ? 'qb:gun' : 'qb:deep',
    ...(p.kind === 'pass' && p.pass ? [`throws:${p.pass.depth}`, p.pass.fakeRunId ? 'fake' : 'no_fake'] : []),
  ];
}
/** The same for a call. */
export const callFacts = (c: MatrixCall): string[] => [`coverage:${c.coverage}`, `rushers:${c.blitzers}`];
