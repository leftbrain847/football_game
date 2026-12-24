import { it } from 'vitest';
import { COVERAGE_TYPES, DEFAULT_PLAYS, MOVE_KINDS, RECEIVER_SLOTS, type CoverageType, type MoveKind } from '../../../engine/src';
import { measureCell, row, type CellSpec, type Tally } from './measure';
import { DEEP_READER, READER, type CarryHabit, type PassHabit, type Person } from './person';

// The money-play hunt: every play by every habit, ranked by the EPA a snap it keeps on a second set of snaps (other
// situations, teams and seeds).
// `FEATURES=tk SNAPS=60 KEEP=25 npm run tune -- test/realism/next/money`. `COVER=5` also plays the top five against every
// coverage with 0, 1 and 2 blitzers: a money play is one no call stops. `MOVES=burst,juke` picks the moves tried (burst is left out by default: no
// control on the game screen sends it). `KIND=run|pass`, `SHARD=i/n` splits the search across processes.
const env = process.env;
const SNAPS = Number(env['SNAPS'] ?? 60), CONFIRM = Number(env['CONFIRM'] ?? SNAPS * 5), KEEP = Number(env['KEEP'] ?? 25), SEED = Number(env['SEED'] ?? 101);
const [SHARD, OF] = (env['SHARD'] ?? '0/1').split('/').map(Number) as [number, number];
const features = env['FEATURES'] ?? '', level = (env['LEVEL'] ?? 'pro') as NonNullable<CellSpec['level']>;
const extra = JSON.parse(env['OVER'] ?? '{}');

const MOVES = env['MOVES'] ? (env['MOVES'].split(',') as MoveKind[]) : MOVE_KINDS.filter((m) => m !== 'burst' && m !== 'slide');

const CARRIES: CarryHabit[] = [
  { kind: 'thumb' }, { kind: 'straight' }, { kind: 'edge', insideYds: 4 },
  ...MOVES.flatMap((move): CarryHabit[] => [{ kind: 'move', move, timed: true }, { kind: 'move', move, timed: false }]),
];
const ROTE_MS = [600, 1000, 1400, 1900, 2500];
const PASSES: PassHabit[] = [
  READER, DEEP_READER,
  ...RECEIVER_SLOTS.flatMap((slot) => ROTE_MS.map((atMs): PassHabit => ({ kind: 'rote', slot, atMs }))),
  { kind: 'keep', atMs: 0 }, { kind: 'keep', atMs: 1500 },
  { kind: 'drift', x: 0, y: -1, driftMs: 1500 }, { kind: 'drift', x: 1, y: 0, driftMs: 1500 }, { kind: 'drift', x: -1, y: 0, driftMs: 1500 },
];
/** The replay's first snap number: a snap's down, distance, field position and teams come from its number, not the seed. */
const FRESH_FROM = 10_000;
const nameOf = (h: PassHabit | CarryHabit): string => Object.values(h).join(' ');

it('money plays: every play by every habit', { timeout: 7_200_000 }, () => {
  const specs: (CellSpec & { person: Person })[] = [];
  for (const p of DEFAULT_PLAYS.entries) {
    if (env['KIND'] && env['KIND'] !== p.type) continue;
    const people: Person[] = p.type === 'run'
      ? CARRIES.map((carry) => ({ id: nameOf(carry), pass: READER, carry }))
      : PASSES.map((pass) => ({ id: nameOf(pass), pass, carry: { kind: 'thumb' } }));
    for (const person of people) specs.push({ playId: p.id, person, features, level, extra });
  }
  const label = (c: { playId: string; person: Person }): string => `${c.playId}: ${c.person.id}`;
  const mean = (t: Tally): number => t.epa / t.n;
  const first = specs.filter((_, k) => k % OF === SHARD).map((c) => ({ c, t: measureCell(c, SNAPS, SEED) }));
  first.sort((a, b) => mean(b.t) - mean(a.t));
  // Fresh seeds for the leaders: the top of a big search is partly luck, so only the second number counts.
  const kept = first.slice(0, KEEP).map(({ c, t }) => ({ c, was: mean(t), t: measureCell(c, CONFIRM, SEED + 5000, FRESH_FROM) })).sort((a, b) => mean(b.t) - mean(a.t));
  const out = [`money plays, features ${features || 'none'}, ${level}: ${first.length} habits, the top ${kept.length} replayed on fresh snaps (seed ${SEED + 5000}, from #${FRESH_FROM})`];
  for (const k of kept) out.push(`${row(label(k.c), k.t)}  search ${k.was.toFixed(2)}  best ${k.t.best.map((b) => `#${b.i} ${b.yds}yd`).join(', ')}`);
  if (env['COVER']) {
    for (const k of kept.slice(0, Number(env['COVER']))) {
      for (const blitzers of [0, 1, 2]) {
        out.push(`${label(k.c)} v ${blitzers} blitzing: ${COVERAGE_TYPES.map((v: CoverageType) => `${v} ${mean(measureCell({ ...k.c, coverage: v, blitzers }, SNAPS * 2, SEED + 9000, FRESH_FROM)).toFixed(2)}`).join('  ')}`);
      }
    }
  }
  console.log(out.join('\n'));
});
