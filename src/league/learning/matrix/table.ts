/**
 * What the matrix holds: snaps of a play against a defensive call, added up, and the parts plays and calls are sorted
 * by. Everything about a play is read from the play itself (who is on the field, what it is), never from its name. Pure.
 */
import type { CoverageType } from '../../../../engine/src';
import { playKindOf } from '../../adapt/play_kinds';
import type { PlayProgram } from '../../adapt/program';
import type { Factor } from './config';

/** A defensive call with the men it is made by. */
export interface MatrixCall { packageId: string; coverage: CoverageType; blitzers: number }
export const matrixCallId = (c: MatrixCall): string => `${c.packageId}:${c.coverage}+${c.blitzers}`;

/** The men a play puts out: backs, tight ends, receivers (`2b1t2w`). */
export function personnelOf(p: Pick<PlayProgram, 'formation'>): string {
  const n = (role: string): number => p.formation.receivers.filter((r) => r === role).length;
  return `${n('RB')}b${n('TE')}t${n('WR')}w`;
}

/** What a snap was, and what it was worth. */
export interface Look { play: PlayProgram; call: MatrixCall; epa: number }

/** One matchup's snaps: how many, their EPA summed and squared. */
export interface Cell { play: PlayProgram; call: MatrixCall; tries: number; sum: number; sq: number }

/** Snaps added up by matchup, in the order each was first seen. */
export function cellsOf(looks: readonly Look[]): Cell[] {
  const out = new Map<string, Cell>();
  for (const l of looks) {
    const k = `${l.play.id}|${matrixCallId(l.call)}`;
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
    case 'personnel': return `${p.kind}|${personnelOf(p)}`;
    case 'play': return p.id;
    case 'package': return c.packageId;
    case 'coverage': return c.coverage;
    case 'rushers': return `${c.blitzers}`;
    case 'call': return `${c.coverage}+${c.blitzers}`;
    case 'kind_package': return `${playKindOf(p)}|${c.packageId}`;
    case 'personnel_package': return `${p.kind}|${personnelOf(p)}|${c.packageId}`;
    case 'kind_coverage': return `${playKindOf(p)}|${c.coverage}`;
    case 'kind_rushers': return `${playKindOf(p)}|${c.blitzers}`;
    case 'play_call': return `${p.id}|${matrixCallId(c)}`;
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
export const callFacts = (c: MatrixCall): string[] => [`package:${c.packageId}`, `coverage:${c.coverage}`, `rushers:${c.blitzers}`];
