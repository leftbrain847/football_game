import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, createPlay, deepMerge, defenseLayer, resolveConfig, runPlay, step, type DeepPartial, type GameConfig, type PlayState, type SimEvent } from '../src';
import { rushHelp } from '../src/sim/next/ol_rush';

type Rush = DeepPartial<GameConfig['next']['ol']['rush']>;
const LONG: DeepPartial<GameConfig> = { qb: { policy: 'player' }, sim: { pocketTimerMs: 10000, maxPlayDurationMs: 10000 } };
const cfgOf = (rush: Rush, blitzers = 0, over: DeepPartial<GameConfig> = {}, on = true) =>
  resolveConfig(deepMerge(DEFAULT_GAME_CONFIG, { next: { ol: { enabled: on, rush } } }, over), defenseLayer({ packageId: 'nickel', coverage: 'zone', blitzers }));
type Cfg = ReturnType<typeof cfgOf>;
const ENDS_IN: Rush = { stunts: { chance: 1, tackleFirst: 1 } };
const TACKLES_OUT: Rush = { stunts: { chance: 1, tackleFirst: 0 } };
const LATE: Rush = { stunts: { chance: 0 }, delay: { chance: 1 } };
const PLAIN: Rush = { stunts: { chance: 0 }, delay: { chance: 0 } };

function snapOf(cfg: Cfg, seed: number, over: (d: PlayState['disks'][number]) => PlayState['disks'][number] = (d) => d): PlayState {
  const s = createPlay(cfg, { seed, down: 1, distance: 10, yardsToGoal: 60 });
  return step({ ...s, disks: s.disks.map(over) }, [{ type: 'callPlay', playId: 'fourVerticals' }, { type: 'snap' }], cfg);
}
const at = (s: PlayState, id: string) => s.disks.find((d) => d.id === id)!;
const eventOf = <T extends SimEvent['type']>(s: PlayState, type: T) => s.events.find((e): e is Extract<SimEvent, { type: T }> => e.type === type);

/** Share of `n` snaps where the late man is the first one free within 2 yd of the passer by 3.5 s, for a line of this awareness. */
function homeRate(rush: Rush, blitzers: number, awareness: number, n = 150): number {
  const cfg = cfgOf(rush, blitzers, LONG);
  let home = 0;
  for (let seed = 1; seed <= n; seed++) {
    let s = snapOf(cfg, seed, (d) => (d.role === 'OL' ? { ...d, ratings: { ...d.ratings, awareness } } : d));
    const late = Object.keys(s.line!.plan!.late)[0];
    while (s.phase === 'live' && s.timeMs - s.snapTimeMs! < 3500) {
      const qb = at(s, 'o0'), line = s.line!;
      const first = line.rushers.find((id) => !line.engagements.some((e) => e.rusherId === id) && Math.hypot(at(s, id).pos.x - qb.pos.x, at(s, id).pos.y - qb.pos.y) < 2);
      if (first) { if (first === late) home++; break; }
      s = step(s, [], cfg);
    }
  }
  return home / n;
}

