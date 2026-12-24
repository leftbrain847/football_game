/** Run blocking past the line (`next.ru`, lane RU): off changes nothing; on, double teams climb, pullers kick out and receivers block. */
import { describe, expect, it } from 'vitest';
import { distance, runPlay, step, type DeepPartial, type GameConfig, type PlayState, type ResolvedConfig, type Stone } from '../src';
import { climbPoint, downfieldBlock, leadTarget, pullStep, stalkCommands } from '../src/sim/next/ru_second_level';
import { SETUP, feed, fullConfig, play } from './helpers';

const RUNS = ['insideZone', 'outsideZone', 'sweep', 'toss', 'power', 'counter', 'draw'];
const ON: DeepPartial<GameConfig> = { next: { ru: { enabled: true } } };
const off = fullConfig(), on = fullConfig(ON);

const played = (cfg: ResolvedConfig, runId: string, seed: number, dir: 1 | -1 = 1) =>
  runPlay({ config: cfg, setup: { ...SETUP, seed, yardsToGoal: 70 }, inputs: [{ tick: 0, input: { type: 'setRun', runId, dir } }, { tick: 1, input: { type: 'snap' } }] });

/** Every tick of a run, from the snap. */
function ticks(cfg: ResolvedConfig, runId: string, seed: number, dir: 1 | -1 = 1): PlayState[] {
  let s = feed(play(cfg, { ...SETUP, seed, yardsToGoal: 70 }), [{ type: 'setRun', runId, dir }, { type: 'snap' }], cfg);
  const out = [s];
  for (let k = 0; k < 400 && s.phase === 'live'; k++) out.push((s = step(s, [], cfg)));
  return out;
}
const man = (s: PlayState, id: string): Stone => s.disks.find((d) => d.id === id)!;

