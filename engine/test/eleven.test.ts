import { describe, expect, it } from 'vitest';
import {
  advanceDisk,
  assignCoverage,
  ballX,
  depthScale,
  diskParams,
  distance,
  fieldLength,
  observedAt,
  pressureOn,
  reactionDelayOf,
  runPlay,
  scatter,
  step,
  type DeepPartial,
  type GameConfig,
  type PlayState,
  type ResolvedConfig,
} from '../src';
import { SETUP, disk, feed, fullConfig, idle, play } from './helpers';

const count = (s: PlayState, role: string) => s.disks.filter((d) => d.role === role).length;
const snapped = (cfg: ResolvedConfig, s: PlayState = play(cfg)) => feed(s, [{ type: 'snap' }], cfg);
/** Player QB (never throws on his own), no pocket timer to speak of. */
const pocket = (o: DeepPartial<GameConfig> = {}) => fullConfig({ qb: { policy: 'player' }, sim: { pocketTimerMs: 20000, maxPlayDurationMs: 20000 }, ...o });

describe('11 on 11 formations', () => {
  it('lines up QB, five linemen, a back, a tight end and three receivers against nickel', () => {
    const s = play(fullConfig());
    expect(s.disks.filter((d) => d.side === 'offense')).toHaveLength(11);
    expect(s.disks.filter((d) => d.side === 'defense')).toHaveLength(11);
    expect([count(s, 'QB'), count(s, 'OL'), count(s, 'RB'), count(s, 'TE'), count(s, 'WR')]).toEqual([1, 5, 1, 1, 3]);
    expect([count(s, 'DL'), count(s, 'LB'), count(s, 'CB'), count(s, 'S')]).toEqual([4, 2, 3, 2]);
  });

  for (const pkg of ['base43', 'nickel', 'dime']) {
    it(`${pkg}: everyone on his own side, on the field, nobody on top of anybody`, () => {
      const cfg = fullConfig({ formation: { defensePackageId: pkg } });
      for (const spotX of [ballX(cfg.sport), 0, 99]) {
        const s = play(cfg, { ...SETUP, spotX });
        expect(s.disks.filter((d) => d.side === 'defense')).toHaveLength(11);
        for (const a of s.disks) {
          const r = diskParams(cfg, a).radiusYds;
          expect(a.pos.x).toBeGreaterThanOrEqual(r);
          expect(a.pos.x).toBeLessThanOrEqual(cfg.sport.field.widthYds - r);
          expect(a.pos.y).toBeLessThanOrEqual(fieldLength(cfg.sport) - r);
          if (a.side === 'offense') expect(a.pos.y + r).toBeLessThanOrEqual(s.losY);
          else expect(a.pos.y - r).toBeGreaterThanOrEqual(s.losY);
          for (const b of s.disks) if (a !== b) expect(distance(a.pos, b.pos)).toBeGreaterThan(r + diskParams(cfg, b).radiusYds);
        }
      }
    });
  }

  it('base 4-3 has three linebackers; dime four corners', () => {
    expect(count(play(fullConfig({ formation: { defensePackageId: 'base43' } })), 'LB')).toBe(3);
    expect(count(play(fullConfig({ formation: { defensePackageId: 'dime' } })), 'CB')).toBe(4);
    expect(() => play(fullConfig({ formation: { defensePackageId: 'nope' } }))).toThrow(/package/);
  });

  it('the line is centred on the ball; corners line up over the widest receivers', () => {
    const cfg = fullConfig();
    const s = play(cfg);
    const ol = s.disks.filter((d) => d.role === 'OL');
    expect(ol.reduce((a, d) => a + d.pos.x, 0) / ol.length).toBeCloseTo(s.spotX);
    const widest = s.disks.filter((d) => d.role === 'WR').sort((a, b) => a.pos.x - b.pos.x);
    const cbx = s.disks.filter((d) => d.role === 'CB').map((d) => d.pos.x);
    expect(cbx).toContain(widest[0]?.pos.x);
    expect(cbx).toContain(widest[widest.length - 1]?.pos.x);
  });
});

describe('the red zone', () => {
  it('the defense plays shallower near the goal: alignments and zone landmarks scale with the room to the end line', () => {
    const cfg = fullConfig({ defense: { coverage: 'cover3' } });
    const depths = (yardsToGoal: number) => {
      const s = play(cfg, { ...SETUP, yardsToGoal });
      const a = assignCoverage(s, observedAt(s, 0), cfg);
      const deepest = Math.max(...s.disks.filter((d) => d.side === 'defense').map((d) => d.pos.y - s.losY));
      const landmarks = Object.values(a).flatMap((x) => (x.type === 'zone' ? [x.landmark.y - s.losY] : []));
      return { scale: depthScale(s.losY, cfg), deepest, deepZone: Math.max(...landmarks) };
    };
    const mid = depths(60), red = depths(5);
    expect(mid.scale).toBe(1);
    expect(mid.deepZone).toBeCloseTo(cfg.defense.zone.deepDepthYds, 6);
    // At the 5: 15 yards to the end line of 30 → half depth; nobody lines up on the end line.
    expect(red.scale).toBeCloseTo(0.5, 6);
    expect(red.deepZone).toBeCloseTo(cfg.defense.zone.deepDepthYds / 2, 6);
    expect(red.deepest).toBeLessThan(mid.deepest / 2 + 0.01);
    expect(red.deepest).toBeLessThan(15 - 2);
    expect(depths(1).scale).toBe(cfg.defense.compress.minScale);
  });
});