describe('a rush with a plan (next.ol.rush)', () => {
  it('off means off: its numbers are never read, by the slot switch or by its own', () => {
    const wild: Rush = { ...ENDS_IN, delay: { chance: 1 }, moves: { counterMs: 9000, phases: { power: { shedFactor: 9 } } } };
    const go = (config: Cfg, seed: number) => runPlay({ config, setup: { seed, down: 1, distance: 10, yardsToGoal: 60 }, inputs: [{ tick: 0, input: { type: 'callPlay', playId: seed % 2 ? 'curlFlat' : 'fourVerticals' } }, { tick: 1, input: { type: 'snap' } }], log: false }).state;
    for (let seed = 1; seed <= 25; seed++) {
      expect(go(cfgOf(wild, seed % 2, {}, false), seed)).toEqual(go(cfgOf({}, seed % 2, {}, false), seed));
      const alone = go(cfgOf({ ...wild, enabled: false }, seed % 2), seed);
      expect(alone).toEqual(go(cfgOf({ enabled: false }, seed % 2), seed));
      expect(alone.line?.plan).toBeUndefined();
    }
  });

  it('replays bit for bit while it is on', () => {
    for (const rush of [ENDS_IN, TACKLES_OUT, LATE]) {
      const go = () => { const cfg = cfgOf(rush, 1); let s = snapOf(cfg, 11); for (let i = 0; i < 80 && s.phase === 'live'; i++) s = step(s, [], cfg); return JSON.stringify(s); };
      expect(go()).toBe(go());
    }
  });

  it('a stunt: the two men swap lanes', () => {
    for (const [rush, looperGoes] of [[ENDS_IN, 'in'], [TACKLES_OUT, 'out']] as const) {
      const cfg = cfgOf(rush, 0, LONG);
      let swapped = 0;
      for (let seed = 1; seed <= 30; seed++) {
        let s = snapOf(cfg, seed);
        const st = eventOf(s, 'stunt')!;
        const wide = (id: string) => Math.abs(at(s, id).pos.x - s.spotX);
        expect(wide(st.looperId) > wide(st.leadId)).toBe(looperGoes === 'in');
        while (s.phase === 'live' && s.timeMs - s.snapTimeMs! < 1100) s = step(s, [], cfg);
        if ((wide(st.looperId) < wide(st.leadId)) === (looperGoes === 'in')) swapped++;
      }
      expect(swapped).toBeGreaterThanOrEqual(27);
    }
  });

  it('a line that sees it passes it off; one that does not is beaten', () => {
    for (const [rush, blitzers] of [[ENDS_IN, 0], [TACKLES_OUT, 0], [LATE, 1]] as const) {
      expect(homeRate(rush, blitzers, 10)).toBeGreaterThan(homeRate(rush, blitzers, 97) + 0.08);
    }
  });

  it('a late blitzer waits near the line, and no lineman runs downfield after him', () => {
    const cfg = cfgOf(LATE, 1, LONG);
    for (let seed = 1; seed <= 20; seed++) {
      let s = snapOf(cfg, seed);
      const id = eventOf(s, 'delayedBlitz')!.rusherId;
      while (s.phase === 'live' && s.timeMs - s.snapTimeMs! < 600) {
        s = step(s, [], cfg);
        expect(at(s, id).pos.y).toBeGreaterThan(s.losY + 1.5);
        for (const d of s.disks) if (d.role === 'OL') expect(d.pos.y).toBeLessThan(s.losY + 0.5);
      }
    }
  });

  it('the line sets for the men it can see: a crashing end is no edge, a late blitzer is not counted', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const out = snapOf(cfgOf(TACKLES_OUT), seed), lead = eventOf(out, 'stunt')!.leadId;
      expect(out.line!.edges).toHaveLength(1);
      expect(out.line!.edges).not.toContain(lead);
      expect(snapOf(cfgOf(ENDS_IN), seed).line!.edges).toEqual(['d0', 'd3']);
      const late = snapOf(cfgOf(LATE, 1), seed), id = eventOf(late, 'delayedBlitz')!.rusherId;
      expect(late.line!.edges).toEqual(['d0', 'd3']);
      expect(Object.values(late.line!.assignments)).not.toContain(id);
      expect(Object.values(late.line!.assignments).filter(Boolean).sort()).toEqual(['d0', 'd1', 'd2', 'd3']);
    }
  });

  it('a man the coach told to rush is never held back', () => {
    const id = eventOf(snapOf(cfgOf(LATE, 1), 1), 'delayedBlitz')!.rusherId;
    const cfg = cfgOf(LATE, 0, { defense: { duties: { [id]: { kind: 'pressure' } } } });
    const s = snapOf(cfg, 1);
    expect(s.line!.rushers).toContain(id);
    expect(s.line!.plan!.late).toEqual({});
  });

  it('the matchup picks the move: speed for a faster man, bull for a stronger one', () => {
    const cfg = cfgOf(PLAIN);
    const count = (key: 'speed' | 'strength', option: number) => {
      let n = 0;
      for (let seed = 1; seed <= 100; seed++) if (snapOf(cfg, seed, (d) => (d.id === 'd1' ? { ...d, ratings: { ...d.ratings, [key]: 95 } } : d)).line!.plan!.first.d1 === option) n++;
      return n;
    };
    expect(count('speed', 1)).toBeGreaterThan(count('strength', 1) + 25);
    expect(count('strength', 2)).toBeGreaterThan(count('speed', 2) + 25);
  });

  it('a stalled man goes to his counter: that is when he gets off', () => {
    const rate = (counterMs: number) => {
      const cfg = cfgOf({ ...PLAIN, moves: { counterMs } }, 0, LONG);
      let sheds = 0;
      for (let seed = 1; seed <= 250; seed++) {
        let s = snapOf(cfg, seed);
        while (s.phase === 'live' && s.timeMs - s.snapTimeMs! < 2400) { s = step(s, [], cfg); sheds += s.events.filter((e) => e.type === 'shed').length; }
      }
      return sheds;
    };
    expect(rate(500)).toBeGreaterThan(rate(0) * 1.2);
  });

  it('when the counter comes is drawn each snap, the same way on both sides', () => {
    const cfg = cfgOf(PLAIN);
    const of = (id: string) => Array.from({ length: 300 }, (_, i) => snapOf(cfg, i + 1).line!.plan!.counterMs[id]!);
    const mean = (x: number[]) => x.reduce((a, b) => a + b, 0) / x.length;
    const left = of('d0'), right = of('d3');
    expect(new Set(left).size).toBeGreaterThan(250);
    expect(Math.abs(mean(left) - mean(right))).toBeLessThan(50);
  });

  it('an aware blocker reads the counter', () => {
    const sheds = (awareness: number, counterRead: number) => {
      const cfg = cfgOf({ ...PLAIN, moves: { counterRead } }, 0, LONG);
      let n = 0;
      for (let seed = 1; seed <= 200; seed++) {
        let s = snapOf(cfg, seed, (d) => (d.role === 'OL' ? { ...d, ratings: { ...d.ratings, awareness } } : d));
        while (s.phase === 'live' && s.timeMs - s.snapTimeMs! < 2400) { s = step(s, [], cfg); n += s.events.filter((e) => e.type === 'shed').length; }
      }
      return n;
    };
    expect(sheds(10, 0.5)).toBeGreaterThan(sheds(97, 0.5) * 1.2);
    expect(sheds(10, 0)).toBe(sheds(97, 0));
  });

  it('a block slides the way the move goes: out on a speed rush, in on the counter', () => {
    const out = (across: number) => {
      const phase = { acrossYdsPerS: across };
      const cfg = cfgOf({ ...PLAIN, moves: { phases: { power: phase, speed: phase, bull: phase } } }, 0, LONG);
      let sum = 0, n = 0;
      for (let seed = 1; seed <= 30; seed++) {
        let s = snapOf(cfg, seed);
        while (s.phase === 'live' && s.timeMs - s.snapTimeMs! < 1100) s = step(s, [], cfg);
        for (const id of ['d1', 'd2']) { const d = at(s, id); sum += (d.pos.x - s.spotX) * Math.sign(d.home.x - s.spotX); n++; }
      }
      return sum / n;
    };
    expect(out(1)).toBeGreaterThan(out(0) + 0.2);
    expect(out(-1)).toBeLessThan(out(0) - 0.2);
  });

  it('passing off: a double team gives up a man, and nobody jumps across', () => {
    const cfg = cfgOf({ stunts: { chance: 1 } }, 0, LONG);
    let passed = 0;
    for (let seed = 1; seed <= 80; seed++) {
      let s = snapOf(cfg, seed);
      while (s.phase === 'live' && s.timeMs - s.snapTimeMs! < 2600) {
        const was = s;
        s = step(s, [], cfg);
        const off = eventOf(s, 'passOff');
        if (!off) continue;
        passed++;
        const pair = was.line!.engagements.find((e) => e.blockerIds.includes(off.blockerId))!.blockerIds;
        expect(pair).toHaveLength(2);
        const stays = pair.find((id) => id !== off.blockerId)!;
        expect(s.line!.assignments[off.blockerId]).toBe(off.rusherId);
        expect(Math.hypot(at(s, stays).pos.x - at(was, stays).pos.x, at(s, stays).pos.y - at(was, stays).pos.y)).toBeLessThan(0.65);
      }
    }
    expect(passed).toBeGreaterThan(30);
  });

  it('one late blitzer at most, and no likelier with more of them called', () => {
    const cfgs = [1, 2, 3].map((b) => cfgOf({ stunts: { chance: 0 }, delay: { chance: 0.25 } }, b));
    for (const cfg of cfgs) {
      let n = 0;
      for (let seed = 1; seed <= 400; seed++) {
        const late = Object.keys(snapOf(cfg, seed).line!.plan!.late).length;
        expect(late).toBeLessThanOrEqual(1);
        n += late;
      }
      expect(n / 400).toBeGreaterThan(0.17);
      expect(n / 400).toBeLessThan(0.33);
    }
  });

  it('parked rule (help): the spare man helps on the best rusher near him, whichever side he is on', () => {
    const doubled = (star: string | null, over: Rush = {}) => {
      const cfg = cfgOf({ ...PLAIN, help: { enabled: true }, ...over }, 0, LONG);
      const n: Record<string, number> = { d0: 0, d1: 0, d2: 0, d3: 0 };
      for (let seed = 1; seed <= 100; seed++) {
        let s = snapOf(cfg, seed, (d) => (d.id === star ? { ...d, ratings: { ...d.ratings, passRush: 95, strength: 90 } } : d));
        const seen = new Set<string>();
        while (s.phase === 'live' && s.timeMs - s.snapTimeMs! < 1200) { s = step(s, [], cfg); for (const e of s.line?.engagements ?? []) if (e.blockerIds.length > 1) seen.add(e.rusherId); }
        for (const id of seen) n[id]!++;
      }
      return n;
    };
    expect(doubled('d1').d1!).toBeGreaterThan(85);
    expect(doubled('d2').d2!).toBeGreaterThan(85);
    // Nobody better than the rest: either one, about as often.
    const even = doubled(null);
    expect(even.d1!).toBeGreaterThan(30);
    expect(even.d2!).toBeGreaterThan(30);
    // Without it, the left one of two whoever they are.
    expect(doubled('d2', { help: { enabled: false } }).d2!).toBeLessThan(50);
  });

  it('parked rule (help): a man running free comes before the help', () => {
    const cfg = cfgOf({ ...PLAIN, help: { enabled: true } }, 0, LONG);
    let s = snapOf(cfg, 1);
    while (Object.values(s.line!.assignments).filter(Boolean).some((id) => !s.line!.engagements.some((e) => e.rusherId === id)) && s.timeMs - s.snapTimeMs! < 1500) s = step(s, [], cfg);
    const line = s.line!, spare = Object.keys(line.plan!.help)[0]!, helping = line.plan!.help[spare]!, other = helping === 'd1' ? 'd2' : 'd1';
    const rushers = s.disks.filter((d) => line.rushers.includes(d.id)), alone = line.engagements.map((e) => ({ ...e, blockerIds: e.blockerIds.filter((b) => b !== spare) }));
    const ask = (over: Partial<NonNullable<PlayState['line']>>, blocks = alone) => rushHelp(at(s, spare), { ...line, ...over }, blocks, rushers, s.timeMs, 2)?.id ?? null;
    expect(ask({})).toBe(helping);
    // The other inside man gets loose with nobody on him: the line sends the spare man where it would without the rule.
    const unblocked = alone.filter((e) => e.rusherId !== other), nobody = Object.fromEntries(Object.entries(line.assignments).map(([b, r]) => [b, r === other ? null : r]));
    expect(ask({ assignments: nobody }, unblocked)).toBeNull();
    // Two on his man already, or his man just got off: the same.
    expect(ask({}, alone.map((e) => (e.rusherId === helping ? { ...e, blockerIds: [...e.blockerIds, 'x'] } : e)))).toBeNull();
    expect(ask({ freeUntil: { [helping]: s.timeMs + 500 } })).toBeNull();
  });

  it('never plans for the man you control, and hands him over mid-stunt', () => {
    const cfg = cfgOf(ENDS_IN, 0, LONG);
    let s = createPlay(cfg, { seed: 4, down: 1, distance: 10, yardsToGoal: 60 });
    s = step(s, [{ type: 'controlDefender', defenderId: 'd0' }, { type: 'callPlay', playId: 'fourVerticals' }, { type: 'snap' }], cfg);
    expect(s.line!.plan!.first.d0).toBeUndefined();
    expect(Object.keys(s.line!.plan!.late)).not.toContain('d0');
    let t = snapOf(cfg, 4);
    const { looperId } = eventOf(t, 'stunt')!;
    for (let i = 0; i < 6; i++) t = step(t, [], cfg);
    t = step(t, [{ type: 'controlDefender', defenderId: looperId }], cfg);
    expect(t.line!.plan!.late[looperId]).toBeUndefined();
    expect(t.line!.freeUntil[looperId]).toBeLessThanOrEqual(t.timeMs);
  });

  it('a designed run has no plan', () => {
    const cfg = cfgOf(ENDS_IN);
    const s = step(createPlay(cfg, { seed: 2, down: 1, distance: 10, yardsToGoal: 60 }), [{ type: 'setRun', runId: cfg.run.plays[0]!.id, dir: 1 }, { type: 'snap' }], cfg);
    expect(s.call.type).toBe('run');
    expect(s.line?.plan).toBeUndefined();
  });
});
