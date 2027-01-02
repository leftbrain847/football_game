/** Driving any of the 22 men (sim/minds.ts, docs/decisions/minds.md): off it is not there, empty men stand, and every act does what it says. */
import { describe, expect, it } from 'vitest';
import { NEXT_ALL_ON, aimAt, deepMerge, distance, engagementOf, nextFloat, openActs, resolveConfig, step, DEFAULT_GAME_CONFIG, type MindAct, type MindInput, type PlayState, type ResolvedConfig, type StepInput } from '../src';
import { SETUP, disk, fullConfig, play } from './helpers';

const PLAIN = fullConfig(), FULL = resolveConfig(deepMerge(DEFAULT_GAME_CONFIG), NEXT_ALL_ON);
const MODES: [string, ResolvedConfig][] = [['plain', PLAIN], ['every feature on', FULL]];
const take = (s: PlayState, who: (d: PlayState['disks'][number]) => boolean = () => true): MindInput[] => s.disks.filter(who).map((d) => ({ type: 'mind', id: d.id }));

/** Lined up with a play called, these men taken, and snapped. */
function snapped(cfg: ResolvedConfig, seed: number, playId: string, who?: (d: PlayState['disks'][number]) => boolean): PlayState {
  let s = play(cfg, { ...SETUP, seed, yardsToGoal: 60 });
  s = step(s, [{ type: 'callPlay', playId }, ...take(s, who)], cfg);
  return step(s, [{ type: 'snap' }], cfg);
}
const finish = (s: PlayState, cfg: ResolvedConfig, each: (s: PlayState) => StepInput[] = () => []): PlayState => {
  for (let i = 0; i < 400 && s.phase !== 'resolved'; i++) s = step(s, each(s), cfg);
  return s;
};

/** A driver with no sense at all, from its own seed: anything any man can do, every second tick. */
function scrambler(seed: number): (s: PlayState, cfg: ResolvedConfig) => StepInput[] {
  let rng = seed;
  const u = (): number => { const r = nextFloat(rng); rng = r.state; return r.value; };
  return (s, cfg) => s.tick % 2 ? [] : s.disks.map((d): MindInput => {
    const a = u() * 7 - 3.5, acts = openActs(s, d.id, cfg), pick = acts[Math.floor(u() * acts.length)];
    const men = s.disks.filter((x) => x.role === 'WR' || x.role === 'TE');
    const act: MindAct | undefined = u() > 0.15 || !pick ? undefined
      : pick === 'throw' ? { do: 'throw', to: u() < 0.5 ? men[Math.floor(u() * men.length)]!.id : { x: 10 + u() * 30, y: s.losY + u() * 20 } }
      : pick === 'move' ? { do: 'move', move: u() < 0.5 ? 'juke' : 'spin', dir: u() < 0.5 ? -1 : 1 }
      : pick === 'catch' ? { do: 'catch', call: 'high' }
      : pick === 'throwAway' || pick === 'tuck' ? undefined
      : pick === 'shed' ? { do: 'shed', ...(u() < 0.5 ? { move: 'swim' as const } : {}) } : { do: pick };
    return { type: 'mind', id: d.id, go: { x: Math.sin(a), y: Math.cos(a) }, block: u() < 0.7, ...(act ? { act } : {}) };
  });
}