describe('the field', () => {
  it('is 100 yards plus two 10-yard end zones by 53⅓, with hashes', () => {
    const f = fullConfig().sport.field;
    expect([f.lengthYds, f.endZoneYds, f.widthYds]).toEqual([100, 10, 53.33]);
    expect(f.hashFromCenterYds).toBeGreaterThan(0);
  });

  it('spots the ball between the hashes and builds the formation around it', () => {
    const cfg = fullConfig();
    const mid = ballX(cfg.sport);
    const left = play(cfg, { ...SETUP, spotX: 2 });
    expect(left.spotX).toBeCloseTo(mid - cfg.sport.field.hashFromCenterYds);
    expect(disk(left, 'o0').pos.x).toBeCloseTo(left.spotX);
    expect(play(cfg).spotX).toBeCloseTo(mid);
  });
});

describe('pass protection v pass rush', () => {
  it('every lineman takes on a rusher within half a second; the spare one doubles', () => {
    const cfg = pocket({ line: { shed: { basePerS: 0, growthPerS2: 0 } } });
    const s = idle(snapped(cfg), 10, cfg);
    const line = s.line!;
    expect(line.rushers.sort()).toEqual(['d0', 'd1', 'd2', 'd3']);
    expect(line.engagements.map((e) => e.rusherId).sort()).toEqual(['d0', 'd1', 'd2', 'd3']);
    expect(line.engagements.some((e) => e.blockerIds.length === 2)).toBe(true);
    expect(new Set(line.engagements.flatMap((e) => e.blockerIds)).size).toBe(5);
  });

  it('the pocket collapses over time even when nobody wins', () => {
    const cfg = pocket({ line: { shed: { basePerS: 0, growthPerS2: 0 } } });
    const s = snapped(cfg);
    const qb = (t: PlayState) => disk(t, 'o0').pos;
    const gap = (t: PlayState) => Math.min(...t.line!.engagements.map((e) => distance(e.contact, qb(t))));
    const a = idle(s, 20, cfg);
    const b = idle(a, 20, cfg);
    const c = idle(b, 20, cfg);
    expect(gap(b)).toBeLessThan(gap(a));
    // Faster as the play goes on.
    expect(gap(b) - gap(c)).toBeGreaterThan((gap(a) - gap(b)) * 0.9);
  });

  it('ratings decide the push: a great rusher on a poor blocker drives him back faster', () => {
    const at = (rush: number, block: number) => {
      const cfg = pocket({ line: { shed: { basePerS: 0, growthPerS2: 0 } } });
      const ratings: Record<string, object> = {};
      for (let i = 0; i < 4; i++) ratings[`d${i}`] = { passRush: rush, strength: rush };
      for (let i = 6; i <= 10; i++) ratings[`o${i}`] = { passBlock: block, strength: block };
      const s = idle(snapped(cfg, play(cfg, { ...SETUP, ratings })), 30, cfg);
      return Math.min(...s.line!.engagements.map((e) => e.contact.y));
    };
    expect(at(95, 20)).toBeLessThan(at(50, 50));
    expect(at(50, 50)).toBeLessThan(at(20, 95));
  });

  it('a rusher who sheds his block and reaches the passer sacks him behind the line', () => {
    const cfg = pocket({ line: { shed: { basePerS: 50 } } });
    const s = idle(snapped(cfg), 200, cfg);
    expect(s.phase).toBe('resolved');
    expect(s.result).toMatchObject({ kind: 'sack', outcome: 'sack', reason: 'sack' });
    expect(s.result!.yards).toBeLessThan(0);
    const log = runPlay({ config: cfg, setup: SETUP, inputs: [{ tick: 0, input: { type: 'snap' } }] }).log;
    const events = log.ticks.flatMap((t) => t.events.map((e) => e.type));
    expect(events).toContain('shed');
    expect(events).toContain('sack');
  });

  it('nobody wins, nobody blitzes: no sack; bring two linebackers and one comes free', () => {
    const quiet = pocket({ line: { shed: { basePerS: 0, growthPerS2: 0 } }, sim: { pocketTimerMs: 4000 } });
    expect(idle(snapped(quiet), 200, quiet).result?.reason).toBe('pocketExpired');
    const blitz = pocket({ line: { shed: { basePerS: 0, growthPerS2: 0 } }, sim: { pocketTimerMs: 4000 }, defense: { rush: { blitzers: 2 } } });
    const s = idle(snapped(blitz), 200, blitz);
    expect(s.result?.reason).toBe('sack');
  });

  it('the auto-QB gets rid of it under pressure (after his throwing motion), and pressure sprays the throw', () => {
    const cfg = fullConfig();
    const s = idle(snapped(cfg), 2, cfg);
    const qb = disk(s, 'o0');
    expect(pressureOn(s, cfg)).toBe(false);
    const near = { ...s, disks: s.disks.map((d) => (d.id === 'd0' ? { ...d, pos: { x: qb.pos.x + 1, y: qb.pos.y + 1 } } : d)) };
    expect(pressureOn(near, cfg)).toBe(true);
    // He decides at once; the ball is out once the motion (`qb.releaseMs`) is done, unless he's sacked first.
    const decided = step(near, [], cfg);
    expect(decided.qb.windup !== null || decided.phase === 'resolved').toBe(true);
    const thrown = step(decided, [], cfg, Math.ceil(cfg.qb.releaseMs / cfg.sim.tickMs) * cfg.sim.tickMs);
    expect(thrown.ball.status === 'inFlight' || thrown.phase === 'resolved').toBe(true);
    const aim = { x: qb.pos.x, y: qb.pos.y + 30 };
    const calm = scatter(qb, aim, 12345, cfg);
    const rushed = scatter(qb, aim, 12345, cfg, cfg.qb.defaultThrowStyle, true);
    expect(distance(rushed.to, aim)).toBeCloseTo(distance(calm.to, aim) * cfg.qb.pressure.errorFactor);
  });
});

