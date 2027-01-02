import { describe, expect, it } from 'vitest';
import { step } from '../../../engine/src';
import type { Assignment, Side } from '../../../src/game/learned/drill';
import { inputsOf } from '../../../src/game/learned/drill';
import { IN_PLAY } from '../../../src/game/learned/full/in_play';
import { lineUpSnap, playSnap, PRACTICED, snapAt, snapConfig, TeamCoach, type Library, type Snap } from '../../../src/game/learned/full/practice';
import { rowsOf, Team, type Learned } from '../../../src/game/learned/full/team';
import type { MatchupId } from '../../../src/game/learned/record';
import { TOGETHER } from '../../../src/game/learned/full/trained';
import { isCurrent, type TrainedFile } from '../../../src/game/learned/training';
import { COACH, freshNets, readStages } from '../../../src/game/learned/session';

const empty: Library = Object.fromEntries((Object.keys(IN_PLAY) as MatchupId[]).flatMap((m) => { const d = IN_PLAY[m]?.drill; return d ? [[m, freshNets(1, COACH.hidden, d)]] : []; }));
/** Minds that like something: the last layer filled with a seeded pattern, so they choose. */
const keen: Library = Object.fromEntries(Object.entries(empty).map(([m, n]) => [m, Object.fromEntries((['back', 'tackler'] as const).map((s) => { const w = n[s].w.slice(), from = w.length - n[s].outputs * (n[s].hidden + 1); for (let i = from; i < w.length; i++) w[i] = ((i * 7919) % 101) / 500 - 0.1; return [s, { ...n[s], w }]; }))])) as Library;
const man = (L: Library, ask: Assignment = 'line', learns = false) => (_: string, _s: Side): Learned => ({ ask, wander: 0, learns, mind: (m, side) => L[m]?.[side] ?? null });
const pass: Snap = { play: 'core_mesh', part: 'no_lines', defense: 'man', sit: { down: 3, distance: 4, yardsToGoal: 60 }, seed: 11 };
const run: Snap = { ...pass, play: 'insideZone', part: 'lines' };

describe('every learned man of a play at once', () => {
  it('empty men stand where they lined up', () => {
    const was = lineUpSnap(pass), { state } = playSnap(pass, man(empty));
    for (const d of state.disks) { const h = was.disks.find((x) => x.id === d.id)!; expect(Math.hypot(d.pos.x - h.pos.x, d.pos.y - h.pos.y)).toBeLessThan(0.5); }
  });
  it('the same snap with the same minds is the same snap', () => {
    for (const x of [pass, run]) expect(playSnap(x, man(keen)).state).toEqual(playSnap(x, man(keen)).state);
  });
  it('every man says what he is in, and nobody is quietly on today’s AI', () => {
    for (const x of [pass, run]) {
      const config = snapConfig(x);
      let s = lineUpSnap(x);
      const ids = s.disks.map((d) => d.id), team = new Team(config, x.sit, Object.fromEntries(ids.map((id) => [id, man(keen)(id, 'back')])), x.seed);
      s = step(s, [...team.take(s), { type: 'snap' }], config);
      let handed = 0;
      for (let i = 0; i < 600 && s.phase !== 'resolved'; i++) {
        const at = s.tick % 2 === 0;
        s = step(s, team.orders(s), config);
        if (!at) continue;
        expect([...team.doing.keys()].sort()).toEqual([...ids].sort());
        const engine = ids.filter((id) => team.doing.get(id)!.kind === 'engine');
        for (const id of ids) if (!s.minds?.[id] && s.phase === 'live') expect(engine).toContain(id);
        handed = Math.max(handed, engine.filter((id) => (team.doing.get(id) as { why: string }).why === 'the handoff').length);
        for (const d of team.doing.values()) if (d.kind === 'mind') { const r = rowsOf(d); expect(r.picked).toBeGreaterThanOrEqual(0); expect(Number.isNaN(r.rows[r.picked]!.worth)).toBe(false); }
      }
      expect(handed).toBe(x === run ? 2 : 0);
    }
  });
  it('a back given to a mind still takes the handoff', () => {
    for (const { play } of PRACTICED.slice(6)) for (let seed = 1; seed < 6; seed++) {
      const { state } = playSnap({ ...run, play, seed }, man(keen));
      expect(state.yac?.carrierId).toBe(state.disks.find((d) => d.role === 'RB')!.id);
    }
  });
  it('what a man did is paid his share of his job and the rest the snap’s EPA, and only those who learn write it down', () => {
    const { team, epa } = playSnap(pass, man(keen, 'epa', true));
    expect(team.stretches.length).toBeGreaterThan(10);
    for (const t of team.stretches) {
      expect(t.trace.seen.length).toBe(90 * inputsOf(IN_PLAY[t.matchup]!.drill));
      const sum = t.trace.got.slice(0, t.trace.n).reduce((a, b) => a + b, 0);
      // A carrier's drill counts from where he is: the rest count from nothing.
      if (t.matchup !== 'tackle') expect(sum).toBeCloseTo(epa * (t.side === 'back' ? 1 : -1), 3);
    }
    expect(playSnap(pass, man(keen)).team.stretches).toEqual([]);
  });
});

describe('the men practicing together', () => {
  it('comes to every play, part, call and goal', () => {
    const many = Array.from({ length: PRACTICED.length * 2 * 4 * 5 }, (_, n) => snapAt(n, n));
    expect(new Set(many.map((x) => `${x.play}|${x.part}|${x.defense}`)).size).toBe(6 * 2 * 2 + 2 * 3 * 2);
  });
  it('moves the minds it was given in a copy', () => {
    const before = empty.coverage!.back.w.slice(), c = new TeamCoach(1, empty, 100);
    for (let i = 0; i < 6; i++) c.snap();
    expect(c.minds.coverage!.back.w).not.toEqual(before);
    expect(empty.coverage!.back.w).toEqual(before);
  });
});

describe('the minds the plays taught', () => {
  it('fit their drills as they are now, at every stage', async () => {
    for (const [m, load] of Object.entries(TOGETHER)) {
      const d = IN_PLAY[m as MatchupId]!.drill, f = (await load()) as { default?: unknown }, file = (f.default ?? f) as TrainedFile;
      expect([m, isCurrent(file, d)]).toEqual([m, true]);
      expect([m, ...readStages(file, d).map((s) => s.reps)]).toEqual([m, 100, 1000, 5000, 20_000]);
    }
  });
});
