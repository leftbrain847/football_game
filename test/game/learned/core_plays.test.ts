import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, DEFAULT_PLAYS, DEFAULT_ROUTES, createPlay, distance, resolveConfig, step, type PlayState, type ResolvedConfig } from '../../../engine/src';
import { CORE_MEN, CORE_PARTS, CORE_PLAYS, CORE_ROUTES, clockOf, coreJobs, coreLayer, coreMenOf, corePlayDefs, lineUpCore, partsOf, type CoreDefenseId, type CorePart } from '../../../src/game/learned/core_plays';
import { engineLayers } from '../../../src/game/learned/mode';

const configOf = (play: string, defense: CoreDefenseId, part: CorePart): ResolvedConfig => resolveConfig(DEFAULT_GAME_CONFIG, ...engineLayers(), coreLayer(play, defense, part));
/** A play that has this part. */
const playFor = (part: CorePart): string => CORE_PLAYS.find((p) => partsOf(p).includes(part))!.id;
const setup = { seed: 11, down: 1, distance: 10, yardsToGoal: 65 };
const DEFENSES: readonly CoreDefenseId[] = ['zone', 'man'];
const menAt = (s: PlayState) => Object.entries(coreMenOf(s)).map(([man, id]) => ({ man, id, at: s.disks.find((d) => d.id === id)!.pos }));

describe('the core plays', () => {
  it('are six passes and the inside run and outside toss, then outside zone and power', () => {
    expect(CORE_PLAYS.filter((p) => p.type === 'pass').map((p) => p.label)).toEqual(['Mesh', 'Stick', 'Shallow cross', 'Y-cross', 'Four verticals', 'All curls']);
    expect(CORE_PLAYS.filter((p) => p.type === 'run').map((p) => p.id)).toEqual(['insideZone', 'toss', 'outsideZone', 'power']);
  });

  it('add to the standard book and routes and change nothing in them', () => {
    const c = resolveConfig(DEFAULT_GAME_CONFIG, coreLayer('core_mesh', 'zone'));
    expect(c.plays.entries.slice(0, DEFAULT_PLAYS.entries.length)).toEqual(DEFAULT_PLAYS.entries);
    expect(c.routes.entries.slice(0, DEFAULT_ROUTES.entries.length)).toEqual(DEFAULT_ROUTES.entries);
    for (const p of corePlayDefs()) expect(DEFAULT_PLAYS.entries.some((x) => x.id === p.id)).toBe(false);
    for (const r of CORE_ROUTES) expect(DEFAULT_ROUTES.entries.some((x) => x.id === r.id)).toBe(false);
  });

  it('say the same route and order the engine will run, the standard four verticals included', () => {
    for (const p of CORE_PLAYS) {
      if (p.type !== 'pass') continue;
      const c = configOf(p.id, 'zone', 'full'), s = lineUpCore(c, setup, p.id), ids = coreMenOf(s);
      for (const [slot, r] of Object.entries(p.routes)) expect(s.disks.find((d) => d.id === ids[slot as 'X'])!.routeId, `${p.id} ${slot}`).toBe(r.route);
      expect(step(s, [{ type: 'snap' }], c).qb.progression, p.id).toEqual(p.reads.map((k) => ids[k]));
    }
  });
});

describe('a part of a play is the full play with men left out', () => {
  it('leaves the men who stay on the same spots, on a hash too', () => {
    for (const defense of DEFENSES) for (const spotX of [undefined, 20, 33]) {
      const full = new Map(menAt(createPlay(configOf('core_mesh', defense, 'full'), { ...setup, spotX })).map((m) => [m.man, m.at]));
      expect([...full.keys()].sort()).toEqual([...CORE_MEN].sort());
      for (const part of CORE_PARTS) for (const m of menAt(createPlay(configOf(playFor(part), defense, part), { ...setup, spotX }))) {
        expect(distance(m.at, full.get(m.man as 'X')!), `${defense} ${part} ${m.man}`).toBeLessThan(1e-9);
      }
    }
  });

  it('has the men J asked for: passes without lines, runs with the lines and the carrier', () => {
    const who = (part: CorePart): string[] => menAt(createPlay(configOf(playFor(part), 'zone', part), setup)).map((m) => m.man).sort();
    expect(who('no_lines')).toEqual(['CB_L', 'CB_R', 'H', 'LB_L', 'LB_R', 'NB', 'QB', 'RB', 'S_L', 'S_R', 'X', 'Y', 'Z']);
    expect(who('lines')).toEqual(['C', 'DE_L', 'DE_R', 'DT_L', 'DT_R', 'LG', 'LT', 'QB', 'RB', 'RG', 'RT']);
  });

  it('gives each man in a pass without lines the job he has in the full play', () => {
    for (const defense of DEFENSES) for (const p of CORE_PLAYS) {
      if (p.type !== 'pass') continue;
      const jobsBy = (part: CorePart) => {
        const c = configOf(p.id, defense, part), s = lineUpCore(c, setup, p.id), name = new Map(Object.entries(coreMenOf(s)).map(([m, id]) => [id, m]));
        return new Map(Object.values(coreJobs(s, c)).map((j) => [j.man, { ...j, targetId: j.targetId && name.get(j.targetId), order: j.order?.map((id) => name.get(id)) }]));
      };
      const full = jobsBy('full');
      for (const [man, job] of jobsBy('no_lines')) {
        if (man === 'QB') expect(job).toMatchObject({ kind: 'pass', byMs: clockOf(p), order: full.get('QB')!.order });
        else expect(job, `${defense} ${p.id} ${man}`).toEqual(full.get(man));
      }
    }
  });
});