describe('coverage behind the rush', () => {
  it('linemen rush; linebackers and the secondary cover', () => {
    const cfg = fullConfig();
    const s = idle(snapped(cfg), 1, cfg);
    const a = s.defense.assignments!;
    for (const d of s.disks.filter((x) => x.side === 'defense')) {
      if (d.role === 'DL') expect(a[d.id]).toBeUndefined();
      else expect(a[d.id]).toBeDefined();
    }
  });

  it('in man, corners take the wide receivers and linebackers the tight end and the back', () => {
    const cfg = fullConfig({ defense: { coverage: 'man' } });
    const s = play(cfg);
    const a = assignCoverage(s, observedAt(s, 0), cfg);
    const roleOf = (id: string) => disk(s, id).role;
    for (const [defId, as] of Object.entries(a)) {
      if (as.type !== 'man') continue;
      const covered = roleOf(as.targetId);
      if (covered === 'WR' && roleOf(defId) !== 'S') expect(roleOf(defId)).toBe('CB');
      if (covered === 'TE' || covered === 'RB') expect(roleOf(defId)).toBe('LB');
    }
    expect(Object.values(a).filter((x) => x.type === 'man')).toHaveLength(5);
  });

  it('awareness shortens a defender’s reaction; route running sharpens a cut', () => {
    const cfg = fullConfig();
    const d = disk(play(cfg), 'd5');
    expect(reactionDelayOf({ ...d, ratings: { awareness: 100 } }, cfg)).toBeLessThan(reactionDelayOf(d, cfg));
    expect(reactionDelayOf({ ...d, ratings: { awareness: 0 } }, cfg)).toBeGreaterThan(reactionDelayOf(d, cfg));
    const s = idle(feed(play(cfg), [{ type: 'setRoute', diskId: 'o1', routeId: 'out' }, { type: 'snap' }], cfg), 18, cfg);
    const wr = disk(s, 'o1');
    const run = (r: object) => {
      let w = { ...wr, ratings: r };
      for (let i = 0; i < 6; i++) w = advanceDisk(w, cfg, 'live', s.losY, s.timeMs + i * cfg.sim.tickMs);
      return Math.atan2(w.vel.y, w.vel.x);
    };
    // The out breaks toward the near (left) sideline: the crisper runner is already heading further across.
    expect(Math.abs(run({ routeRunning: 100 }))).toBeGreaterThan(Math.abs(run({ routeRunning: 0 })));
  });
});

describe('determinism, 11 on 11', () => {
  it('same seed and inputs: deep-equal logs', () => {
    const cfg = fullConfig({ defense: { rush: { blitzers: 1 } } });
    const inputs = [
      { tick: 0, input: { type: 'setRoute' as const, diskId: 'o1', routeId: 'slant' } },
      { tick: 0, input: { type: 'setRoute' as const, diskId: 'o2', routeId: 'go' } },
      { tick: 1, input: { type: 'snap' as const } },
    ];
    const a = runPlay({ config: cfg, setup: { ...SETUP, seed: 7 }, inputs });
    const b = runPlay({ config: cfg, setup: { ...SETUP, seed: 7 }, inputs });
    expect(a.log).toEqual(b.log);
    expect(a.state.phase).toBe('resolved');
  });
});
