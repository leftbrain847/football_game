/** Run fits that hold (`next.rf`, lane RF): off changes nothing; on, every gap has a man, the edge holds, linebackers read, scrape and shed, a safety fills late. */
import { describe, expect, it } from 'vitest';
import { runPlay, step, type DeepPartial, type GameConfig, type PlayState, type ResolvedConfig, type Stone } from '../src';
import { gapX, gapsInOrder, keyOf, rfCommand, rfShedFactor, rfSort } from '../src/sim/next/rf_fits';
import { SETUP, feed, fullConfig, play } from './helpers';

const RUNS = ['insideZone', 'outsideZone', 'sweep', 'toss', 'power', 'counter', 'draw'];
const with_ = (over: DeepPartial<GameConfig> = {}): ResolvedConfig => fullConfig({ ...over, next: { rf: { enabled: true, ...over.next?.rf } } });
const off = fullConfig(), on = with_();

const played = (cfg: ResolvedConfig, runId: string, seed: number, dir: 1 | -1 = 1) =>
  runPlay({ config: cfg, setup: { ...SETUP, seed, yardsToGoal: 70 }, inputs: [{ tick: 0, input: { type: 'setRun', runId, dir } }, { tick: 1, input: { type: 'snap' } }] });

/** Every tick of a run, from the snap; `ratings` for men by id. */
function ticks(cfg: ResolvedConfig, runId: string, seed: number, dir: 1 | -1 = 1, steer?: { x: number; y: number }, ratings: Record<string, Stone['ratings']> = {}): PlayState[] {
  const s0 = play(cfg, { ...SETUP, seed, yardsToGoal: 70 });
  let s = feed({ ...s0, disks: s0.disks.map((d) => (ratings[d.id] ? { ...d, ratings: ratings[d.id] } : d)) as Stone[] }, [{ type: 'setRun', runId, dir }, { type: 'snap' }], cfg);
  const out = [s];
  for (let k = 0; k < 400 && s.phase === 'live'; k++) out.push((s = step(s, steer && s.yac ? [{ type: 'steer', ...steer }] : [], cfg)));
  return out;
}
const man = (s: PlayState, id: string): Stone => s.disks.find((d) => d.id === id)!;

describe('off means off', () => {
  it('with the switch off its numbers are never read: every run ends exactly as with the defaults', () => {
    const odd = fullConfig({ next: { rf: { plugYds: 9, shed: { factor: 50 }, read: { lagFactor: 9 }, fill: { patientYds: 20 }, edge: { outsideYds: 9 } } } });
    for (const id of RUNS) for (const seed of [3, 8]) {
      const a = played(off, id, seed).state;
      expect(JSON.stringify(played(odd, id, seed).state)).toBe(JSON.stringify(a));
      expect(a.line).not.toHaveProperty('rf');
    }
  });
  it('a pass plays the same with it on', () => {
    const pass = (cfg: ResolvedConfig) => JSON.stringify(runPlay({ config: cfg, setup: { ...SETUP, seed: 5 }, inputs: [{ tick: 0, input: { type: 'callPlay', playId: 'slants' } }, { tick: 1, input: { type: 'snap' } }] }).state);
    expect(pass(on)).toBe(pass(off));
  });
});

