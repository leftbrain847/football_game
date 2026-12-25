import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, applyPresnapInputs, assignCoverage, boxSafetyOf, canLineCall, createPlay, defenseLayer, jobId, lineCall, observedAt, resolveConfig, rushersOf, step, type JobKind, type PlayState, type PlayerInput } from '../src';

/** A defender's job given at the line (`next.ps`, sim/next/ps_jobs.ts). */
const cfg = resolveConfig(DEFAULT_GAME_CONFIG, defenseLayer({ packageId: 'nickel', coverage: 'cover1', blitzers: 0 }), { next: { ps: { enabled: true } } });
const lined = (calls: PlayerInput[] = [], c = cfg, seed = 5): PlayState => step(createPlay(c, { seed, down: 2, distance: 7, yardsToGoal: 60 }), [{ type: 'callPlay', playId: 'drive' }, ...calls], c);
const job = (id: string, kind: JobKind | null) => lineCall('job', 0, jobId(id, kind));
const covers = (s: PlayState) => assignCoverage(s, observedAt(s, 0), cfg);
const idOf = (s: PlayState, role: string, i = 0): string => s.disks.filter((d) => d.side === 'defense' && d.role === role)[i]!.id;

describe('a job at the line', () => {
  it('blitz: any man comes, his receiver is somebody else\'s or open, and taking it back is the call again', () => {
    const base = lined();
    for (const role of ['LB', 'CB', 'S']) {
      const id = idOf(base, role), s = lined([job(id, 'blitz')]);
      expect(rushersOf(s, cfg)).toEqual([...rushersOf(base, cfg), id].sort());
      expect(covers(s)[id]).toBeUndefined();
      expect(JSON.stringify(lined([job(id, 'blitz'), job(id, null)]))).toBe(JSON.stringify(base));
    }
  });
  it('a blitzer told to blitz is no extra man; told to drop, nobody comes in his place', () => {
    const one = resolveConfig(cfg, defenseLayer({ packageId: 'nickel', coverage: 'cover1', blitzers: 1 })), base = lined([], one), rush = rushersOf(base, one);
    const id = base.disks.find((d) => d.role === 'LB' && rush.includes(d.id))!.id;
    expect(rushersOf(lined([job(id, 'blitz')], one), one).sort()).toEqual([...rush].sort());
    expect(rushersOf(lined([job(id, 'hook')], one), one).sort()).toEqual(rush.filter((r) => r !== id).sort());
    // The coach already sends a man, and the call's own blitzer comes too: a word to either touches only him.
    const coached = resolveConfig(one, { defense: { duties: { [id]: { kind: 'pressure' } } } }), all = rushersOf(lined([], coached), coached);
    expect(all.length).toBe(rush.length + 1);
    expect(rushersOf(lined([job(id, 'blitz')], coached), coached).sort()).toEqual([...all].sort());
    expect(rushersOf(lined([job(id, 'deep')], coached), coached).sort()).toEqual(all.filter((r) => r !== id).sort());
  });
  it('the screen applies a call at once and the step applies it again: a job and a shift in one tick end the same as from the log', () => {
    for (const dir of [-1, 1] as const) for (const id of ['d0', 'd1', 'd2', 'd3', 'd4', 'd5']) for (const calls of [[job(id, 'hook'), lineCall('shift', dir)], [lineCall('shift', dir), job(id, 'deep')]]) {
      const s = lined(), logged = step(s, calls, cfg), live = step(applyPresnapInputs(s, calls, cfg).state, calls, cfg);
      expect(JSON.stringify(live), `${id} ${dir}`).toBe(JSON.stringify(logged));
    }
  });
  it('a run blitz\'s box safety told to drop doesn\'t bite at the line first', () => {
    const rb = resolveConfig(cfg, defenseLayer({ packageId: 'base43', coverage: 'runBlitz', blitzers: 0 })), base = lined([], rb), id = boxSafetyOf(base, rb)!.id;
    const depth = (calls: PlayerInput[]): number => { let s = step(lined(calls, rb), [{ type: 'snap' }], rb); for (let k = 0; k < 10; k++) s = step(s, [], rb); return s.disks.find((d) => d.id === id)!.pos.y; };
    expect(depth([job(id, 'deep')])).toBeGreaterThan(depth([]) + 1);
  });
  it('a safety told to come starts downhill at the snap on a run, not once he has read it', () => {
    const id = idOf(lined(), 'S');
    let s = step(createPlay(cfg, { seed: 5, down: 2, distance: 7, yardsToGoal: 60 }), [{ type: 'setRun', runId: 'insideZone' }, job(id, 'blitz')], cfg);
    s = step(s, [{ type: 'snap' }], cfg);
    const y0 = s.disks.find((d) => d.id === id)!.pos.y;
    for (let k = 0; k < 12; k++) s = step(s, [], cfg);
    expect(s.phase).toBe('live');
    expect(y0 - s.disks.find((d) => d.id === id)!.pos.y).toBeGreaterThan(0.8);
  });
  it('a drop: a lineman leaves the rush for the nearest hook, a linebacker goes deep on his side, a flat is the flat asked for', () => {
    const base = lined(), dl = idOf(base, 'DL'), lb = idOf(base, 'LB'), cb = idOf(base, 'CB');
    const s = lined([job(dl, 'hook'), job(lb, 'deep'), job(cb, 'flatRight')]);
    expect(rushersOf(s, cfg)).not.toContain(dl);
    expect(covers(s)[dl]).toMatchObject({ type: 'zone', deep: false });
    expect(covers(s)[lb]).toMatchObject({ type: 'zone', deep: true });
    const flat = covers(s)[cb]!;
    expect(flat.type === 'zone' && flat.landmark.x).toBeCloseTo(s.spotX + cfg.defense.areas['flatRight']!.x, 5);
  });
  it('is refused for a man on offense, a job there isn\'t, and with the feature off; and never changes the config', () => {
    const s = lined(), before = JSON.stringify(cfg.defense.duties);
    for (const id of ['o1|blitz', 'd4|toString', 'd4', 'nobody|deep']) expect(canLineCall(s, lineCall('job', 0, id), cfg), id).toBe(false);
    const off = resolveConfig(cfg, { next: { ps: { enabled: false } } });
    expect(JSON.stringify(lined([job(idOf(s, 'LB'), 'blitz')], off))).toBe(JSON.stringify(lined([], off)));
    lined([job(idOf(s, 'LB'), 'blitz')]);
    expect(JSON.stringify(cfg.defense.duties)).toBe(before);
  });
  it('plays to the whistle with any set of jobs, the same each time', () => {
    const kinds: JobKind[] = ['blitz', 'deep', 'hook', 'flatLeft', 'flatRight'];
    for (let seed = 1; seed <= 20; seed++) {
      const run = (): PlayState => {
        let s = lined(Array.from({ length: 11 }, (_, i) => i).filter((i) => (seed >> (i % 5)) & 1).map((i) => job(`d${i}`, kinds[(i + seed) % 5]!)), cfg, seed);
        for (let k = 0; k < 20; k++) s = step(s, [], cfg);
        s = step(s, [{ type: 'snap' }], cfg);
        while (s.phase !== 'resolved') s = step(s, [], cfg);
        return s;
      };
      expect(JSON.stringify(run())).toBe(JSON.stringify(run()));
    }
  });
});
