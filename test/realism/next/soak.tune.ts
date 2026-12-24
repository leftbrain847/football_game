import { it } from 'vitest';
import { DEFAULT_PLAYS, MOVE_KINDS, createPlay, step } from '../../../engine/src';
import { playSnap, snapOf, type CellSpec } from './measure';
import { DEEP_READER, ORDINARY, type DefendHabit, type Person } from './person';

// The soak: every play, many habits, both sides, a feature set on. Fails on a snap that throws, never ends, holds a number
// that isn't finite, or doesn't replay from its own logged inputs through a JSON copy of the state halfway.
// `FEATURES=ready SNAPS=20 npm run tune -- test/realism/next/soak`.
it('soak: every snap ends and replays', { timeout: 7_200_000 }, () => {
  const n = Number(process.env['SNAPS'] ?? 20), features = process.env['FEATURES'] ?? 'ready', seed = Number(process.env['SEED'] ?? 301);
  const people: Person[] = [
    ORDINARY, { ...ORDINARY, pass: DEEP_READER, catchCall: 'high' }, { ...ORDINARY, pass: { kind: 'keep', atMs: 400 } }, { ...ORDINARY, pass: { kind: 'drift', x: 1, y: -0.3, driftMs: 2500 }, catchCall: 'run' },
    ...MOVE_KINDS.map((move): Person => ({ ...ORDINARY, carry: { kind: 'move', move, timed: false } })),
  ];
  const defends: (DefendHabit | null)[] = [null, 'chase', 'switcher', 'swim', 'bull', 'spin'];
  const bad: string[] = [];
  let snaps = 0;
  for (const p of DEFAULT_PLAYS.entries) {
    const specs: CellSpec[] = [...people.map((person) => ({ playId: p.id, person, features })), ...defends.map((defend) => ({ playId: p.id, defend, features }))];
    specs.forEach((c, k) => {
      for (let i = 0; i < n; i++) {
        const what = `${p.id} ${c.person ? JSON.stringify(c.person) : `defend ${c.defend}`} #${i} seed ${seed + k}`;
        snaps++;
        try {
          const a = playSnap(c, i, seed + k);
          if (!a.end.result) { bad.push(`never ended: ${what}`); continue; }
          if (a.end.disks.some((d) => ![d.pos.x, d.pos.y, d.vel.x, d.vel.y].every(Number.isFinite)) || !Number.isFinite(a.end.result.yards)) bad.push(`not finite: ${what}`);
          const { n: s0 } = snapOf(c, i, seed + k);
          let s = createPlay(s0.config, s0.setup);
          a.inputs.forEach((x, t) => {
            if (t === a.inputs.length >> 1) s = JSON.parse(JSON.stringify(s));
            s = step(s, JSON.parse(JSON.stringify(x)), s0.config);
          });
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