describe('on', () => {
  it('the same seed gives the same play, both ways', () => {
    for (const id of RUNS) for (const dir of [1, -1] as const) expect(played(on, id, 4, dir).log).toEqual(played(on, id, 4, dir).log);
  });

  it('linemen take a gap each, left to right, nobody crossing', () => {
    expect(gapsInOrder([0, 1], [0.4, 0.6, 5])).toEqual([0, 1]);
    // The nearest gap to both is the same one: neither doubles up.
    expect(new Set(gapsInOrder([2, 2.1, 2.2], [0, 2, 4])).size).toBe(3);
    // More men than gaps: everyone still has one.
    expect(gapsInOrder([0, 1, 2], [0, 2])).toHaveLength(3);
    for (const id of RUNS.filter((r) => r !== 'draw')) for (const dir of [1, -1] as const) {
      const s = ticks(on, id, 2, dir)[0]!, rf = s.line!.rf!;
      const men = Object.entries(rf.front).sort((a, b) => man(s, a[0]).pos.x - man(s, b[0]).pos.x).map(([, g]) => g);
      for (let i = 1; i < men.length; i++) expect(men[i]!).toBeGreaterThan(men[i - 1]!);
    }
  });

  it('a tight end split wide makes no gaps out there: every gap is on the line', () => {
    const cfg = with_({ formation: { receiverRoles: ['WR', 'TE', 'TE', 'TE', 'RB'], defensePackageId: 'base43' } });
    for (const dir of [1, -1] as const) {
      const s = ticks(cfg, 'power', 2, dir)[0]!;
      expect(Math.max(...s.disks.filter((d) => d.role === 'TE').map((d) => Math.abs(d.pos.x - s.spotX)))).toBeGreaterThan(15);
      expect(s.line!.rf!.gaps.length).toBeGreaterThan(5);
      for (const g of s.line!.rf!.gaps) expect(Math.abs(g.x - s.spotX)).toBeLessThan(10);
    }
  });

  it('a gap moves with its blockers', () => {
    const s = ticks(on, 'insideZone', 2)[0]!, g = s.line!.rf!.gaps[2]!;
    const moved: PlayState = { ...s, disks: s.disks.map((d) => (d.id === g.left || d.id === g.right ? { ...d, pos: { x: d.pos.x + 1.5, y: d.pos.y } } : d)) };
    expect(gapX(moved, g, on) - gapX(s, g, on)).toBeCloseTo(1.5, 6);
  });

  it('no two linebackers or safeties share a gap while the ball is behind the line', () => {
    let seen = 0;
    for (const id of RUNS) for (let seed = 1; seed <= 4; seed++) for (const s of ticks(on, id, seed)) {
      const gaps = Object.values(s.line?.rf?.support ?? {});
      if (gaps.length > 1) seen++;
      expect(new Set(gaps).size).toBe(gaps.length);
    }
    expect(seen).toBeGreaterThan(100);
  });

  it('an aware linebacker reads run sooner, and sees the pullers on a counter instead of the fake', () => {
    const s = ticks(on, 'counter', 3)[0]!;
    const lb = s.disks.find((d) => d.side === 'defense' && d.role === 'LB')!;
    const at = (awareness: number) => ticks(on, 'counter', 3, 1, undefined, { [lb.id]: { awareness } })[0]!.line!.rf!.readAt[lb.id]!;
    expect(at(95)).toBeLessThan(at(10));
    const pulled: PlayState = { ...s, disks: s.disks.map((d) => (s.line!.pullers!.includes(d.id) ? { ...d, vel: { x: 6, y: 0 } } : d.id === s.line!.rf!.backId ? { ...d, vel: { x: -3, y: 0 } } : d)) };
    const flow = (awareness: number) => keyOf(pulled, pulled.line!, { ...lb, ratings: { awareness } }, on)!.vel.x;
    expect(flow(99)).toBeGreaterThan(0);
    expect(flow(5)).toBeLessThan(0);
  });

  it('a cut is seen late: a linebacker still plays the way the back was going', () => {
    const all = ticks(on, 'insideZone', 2).filter((x) => x.yac && x.phase === 'live');
    const s = all[Math.min(20, all.length - 1)]!, lb = s.disks.find((d) => d.role === 'LB')!, id = s.yac!.carrierId;
    const cut: PlayState = { ...s, disks: s.disks.map((d) => (d.id === id ? { ...d, vel: { x: -9, y: 0 } } : d)) };
    expect(keyOf(cut, cut.line!, lb, on)!.vel).toEqual(keyOf(s, s.line!, lb, on)!.vel);
    expect(keyOf(cut, cut.line!, lb, with_({ next: { rf: { read: { lagFactor: 0 } } } }))!.vel.x).toBe(-9);
  });

  it('runs stop breaking up the middle: held straight upfield, far fewer go for 10', () => {
    const long = (cfg: ResolvedConfig): number => {
      let n = 0;
      for (let seed = 1; seed <= 80; seed++) if (ticks(cfg, seed % 2 ? 'insideZone' : 'power', seed, 1, { x: 0, y: 1 }).at(-1)!.result!.yards >= 10) n++;
      return n;
    };
    const player: DeepPartial<GameConfig> = { yac: { carrier: { control: 'player' } } };
    const before = long(fullConfig(player)), after = long(with_(player));
    expect(before).toBeGreaterThan(4);
    expect(after).toBeLessThan(before / 2);
  });

  it('linebackers never cross: left to right they have gaps left to right', () => {
    for (const id of RUNS) for (let seed = 1; seed <= 3; seed++) for (const s of ticks(on, id, seed)) {
      // On the tick they sort it out.
      if (s.line?.rf?.sortAtMs !== s.timeMs + on.next.rf.sort.everyMs) continue;
      // With real bodies a run can break and be chased downfield: once the ball is through there are no gaps left to hold.
      if (on.run.bodies.enabled && s.yac && man(s, s.yac.carrierId).pos.y > s.losY + on.next.rf.post.untilYds) continue;
      const g = Object.entries(s.line.rf.support).sort((a, b) => man(s, a[0]).pos.x - man(s, b[0]).pos.x).map(([, x]) => x);
      // Bodies are pushed apart after the sort, so two men shoulder to shoulder may have swapped by a hair.
      for (let i = 1; i < g.length; i++) expect(g[i]!).toBeGreaterThan(g[i - 1]!);
    }
  });

  it('the man with the edge stays outside a ball that bounces', () => {
    const s = ticks(on, 'toss', 5).find((x) => x.yac && Object.values(x.line!.rf!.support).includes(x.line!.rf!.gaps.length - 1));
    expect(s).toBeDefined();
    const last = s!.line!.rf!.gaps.length - 1, id = Object.entries(s!.line!.rf!.support).find(([, g]) => g === last)![0];
    const x = gapX(s!, s!.line!.rf!.gaps[last]!, on) + 1;
    const out: PlayState = { ...s!, observed: [], disks: s!.disks.map((d) => (d.id === s!.yac!.carrierId ? { ...d, pos: { x, y: s!.losY - 2 }, vel: { x: 3, y: 2 } } : d)) };
    const cmd = rfCommand(out, man(out, id), on);
    expect(cmd?.type === 'seek' && cmd.point.x).toBeGreaterThan(x + on.next.rf.edge.outsideYds);
  });

  it('one safety fills and one stays over the top until the ball is through', () => {
    const cfg = with_({ defense: { coverage: 'quarters' } });
    // The first snap on which he has read the run while the ball is still in front of him.
    let s: PlayState | undefined, rf!: NonNullable<NonNullable<PlayState['line']>['rf']>;
    for (let seed = 2; seed <= 12 && !s; seed++) {
      const all = ticks(cfg, 'insideZone', seed);
      rf = all[3]!.line!.rf!;
      expect(rf.post).not.toBeNull();
      expect(rf.safeties).not.toContain(rf.post);
      expect(rf.spill).toBe(true);
      s = all.find((x) => x.yac && x.timeMs > rf.readAt[rf.post!]! && man(x, x.yac.carrierId).pos.y < x.losY + cfg.next.rf.post.untilYds);
    }
    expect(s).toBeDefined();
    const cmd = rfCommand(s!, man(s!, rf.post!), cfg);
    expect(cmd?.type === 'seek' && cmd.point.y).toBeGreaterThanOrEqual(s!.losY + cfg.next.rf.post.overYds);
  });

  it('near the goal they play shallower: nobody waits deep in the end zone', () => {
    const s = ticks(on, 'insideZone', 2).find((x) => x.yac && Object.keys(x.line!.rf!.support).length > 0)!, id = Object.keys(s.line!.rf!.support)[0]!;
    const depth = (losY: number): number => {
      const moved: PlayState = { ...s, losY, observed: [], disks: s.disks.map((d) => ({ ...d, pos: { x: d.pos.x, y: d.pos.y + losY - s.losY } })) };
      const cmd = rfCommand(moved, man(moved, id), on);
      return cmd?.type === 'seek' ? cmd.point.y - losY : Number.NaN;
    };
    const goal = s.losY + 70;
    expect(depth(goal - 1)).toBeLessThan(depth(goal - 60) / 2);
  });

  it('they creep up when the offense needs a yard or two', () => {
    const s = ticks(on, 'insideZone', 2).find((x) => x.yac && Object.keys(x.line!.rf!.support).length > 0)!, id = Object.keys(s.line!.rf!.support)[0]!, S = on.next.rf.short;
    const depth = (distance: number): number => {
      const cmd = rfCommand({ ...s, situation: { ...s.situation, distance } }, man(s, id), on);
      return cmd?.type === 'seek' ? cmd.point.y - s.losY : Number.NaN;
    };
    expect(depth(S.withinYds)).toBeCloseTo(depth(10) * S.depthShare, 6);
    expect(depth(S.withinYds + 1)).toBeCloseTo(depth(10), 6);
  });

  it('a lineman sees a cut at once; a linebacker does not', () => {
    const all = ticks(on, 'insideZone', 2).filter((x) => x.yac && x.phase === 'live'), s = all[Math.min(20, all.length - 1)]!, id = s.yac!.carrierId;
    const cut: PlayState = { ...s, disks: s.disks.map((d) => (d.id === id ? { ...d, vel: { x: -9, y: 0 } } : d)) };
    const seen = (role: string) => keyOf(cut, cut.line!, s.disks.find((d) => d.role === role)!, on)!.vel.x;
    expect(seen('DL')).toBe(-9);
    expect(seen('LB')).not.toBe(-9);
  });

  it('playing a linebacker: your teammates leave you your gap while you are near it, and take it once you leave', () => {
    const s = ticks(on, 'insideZone', 2).find((x) => Object.keys(x.line?.rf?.support ?? {}).length > 1)!, T = on.next.rf.trust;
    const id = Object.keys(s.line!.rf!.support).find((k) => man(s, k).role === 'LB')!;
    // The same tick with him `x` yards across from his gap and `deep` past the line, the stick pressed or at rest.
    const sorted = (stick: number, x: number, deep: number): Record<string, number> =>
      rfSort({ ...s, human: { id, steer: { x: stick, y: 0 }, jump: null, moveReadyMs: 0 }, disks: s.disks.map((d) => (d.id === id ? { ...d, pos: { x, y: s.losY + deep } } : d)), line: { ...s.line!, rf: { ...s.line!.rf!, sortAtMs: 0 } } }, on).line!.rf!.support;
    const his = sorted(0, man(s, id).pos.x, 4)[id]!, at = gapX(s, s.line!.rf!.gaps[his]!, on);
    // A stick at rest is not steering, wherever he is.
    expect(sorted(0.03, at, T.deepYds + 2)).toHaveProperty(id);
    expect(sorted(1, at, 4)[id]).toBe(his);
    expect(sorted(1, at, T.deepYds - 0.1)).toHaveProperty(id);
    const dropped = sorted(1, at, T.deepYds + 0.1);
    expect(dropped).not.toHaveProperty(id);
    expect(Object.values(dropped)).toContain(his);
    // Across the field: he is let go the moment the gap they would give him is out of reach.
    for (let off = 0; off <= 12; off += 0.5) {
      const mine = sorted(0, at + off, 4)[id], held = sorted(1, at + off, 4);
      const near = mine !== undefined && Math.abs(at + off - gapX(s, s.line!.rf!.gaps[mine]!, on)) <= T.acrossYds;
      expect(held[id] !== undefined).toBe(near);
    }
  });

  it('a blocked man sheds sooner with the ball at him, more so a good shedder', () => {
    const s = ticks(on, 'insideZone', 2).find((x) => x.yac)!, dl = s.disks.find((d) => d.role === 'DL')!;
    expect(rfShedFactor(s, dl, { x: dl.pos.x + 9, y: dl.pos.y }, on)).toBe(1);
    const near = (blockShedding: number) => rfShedFactor(s, { ...dl, ratings: { blockShedding } }, dl.pos, on);
    expect(near(90)).toBeGreaterThan(near(20));
    expect(near(20)).toBeGreaterThan(0);
  });

  it('a short-handed or odd front never breaks it', () => {
    const odd: DeepPartial<GameConfig>[] = [{ formation: { defensePackageId: null, defenseCount: 4 } }, { formation: { lineCount: 0 } }, { formation: { defensePackageId: null, defenseCount: 1 } }, { defense: { coverage: 'runBlitz' } }];
    for (const o of odd) for (const id of RUNS) expect(played(with_(o), id, 3).state.phase).toBe('resolved');
  });
});
