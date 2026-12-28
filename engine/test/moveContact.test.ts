/**
 * A move at contact (`moves.contact`, sim/moves.ts, sim/yac.ts; docs/decisions/move_contact_physics.md). Mechanisms
 * only, no counts. Off, nothing is recorded and nothing changes. On: the man a held move was made on goes with a
 * juke's hop and his tackle holds while the carrier is exposed; a juke is worth the share of its hop made when the man
 * arrives; each man's speed at the other counts for the man it belongs to; a beaten man is out from when it happens,
 * for as long as his own legs take; a move starts from how often this man misses him anyway; and in the tackle
 * itself a man who has run the carrier down has him, and a clip reads where the man's run takes him.
 */
import { describe, expect, it } from 'vitest';
import {
  AI_MOVE_KINDS, aiMoveTick, approachFactor, beatenMs, createPlay, decideMs, DEFAULT_GAME_CONFIG, deepMerge, diskParams, evMeasured, heldManHas, hopShare, into, moveChance, moveEstimates, passYds, planShare, pullingAway, reaches, resolveConfig, step, tackleChance, tackleHolds, tackleReach, angleTerm, threatOf, timingShare,
  type DeepPartial, type GameConfig, type MoveKind, type PlayState, type Ratings, type ResolvedConfig, type SimEvent, type Stone,
} from '../src';

const PERSON: DeepPartial<GameConfig> = { yac: { carrier: { control: 'player' } } };
const configOf = (on: boolean, layer: DeepPartial<GameConfig> = {}): ResolvedConfig =>
  resolveConfig(deepMerge(deepMerge(deepMerge(DEFAULT_GAME_CONFIG, PERSON), { moves: { contact: { enabled: on } } }), layer));

/** A handed-off run at speed, one sure tackler (he reads everything) `dy` yards ahead and closing, everyone else far away. */
function oneOnOne(cfg: ResolvedConfig, seed: number, dy = 5): PlayState {
  let s = step(createPlay(cfg, { seed, down: 1, distance: 10, yardsToGoal: 70 }), [{ type: 'setRun', runId: 'insideZone', dir: 1 }, { type: 'snap' }], cfg);
  for (let i = 0; i < 80 && !s.yac; i++) s = step(s, [], cfg);
  const c = s.disks.find((d) => d.id === s.yac?.carrierId)!;
  const at = { x: 26, y: c.pos.y };
  const disks = s.disks.map((d): Stone =>
    d.id === c.id
      ? { ...d, pos: at, vel: { x: 0, y: 7 } }
      : d.id === 'd8'
        ? { ...d, role: 'LB', pos: { x: at.x, y: at.y + dy }, vel: { x: 0, y: -5 }, block: null, stunUntilMs: null, ratings: { ...d.ratings, tackling: 99, awareness: 99 } as Ratings }
        : { ...d, pos: { x: d.side === 'defense' ? 2 : 50, y: at.y - 15 }, vel: { x: 0, y: 0 }, path: null, block: null },
  );
  return { ...s, disks, line: null, moves: undefined, aiMove: undefined };
}

/** Run on until the man is inside the move's window, send it, and play the carry out. */
function carry(cfg: ResolvedConfig, seed: number, move: MoveKind) {
  let s = oneOnOne(cfg, seed);
  const events: SimEvent[] = [];
  const frames: PlayState[] = [];
  let sent = false;
  for (let k = 0; k < 400 && s.phase !== 'resolved'; k++) {
    const t = threatOf(s, cfg);
    const go = !sent && !!t && timingShare(t.contactMs, cfg.moves.moves[move].window!) >= 1;
    s = step(s, go ? [{ type: 'move', move, ...(move === 'juke' ? { dir: 1 as const } : {}) }] : [], cfg);
    if (go) sent = true;
    events.push(...s.events);
    frames.push(s);
  }
  const first = events.find((e) => e.type === 'move' && e.move === move);
  return { s, events, frames, outcome: first?.type === 'move' ? first.outcome : null, him: first?.type === 'move' ? first.defenderId : null };
}

const SEEDS = Array.from({ length: 40 }, (_, i) => i + 1);
const MOVES: MoveKind[] = ['juke', 'spin', 'stiffArm', 'truck', 'hurdle'];

