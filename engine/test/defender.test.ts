import { describe, expect, it } from 'vitest';
import {
  contestBoost,
  defaultDefender,
  defenderAction,
  diveChance,
  humanOf,
  inputsFromLog,
  isReceiver,
  jumpQuality,
  nearestDefenderToBall,
  runPlay,
  step,
  type PlayState,
  type PlayerInput,
  type ResolvedConfig,
  type Vec,
} from '../src';
import { SETUP, disk, feed, fullConfig, idle, play } from './helpers';

const control = (id: string | null): PlayerInput => ({ type: 'controlDefender', defenderId: id });
const steer = (x: number, y: number): PlayerInput => ({ type: 'defSteer', x, y });
const ACTION: PlayerInput = { type: 'defAction' };
const at = (s: PlayState, id: string, pos: Vec): PlayState => ({ ...s, disks: s.disks.map((d) => (d.id === id ? { ...d, pos, vel: { x: 0, y: 0 } } : d)) });
const lb = (s: PlayState) => s.disks.find((d) => d.side === 'defense' && d.role === 'LB')!.id;

/** A pass play with the person's QB (he throws only when told), snapped, `n` ticks in. */
function passLive(cfg: ResolvedConfig, seed = 7, n = 12, pre: PlayerInput[] = []): PlayState {
  return idle(feed(play(cfg, { ...SETUP, seed, yardsToGoal: 70 }), [...pre, { type: 'callPlay', playId: 'slants' }, { type: 'snap' }], cfg), n, cfg);
}

describe('choosing the defender', () => {
  it('controlDefender takes a defender, ignores the offense and unknown ids, null lets go', () => {
    const cfg = fullConfig();
    const s = play(cfg);
    const id = lb(s);
    expect(feed(s, [control(id)], cfg).human?.id).toBe(id);
    expect(feed(s, [control('o1')], cfg).human).toBeNull();
    expect(feed(s, [control('zz')], cfg).human).toBeNull();
    expect(feed(feed(s, [control(id)], cfg), [control(null)], cfg).human).toBeNull();
  });

  it('the default pick is the linebacker nearest the ball; the switch takes the defender nearest it', () => {
    const cfg = fullConfig();
    const s = play(cfg);
    const id = defaultDefender(s, cfg)!;
    expect(disk(s, id).role).toBe('LB');
    const lbs = s.disks.filter((d) => d.role === 'LB');
    for (const o of lbs) expect(Math.abs(disk(s, id).home.x - s.spotX)).toBeLessThanOrEqual(Math.abs(o.home.x - s.spotX) + 1e-9);
    const near = nearestDefenderToBall(s)!;
    expect(disk(s, near).side).toBe('defense');
    expect(disk(s, near).role).toBe('DL');
  });
});

describe('steering', () => {
  it('he runs where the dial points; let go, the AI plays his assignment (kept all along)', () => {
    const cfg = fullConfig({ qb: { policy: 'player' } });
    const base = passLive(cfg, 7, 2, [control('d5')]);
    const id = base.human!.id;
    const steered = idle(feed(base, [steer(-1, 0)], cfg), 20, cfg);
    const ai = idle(base, 20, cfg);
    expect(disk(steered, id).pos.x).toBeLessThan(disk(base, id).pos.x - 2);
    expect(disk(steered, id).vel.x).toBeLessThan(0);
    expect(Math.abs(disk(steered, id).pos.x - disk(ai, id).pos.x)).toBeGreaterThan(1);
    expect(steered.defense.assignments?.[id]).toEqual(ai.defense.assignments?.[id]);
    // Released: the same command the AI gives an unsteered defender from where he stands.
    const released = feed(steered, [steer(0, 0)], cfg);
    expect(released.human?.steer).toEqual({ x: 0, y: 0 });
  });

  it('nothing changes for anyone else when the person only picks a defender', () => {
    const cfg = fullConfig();
    const r = (inputs: { tick: number; input: PlayerInput }[]) =>
      runPlay({ config: cfg, setup: { ...SETUP, seed: 3, yardsToGoal: 70 }, inputs: [{ tick: 0, input: { type: 'callPlay', playId: 'mesh' } }, { tick: 1, input: { type: 'snap' } }, ...inputs], log: false }).state;
    const a = r([]);
    const b = r([{ tick: 0, input: control('d5') }]);
    expect(b.result).toEqual(a.result);
    expect(b.disks).toEqual(a.disks);
  });

  it('a steered defender who crosses into the backfield joins the rush', () => {
    const cfg = fullConfig({ qb: { policy: 'player' } });
    let s = passLive(cfg, 7, 1, [control('d5')]);
    const id = s.human!.id;
    expect(s.line?.rushers).not.toContain(id);
    s = feed(s, [steer(0, -1)], cfg);
    for (let i = 0; i < 60 && !s.line?.rushers.includes(id) && s.phase === 'live'; i++) s = step(s, [], cfg);
    expect(s.line?.rushers).toContain(id);
  });
});

