import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, DEFAULT_PLAYS, answerShow, canLineCall, createPlay, defenseLayer, firstSteps, keptIn, lineCall, lineTick, preSnapSpot, protection, resolveConfig, rushersOf, shedScale, step, type DefenseCall, type PlayState, type PlayerInput, type ResolvedConfig } from '../src';

/** At the line (`next.ps`, sim/next/ps_line.ts). */
const ON = { next: { ps: { enabled: true } } };
const call = (coverage: DefenseCall['coverage'], blitzers = 0): DefenseCall => ({ packageId: 'nickel', coverage, blitzers });
const cfgOf = (d: DefenseCall, ...layers: object[]): ResolvedConfig => resolveConfig(DEFAULT_GAME_CONFIG, defenseLayer(d), ...layers);
const lined = (c: ResolvedConfig, playId: string, calls: PlayerInput[] = [], seed = 7): PlayState => {
  let s = createPlay(c, { seed, down: 1, distance: 10, yardsToGoal: 60 });
  s = step(s, [{ type: 'callPlay', playId }, ...calls], c);
  for (let k = 0; k < 40; k++) s = step(s, [], c);
  return s;
};
const snapped = (s: PlayState, c: ResolvedConfig): PlayState => step(s, [{ type: 'snap' }], c);
const played = (s: PlayState, c: ResolvedConfig): PlayState => { let x = snapped(s, c); while (x.phase !== 'resolved') x = step(x, [], c); return x; };
const lbs = (s: PlayState) => s.disks.filter((d) => d.role === 'LB').sort((a, b) => Math.abs(a.home.x - s.spotX) - Math.abs(b.home.x - s.spotX) || (a.id < b.id ? -1 : 1));
const back = (s: PlayState) => s.disks.find((d) => d.side === 'offense' && d.role === 'RB')!;
const line = (s: PlayState) => s.disks.filter((d) => d.role === 'OL');
const at = (s: PlayState, id: string) => s.disks.find((d) => d.id === id)!;
const PASS = 'drive', RUN = 'insideZone';

describe('off', () => {
  it('a line call does nothing: the snap is the same, tick for tick', () => {
    const c = cfgOf(call('cover3', 1));
    const all: PlayerInput[] = [lineCall('slide', 1), lineCall('mike', 0, 'd4'), lineCall('keepIn', 1, 'o5'), lineCall('shift', 1), lineCall('corners', -1), lineCall('showBlitz', 1), lineCall('hardCount', 0, '1')];
    for (let seed = 1; seed <= 6; seed++) expect(JSON.stringify(played(lined(c, PASS, all, seed), c))).toBe(JSON.stringify(played(lined(c, PASS, [], seed), c)));
  });
  it('its hooks read a config from before the slots as off', () => {
    const c = cfgOf(call('cover3', 1)), { next: _, ...rest } = c, old = rest as ResolvedConfig, s = snapped(lined(c, PASS), c), d = s.disks.find((x) => x.role === 'LB')!;
    expect([preSnapSpot(d, s, () => [], old), protection(s, [], [], old), shedScale(s, d.id, old)]).toEqual([null, null, 1]);
    expect([answerShow(s, old), firstSteps(s, old), lineTick(s, old)].every((x) => x === s)).toBe(true);
    expect(canLineCall(lined(c, PASS), lineCall('slide', 1), old)).toBe(false);
  });
  it('on with no call, an engine-run passer: every play of the book is the same as off', () => {
    for (const d of [call('cover3', 1), call('man', 2)]) {
      const off = cfgOf(d), on = cfgOf(d, ON);
      DEFAULT_PLAYS.entries.forEach((p, i) => expect(JSON.stringify(played(lined(on, p.id, [], 40 + i), on)), p.id).toBe(JSON.stringify(played(lined(off, p.id, [], 40 + i), off))));
    }
  });
});

describe('on: the same calls play the same snap', () => {
  it('is deterministic', () => {
    const c = cfgOf(call('cover1', 1), ON);
    const calls: PlayerInput[] = [lineCall('slide', -1), lineCall('keepIn', 1, 'o5'), lineCall('corners', -1), lineCall('showBlitz', 1)];
    for (let seed = 1; seed <= 6; seed++) expect(JSON.stringify(played(lined(c, PASS, calls, seed), c))).toBe(JSON.stringify(played(lined(c, PASS, calls, seed), c)));
  });
});