describe('a move at contact', () => {
  it('ships on (2026-12-28); off, nothing is written down about who held him', () => {
    expect(DEFAULT_GAME_CONFIG.moves.contact.enabled).toBe(true);
    const off = configOf(false);
    let held = 0;
    for (const seed of SEEDS.slice(0, 12)) {
      const r = carry(off, seed, 'juke');
      if (r.outcome !== 'held') continue;
      held++;
      for (const f of r.frames) expect(f.moves?.exposed?.byId).toBeUndefined();
    }
    expect(held).toBeGreaterThan(0);
    for (const move of MOVES) for (const seed of SEEDS.slice(0, 6)) for (const f of carry(off, seed, move).frames) expect(f.moves?.active?.beaten).toBeUndefined();
  });

  it('on: the held move names its man', () => {
    const off = configOf(false), on = configOf(true);
    let seen = 0;
    for (const move of MOVES) for (const seed of SEEDS.slice(0, 12)) {
      const b = carry(on, seed, move);
      if (b.outcome !== 'held') continue;
      const f = b.frames.find((x) => x.moves?.exposed)!;
      expect(f.moves!.exposed!.byId).toBe(b.him);
      expect(heldManHas(f, f.moves!.carrierId, b.him!, on)).toBe(true);
      // Nobody else has him, and with the switch off nobody does.
      for (const d of f.disks) if (d.side === 'defense' && d.id !== b.him) expect(heldManHas(f, f.moves!.carrierId, d.id, on)).toBe(false);
      expect(heldManHas(f, f.moves!.carrierId, b.him!, off)).toBe(false);
      seen++;
    }
    expect(seen).toBeGreaterThan(0);
  });

  it('on: a blocker on the man who held a move takes him out of it: he no longer has the carrier for certain', () => {
    // Free with the carrier inside his arms he always has him; with a man on him his try is a blocked man's try.
    const on = configOf(true);
    let free = 0, blocked = 0, held = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const b = carry(on, seed, 'juke');
      if (b.outcome !== 'held' || !b.him) continue;
      const k = b.frames.findIndex((x) => x.moves?.exposed), f = b.frames[k]!;
      const c = f.disks.find((d) => d.id === f.moves!.carrierId)!, guard = f.disks.find((d) => d.role === 'OL')!;
      // He stands inside his reach, straight ahead; the same moment with and without a man on him.
      const put = (withBlock: boolean): PlayState => ({ ...f, disks: f.disks.map((d) => {
        const block = { untilMs: f.timeMs + 1000 };
        if (d.id === b.him) return { ...d, stunUntilMs: null, pos: { x: c.pos.x, y: c.pos.y + 1 }, vel: { x: 0, y: 0 }, block: withBlock ? { ...block, withId: guard.id } : null };
        if (withBlock && d.id === guard.id) return { ...d, pos: { x: c.pos.x + 0.9, y: c.pos.y + 1.2 }, vel: { x: 0, y: 0 }, block: { ...block, withId: b.him! } };
        return d;
      }) });
      held++;
      for (const w of [false, true]) {
        const s = step(put(w), [], on);
        const made = s.events.some((e) => e.type === 'tackle' && e.tacklerId === b.him);
        if (made) { if (w) blocked++; else free++; }
      }
    }
    expect(held).toBeGreaterThan(10);
    expect(free).toBe(held);
    expect(blocked).toBeLessThan(held);
  });

  it('on: while the carrier is exposed, the man who held him never misses, never only clips him and never has a hold torn out of; he makes the tackle', () => {
    // Glancing hits, drags and big hits all on, and a glancing hit made certain for anybody else: he still holds.
    const next: DeepPartial<GameConfig> = { next: { bc: { enabled: true, stumble: { glance: 1, glanceFromReach: 0 } }, tk: { enabled: true } } };
    const on = configOf(true, next), off = configOf(false, next);
    let held = 0, byHimOn = 0, byHimOff = 0, slippedOff = 0;
    for (const move of MOVES) for (const seed of SEEDS) {
      const r = carry(on, seed, move);
      if (r.outcome !== 'held') continue;
      held++;
      const until = r.frames.find((x) => x.moves?.exposed)!.moves!.exposed!.untilMs;
      for (const e of r.events) {
        if (e.timeMs >= until) continue;
        if (e.type === 'brokenTackle') expect(e.defenderId).not.toBe(r.him);
        if (e.type === 'wrap') expect(e.tacklerId).not.toBe(r.him);
        if (e.type === 'stumble') expect(e.defenderId).not.toBe(r.him);
      }
      if (r.events.some((e) => e.type === 'tackle' && e.tacklerId === r.him && e.timeMs < until)) byHimOn++;
      const o = carry(off, seed, move);
      if (o.outcome !== 'held') continue;
      if (o.events.some((e) => e.type === 'tackle' && e.tacklerId === o.him && e.timeMs < until)) byHimOff++;
      if (o.events.some((e) => (e.type === 'brokenTackle' && e.defenderId === o.him) || (e.type === 'wrap' && e.tacklerId === o.him))) slippedOff++;
    }
    expect(held).toBeGreaterThan(0);
    expect(byHimOn).toBeGreaterThan(0);
    // Off, a man who held a move gets a second contest, and loses some of them.
    expect(byHimOff + slippedOff).toBeGreaterThan(0);
    expect(slippedOff).toBeGreaterThan(0);
  });

  it('on: the man who held a juke goes with the hop, by exactly the carrier\'s step; off he stays', () => {
    const off = configOf(false), on = configOf(true);
    let seen = 0;
    for (const seed of SEEDS) {
      const a = carry(off, seed, 'juke'), b = carry(on, seed, 'juke');
      if (b.outcome !== 'held' || a.outcome !== 'held') continue;
      // The first tick of the hop: until then the two plays are the same play.
      const i = b.frames.findIndex((x) => (x.moves?.active?.hop?.done ?? 0) > 0);
      if (i < 0) continue;
      const fb = b.frames[i]!, fa = a.frames[i]!;
      const by = fb.moves!.active!.hop!.done, axis = fb.moves!.active!.axis, dir = fb.moves!.active!.dir;
      const side = { x: axis.y * dir, y: -axis.x * dir };
      const cb = fb.disks.find((d) => d.id === fb.moves!.carrierId)!, ca = fa.disks.find((d) => d.id === cb.id)!;
      expect(cb.pos).toEqual(ca.pos);
      const db = fb.disks.find((d) => d.id === b.him)!, da = fa.disks.find((d) => d.id === b.him)!;
      expect(db.pos.x - da.pos.x).toBeCloseTo(side.x * by, 9);
      expect(db.pos.y - da.pos.y).toBeCloseTo(side.y * by, 9);
      // With a blocker on him he goes where the block takes him: the same tick, switch on or off.
      const f = b.frames[i - 1]!, guard = f.disks.find((d) => d.role === 'OL')!, untilMs = f.timeMs + 1000;
      const him = f.disks.find((d) => d.id === b.him)!;
      const engaged: PlayState = { ...f, disks: f.disks.map((d) => (d.id === b.him ? { ...d, block: { withId: guard.id, untilMs } } : d.id === guard.id ? { ...d, pos: { x: him.pos.x + 0.9, y: him.pos.y }, block: { withId: b.him!, untilMs } } : d)) };
      const at = (c: ResolvedConfig) => { const n = step(engaged, [], c); return [n.moves?.active?.hop?.done, n.disks.find((d) => d.id === b.him)!.pos] as const; };
      expect(at(on)[0]).toBeCloseTo(by, 9);
      expect(at(on)[1]).toEqual(at(off)[1]);
      seen++;
    }
    expect(seen).toBeGreaterThan(0);
  });

  it('a juke is worth the share of its hop made when the man arrives; the other moves have no hop to make', () => {
    const J = DEFAULT_GAME_CONFIG.moves.moves.juke;
    expect(hopShare(J, 0)).toBe(0);
    expect(hopShare(J, J.hopFromMs)).toBe(0);
    expect(hopShare(J, J.hopFromMs + J.hopMs / 2)).toBeCloseTo(0.5, 12);
    expect(hopShare(J, J.hopFromMs + J.hopMs)).toBe(1);
    expect(hopShare(J, 5000)).toBe(1);
    for (const k of ['spin', 'stiffArm', 'truck', 'hurdle'] as const) expect(hopShare(DEFAULT_GAME_CONFIG.moves.moves[k], 0)).toBe(1);
    // In play: pressed with the man already on him it never beats him with the switch on; off, it sometimes does.
    const late = (cfg: ResolvedConfig, seed: number): string | null => {
      let s = oneOnOne(cfg, seed, 2.2);
      for (let k = 0; k < 40; k++) {
        const t = threatOf(s, cfg);
        const go = !!t && t.contactMs <= J.hopFromMs;
        s = step(s, go ? [{ type: 'move', move: 'juke', dir: 1 }] : [], cfg);
        const e = s.events.find((x) => x.type === 'move');
        if (e?.type === 'move') return e.outcome;
        if (s.phase === 'resolved') return null;
      }
      return null;
    };
    const easy: DeepPartial<GameConfig> = { moves: { moves: { juke: { minChance: 0, window: { fromMs: 0, toMs: 500, slackMs: 300 } } } } };
    const off = configOf(false, easy), on = configOf(true, easy);
    let beatOff = 0, sentOn = 0;
    for (const seed of SEEDS) {
      if (late(off, seed) === 'beat') beatOff++;
      const o = late(on, seed);
      if (o) sentOn++;
      expect(o).not.toBe('beat');
    }
    expect(beatOff).toBeGreaterThan(0);
    expect(sentOn).toBeGreaterThan(0);
  });

  it('each man\'s speed at the other: a collision is won by the carrier\'s and lost by the tackler\'s; a man got around at speed is easier', () => {
    // The moves' floors and caps taken off, so each term shows whole.
    const open: DeepPartial<GameConfig> = { moves: { moves: Object.fromEntries(AI_MOVE_KINDS.map((k) => [k, { minChance: -1, maxChance: 2 }])) } };
    const off = configOf(false, open), on = configOf(true, open);
    const s = oneOnOne(on, 1);
    const c = s.disks.find((d) => d.id === s.yac!.carrierId)!, t = s.disks.find((d) => d.id === 'd8')!;
    const threat = { headOn: 1, closingYdsPerS: 12 };
    const topC = diskParams(on, c).maxSpeed, topT = diskParams(on, t).maxSpeed;
    expect(into(c, t, on)).toBeCloseTo(7 / topC, 12);
    expect(into(t, c, on)).toBeCloseTo(5 / topT, 12);
    expect(into({ ...c, vel: { x: 0, y: -7 } }, t, on)).toBeCloseTo(-7 / topC, 12);
    expect(into({ ...c, vel: { x: 3, y: 0 } }, t, on)).toBeCloseTo(0, 12);
    expect(into(c, { ...t, pos: c.pos }, on)).toBe(0);
    const fast: Stone = { ...t, vel: { x: 0, y: -topT } }, still: Stone = { ...t, vel: { x: 0, y: 0 } };
    const away: Stone = { ...c, vel: { x: 0, y: -7 } };
    const M = on.moves.moves;
    /** What the move itself adds, past how often this man misses this carrier anyway (which his run and the carrier's change too). */
    const adds = (k: MoveKind, a: Stone, b: Stone): number => moveChance(M[k], a, b, threat, on, k) - (1 - tackleHolds(b, a, on));
    for (const k of ['truck', 'stiffArm'] as const) {
      // The tackler's speed is against him, exactly as much as his own is for him.
      expect(adds(k, c, still) - adds(k, c, fast)).toBeCloseTo(on.body.moves.momentum, 9);
      // Running away from the man he runs nobody over; off, his speed helped whichever way he ran.
      expect(adds(k, away, still)).toBeLessThan(adds(k, c, still));
      expect(moveChance(M[k], away, still, threat, off, k)).toBe(moveChance(M[k], c, still, threat, off, k));
    }
    for (const k of ['juke', 'spin', 'hurdle'] as const) {
      // (The hurdle besides needs him coming in: below.)
      if (k !== 'hurdle') expect(adds(k, c, fast) - adds(k, c, still)).toBeCloseTo(on.body.moves.momentum, 9);
      // The carrier's own speed is no part of getting out of the way, and closing speed is not read.
      if (k !== 'hurdle') expect(adds(k, away, still)).toBeCloseTo(adds(k, c, still), 9);
      expect(moveChance(M[k], c, still, { headOn: 1, closingYdsPerS: 0 }, on, k)).toBe(moveChance(M[k], c, still, threat, on, k));
    }
    // A hurdle goes over a man who is coming in at him: nothing over a man standing up, half over one at half speed.
    const half: Stone = { ...t, vel: { x: 0, y: -topT / 2 } };
    const real = configOf(true), H = real.moves.moves.hurdle;
    expect(moveChance(H, c, fast, threat, real, 'hurdle')).toBeGreaterThan(H.minChance);
    expect(moveChance(H, c, still, threat, real, 'hurdle')).toBe(H.minChance);
    // A man chasing him from behind is coming at him too, and there is nothing to jump over; a stated floor holds.
    expect(moveChance(H, c, fast, { ...threat, headOn: -1 }, real, 'hurdle')).toBe(H.minChance);
    expect(moveChance({ ...H, minChance: 1, maxChance: 1 }, c, still, threat, real, 'hurdle')).toBe(1);
    expect(moveChance(M.hurdle, c, fast, threat, on, 'hurdle')).toBeGreaterThan(0);
    const flat: DeepPartial<GameConfig> = { body: { moves: { momentum: 0 } }, ...open };
    const onFlat = configOf(true, flat);
    // (An able jumper on an ordinary tackler, so the odds are real ones.)
    const jumper: Stone = { ...c, ratings: { ...c.ratings, jumping: 99, agility: 90 } as Ratings }, plain = (d: Stone): Stone => ({ ...d, ratings: { ...d.ratings, tackling: 50, awareness: 50 } as Ratings });
    const full = moveChance(onFlat.moves.moves.hurdle, jumper, plain(fast), threat, onFlat, 'hurdle');
    expect(full).toBeGreaterThan(0.1);
    expect(moveChance(onFlat.moves.moves.hurdle, jumper, plain(half), threat, onFlat, 'hurdle')).toBeCloseTo(full / 2, 9);
    expect(moveChance(M.hurdle, c, still, threat, off, 'hurdle')).toBeGreaterThan(0);
    // Off, the tackler's own speed is nowhere in the odds.
    for (const k of AI_MOVE_KINDS) expect(moveChance(M[k], c, fast, threat, off, k)).toBe(moveChance(M[k], c, still, threat, off, k));
  });

  it('a move starts from how often this man misses him anyway, not from its own base', () => {
    const open = Object.fromEntries(AI_MOVE_KINDS.map((k) => [k, { minChance: -1, maxChance: 2 }]));
    const s = oneOnOne(configOf(true), 1);
    const c = s.disks.find((d) => d.id === s.yac!.carrierId)!, t = s.disks.find((d) => d.id === 'd8')!;
    const poor: Stone = { ...t, ratings: { ...t.ratings, tackling: 20 } as Ratings };
    const threat = { headOn: 1, closingYdsPerS: 12 };
    const higher = (k: MoveKind): DeepPartial<GameConfig> => ({ moves: { moves: { ...open, [k]: { minChance: -1, maxChance: 2, base: 0.9 } } } });
    for (const k of AI_MOVE_KINDS) {
      const on = configOf(true, { moves: { moves: open } }), off = configOf(false, { moves: { moves: open } });
      const spec = on.moves.moves[k], own = spec.tackler.tackling ?? 0;
      // On: a poorer tackler misses more with no move, and the move is worth that much more (on top of the move's own tackling term).
      const moved = moveChance(spec, c, poor, threat, on, k) - moveChance(spec, c, t, threat, on, k);
      const contest = tackleHolds(t, c, on) - tackleHolds(poor, c, on);
      expect(contest).toBeGreaterThan(0);
      // The hurdle's chance is scaled by the two men's sizes afterwards (`next.bz`).
      if (k === 'hurdle') expect(moved).toBeGreaterThan(0);
      else expect(moved).toBeCloseTo(contest + own * (79 / 50), 9);
      // On, the move's own base is not read; off, it is.
      const hiOn = configOf(true, higher(k)), hiOff = configOf(false, higher(k));
      expect(moveChance(hiOn.moves.moves[k], c, t, threat, hiOn, k)).toBe(moveChance(spec, c, t, threat, on, k));
      expect(moveChance(hiOff.moves.moves[k], c, t, threat, hiOff, k)).not.toBe(moveChance(off.moves.moves[k], c, t, threat, off, k));
    }
  });

  it('`tackleHolds` is how often the try really holds: the engine\'s own first tries, counted', () => {
    // Every way a try fails on (a dive, a big hit, a clip), an ordinary tackler, at the end of his reach and coming in.
    const on = configOf(true, { yac: { carrier: { control: 'auto' } }, moves: { ai: { enabled: false } }, next: { bc: { enabled: true }, tk: { enabled: true } } });
    for (const tackling of [30, 50, 70]) {
      let holds = 0, fails = 0, said = 0;
      for (let seed = 1; seed <= 500; seed++) {
        const s0 = oneOnOne(on, seed, 3);
        let s: PlayState = { ...s0, disks: s0.disks.map((d) => (d.id === 'd8' ? { ...d, pos: { x: d.pos.x + (seed % 7) * 0.15, y: d.pos.y }, ratings: { ...d.ratings, tackling, awareness: 50 } as Ratings } : d)) };
        for (let k = 0; k < 30 && s.phase === 'live'; k++) {
          const c = s.disks.find((d) => d.id === s.yac!.carrierId)!, t = s.disks.find((d) => d.id === 'd8')!;
          const p = tackleHolds(t, c, on), n = step(s, [], on);
          const held = n.events.some((e) => (e.type === 'tackle' || e.type === 'wrap') && e.tacklerId === 'd8'), missed = n.events.some((e) => e.type === 'brokenTackle' && e.defenderId === 'd8');
          if (held || missed) { said += p; if (held) holds++; else fails++; break; }
          s = n;
        }
      }
      const tries = holds + fails;
      expect(tries).toBeGreaterThan(400);
      // Three standard errors of the count.
      expect(Math.abs(holds / tries - said / tries), `tackling ${tackling}: ${holds}/${tries} held, ${said.toFixed(1)} said`).toBeLessThan(3 * Math.sqrt((said / tries) * (1 - said / tries) / tries));
    }
  });

  it('the move\'s event says how long the man it beat is out of the play, and that is when he is back', () => {
    const on = configOf(true), off = configOf(false), tick = on.sim.tickMs;
    let seen = 0;
    for (const move of MOVES) for (const seed of SEEDS) {
      const b = carry(on, seed, move);
      if (b.outcome !== 'beat') continue;
      const e = b.events.find((x) => x.type === 'move')!;
      if (e.type !== 'move') continue;
      expect(e.outMs).toBeGreaterThan(0);
      // The last word on him in the play. (The meeting is told ahead, from the two men's speeds; beaten, he slows, so it comes a tick or two later.)
      const until = Math.max(...b.frames.filter((f) => f.timeMs <= e.timeMs + DEFAULT_GAME_CONFIG.moves.moves[move].durationMs + tick).map((f) => f.disks.find((d) => d.id === b.him)?.stunUntilMs ?? 0));
      if (b.frames[b.frames.length - 1]!.timeMs < e.timeMs + DEFAULT_GAME_CONFIG.moves.moves[move].durationMs) continue;
      // Never back before it says; and the two meet no later than the move's end, so never later than that allows.
      const at = b.frames.findIndex((f) => f.events.includes(e)), meetMs = Math.min(threatOf(at > 0 ? b.frames[at - 1]! : oneOnOne(on, seed), on)!.contactMs, on.moves.moves[move].durationMs);
      expect(until, `${move} ${seed}`).toBeGreaterThanOrEqual(e.timeMs + e.outMs! - 1e-6);
      expect(until, `${move} ${seed}`).toBeLessThanOrEqual(e.timeMs + on.moves.moves[move].durationMs + (e.outMs! - meetMs) + tick);
      seen++;
    }
    expect(seen).toBeGreaterThan(5);
    // Off, the event is as it was.
    for (const seed of SEEDS) for (const e of carry(off, seed, 'juke').events) if (e.type === 'move') expect('outMs' in e).toBe(false);
  });

  it('between two even men, a well-timed move beats doing nothing at the angle it is made for', () => {
    const on = configOf(true), s = oneOnOne(on, 1);
    const plain = (d: Stone): Stone => ({ ...d, role: d.role, ratings: {}, body: { heightIn: 72, weightLb: 215 } }) as Stone;
    const c = { ...plain(s.disks.find((d) => d.id === s.yac!.carrierId)!), pos: { x: 26, y: 30 }, vel: { x: 0, y: 7.5 } }, him = plain(s.disks.find((d) => d.id === 'd8')!);
    const beside = (deg: number, ydsPerS: number): Stone => { const a = (deg * Math.PI) / 180; return { ...him, pos: { x: 26 + 3 * Math.sin(a), y: 30 + 3 * Math.cos(a) }, vel: { x: -ydsPerS * Math.sin(a), y: -ydsPerS * Math.cos(a) } }; };
    for (const [k, deg] of [['juke', 0], ['spin', 0], ['truck', 0], ['hurdle', 0], ['stiffArm', 80]] as const) for (const ydsPerS of k === 'hurdle' ? [6, 8] : [3, 6, 8]) {
      const t = beside(deg, ydsPerS);
      expect(moveChance(on.moves.moves[k], c, t, { headOn: Math.cos((deg * Math.PI) / 180), closingYdsPerS: 10 }, on, k), `${k}, his ${ydsPerS} yd/s`).toBeGreaterThan(1 - tackleHolds(t, c, on));
    }
    // The angle's own part: square on for the rest, off to the side for an arm, which a man dead ahead is inside.
    expect(angleTerm(0.15, 1)).toBe(0.15);
    expect(angleTerm(0.15, 0)).toBe(0);
    expect(angleTerm(-0.15, 1)).toBeCloseTo(0, 12);
    expect(angleTerm(-0.15, 0)).toBe(0.15);
    expect(angleTerm(-0.15, -1)).toBe(0.15);
  });

  it('a man who has run him down has him: from behind costs a tackle only by as much as the carrier is getting away', () => {
    const on = configOf(true), off = configOf(false);
    const s = oneOnOne(on, 1);
    const c0 = s.disks.find((d) => d.id === s.yac!.carrierId)!, t0 = s.disks.find((d) => d.id === 'd8')!;
    const c: Stone = { ...c0, pos: { x: 26, y: 30 }, vel: { x: 0, y: 8 } };
    const behind = (vy: number): Stone => ({ ...t0, pos: { x: 26, y: 29 }, vel: { x: 0, y: vy } });
    // Gaining on him, or keeping up: nothing lost. Standing as he runs off: all of it. Half his speed: half.
    expect(pullingAway(behind(9), c)).toBe(0);
    expect(pullingAway(behind(8), c)).toBe(0);
    expect(pullingAway(behind(0), c)).toBe(1);
    expect(pullingAway(behind(4), c)).toBeCloseTo(0.5, 9);
    expect(approachFactor(behind(9), c, on)).toBe(1);
    expect(approachFactor(behind(0), c, on)).toBeCloseTo(on.yac.tackle.fromBehindFactor, 9);
    expect(approachFactor(behind(4), c, on)).toBeCloseTo(1 - (1 - on.yac.tackle.fromBehindFactor) / 2, 9);
    // Off: by the angle alone, whoever is gaining.
    expect(approachFactor(behind(9), c, off)).toBeCloseTo(off.yac.tackle.fromBehindFactor, 9);
    // A man in front of him: never.
    expect(pullingAway({ ...t0, pos: { x: 26, y: 32 }, vel: { x: 0, y: 0 } }, c)).toBe(0);
  });

  it('where his run takes him: a man running through the carrier passes at nothing, one he slips past at where he is', () => {
    const s = oneOnOne(configOf(true), 1);
    const c0 = s.disks.find((d) => d.id === s.yac!.carrierId)!, t0 = s.disks.find((d) => d.id === 'd8')!;
    const c: Stone = { ...c0, pos: { x: 26, y: 30 }, vel: { x: 0, y: 8 } };
    // Dead on: his line goes through him.
    expect(passYds({ ...t0, pos: { x: 26, y: 31.5 }, vel: { x: 0, y: -5 } }, c)).toBeCloseTo(0, 9);
    // Beside him and both running the same way at the same speed: never closer than now.
    expect(passYds({ ...t0, pos: { x: 27.5, y: 30 }, vel: { x: 0, y: 8 } }, c)).toBeCloseTo(1.5, 9);
    // The carrier going by a standing man a yard and a half to the side: he passes at a yard and a half.
    expect(passYds({ ...t0, pos: { x: 27.5, y: 31 }, vel: { x: 0, y: 0 } }, c)).toBeCloseTo(1.5, 9);
    // Already past him: where he is now.
    expect(passYds({ ...t0, pos: { x: 27.5, y: 29 }, vel: { x: 0, y: 0 } }, c)).toBeCloseTo(Math.hypot(1.5, 1), 9);
  });

  it('he decides late, on a man whose run will reach him', () => {
    const on = configOf(true);
    // As near as the earliest any kind is aimed: the middle of the juke's window.
    const jw = on.moves.moves.juke.window!;
    expect(decideMs(on)).toBe((jw.fromMs + jw.toMs) / 2 + on.moves.ai.timing.biasMs);
    expect(decideMs(on)).toBeLessThan(on.moves.ai.seeMs);
    const s = oneOnOne(on, 1);
    const c0 = s.disks.find((d) => d.id === s.yac!.carrierId)!, t0 = s.disks.find((d) => d.id === 'd8')!;
    const c: Stone = { ...c0, pos: { x: 26, y: 30 }, vel: { x: 0, y: 8 } };
    // Coming straight down his line: he reaches him. Three yards to the side and standing: the carrier runs past.
    expect(reaches({ ...t0, pos: { x: 26, y: 33 }, vel: { x: 0, y: -5 } }, c, on)).toBe(true);
    expect(reaches({ ...t0, pos: { x: 29, y: 33 }, vel: { x: 0, y: 0 } }, c, on)).toBe(false);
    // An engine-run carrier with the chooser on: a man seen but not yet that near is decided on at once with the
    // switch off, and left for later with it on; the same man close is decided on; the man he runs past never is.
    const EV: DeepPartial<GameConfig> = { yac: { carrier: { control: 'auto' } }, moves: { ai: { ev: { enabled: true } } } };
    const evOff = configOf(false, EV), evOn = configOf(true, EV);
    const put = (c: ResolvedConfig, dx: number, dy: number, vy: number): PlayState => {
      const p = oneOnOne(c, 1);
      const me = p.disks.find((d) => d.id === p.yac!.carrierId)!;
      return { ...p, disks: p.disks.map((d) => (d.id === 'd8' ? { ...d, pos: { x: me.pos.x + dx, y: me.pos.y + dy }, vel: { x: 0, y: vy } } : d)) };
    };
    const seenBy = (c: ResolvedConfig, dx: number, dy: number, vy: number): readonly string[] => aiMoveTick(put(c, dx, dy, vy), c).aiMove?.seen ?? [];
    const farMs = threatOf(put(evOn, 0, 5.9, -5), evOn)!.contactMs, nearMs = threatOf(put(evOn, 0, 3.5, -5), evOn)!.contactMs;
    expect(farMs).toBeGreaterThan(decideMs(evOn));
    expect(farMs).toBeLessThan(evOn.moves.ai.seeMs);
    expect(nearMs).toBeLessThan(decideMs(evOn));
    expect(seenBy(evOff, 0, 5.9, -5)).toEqual(['d8']);
    expect(seenBy(evOn, 0, 5.9, -5)).toEqual([]);
    expect(seenBy(evOn, 0, 3.5, -5)).toEqual(['d8']);
    // Standing a little wider than his reach, just ahead: contact is near by the clock, and the carrier's line clears him.
    const wide = put(evOn, tackleReach(evOn, c0, t0) + 0.3, 1, 0);
    const meW = wide.disks.find((d) => d.id === wide.yac!.carrierId)!, manW = wide.disks.find((d) => d.id === 'd8')!;
    expect(threatOf(wide, evOn)?.defenderId).toBe('d8');
    expect(threatOf(wide, evOn)!.contactMs).toBeLessThan(decideMs(evOn));
    expect(reaches(manW, meW, evOn)).toBe(false);
    expect(aiMoveTick(wide, evOn).aiMove?.seen ?? []).toEqual([]);
  });

  it('a beaten man is out from when it happens: knocked down, the move\'s time; got around, as long as his own legs take', () => {
    const on = configOf(true);
    const s = oneOnOne(on, 1);
    const t = s.disks.find((d) => d.id === 'd8')!;
    const M = on.moves.moves, accel = diskParams(on, t).accel, floor = on.yac.tackle.missStunMs;
    expect(beatenMs(M.truck, t, on)).toBe(M.truck.beatMs);
    expect(beatenMs(M.stiffArm, t, on)).toBe(M.stiffArm.beatMs);
    for (const k of ['juke', 'spin', 'hurdle'] as const) {
      expect(beatenMs(M[k], { ...t, vel: { x: 0, y: -8 } }, on)).toBeCloseTo((8 / accel) * 1000, 9);
      expect(beatenMs(M[k], { ...t, vel: { x: 6, y: 0 } }, on)).toBeCloseTo((6 / accel) * 1000, 9);
      // Broken down and waiting, he is back as fast as from any missed tackle.
      expect(beatenMs(M[k], { ...t, vel: { x: 0, y: -0.5 } }, on)).toBe(floor);
    }
    // In play: until the two meet (or the move ends) his time out has not started; then it runs for exactly that long.
    let seen = 0;
    for (const move of MOVES) for (const seed of SEEDS) {
      const r = carry(on, seed, move);
      if (r.outcome !== 'beat') continue;
      const i = r.frames.findIndex((f) => f.moves?.active?.beaten !== undefined);
      if (i < 0) continue;
      const j = r.frames.findIndex((f, n) => n > i && f.moves?.active?.kind === move && f.moves.active.beaten === undefined);
      if (j < 0) continue;
      const ms = r.frames[i]!.moves!.active!.beaten!, at = r.frames[j]!;
      const him = at.disks.find((d) => d.id === r.him)!;
      expect(him.stunUntilMs).toBe(at.timeMs + ms);
      expect(at.timeMs).toBeLessThanOrEqual(at.moves!.active!.untilMs);
      // Until then he is kept off the carrier: no tackle of his.
      expect(r.events.some((e) => e.type === 'tackle' && e.tacklerId === r.him && e.timeMs <= at.timeMs)).toBe(false);
      seen++;
    }
    expect(seen).toBeGreaterThan(0);
  });

  it('the carrier\'s estimate knows the time left: a man seen late leaves no juke, and the moves made at the hit are whole', () => {
    const on = configOf(true), off = configOf(false);
    const s = oneOnOne(on, 1);
    const c = s.disks.find((d) => d.id === s.yac!.carrierId)!, t = s.disks.find((d) => d.id === 'd8')!;
    const J = on.moves.moves.juke;
    expect(planShare('juke', 0, on)).toBe(0);
    expect(planShare('juke', 2000, on)).toBe(1);
    expect(planShare('juke', J.hopFromMs + J.hopMs / 2, on)).toBeCloseTo(timingShare(J.hopFromMs + J.hopMs / 2, J.window!) * 0.5, 12);
    for (const k of ['spin', 'stiffArm', 'truck'] as const) expect(planShare(k, 0, on)).toBe(1);
    const far = { headOn: 1, closingYdsPerS: 12, contactMs: 800 }, near = { headOn: 1, closingYdsPerS: 12, contactMs: 20 };
    const a = moveEstimates(c, t, far, on), b = moveEstimates(c, t, near, on);
    expect(b.juke).toBe(0);
    expect(a.juke).toBeGreaterThan(0);
    for (const k of ['spin', 'stiffArm', 'truck'] as const) expect(b[k]).toBe(a[k]);
    // Off, or with no time given, the estimate is the perfectly timed one.
    expect(moveEstimates(c, t, near, off)).toEqual(moveEstimates(c, t, { headOn: 1, closingYdsPerS: 12 }, off));
    expect(moveEstimates(c, t, { headOn: 1, closingYdsPerS: 12 }, on).juke).toBe(a.juke);
  });

  it('the chooser reads the table measured under these physics while they are on', () => {
    const E = DEFAULT_GAME_CONFIG.moves.ai.ev;
    expect(evMeasured(configOf(false))).toBe(configOf(false).moves.ai.ev);
    expect(evMeasured(configOf(true)).value).toEqual(E.contact.value);
    expect(evMeasured(configOf(true)).brokeHeld).toBe(E.contact.brokeHeld);
  });
});