describe.each(MODES)('a man driven by a mind (%s)', (_name, cfg) => {
  it('taken and given back before the snap, the play is the engine\'s own, to the last number', () => {
    for (const playId of ['mesh', 'insideZone', 'fourVerticals'].filter((p) => cfg.plays.entries.some((e) => e.id === p))) {
      const run = (also: boolean): PlayState => {
        let s = play(cfg, { ...SETUP, seed: 9 });
        s = step(s, [{ type: 'callPlay', playId }, ...(also ? take(s) : [])], cfg);
        s = step(s, also ? s.disks.map((d) => ({ type: 'mindOff' as const, id: d.id })) : [], cfg);
        return finish(step(s, [{ type: 'snap' }], cfg), cfg);
      };
      expect(run(true)).toEqual(run(false));
    }
  });

  it('with no orders all 22 stand where they lined up until the clock runs out, on a pass and on a run', () => {
    for (const playId of ['mesh', 'insideZone']) {
      const s0 = snapped(cfg, 4, playId), at = new Map(s0.disks.map((d) => [d.id, d.pos]));
      let s = s0;
      for (let i = 0; i < 40 && s.phase === 'live'; i++) {
        s = step(s, [], cfg);
        // Two bodies lined up touching are still kept apart.
        for (const d of s.disks) expect(distance(d.pos, at.get(d.id)!), `${playId} ${d.id}`).toBeLessThan(0.6);
      }
      s = finish(s, cfg);
      expect(s.phase).toBe('resolved');
      expect(s.decisions ?? []).toEqual([]);
    }
  });

  it('all 22 driven at once, a whole play replays exactly from what was sent', () => {
    for (const [seed, playId] of [[1, 'mesh'], [2, 'insideZone'], [3, 'fourVerticals'], [4, 'stick'], [5, 'outsideZone'], [6, 'mesh']] as const) {
      const drive = scrambler(seed), sent: StepInput[][] = [];
      const first = finish(snapped(cfg, seed, playId), cfg, (s) => { const i = drive(s, cfg); sent.push(i); return i; });
      let k = 0;
      const again = finish(snapped(cfg, seed, playId), cfg, () => JSON.parse(JSON.stringify(sent[k++])) as StepInput[]);
      expect(first.phase).toBe('resolved');
      expect(again).toEqual(first);
      // And from a saved state part-way: a play can be branched (docs/decisions/learned_matchups.md, EPA if targeted).
      let half = snapped(cfg, seed, playId);
      const mid = Math.floor(sent.length / 2);
      for (let i = 0; i < mid; i++) half = step(half, sent[i]!, cfg);
      half = JSON.parse(JSON.stringify(half)) as PlayState;
      for (let i = mid; i < sent.length; i++) half = step(half, sent[i]!, cfg);
      expect(half).toEqual(JSON.parse(JSON.stringify(first)));
    }
  });

  it('runs where he is told, at the share of his speed he is told', () => {
    const s0 = snapped(cfg, 3, 'fourVerticals'), wr = s0.disks.find((d) => d.role === 'WR')!;
    const ran = (share: number): number => {
      let s = s0;
      for (let i = 0; i < 20; i++) s = step(s, [{ type: 'mind', id: wr.id, go: { x: 0, y: share } }], cfg);
      return disk(s, wr.id).pos.y - wr.pos.y;
    };
    expect(ran(1)).toBeGreaterThan(4);
    expect(ran(0.5)).toBeGreaterThan(1);
    expect(ran(0.5)).toBeLessThan(ran(1) * 0.75);
    expect(ran(0)).toBeCloseTo(0, 1);
  });

  it('a blocker blocks only when he means to, and lets go when he says so', () => {
    const rush = (block: boolean, seed: number): { s: PlayState; met: number; got: string } => {
      let s = snapped(cfg, seed, 'mesh', (d) => d.side === 'offense'), met = 0;
      const ol = s.disks.filter((d) => d.role === 'OL').map((d) => d.id);
      for (let i = 0; i < 30 && s.phase === 'live'; i++) { s = step(s, ol.map((id) => ({ type: 'mind' as const, id, go: { x: 0, y: 0.2 }, block })), cfg); met += s.events.filter((e) => e.type === 'engage').length; if (met && ol.some((id) => engagementOf(s.line, id))) break; }
      return { s, met, got: ol.find((id) => engagementOf(s.line, id)) ?? '' };
    };
    expect([1, 2, 3].map((n) => rush(false, n).met)).toEqual([0, 0, 0]);
    const held = [1, 2, 3, 4].map((n) => rush(true, n)).find((x) => x.s.phase === 'live' && x.got)!;
    expect(held.met).toBeGreaterThan(0);
    const after = step(held.s, [{ type: 'mind', id: held.got, block: false }], cfg);
    expect(engagementOf(after.line, held.got)).toBeUndefined();
  });

  it('a rusher in a block comes off it by working, never by standing', () => {
    let won = 0;
    const sheds = (go: { x: number; y: number }, act?: MindAct): number => {
      let n = 0;
      for (let seed = 1; seed <= 12; seed++) {
        let s = snapped(cfg, seed, 'mesh', (d) => d.role === 'DL' || d.role === 'QB');
        const dl = s.disks.filter((d) => d.role === 'DL').map((d) => d.id);
        for (let i = 0; i < 50 && s.phase === 'live'; i++) { s = step(s, dl.map((id) => ({ type: 'mind' as const, id, go: i < 6 ? { x: 0, y: -1 } : go, ...(act && i > 6 ? { act } : {}) })), cfg); n += i > 6 ? s.events.filter((e) => e.type === 'shed').length : 0; if (act) won += s.events.filter((e) => e.type === 'rushMove' && e.made).length; }
      }
      return n;
    };
    const stood = sheds({ x: 0, y: 0 }), worked = sheds({ x: 0, y: -1 }), moved = sheds({ x: 0, y: -1 }, { do: 'shed', move: 'rip' });
    expect(stood).toBe(0);
    expect(worked).toBeGreaterThan(0);
    // A move that works gets him off it there and then. (Sent with no timing, over and over, it is no better than just working.)
    expect(won).toBeGreaterThan(0);
    expect(moved).toBeGreaterThanOrEqual(won);
  });

  it('a passer throws to a man on the way he is going, or to a spot', () => {
    let s = snapped(cfg, 5, 'fourVerticals', (d) => d.side === 'offense');
    const wr = s.disks.find((d) => d.role === 'WR')!, qb = s.disks.find((d) => d.role === 'QB')!;
    const out: MindInput = { type: 'mind', id: wr.id, go: { x: 0, y: 1 } };
    for (let i = 0; i < 20; i++) s = step(s, [out], cfg);
    expect(openActs(s, qb.id, cfg)).toContain('throw');
    const lead = aimAt(disk(s, qb.id), disk(s, wr.id), s, cfg).target;
    expect(lead.y).toBeGreaterThan(disk(s, wr.id).pos.y + 2);
    const thrown = step(s, [out, { type: 'mind', id: qb.id, act: { do: 'throw', to: wr.id } }], cfg);
    expect(thrown.ball.status).toBe('inFlight');
    if (thrown.ball.status === 'inFlight') expect(distance(thrown.ball.to, lead)).toBeLessThan(distance(thrown.ball.to, disk(s, wr.id).pos));
    const spot = { x: 20, y: s.losY + 12 }, at = step(s, [{ type: 'mind', id: qb.id, act: { do: 'throw', to: spot } }], cfg);
    expect(at.ball.status).toBe('inFlight');
    if (at.ball.status === 'inFlight') expect(distance(at.ball.to, spot)).toBeLessThan(8);
  });

  it('a defender at the ball can go up for it, and a tackler can leave his feet', () => {
    let jumps = 0, dives = 0;
    for (let seed = 1; seed <= 12; seed++) {
      let s = snapped(cfg, seed, 'stick', (d) => d.side === 'defense' || d.role === 'QB');
      const qb = s.disks.find((d) => d.role === 'QB')!.id;
      for (let i = 0; i < 200 && s.phase === 'live'; i++) {
        const b = s.ball, at = b.status === 'inFlight' ? b.to : b.status === 'held' ? disk(s, b.carrierId).pos : null;
        // Thrown, a second and a half in, to whoever is covered closest.
        const gapOf = (x: PlayState['disks'][number]): number => Math.min(...s.disks.filter((d) => d.side === 'defense').map((d) => distance(d.pos, x.pos)));
        const to = s.tick === 32 ? s.disks.filter((x) => x.role === 'WR' || x.role === 'TE').sort((p, q) => gapOf(p) - gapOf(q))[0]! : null;
        s = step(s, [...(to ? [{ type: 'mind' as const, id: qb, act: { do: 'throw' as const, to: to.id } }] : []), ...s.disks.filter((d) => d.side === 'defense').map((d): MindInput => {
          const acts = openActs(s, d.id, cfg), dx = at ? at.x - d.pos.x : 0, dy = at ? at.y - d.pos.y : 0, n = Math.hypot(dx, dy) || 1;
          const act: MindAct | undefined = acts.includes('pick') && b.status === 'inFlight' && b.arriveMs - s.timeMs <= 300 ? { do: 'pick' } : acts.includes('tackle') ? { do: 'tackle' } : undefined;
          // They stay by the nearest receiver until the throw: eleven men after the passer never see one.
          const near = s.disks.filter((x) => x.role === 'WR' || x.role === 'TE' || x.role === 'RB').sort((p, q) => distance(p.pos, d.pos) - distance(q.pos, d.pos))[0]!;
          const wait = b.status === 'held' && !s.yac, nx = near.pos.x - d.pos.x, ny = near.pos.y - d.pos.y, m = Math.max(1, Math.hypot(nx, ny));
          return { type: 'mind', id: d.id, go: wait ? { x: nx / m, y: ny / m } : { x: dx / n, y: dy / n }, ...(act ? { act } : {}) };
        })], cfg);
        jumps += s.events.filter((e) => e.type === 'jump').length;
        dives += s.events.filter((e) => e.type === 'dive').length;
      }
    }
    expect(jumps).toBeGreaterThan(0);
    expect(dives).toBeGreaterThan(0);
  });

  it('a driven back who waits where he lines up still gets the handoff, and then runs where his mind says', () => {
    let s = snapped(cfg, 7, 'insideZone', (d) => d.role === 'RB');
    const rb = s.disks.find((d) => d.role === 'RB')!.id;
    for (let i = 0; i < 60 && !s.yac; i++) s = step(s, [], cfg);
    expect(s.yac?.carrierId).toBe(rb);
    const x = disk(s, rb).pos.x;
    for (let i = 0; i < 10 && s.phase === 'live'; i++) s = step(s, [{ type: 'mind', id: rb, go: { x: 1, y: 0 } }], cfg);
    expect(disk(s, rb).pos.x).toBeGreaterThan(x + 1);
  });
});