describe('protection', () => {
  const six = cfgOf(call('man', 2), ON);
  it('a slide leaves the extra rusher on the far side', () => {
    for (const dir of [-1, 1] as const) {
      const s = snapped(lined(six, PASS, [lineCall('slide', dir)]), six);
      const taken = Object.values(s.line!.assignments);
      const free = s.line!.rushers.filter((id) => !taken.includes(id));
      expect(free).toHaveLength(1);
      const x = at(s, free[0]!).pos.x;
      expect(s.line!.rushers.every((id) => (at(s, id).pos.x - x) * dir >= 0)).toBe(true);
    }
  });
  it('a slide against four puts the spare lineman on its side of the ball, and nobody crosses', () => {
    const c = cfgOf(call('cover3'), ON);
    const s0 = lined(c, PASS, [lineCall('slide', 1)]);
    const l = protection(s0, rushersOf(s0, c), line(s0), c)!;
    const men = line(s0).sort((a, b) => a.pos.x - b.pos.x);
    const spare = men.filter((m) => l.assignments[m.id] === null);
    expect(spare).toHaveLength(1);
    expect(spare[0]!.pos.x).toBeGreaterThan(s0.spotX);
    const xs = men.flatMap((m) => (l.assignments[m.id] ? [at(s0, l.assignments[m.id]!).pos.x] : []));
    expect(xs).toEqual([...xs].sort((a, b) => a - b));
  });
  it('a back kept in takes the sixth rusher and runs no route; a new route lets him out', () => {
    const s0 = lined(six, PASS), rb = back(s0).id;
    const s = snapped(lined(six, PASS, [lineCall('keepIn', 1, rb)]), six);
    expect(at(s, rb).path).toBeNull();
    expect(s.line!.assignments[rb]).toBeTruthy();
    expect(new Set(Object.values(s.line!.assignments)).size).toBe(6);
    expect(s.qb.progression).not.toContain(rb);
    const out = snapped(lined(six, PASS, [lineCall('keepIn', 1, rb), { type: 'setRoute', diskId: rb, routeId: 'flat' }]), six);
    expect(keptIn(out, rb)).toBe(false);
    expect(at(out, rb).path?.defId).toBe('flat');
  });
  it('a kept-in back with nobody to block lets himself out', () => {
    const c = cfgOf(call('cover3'), { qb: { policy: 'player' } }, ON);
    let out = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const s0 = lined(c, PASS, [], seed), rb = back(s0).id;
      let s = snapped(step(s0, [lineCall('keepIn', 1, rb)], c), c);
      for (let k = 0; k < 60 && s.phase === 'live'; k++) {
        if (at(s, rb).path) { out++; expect(s.timeMs - s.snapTimeMs!).toBeGreaterThanOrEqual(c.next.ps.protect.releaseMs); break; }
        s = step(s, [], c);
      }
    }
    expect(out).toBeGreaterThan(0);
  });
  it('the right Mike is met square and settles the count; a wrong one costs time on the man who comes', () => {
    const c = cfgOf(call('man', 1), ON), s0 = lined(c, PASS), [comes, stays] = lbs(s0);
    expect(rushersOf(s0, c)).toContain(comes!.id);
    const right = snapped(step(s0, [lineCall('mike', 0, comes!.id)], c), c), wrong = snapped(step(s0, [lineCall('mike', 0, stays!.id)], c), c);
    expect(right.line!.freeUntil).toEqual({});
    expect(shedScale(right, comes!.id, c)).toBe(c.next.ps.protect.mikeShedFactor);
    expect(shedScale(right, right.line!.rushers.find((id) => id !== comes!.id)!, c)).toBe(c.next.ps.protect.countShedFactor);
    expect(wrong.line!.freeUntil[comes!.id]).toBeGreaterThan(wrong.snapTimeMs!);
    expect(shedScale(wrong, comes!.id, c)).toBe(c.next.ps.protect.missShedFactor);
  });
  it('a Mike who does not come costs the whole front', () => {
    const c = cfgOf(call('cover3'), ON), s0 = lined(c, PASS), s = snapped(step(s0, [lineCall('mike', 0, lbs(s0)[0]!.id)], c), c);
    for (const id of s.line!.rushers) expect(shedScale(s, id, c)).toBe(c.next.ps.protect.missShedFactor);
  });
  it('a back kept in on play action blocks: no route, no read, never both', () => {
    let s = snapped(lined(six, 'paBoot', [lineCall('keepIn', 1, back(lined(six, 'paBoot')).id)]), six);
    const rb = back(s).id;
    expect(at(s, rb).path).toBeNull();
    expect(s.qb.progression).not.toContain(rb);
    while (s.phase === 'live') { expect(!!at(s, rb).path && !!s.line?.engagements.some((e) => e.blockerIds.includes(rb))).toBe(false); s = step(s, [], six); }
  });
  it('with no line in front of him a kept-in man goes out at once', () => {
    const c = cfgOf(call('cover3'), ON, { formation: { lineCount: 0 }, qb: { policy: 'player' } });
    const s0 = lined(c, PASS), rb = back(s0).id;
    let s = snapped(step(s0, [lineCall('keepIn', 1, rb)], c), c);
    if (s.line) return expect(s.line.assignments[rb]).toBeDefined();
    s = step(s, [], c);
    expect(at(s, rb).path?.kind).toBe('route');
  });
  it('a new play drops the protection called for the last one', () => {
    const s = step(lined(six, PASS, [lineCall('slide', 1), lineCall('mike', 0, 'd5'), lineCall('corners', -1)]), [{ type: 'callPlay', playId: 'slants' }], six);
    expect(s.atLine).toMatchObject({ slide: 0, mike: null, keepIn: [], corners: -1 });
  });
  it('with the pocket shaped too (next.ol), a call names the same edges', () => {
    const both = cfgOf(call('man', 1), ON, { next: { ol: { enabled: true } } }), s0 = lined(both, PASS);
    const plain = snapped(s0, both), called = snapped(step(s0, [lineCall('slide', 1)], both), both);
    expect(called.line!.edges).toEqual(plain.line!.edges);
    expect(called.line!.edges!.length).toBeGreaterThan(0);
  });
  it('is for passes: refused on a run, and for a wide receiver', () => {
    const c = cfgOf(call('cover3'), ON), run = lined(c, RUN), pass = lined(c, PASS);
    const wr = pass.disks.find((d) => d.role === 'WR')!.id;
    expect(canLineCall(run, lineCall('slide', 1), c)).toBe(false);
    expect(canLineCall(run, lineCall('keepIn', 1, back(run).id), c)).toBe(false);
    expect(canLineCall(pass, lineCall('keepIn', 1, wr), c)).toBe(false);
    expect(canLineCall(pass, lineCall('mike', 0, 'd0'), c)).toBe(false);
    expect(step(run, [lineCall('slide', 1)], c).atLine).toBeUndefined();
  });
});

