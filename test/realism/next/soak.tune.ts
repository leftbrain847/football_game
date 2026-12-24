import { it } from 'vitest';
import { DEFAULT_PLAYS, MOVE_KINDS, createPlay, resolveConfig, step, type PlayDef } from '../../../engine/src';
import { base } from '../../game/difficulty_harness';
import { featureLayers, playSnap, snapOf, type CellSpec } from './measure';
import { DEEP_READER, ORDINARY, type DefendHabit, type Person } from './person';

// The soak: every play (a feature's own too), many habits, both sides, a feature set on. Fails on a snap that throws, never
// ends, has a number anywhere in its state that isn't finite on any tick, or doesn't replay from its own logged inputs
// through a JSON copy of the state halfway.
// `FEATURES=ready SNAPS=20 npm run tune -- test/realism/next/soak`.
it('soak: every snap ends and replays', { timeout: 7_200_000 }, () => {
  const n = Number(process.env['SNAPS'] ?? 20), features = process.env['FEATURES'] ?? 'ready', seed = Number(process.env['SEED'] ?? 301);
  const people: Person[] = [
    ORDINARY, { ...ORDINARY, pass: DEEP_READER, catchCall: 'high' }, { ...ORDINARY, pass: { kind: 'keep', atMs: 400 } }, { ...ORDINARY, pass: { kind: 'drift', x: 1, y: -0.3, driftMs: 2500 }, catchCall: 'run' },
    ...MOVE_KINDS.map((move): Person => ({ ...ORDINARY, carry: { kind: 'move', move, timed: false } })),
  ];
  const defends: (DefendHabit | null)[] = [null, 'chase', 'switcher', 'swim', 'bull', 'spin'];
  // New plays live in their feature's config (`next.pb.entries`), where it has any.
  const added = (resolveConfig(base, ...featureLayers(features)).next as unknown as { pb?: { entries?: PlayDef[] } }).pb?.entries ?? [];
  /** The path of the first number that isn't finite, or null. (JSON would turn it into null and hide it.) */
  const notFinite = (x: unknown, at = ''): string | null => {
    if (typeof x === 'number') return Number.isFinite(x) ? null : at;
    if (x === null || typeof x !== 'object') return null;
    for (const [k, v] of Object.entries(x)) {
      const f = notFinite(v, `${at}.${k}`);
      if (f) return f;
    }
    return null;
  };
  const bad: string[] = [];
  let snaps = 0;
  for (const p of [...DEFAULT_PLAYS.entries, ...added]) {
    const specs: CellSpec[] = [...people.map((person) => ({ playId: p.id, type: p.type, person, features })), ...defends.map((defend) => ({ playId: p.id, type: p.type, defend, features }))];
    specs.forEach((c, k) => {
      for (let i = 0; i < n; i++) {
        const what = `${p.id} ${c.person ? JSON.stringify(c.person) : `defend ${c.defend}`} #${i} seed ${seed + k}`;
        snaps++;
        try {
          const a = playSnap(c, i, seed + k);
          if (!a.end.result) { bad.push(`never ended: ${what}`); continue; }
          const { n: s0 } = snapOf(c, i, seed + k);
          let s = createPlay(s0.config, s0.setup);
          let odd: string | null = null;
          a.inputs.forEach((x, t) => {
            if (t === a.inputs.length >> 1) s = JSON.parse(JSON.stringify(s));
            s = step(s, JSON.parse(JSON.stringify(x)), s0.config);
            odd ??= notFinite(s);
          });
          if (odd) bad.push(`not finite at ${odd}: ${what}`);
          if (JSON.stringify(s) !== JSON.stringify(a.end)) bad.push(`replays differently: ${what}`);
        } catch (e) {
          bad.push(`threw ${e instanceof Error ? e.message : e}: ${what}`);
        }
      }
    });
  }
  console.log(`SOAK ${features}: ${snaps} snaps, ${bad.length} bad\n${bad.slice(0, 40).join('\n')}`);
  if (bad.length) throw new Error(`${bad.length} bad snaps`);
});