describe('off means off', () => {
  it('with the switch off its numbers are never read: every run ends exactly as with the defaults', () => {
    const odd = fullConfig({ next: { ru: { combo: { reachYds: 9, holdMs: 1, burstYdsPerS: 9 }, climb: { lead: 5 }, stalk: { baseMs: 9000 }, match: { reachYds: 4 }, lead: { stepYdsPerS: 9 } } } });
    for (const id of RUNS) for (const seed of [3, 8]) {
      const a = played(off, id, seed).state;
      expect(JSON.stringify(played(odd, id, seed).state)).toBe(JSON.stringify(a));
      expect(a.line).not.toHaveProperty('ru');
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

  it('nobody on the line crosses a teammate to reach his man', () => {
    for (const id of RUNS.filter((r) => r !== 'draw')) for (const dir of [1, -1] as const) {
      const s = ticks(on, id, 2, dir)[0]!;
      const pairs = Object.entries(s.line!.assignments)
        .filter(([b, r]) => r && !s.line!.pullers?.includes(b) && man(s, b).role !== 'RB' && man(s, r).role === 'DL')
        .map(([b, r]) => [man(s, b).pos.x, man(s, r!).pos.x] as const)
        .sort((a, b) => a[0] - b[0]);
      expect(pairs.length).toBeGreaterThan(1);
      for (let i = 1; i < pairs.length; i++) expect(pairs[i]![1]).toBeGreaterThan(pairs[i - 1]![1]);
    }
  });

  it('a double team forms on inside zone, then one man leaves it and blocks a linebacker', () => {
    let doubles = 0, climbs = 0, before = 0;
    for (let seed = 1; seed <= 90; seed++) {
      const helped = new Set<string>();
      for (const s of ticks(on, 'insideZone', seed)) for (const e of s.line?.engagements ?? []) {
        if (e.blockerIds.length > 1) e.blockerIds.forEach((b) => helped.add(b));
        else if (man(s, e.rusherId).role === 'LB' && helped.delete(e.blockerIds[0]!)) climbs++;
      }
      if (helped.size || climbs > before) doubles++;
      before = climbs;
    }
    expect(doubles).toBeGreaterThan(75);
    expect(climbs).toBeGreaterThan(30);
  });

  it('a more aware helper leaves the double sooner', () => {
    const leftAt = (awareness: number): number => {
      const ratings = Object.fromEntries(['o3', 'o6', 'o7', 'o8', 'o9', 'o10'].map((id) => [id, { awareness }]));
      const s0 = play(on, { ...SETUP, seed: 6, yardsToGoal: 70 });
      const rated: PlayState = { ...s0, disks: s0.disks.map((d) => (ratings[d.id] ? { ...d, ratings: { ...d.ratings, ...ratings[d.id] } } : d)) };
      let s = feed(rated, [{ type: 'setRun', runId: 'insideZone', dir: 1 }, { type: 'snap' }], on);
      for (let k = 0; k < 60 && s.phase === 'live'; k++) {
        s = step(s, [], on);
        if (s.line?.ru?.combos.some((c) => c.climbed)) return s.timeMs;
      }
      return Number.POSITIVE_INFINITY;
    };
    expect(leftAt(99)).toBeLessThan(leftAt(5));
  });

  it('counter: with nobody lined up outside him the end man on the play side is left for the first puller; a tight end there takes him himself', () => {
    for (const dir of [1, -1] as const) {
      const s = ticks(on, 'counter', 3, dir)[0]!;
      const line = s.line!;
      const end = line.rushers.map((id) => man(s, id)).filter((d) => d.role === 'DL').sort((a, b) => (b.pos.x - a.pos.x) * dir)[0]!;
      const covered = s.disks.some((d) => line.assignments[d.id] !== undefined && (d.pos.x - end.pos.x) * dir > 0);
      // The tight end lines up on the right.
      expect(covered).toBe(dir === 1);
      const who = Object.entries(line.assignments).find(([, r]) => r === end.id)?.[0];
      expect(line.pullers).toHaveLength(2);
      if (covered) expect(man(s, who!).role).toBe('TE');
      else expect(line.pullers).toContain(who);
    }
  });

  it('counter: a puller gets to that end man in most plays, and the pull starts with a step', () => {
    const kicked = (cfg: ResolvedConfig): number => {
      let n = 0;
      for (let seed = 1; seed <= 24; seed++) {
        const all = ticks(cfg, 'counter', seed, -1);
        const line = all[0]!.line!;
        const end = line.rushers.map((id) => man(all[0]!, id)).filter((d) => d.role === 'DL').sort((a, b) => a.pos.x - b.pos.x)[0]!;
        if (all.some((s) => s.line?.engagements.some((e) => e.rusherId === end.id && e.blockerIds.some((b) => line.pullers!.includes(b))))) n++;
      }
      return n;
    };
    expect(kicked(on)).toBeGreaterThan(12);
    const [snap] = ticks(on, 'counter', 1);
    const first: PlayState = { ...snap!, timeMs: snap!.snapTimeMs! + on.sim.tickMs };
    for (const id of snap!.line!.pullers!) expect(man(pullStep(first, snap!.spotX + 20, on), id).vel).toEqual({ x: on.next.ru.lead.stepYdsPerS, y: 0 });
    expect(pullStep(first, 0, fullConfig({ next: { ru: { enabled: true, lead: { enabled: false } } } }))).toBe(first);
  });

  it('power: the puller has the linebacker nearest the hole and the man who climbs the other', () => {
    const s = ticks(on, 'power', 3)[0]!, line = s.line!, hole = s.spotX + on.run.plays.find((p) => p.id === 'power')!.hole.x;
    const lbs = line.rushers.map((id) => man(s, id)).filter((d) => d.pos.y - s.losY > on.run.secondLevelYds).sort((a, b) => Math.abs(a.pos.x - hole) - Math.abs(b.pos.x - hole));
    expect(line.assignments[line.pullers![0]!]).toBe(lbs[0]!.id);
    expect(line.assignments[line.ru!.combos[0]!.climberId]).toBe(lbs[1]!.id);
  });

  it('a puller goes past the lineman in front of him on his way to the hole', () => {
    let stuck = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const all = ticks(on, 'power', seed), puller = all[0]!.line!.pullers![0]!;
      const over = all[0]!.disks.filter((d) => d.role === 'DL').sort((a, b) => Math.abs(a.pos.x - man(all[0]!, puller).pos.x) - Math.abs(b.pos.x - man(all[0]!, puller).pos.x))[0]!;
      if (all.slice(0, 16).some((s) => s.line?.engagements.some((e) => e.rusherId === over.id && e.blockerIds.includes(puller)))) stuck++;
    }
    expect(stuck).toBeLessThan(5);
  });

  it('a puller with nobody at the hole does not stop to join a teammate\'s block', () => {
    let joined = 0;
    for (const id of ['power', 'counter']) for (const dir of [1, -1] as const) for (let seed = 1; seed <= 25; seed++) {
      const all = ticks(on, id, seed, dir), pullers = all[0]!.line!.pullers!;
      if (all.some((s) => s.line?.engagements.some((e) => pullers.includes(e.blockerIds[1] ?? '')))) joined++;
    }
    expect(joined).toBe(0);
  });

  it('a man just off a block is left alone until he can be blocked again', () => {
    const s = ticks(on, 'counter', 3, -1)[0]!, line = s.line!;
    const kicker = Object.entries(line.assignments).find(([b, r]) => line.pullers!.includes(b) && man(s, r!).role === 'DL')!;
    const rushers = line.rushers.map((id) => man(s, id)), b = man(s, kicker[0]);
    const spot = { x: man(s, kicker[1]!).pos.x, y: s.losY };
    expect(leadTarget(s, line, b, spot, [], {}, 0, rushers, on)?.id).toBe(kicker[1]);
    expect(leadTarget(s, line, b, spot, [], { [kicker[1]!]: 500 }, 0, rushers, on)?.id).not.toBe(kicker[1]);
  });

  it('a climbing blocker aims ahead of a linebacker on the move, on the ball side of him', () => {
    const s = play(on);
    const b: Stone = { ...man(s, 'o8'), pos: { x: 20, y: 30 } }, lb: Stone = { ...s.disks.find((d) => d.role === 'LB')!, pos: { x: 20, y: 35 } };
    const open: PlayState = { ...s, disks: [b, lb] };
    const still = climbPoint(b, { ...lb, vel: { x: 0, y: 0 } }, { x: 20, y: 25 }, 1, open, on);
    const running = climbPoint(b, { ...lb, vel: { x: 5, y: 0 } }, { x: 20, y: 25 }, 1, open, on);
    expect(still.x).toBeCloseTo(20, 6);
    expect(still.y).toBeCloseTo(34, 6);
    expect(running.x).toBeGreaterThan(21);
    expect(running.x - 20).toBeLessThanOrEqual(on.next.ru.climb.maxLeadYds);
    expect(running.y).toBeLessThan(35);
  });

  it('a receiver leaves his man alone while a lateral is on its way to him, or while he blocks another', () => {
    const s = ticks(on, 'insideZone', 2).find((x) => x.yac)!;
    const aim = { x: s.spotX, y: s.losY };
    const id = Object.keys(s.line!.ru!.stalks)[0]!;
    expect(stalkCommands(s, aim, on)[id]).toBeDefined();
    const inFlight = { ...s, yac: null, ball: { ...s.ball, status: 'inFlight', targetId: id } } as unknown as PlayState;
    expect(stalkCommands(inFlight, aim, on)[id]).toBeUndefined();
    const other = s.disks.find((d) => d.side === 'defense' && d.id !== s.line!.ru!.stalks[id])!;
    const busy: PlayState = { ...s, disks: s.disks.map((d) => (d.id === id ? { ...d, block: { withId: other.id, untilMs: s.timeMs + 100 } } : d)) };
    expect(stalkCommands(busy, aim, on)[id]).toBeUndefined();
  });

  it('a blocker steps into his place: nobody on the line jumps', () => {
    let worst = 0;
    for (const id of RUNS) for (let seed = 1; seed <= 6; seed++) {
      const all = ticks(on, id, seed).filter((s) => s.phase === 'live');
      for (let i = 1; i < all.length; i++) for (const d of all[i]!.disks) if (d.role === 'OL') worst = Math.max(worst, distance(d.pos, man(all[i - 1]!, d.id).pos));
    }
    // Off: up to about 2 yd in a tick when a second man joins a block.
    expect(worst).toBeLessThan(0.7);
  });

  it('a receiver never blocks in the back, and blocks longer and harder square in the way', () => {
    const s = play(on);
    const wr: Stone = { ...man(s, 'o1'), ratings: {} }, cb: Stone = { ...s.disks.find((d) => d.role === 'CB')!, ratings: {}, pos: { x: 20, y: 40 } }, rb: Stone = { ...man(s, 'o5'), pos: { x: 20, y: 30 } };
    const at = (x: number, y: number) => downfieldBlock({ ...wr, pos: { x, y } }, cb, rb, on);
    expect(at(20, 41)).toBeNull();
    const square = at(20, 39)!, side = at(20.8, 39.6)!;
    expect(square.ms).toBeGreaterThan(side.ms);
    expect(square.slow).toBeLessThan(side.slow);
  });

  it('receivers go to their men from the snap instead of standing until the handoff', () => {
    // How far downfield he is when the back gets the ball (his man gives ground, so the gap alone doesn't show it).
    const ground = (cfg: ResolvedConfig): number => {
      const all = ticks(cfg, 'power', 2);
      return man(all.find((x) => x.yac)!, 'o1').pos.y - man(all[0]!, 'o1').pos.y;
    };
    expect(ground(off)).toBeLessThan(0.2);
    expect(ground(on)).toBeGreaterThan(0.7);
  });
});