describe('the defense at the line', () => {
  const c = cfgOf(call('cover1'), ON);
  it('shifts the line, presses, backs off, and undoes each', () => {
    const base = lined(c, PASS);
    const yds = c.next.ps.shiftYds;
    const right = lined(c, PASS, [lineCall('shift', 1)]), undone = lined(c, PASS, [lineCall('shift', 1), lineCall('shift', 0)]);
    for (const d of base.disks.filter((x) => x.role === 'DL')) {
      expect(at(right, d.id).home.x).toBeCloseTo(d.home.x + yds, 5);
      expect(at(right, d.id).pos.x).toBeGreaterThan(d.pos.x + yds / 2);
      expect(at(undone, d.id).home).toEqual(d.home);
    }
    const press = lined(c, PASS, [lineCall('corners', -1)]), off = lined(c, PASS, [lineCall('corners', 1)]);
    for (const d of base.disks.filter((x) => x.role === 'CB')) {
      expect(Math.abs(at(press, d.id).pos.y - press.losY - c.next.ps.corners.pressYds)).toBeLessThan(0.5);
      expect(Math.abs(at(off, d.id).pos.y - off.losY - c.next.ps.corners.offYds)).toBeLessThan(0.5);
    }
  });
  it('pressing in a zone call puts the corners on the receivers they can reach, not on their landmarks', () => {
    const z = cfgOf(call('cover3'), ON), s = lined(z, PASS, [lineCall('corners', -1)]), wide = s.disks.filter((d) => d.role === 'WR' || d.role === 'TE');
    const over = s.disks.filter((d) => d.role === 'CB').map((d) => Math.min(...wide.map((r) => Math.abs(r.pos.x - d.pos.x))));
    expect(over.filter((x) => x < 1).length).toBeGreaterThanOrEqual(2);
    expect(snapped(s, z).atLine!.jams!.length).toBeGreaterThan(0);
  });
  it('a pressed receiver who loses the hands is held, then runs his route', () => {
    const s = snapped(lined(c, PASS, [lineCall('corners', -1)]), c);
    const jams = s.atLine!.jams!;
    expect(jams.length).toBeGreaterThan(0);
    expect(at(s, jams[0]!.on).path).toBeNull();
    let x = s;
    while (x.timeMs < jams[0]!.untilMs) x = step(x, [], c);
    expect(at(x, jams[0]!.on).path?.kind).toBe('route');
  });
  it('is let go whatever the hold (not a whole number of ticks), and waits for a ball already on its way', () => {
    const odd = cfgOf(call('cover1'), ON, { next: { ps: { press: { jamMs: 620 } } } });
    let s = snapped(lined(odd, PASS, [lineCall('corners', -1)]), odd);
    const j = s.atLine!.jams![0]!;
    while (s.timeMs < j.untilMs + odd.sim.tickMs) s = step(s, [], odd);
    expect(at(s, j.on).path?.kind).toBe('route');
    const you = cfgOf(call('cover1'), { qb: { policy: 'player' } }, ON);
    let p = snapped(lined(you, PASS, [lineCall('corners', -1)]), you);
    const k = p.atLine!.jams![0]!;
    while (p.timeMs < k.untilMs - 200) p = step(p, [], you);
    p = step(p, [{ type: 'throw', receiverId: k.on, style: 'touch' }], you);
    while (p.phase === 'live' && p.ball.status === 'inFlight') { expect(at(p, k.on).path).toBeNull(); p = step(p, [], you); }
    // Thrown to someone else, he goes when his hold is up.
    let q = snapped(lined(you, PASS, [lineCall('corners', -1)]), you);
    while (q.timeMs < k.untilMs - 200) q = step(q, [], you);
    q = step(q, [{ type: 'throw', receiverId: q.disks.find((d) => d.role === 'TE')!.id, style: 'touch' }], you);
    while (q.timeMs < k.untilMs && q.phase === 'live') q = step(q, [], you);
    if (q.phase === 'live' && !q.yac) expect(at(q, k.on).path?.kind).toBe('route');
  });
  it('showing blitz never changes who blitzes, in any package', () => {
    for (const p of DEFAULT_GAME_CONFIG.formation.defensePackages) for (const b of [0, 1, 2]) {
      const k = cfgOf({ packageId: p.id, coverage: 'cover3', blitzers: b }, ON);
      expect([p.id, b, rushersOf(lined(k, PASS, [lineCall('showBlitz', 1)]), k)]).toEqual([p.id, b, rushersOf(lined(k, PASS), k)]);
    }
  });
  it('showing blitz walks the linebackers up without changing who comes, and may keep an AI back in', () => {
    const base = lined(c, PASS), show = lined(c, PASS, [lineCall('showBlitz', 1)]);
    expect(show.atLine!.show).toHaveLength(c.next.ps.show.count);
    for (const id of show.atLine!.show) expect(Math.abs(at(show, id).pos.y - show.losY - c.next.ps.show.depthYds)).toBeLessThan(0.5);
    expect(rushersOf(show, c)).toEqual(rushersOf(base, c));
    let kept = 0;
    for (let seed = 1; seed <= 60; seed++) { const s = snapped(lined(c, PASS, [lineCall('showBlitz', 1)], seed), c); if (keptIn(s, back(s).id)) kept++; }
    expect(kept / 60).toBeGreaterThan(0.15);
    expect(kept / 60).toBeLessThan(0.6);
  });
});