describe('assignments', () => {
  it('give every man on the field one, in words, on every play, part and defense', () => {
    for (const defense of DEFENSES) for (const p of CORE_PLAYS) for (const part of partsOf(p)) {
      const c = configOf(p.id, defense, part), s = lineUpCore(c, setup, p.id), before = JSON.stringify(s), jobs = coreJobs(s, c);
      expect(JSON.stringify(s)).toBe(before);
      expect(Object.keys(jobs).sort()).toEqual(s.disks.map((d) => d.id).sort());
      for (const [id, j] of Object.entries(jobs)) {
        expect(j.words.length, `${p.id} ${part} ${j.man}`).toBeGreaterThan(10);
        expect(j.words).not.toMatch(/undefined|NaN|his man/);
        if (j.targetId) expect(s.disks.some((d) => d.id === j.targetId && d.id !== id)).toBe(true);
        if (j.spot) expect(j.spot.x > 0 && j.spot.x < c.sport.field.widthYds).toBe(true);
      }
      if (p.type === 'run') expect(Object.values(jobs).filter((j) => j.kind === 'rush')).toEqual([]);
    }
  });

  it('cover all five receivers in the man call, one man each', () => {
    for (const p of CORE_PLAYS) {
      if (p.type !== 'pass') continue;
      const c = configOf(p.id, 'man', 'no_lines'), s = lineUpCore(c, setup, p.id), ids = coreMenOf(s);
      const covered = Object.values(coreJobs(s, c)).filter((j) => j.kind === 'man').map((j) => j.targetId).sort();
      expect(covered, p.id).toEqual([ids.X, ids.Z, ids.Y, ids.H, ids.RB].sort());
    }
  });

  it('ask a receiver for a spot an average man reaches on time when nobody is in his way', () => {
    for (const p of CORE_PLAYS) {
      if (p.type !== 'pass') continue;
      // The defense stands a long way off, so nothing but his own legs decides it.
      const c = resolveConfig(DEFAULT_GAME_CONFIG, ...engineLayers(), coreLayer(p.id, 'zone', 'no_lines'), { qb: { policy: 'player' }, defense: { policy: 'stand' }, routes: { release: { enabled: false } }, formation: { defenseSpots: Array.from({ length: 7 }, (_, i) => ({ x: i * 2 - 6, y: 80 })) } });
      let s = lineUpCore(c, { ...setup, yardsToGoal: 90 }, p.id);
      const jobs = Object.entries(coreJobs(s, c)).filter(([, j]) => j.kind === 'route');
      s = step(s, [{ type: 'snap' }], c);
      const off = new Map<string, number>();
      while (s.phase === 'live' && off.size < jobs.length) {
        for (const [id, j] of jobs) if (s.timeMs - s.snapTimeMs! === j.byMs) off.set(j.man, distance(s.disks.find((d) => d.id === id)!.pos, j.spot!));
        s = step(s, [], c);
      }
      for (const [man, yds] of off) expect(yds, `${p.id} ${man}`).toBeLessThan(1);
      expect(off.size, p.id).toBe(5);
    }
  });
});

describe('playing them', () => {
  it('ends every snap, and a pass without lines is thrown or over by the clock, never run', () => {
    for (const defense of DEFENSES) for (const p of CORE_PLAYS) for (const part of partsOf(p)) {
      const c = configOf(p.id, defense, part);
      for (const seed of [1, 2]) {
        let s = step(lineUpCore(c, { ...setup, seed }, p.id), [{ type: 'snap' }], c);
        for (let i = 0; i < 800 && s.phase === 'live'; i++) {
          s = step(s, [], c);
          if (part === 'no_lines' && s.ball.status === 'held' && s.ball.carrierId === 'o0') expect(s.timeMs - s.snapTimeMs!).toBeLessThanOrEqual(c.sim.pocketTimerMs + c.qb.releaseMs + c.sim.tickMs);
        }
        expect(s.phase, `${defense} ${p.id} ${part}`).toBe('resolved');
        if (part === 'no_lines') expect(s.events.some((e) => e.type === 'scramble')).toBe(false);
        if (p.type === 'run') expect(s.disks.find((d) => d.id === (s.result?.targetId ?? ''))?.role).toBe('RB');
      }
    }
  });
});
