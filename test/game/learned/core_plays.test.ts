import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, DEFAULT_PLAYS, DEFAULT_ROUTES, createPlay, distance, resolveConfig, step, type PlayState, type ResolvedConfig } from '../../../engine/src';
import { CORE_LOOKS, CORE_PARTS, CORE_PLAYS, CORE_ROUTES, clockOf, coreJobs, coreLayer, coreMenOf, corePlay, corePlayDefs, lineUpCore, lookOf, partsOf, type CoreDefenseId, type CoreLook, type CorePart } from '../../../src/game/learned/core_plays';
import { engineLayers } from '../../../src/game/learned/mode';

const configOf = (play: string, defense: CoreDefenseId, part: CorePart, look: CoreLook = 'core'): ResolvedConfig => resolveConfig(DEFAULT_GAME_CONFIG, ...engineLayers(), coreLayer(play, defense, part, look));
/** Every pass from every look. */
const PASSES = CORE_LOOKS.flatMap((look) => CORE_PLAYS.flatMap((p) => { const q = corePlay(p.id, look); return q.type === 'pass' ? [{ id: p.id, look, p: q }] : []; }));
const EVERY = CORE_LOOKS.flatMap((look) => CORE_PLAYS.map((p) => ({ id: p.id, look, p: corePlay(p.id, look) })));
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
    for (const { id, look, p } of PASSES) {
      const c = configOf(id, 'zone', 'full', look), s = lineUpCore(c, setup, id, look), ids = coreMenOf(s);
      for (const [slot, r] of Object.entries(p.routes)) expect(s.disks.find((d) => d.id === ids[slot as 'X'])!.routeId, `${p.id} ${slot}`).toBe(r.route);
      // With two receivers or two tight ends inside, today's passer may take those two in the other order.
      if (look === 'core' || look === 'trips') expect(step(s, [{ type: 'snap' }], c).qb.progression, p.id).toEqual(p.reads.map((k) => ids[k]));
    }
  });
});

describe('a part of a play is the full play with men left out', () => {
  it('leaves the men who stay on the same spots, on a hash too', () => {
    for (const look of CORE_LOOKS) for (const defense of DEFENSES) for (const spotX of [undefined, 20, 33]) {
      const full = new Map(menAt(createPlay(configOf('core_mesh', defense, 'full', look), { ...setup, spotX })).map((m) => [m.man, m.at]));
      expect(full.size, look).toBe(22);
      for (const part of CORE_PARTS) for (const m of menAt(createPlay(configOf(playFor(part), defense, part, look), { ...setup, spotX }))) {
        expect(distance(m.at, full.get(m.man as 'X')!), `${look} ${defense} ${part} ${m.man}`).toBeLessThan(1e-9);
      }
    }
  });

  it('is the engine\'s own 11 personnel in the core look, its defense a centimetre to the left', () => {
    const plain = createPlay(resolveConfig(DEFAULT_GAME_CONFIG), setup).disks, core = createPlay(configOf('core_mesh', 'zone', 'full'), setup).disks;
    expect(core.map((d) => [d.id, d.role])).toEqual(plain.map((d) => [d.id, d.role]));
    for (const [i, d] of core.entries()) expect(distance(d.pos, plain[i]!.pos), d.id).toBeLessThan(0.011);
  });

  it('brings out the look\'s own people', () => {
    const count = (look: CoreLook, role: string): number => createPlay(configOf('core_mesh', 'zone', 'full', look), setup).disks.filter((d) => d.role === role).length;
    expect(CORE_LOOKS.map((k) => [k, count(k, 'WR'), count(k, 'TE'), count(k, 'LB'), count(k, 'CB')])).toEqual([['core', 3, 1, 2, 3], ['trips', 3, 1, 2, 3], ['ten', 4, 0, 1, 4], ['twelve', 2, 2, 3, 2]]);
    for (const look of CORE_LOOKS) expect(lookOf(createPlay(configOf('core_mesh', 'zone', 'full', look), setup))).toBe(look);
    const s = createPlay(configOf('core_mesh', 'zone', 'full', 'trips'), setup);
    expect(menAt(s).filter((m) => ['H', 'Y', 'Z'].includes(m.man)).every((m) => m.at.x > s.spotX)).toBe(true);
  });

  it('has the men J asked for: passes without lines, runs with the lines and the carrier', () => {
    const who = (part: CorePart): string[] => menAt(createPlay(configOf(playFor(part), 'zone', part), setup)).map((m) => m.man).sort();
    expect(who('no_lines')).toEqual(['CB_L', 'CB_R', 'H', 'LB_L', 'LB_R', 'NB', 'QB', 'RB', 'S_L', 'S_R', 'X', 'Y', 'Z']);
    expect(who('lines')).toEqual(['C', 'DE_L', 'DE_R', 'DT_L', 'DT_R', 'LG', 'LT', 'QB', 'RB', 'RG', 'RT']);
  });

  it('gives each man in a pass without lines the job he has in the full play', () => {
    for (const defense of DEFENSES) for (const { id, look, p } of PASSES) {
      const jobsBy = (part: CorePart) => {
        const c = configOf(id, defense, part, look), s = lineUpCore(c, setup, id, look), name = new Map(Object.entries(coreMenOf(s)).map(([m, id]) => [id, m]));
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
    for (const defense of DEFENSES) for (const { id: playId, look, p } of EVERY) for (const part of partsOf(p)) {
      const c = configOf(playId, defense, part, look), s = lineUpCore(c, setup, playId, look), before = JSON.stringify(s), jobs = coreJobs(s, c);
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
    for (const { id, look, p } of PASSES) {
      const c = configOf(id, 'man', 'no_lines', look), s = lineUpCore(c, setup, id, look), ids = coreMenOf(s);
      const covered = Object.values(coreJobs(s, c)).filter((j) => j.kind === 'man').map((j) => j.targetId).sort();
      expect(covered, p.id).toEqual([ids.X, ids.Z, ids.Y, ids.H, ids.RB].sort());
    }
  });

  it('ask a receiver for a spot an average man reaches on time when nobody is in his way', () => {
    for (const { id: playId, look, p } of PASSES) {
      // The defense stands a long way off, so nothing but his own legs decides it.
      const c = resolveConfig(DEFAULT_GAME_CONFIG, ...engineLayers(), coreLayer(playId, 'zone', 'no_lines', look), { qb: { policy: 'player' }, defense: { policy: 'stand' }, routes: { release: { enabled: false } }, formation: { defenseSpots: Array.from({ length: 7 }, (_, i) => ({ x: i * 2 - 6, y: 80 })) } });
      let s = lineUpCore(c, { ...setup, yardsToGoal: 90 }, playId, look);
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
    for (const defense of DEFENSES) for (const { id, look, p } of EVERY) for (const part of partsOf(p)) {
      const c = configOf(id, defense, part, look);
      for (const seed of look === 'core' ? [1, 2] : [1]) {
        let s = step(lineUpCore(c, { ...setup, seed }, id, look), [{ type: 'snap' }], c);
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
