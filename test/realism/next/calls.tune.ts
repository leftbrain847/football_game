import { it } from 'vitest';
import { DEFAULT_PLAYS, type PlayerInput, type PlayState } from '../../../engine/src';
import { measureCell, paired, row, sum, type Tally } from './measure';
import { ORDINARY } from './person';

// One line call (`next.ps`) made on every snap, against making none: a call that always pays is a money play.
// `SNAPS=60 npm run tune -- test/realism/next/calls` (`FEATURES=ps`).
type Say = (s: PlayState) => PlayerInput[];
const call = (kind: string, dir: -1 | 0 | 1, id: string | null = null): PlayerInput => ({ type: 'lineCall', call: kind, id, dir }) as unknown as PlayerInput;
const lbs = (s: PlayState): string[] => s.disks.filter((d) => d.side === 'defense' && d.role === 'LB').sort((a, b) => Math.abs(a.pos.x - s.spotX) - Math.abs(b.pos.x - s.spotX) || (a.id < b.id ? -1 : 1)).map((d) => d.id);
const role = (s: PlayState, r: string): string[] => s.disks.filter((d) => d.side === 'offense' && d.role === r).map((d) => d.id);

const OFFENSE: Record<string, Say> = {
  'slide left': () => [call('slide', -1)],
  'slide right': () => [call('slide', 1)],
  'keep the back in': (s) => role(s, 'RB').slice(0, 1).map((id) => call('keepIn', 1, id)),
  'keep back and tight end in': (s) => [...role(s, 'RB').slice(0, 1), ...role(s, 'TE').slice(0, 1)].map((id) => call('keepIn', 1, id)),
  'mike: middle linebacker': (s) => [call('mike', 0, lbs(s)[0] ?? null)],
};
const DEFENSE: Record<string, Say> = {
  'shift left': () => [call('shift', -1)],
  'shift right': () => [call('shift', 1)],
  'corners press': () => [call('corners', -1)],
  'corners off': () => [call('corners', 1)],
  'show blitz': () => [call('showBlitz', 1)],
  'press and show blitz': () => [call('corners', -1), call('showBlitz', 1)],
};

it('calls: one line call on every snap', { timeout: 7_200_000 }, () => {
  const snaps = Number(process.env['SNAPS'] ?? 60), features = process.env['FEATURES'] ?? 'ps', out: string[] = [];
  let moved = false;
  const cells = (kind: string, mine: boolean, atLine: Say): Tally =>
    sum(DEFAULT_PLAYS.entries.filter((p) => p.type === kind).map((p, k) => measureCell({ playId: p.id, features, atLine, ...(mine ? { person: ORDINARY } : { defend: null }) }, snaps, 11 + k * 1000)));
  for (const [mine, kind, says] of [[true, 'pass', OFFENSE], [false, 'pass', DEFENSE], [false, 'run', DEFENSE]] as const) {
    const none = cells(kind, mine, () => []), who = mine ? `you ${kind}` : `they ${kind}`;
    out.push(row(`${who}: no call`, none));
    for (const [name, say] of Object.entries(says)) {
      const t = cells(kind, mine, say), p = paired(none, t);
      moved ||= t.epas.some((x, i) => x !== none.epas[i]);
      out.push(`${row(`${who}: ${name}`, t)}  vs none ${p.diff >= 0 ? '+' : ''}${p.diff.toFixed(3)} ±${p.se.toFixed(3)}`);
    }
  }
  // An engine without `next.ps` takes the calls and does nothing: say so rather than print a page of zeros.
  if (!moved) throw new Error('no call changed a single snap: is `next.ps` in this build, and FEATURES right?');
  console.log(out.join('\n'));
});