describe('playing the ball', () => {
  it('timing: best at idealMs, too soon outside the window', () => {
    const cfg = fullConfig();
    const p = cfg.defender.playBall;
    expect(jumpQuality(p.idealMs, cfg)).toBe(1);
    expect(jumpQuality(p.windowMs + 1, cfg)).toBeNull();
    expect(jumpQuality(p.windowMs, cfg)).toBeCloseTo(0);
    expect(jumpQuality(0, cfg)!).toBeGreaterThan(0);
    expect(jumpQuality(0, cfg)!).toBeLessThan(1);
  });

  /** A throw to the first receiver with the controlled defender a yard off the landing spot; press `leadMs` before it lands (null = never). */
  function thrown(cfg: ResolvedConfig, seed: number, leadMs: number | null): PlayState {
    let s = passLive(cfg, seed, 14, [control('d5')]);
    const target = s.disks.find(isReceiver)!.id;
    s = feed(s, [{ type: 'throw', receiverId: target }], cfg);
    if (s.ball.status !== 'inFlight') throw new Error('no throw');
    const ball = s.ball;
    const id = s.human!.id;
    for (let i = 0; i < 200 && s.phase === 'live'; i++) {
      const lead = ball.arriveMs - s.timeMs;
      // Keep him in reach (a yard off the spot) until the ball comes down.
      if (s.ball.status === 'inFlight') s = at(s, id, { x: ball.to.x + 1, y: ball.to.y });
      const press = leadMs !== null && s.ball.status === 'inFlight' && lead <= leadMs && !s.human?.jump;
      s = step(s, press ? [ACTION] : [], cfg);
      if (s.ball.status !== 'inFlight') break;
    }
    return s;
  }

  it('a well-timed jump wins more balls (and picks more) than none; a jump too soon wins fewer', () => {
    const cfg = fullConfig({ qb: { policy: 'player' } });
    const tally = (lead: number | null) => {
      let won = 0;
      let picks = 0;
      for (let seed = 1; seed <= 60; seed++) {
        const s = thrown(cfg, seed, lead);
        if (s.result?.outcome !== 'catch' && s.result?.reason === 'arrival') won++;
        if (s.result?.outcome === 'interception') picks++;
      }
      return { won, picks };
    };
    const good = tally(cfg.defender.playBall.idealMs);
    const none = tally(null);
    const early = tally(cfg.defender.playBall.windowMs + 400);
    expect(good.won).toBeGreaterThan(none.won);
    expect(good.picks).toBeGreaterThan(none.picks);
    expect(early.won).toBeLessThanOrEqual(none.won);
  });

  it('the press is recorded once per throw, with its timing, and the boost follows it', () => {
    const cfg = fullConfig({ qb: { policy: 'player' } });
    let s = passLive(cfg, 5, 14, [control('d5')]);
    s = feed(s, [{ type: 'throw', receiverId: s.disks.find(isReceiver)!.id }], cfg);
    if (s.ball.status !== 'inFlight') throw new Error('no throw');
    const id = s.human!.id;
    s = at(s, id, { x: s.ball.to.x + 1, y: s.ball.to.y });
    expect(defenderAction(s, cfg)).toBe('playBall');
    expect(contestBoost(s, cfg)).toBeNull();
    const pressed = step(s, [ACTION], cfg);
    expect(pressed.events.find((e) => e.type === 'jump')).toMatchObject({ defenderId: id });
    expect(pressed.human?.jump).not.toBeNull();
    expect(contestBoost(pressed, cfg)?.id).toBe(id);
    if (pressed.phase === 'live') expect(defenderAction(pressed, cfg)).toBeNull();
  });
});

describe('diving at the carrier', () => {
  function handedOff(cfg: ResolvedConfig, seed: number): PlayState {
    let s = feed(play(cfg, { ...SETUP, seed, yardsToGoal: 70 }), [control('d5'), { type: 'callPlay', playId: 'insideZone' }, { type: 'snap' }], cfg);
    for (let i = 0; i < 80 && !s.yac && s.phase === 'live'; i++) s = step(s, [], cfg);
    if (!s.yac) throw new Error('no handoff');
    return s;
  }

  it('in range: a dive tackles him or leaves the diver on the ground; out of range it does nothing', () => {
    const cfg = fullConfig({ yac: { tackle: { chancePerTick: 0 } }, line: { sack: { chancePerTick: 0 } } });
    let made = 0;
    for (let seed = 1; seed <= 30; seed++) {
      let s = handedOff(cfg, seed);
      const c = disk(s, s.yac!.carrierId);
      const id = s.human!.id;
      const far = at(s, id, { x: c.pos.x + cfg.defender.dive.rangeYds + 1, y: c.pos.y });
      expect(defenderAction(far, cfg)).toBeNull();
      s = at(s, id, { x: c.pos.x + 1.6, y: c.pos.y });
      expect(defenderAction(s, cfg)).toBe('tackle');
      expect(diveChance(humanOf(s)!, c, s, cfg)).toBeGreaterThan(0);
      const after = step(s, [ACTION], cfg);
      const dive = after.events.find((e) => e.type === 'dive');
      expect(dive).toMatchObject({ defenderId: id, carrierId: c.id });
      if (dive?.type === 'dive' && dive.made) {
        made++;
        expect(after.result?.tacklerId).toBe(id);
      } else {
        expect(disk(after, id).stunUntilMs).toBeGreaterThan(s.timeMs);
        expect(defenderAction(after, cfg)).toBeNull();
      }
    }
    expect(made).toBeGreaterThan(3);
    expect(made).toBeLessThan(30);
  });

  it('a dive at the passer still holding it is a sack attempt', () => {
    const cfg = fullConfig({ qb: { policy: 'player' }, defender: { dive: { minChance: 1, maxChance: 1 } } });
    let s = passLive(cfg, 7, 4, [control('d5')]);
    const qb = s.disks.find((d) => d.role === 'QB')!;
    s = at(s, s.human!.id, { x: qb.pos.x + 1.5, y: qb.pos.y });
    const after = step(s, [ACTION], cfg);
    expect(after.result?.reason).toBe('sack');
    expect(after.result?.tacklerId).toBe(s.human!.id);
  });
});