describe('the hard count', () => {
  const you = cfgOf(call('cover3'), { qb: { policy: 'player' } }, ON);
  const count = (n: number) => lineCall('hardCount', 0, String(n));
  const jumpy = cfgOf(call('cover3'), { qb: { policy: 'player' } }, ON, { next: { ps: { count: { jump: 1 } } } });
  it('draws a man now and then, less often the second time; the same count never works twice', () => {
    let one = 0, two = 0;
    for (let seed = 1; seed <= 400; seed++) {
      const s = createPlay(you, { seed, down: 3, distance: 4, yardsToGoal: 60 }), a = step(s, [count(1)], you);
      let b = a;
      for (let k = 0; k < 50; k++) b = step(b, [], you);
      b = step(b, [count(2)], you);
      if (a.atLine!.jumped!.length) one++;
      if (b.atLine!.jumped!.length) two++;
      expect(step(s, [count(1), count(1)], you).atLine).toEqual(a.atLine);
      expect(canLineCall(b, count(3), you)).toBe(false);
    }
    expect(one / 400).toBeGreaterThan(0.02);
    expect(one / 400).toBeLessThan(0.2);
    expect(two).toBeLessThan(one);
  });
  it('a man who jumps crosses the line, gets back if you wait, and is caught off balance if you snap', () => {
    let s = step(lined(jumpy, PASS), [count(1)], jumpy);
    const id = s.atLine!.jumped![0]!.id;
    for (let k = 0; k < 14; k++) s = step(s, [], jumpy);
    expect(at(s, id).pos.y).toBeLessThan(s.losY);
    const now = snapped(s, jumpy);
    expect(at(now, id).stunUntilMs).toBeGreaterThan(now.timeMs);
    for (let k = 0; k < 40; k++) s = step(s, [], jumpy);
    expect(at(s, id).pos.y).toBeGreaterThan(s.losY);
    expect(at(snapped(s, jumpy), id).stunUntilMs).toBeNull();
  });
  it('a second count never lets a man who jumped off, and he is off balance until he is really back', () => {
    let s = step(lined(jumpy, PASS), [count(1)], jumpy);
    const id = s.atLine!.jumped![0]!.id;
    for (let k = 0; k < 60; k++) {
      if (at(s, id).pos.y < s.losY) {
        expect(canLineCall(s, count(2), jumpy)).toBe(false);
        expect(step(s, [count(2)], jumpy).atLine!.jumped).toEqual(s.atLine!.jumped);
        const now = snapped(s, jumpy);
        if (at(step(s, [], jumpy), id).pos.y < s.losY) expect(at(now, id).stunUntilMs).toBeGreaterThan(now.timeMs);
      }
      s = step(s, [], jumpy);
    }
    expect(canLineCall(s, count(2), jumpy)).toBe(true);
  });
  it('corners and backers off the line never jump, near the goal either', () => {
    const near = createPlay(jumpy, { seed: 3, down: 1, distance: 2, yardsToGoal: 2 }), s = step(near, [count(1)], jumpy);
    for (const j of s.atLine!.jumped!) {
      expect(['DL', 'LB']).toContain(at(s, j.id).role);
      if (at(s, j.id).role === 'LB') expect(Math.abs(at(s, j.id).pos.x - s.spotX)).toBeLessThanOrEqual(jumpy.next.ps.count.boxYds);
    }
    expect(s.atLine!.jumped!.length).toBeGreaterThan(0);
  });
  it('nobody bites: they sit on the snap, on a run too', () => {
    const calm = cfgOf(call('cover3'), ON, { next: { ps: { count: { jump: 0, perAwareness: 0 } } } }), s = snapped(step(lined(calm, PASS), [count(1)], calm), calm);
    expect(shedScale(s, s.line!.rushers[0]!, calm)).toBe(calm.next.ps.count.satShedFactor);
    const r = snapped(step(lined(calm, RUN), [count(1)], calm), calm);
    expect(shedScale(r, r.line!.rushers[0]!, calm)).toBe(calm.next.ps.count.satShedFactor);
  });
});

describe('the tell', () => {
  it('against a person, a blitzer walks up far more often than one who stays; never against the engine', () => {
    const d = call('man', 1), you = cfgOf(d, { qb: { policy: 'player' } }, ON), ai = cfgOf(d, ON);
    let comes = 0, stays = 0;
    for (let seed = 1; seed <= 80; seed++) {
      const s = createPlay(you, { seed, down: 3, distance: 8, yardsToGoal: 60 }), [b, n] = lbs(s), rush = () => rushersOf(s, you);
      if (preSnapSpot(b!, s, rush, you)) comes++;
      if (preSnapSpot(n!, s, rush, you)) stays++;
      expect(preSnapSpot(b!, s, rush, ai)).toBeNull();
    }
    expect(comes / 80).toBeGreaterThan(0.5);
    expect(comes / 80).toBeLessThan(0.9);
    expect(stays / 80).toBeLessThan(0.3);
  });
});