describe('the pass-rush move', () => {
  it('while blocked: a sure move sheds him at once, then waits out its cooldown', () => {
    const cfg = fullConfig({ qb: { policy: 'player' }, defender: { rushMove: { minChance: 1, maxChance: 1 } }, line: { shed: { basePerS: 0, growthPerS2: 0 } } });
    const s0 = play(cfg, { ...SETUP, seed: 4, yardsToGoal: 70 });
    const dl = s0.disks.find((d) => d.role === 'DL')!.id;
    let s = feed(s0, [control(dl), { type: 'callPlay', playId: 'slants' }, { type: 'snap' }], cfg);
    for (let i = 0; i < 40 && defenderAction(s, cfg) !== 'rushMove'; i++) s = step(s, [], cfg);
    expect(defenderAction(s, cfg)).toBe('rushMove');
    const after = step(s, [ACTION], cfg);
    expect(after.events.find((e) => e.type === 'rushMove')).toMatchObject({ defenderId: dl, made: true });
    expect(after.events.some((e) => e.type === 'shed' && e.rusherId === dl)).toBe(true);
    expect(after.human?.moveReadyMs).toBe(s.timeMs + cfg.defender.rushMove.cooldownMs);
    expect(after.line?.freeUntil[dl]).toBe(s.timeMs + cfg.defender.rushMove.freeMs);
  });

  it('a move that fails keeps him blocked', () => {
    const cfg = fullConfig({ qb: { policy: 'player' }, defender: { rushMove: { minChance: 0, maxChance: 0 } }, line: { shed: { basePerS: 0, growthPerS2: 0 } } });
    const s0 = play(cfg, { ...SETUP, seed: 4, yardsToGoal: 70 });
    const dl = s0.disks.find((d) => d.role === 'DL')!.id;
    let s = feed(s0, [control(dl), { type: 'callPlay', playId: 'slants' }, { type: 'snap' }], cfg);
    for (let i = 0; i < 40 && defenderAction(s, cfg) !== 'rushMove'; i++) s = step(s, [], cfg);
    const after = step(s, [ACTION], cfg);
    expect(after.events.find((e) => e.type === 'rushMove')).toMatchObject({ made: false });
    expect(after.line?.engagements.some((e) => e.rusherId === dl)).toBe(true);
    expect(defenderAction(after, cfg)).toBeNull();
  });
});

describe('determinism', () => {
  /** A bot playing defense: takes a safety, steers at the ball, presses whenever the action is live. */
  const bot = (cfg: ResolvedConfig) => (s: PlayState): PlayerInput[] => {
    if (s.tick === 0) return [control('d9')];
    const me = humanOf(s);
    if (!me || s.phase !== 'live') return [];
    const ball = s.ball.status === 'inFlight' ? s.ball.to : (s.disks.find((d) => s.ball.status === 'held' && d.id === s.ball.carrierId)?.pos ?? me.pos);
    const out: PlayerInput[] = [steer(ball.x - me.pos.x, ball.y - me.pos.y)];
    if (defenderAction(s, cfg)) out.push(ACTION);
    if (s.tick % 25 === 0) out.push(control(nearestDefenderToBall(s)));
    return out;
  };

  it('same seed and inputs: deep-equal logs, and the log replays to the same play', () => {
    const cfg = fullConfig();
    for (const playId of ['mesh', 'power', 'fourVerticals']) {
      const go = () => runPlay({ config: cfg, setup: { ...SETUP, seed: 11, yardsToGoal: 70 }, inputs: [{ tick: 0, input: { type: 'callPlay', playId } }, { tick: 1, input: { type: 'snap' } }], inputsAt: bot(cfg) });
      const a = go();
      expect(a.log).toEqual(go().log);
      expect(a.log.ticks.some((t) => t.inputs.some((i) => i.type === 'defSteer'))).toBe(true);
      const replay = runPlay({ config: cfg, setup: a.log.header.setup, inputs: inputsFromLog(a.log) });
      expect(replay.state).toEqual(a.state);
    }
  });
});
