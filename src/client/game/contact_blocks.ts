/**
 * Lane AN, blocks, the placing: a locked pair squared up about their sim midpoint (the lock loop, or the drive loop at
 * their pace when they move along the block, whoever is driving), a shed (the beaten blocker staggers off to one side
 * while the man who beat him rips through and runs on the sim), a pancake at the whistle, and the walk back to the sim for
 * anyone let out. `Contacts` calls these only with `ContactPickConfig.next.enabled`; anything stronger than a block takes
 * its men (`take`). Presentation only.
 */
import type { RenderView, SimEvent } from '../../../engine/src';
import { blockModeOf, pancakes, shedSideOf, type BlockMode } from '../../game/block_next';
import type { BlocksConfig } from '../../game/contact_next_config';
import { blockHolds, lockPlace, type Contact, type ContactTimingConfig } from '../../game/motion_pick';
import type { ContactPair, PlayerKit, Root2 } from './players';
import type { Held } from './contact';

type Who = 'a' | 'b';
type Make = NonNullable<PlayerKit['contact']>;
type Sim = ReadonlyMap<string, Root2>;

/** A drawn root as its offset from the sim's. */
interface Off { x: number; z: number; h: number }

const wrap = (a: number) => {
  let d = a % (2 * Math.PI);
  if (d > Math.PI) d -= 2 * Math.PI;
  if (d < -Math.PI) d += 2 * Math.PI;
  return d;
};
const ease = (k: number) => {
  const x = Math.min(1, Math.max(0, k));
  return x * x * (3 - 2 * x);
};
const offOf = (drawn: Root2, sim: Root2): Off => ({ x: drawn.x - sim.x, z: drawn.z - sim.z, h: wrap(drawn.heading - sim.heading) });
/**
 * A block man's root a frame on: at `to`, unless that is more than his own sim step (`simM`, m) and `slewMps` further from
 * where he was drawn (`at`). The sim can move a blocked man a yard in a tick (a stiff-arm's shove, a block passed off),
 * and the pair squared up about the two would swing both men there at once: he goes as far as that allows and closes the
 * rest over the next frames.
 */
export function slewTo(at: Root2, to: Root2, simM: number, dtS: number, slewMps: number): Root2 {
  const d = Math.hypot(to.x - at.x, to.z - at.z), most = simM + slewMps * dtS;
  if (d <= most) return to;
  const k = most / d;
  return { x: at.x + (to.x - at.x) * k, z: at.z + (to.z - at.z) * k, heading: wrap(at.heading + wrap(to.heading - at.heading) * k) };
}
const onto = (sim: Root2, o: Off, k = 1): Root2 => ({ x: sim.x + o.x * k, z: sim.z + o.z * k, heading: wrap(sim.heading + o.h * k) });

interface Lock {
  aId: string;
  bId: string;
  lock: ContactPair;
  drive: ContactPair | null;
  /** The drive with the roles swapped: the defender walking the blocker back. */
  bull: ContactPair | null;
  make: (variant: NonNullable<Contact['variant']>, a: Root2, b: Root2) => ContactPair | null;
  t: number;
  mode: BlockMode;
  modeT: number;
  from: Record<Who, Off>;
  at: Record<Who, Root2>;
  /** How the sim had them facing at the last frame. */
  faces: Record<Who, number>;
  /** Where the sim had each at the last frame he was held (`slewTo`). */
  was: Record<Who, { x: number; z: number }>;
  /** The midpoint of where the sim has them, and its smoothed pace (world m/s). */
  mid: { x: number; z: number };
  vel: { x: number; z: number } | null;
  /** How fast the blocker was driving him back at the last live frame, m/s (negative: going back). */
  along: number;
  stage: 'held' | 'shedding' | 'shed' | 'pancake';
  /** Seconds into the stage. */
  stageT: number;
  /** Where the defender's sim spot was when he got off, and how far from it he is still drawn. */
  got: Root2 | null;
  off: Off | null;
  shed: {
    pair: ContactPair;
    hips: { x: number; z: number };
    defender: boolean;
    /** The blocker's clip is over: his root moves under his body (`by`, from `at`) as it fades out, so the body stays put. */
    out: { at: Root2; by: { x: number; z: number }; t: number } | null;
  } | null;
  pancake: ContactPair | null;
  /** Taken over from a partner: both already have hands on, so nobody lets go as they square up. */
  handsOn: boolean;
}

/** The second man on a double team: his hands on the same defender, round to one side of the man who has him squared up. */
interface Helper {
  aId: string;
  bId: string;
  /** How far round the defender from his front, rad: fixed as he arrives. */
  round: number;
  from: Off;
  t: number;
  at: Root2;
  /** Where the sim had him at the last frame (`slewTo`). */
  was: { x: number; z: number };
  /** What it takes to make the block his own if the first man leaves. */
  own: { c: Contact; make: Make; scale: { a: number; b: number } };
}

export class Blocks {
  private locks: Lock[] = [];
  private helpers: Helper[] = [];
  /** Men let out of a block, walking back: their offset from the sim. */
  private back = new Map<string, Off>();

  reset(): void {
    this.locks = [];
    this.helpers = [];
    this.back.clear();
  }

  /** The blocks drawn now, as `Contacts.playing` lists them. */
  playing(): { kind: 'block'; aId: string; bId: string; t: number; held: string[]; stage: Lock['stage'] | 'help'; mode: BlockMode }[] {
    const help = this.helpers.map((h) => ({ kind: 'block' as const, aId: h.aId, bId: h.bId, t: h.t, held: [h.aId], stage: 'help' as const, mode: this.hostOf(h)?.mode ?? ('lock' as const) }));
    return [...this.locks.map((l) => ({ kind: 'block' as const, aId: l.aId, bId: l.bId, t: l.t, held: this.heldBy(l), stage: l.stage, mode: l.mode })), ...help];
  }

  private hostOf(h: Helper): Lock | undefined {
    return this.locks.find((l) => l.bId === h.bId && l.stage === 'held');
  }

  private heldBy(l: Lock): string[] {
    return l.stage === 'shed' && !l.shed!.defender ? [l.aId] : [l.aId, l.bId];
  }

  /** A man lined up somewhere new: nothing of his block is left (no walk back). */
  drop(id: string): void {
    this.locks = this.locks.filter((l) => l.aId !== id && l.bId !== id);
    this.helpers = this.helpers.filter((h) => h.aId !== id && h.bId !== id);
    this.back.delete(id);
  }

  /** Something stronger takes these men from where they are drawn; a partner it doesn't take walks back. */
  take(ids: readonly string[], sim: Sim | ReadonlyMap<string, { x: number; z: number }>): void {
    this.locks = this.locks.filter((l) => {
      const men = this.heldBy(l);
      if (!men.some((id) => ids.includes(id))) return true;
      for (const who of ['a', 'b'] as const) {
        const id = who === 'a' ? l.aId : l.bId;
        if (men.includes(id) && !ids.includes(id)) this.letGo(id, l.at[who], sim.get(id));
      }
      return false;
    });
    this.helpers = this.helpers.filter((h) => {
      if (!ids.includes(h.aId) && !ids.includes(h.bId)) return true;
      if (!ids.includes(h.aId)) this.letGo(h.aId, h.at, sim.get(h.aId));
      return false;
    });
    for (const id of ids) this.back.delete(id);
  }

  private letGo(id: string, drawn: Root2, sim: { x: number; z: number; heading?: number } | undefined): void {
    if (sim) this.back.set(id, offOf(drawn, { x: sim.x, z: sim.z, heading: sim.heading ?? drawn.heading }));
  }

  /** An engagement: the two lock up from where they are drawn; a second blocker on a held man helps. One block a man (a man whose shed is still playing is free). */
  add(c: Contact, make: Make, a: Root2, b: Root2, simWas: ReadonlyMap<string, { x: number; z: number }>, scale: { a: number; b: number }, cfg: BlocksConfig, handsOn = false): void {
    // Still staggering or ripping through when he meets the next man: the new block has him, from where and how he stands.
    const turned = new Map<string, number>();
    const mine = (l: Lock) => this.heldBy(l).filter((id) => id === c.aId || id === c.bId);
    const free = (l: Lock) => l.stage === 'shed' || l.stage === 'shedding';
    const busy = this.locks.filter((l) => !free(l) && mine(l).length > 0), host = busy.length === 1 && busy[0]!.stage === 'held' && busy[0]!.bId === c.bId && busy[0]!.aId !== c.aId ? busy[0]! : null;
    if ((busy.length > 0 && !host) || this.helpers.some((h) => h.aId === c.aId || h.bId === c.bId)) return;
    for (const l of this.locks) for (const id of mine(l)) turned.set(id, wrap(l.at[id === l.aId ? 'a' : 'b'].heading - l.faces[id === l.aId ? 'a' : 'b']));
    if (host) {
      const s = simWas.get(c.aId), t = simWas.get(c.bId);
      if (!s || !t) return;
      const round = wrap(Math.atan2(s.x - t.x, s.z - t.z) - host.at.b.heading), h = turned.get(c.aId) ?? this.back.get(c.aId)?.h ?? 0;
      if (turned.has(c.aId)) this.take([c.aId], simWas);
      this.back.delete(c.aId);
      const [least, most] = cfg.helpRad;
      this.helpers.push({ aId: c.aId, bId: c.bId, round: (round < 0 ? -1 : 1) * Math.min(most, Math.max(least, Math.abs(round))), from: { x: a.x - s.x, z: a.z - s.z, h }, t: 0, at: a, was: { x: s.x, z: s.z }, own: { c, make, scale } });
      return;
    }
    const pairOf = (variant: Contact['variant'], A: Root2, B: Root2, k = scale) => make({ ...c, ...(variant ? { variant } : {}) }, A, B, k);
    const lock = pairOf(undefined, a, b);
    if (!lock?.loop) return;
    const drive = pairOf({ drive: true }, a, b), bull = pairOf({ drive: true }, b, a, { a: scale.b, b: scale.a });
    const sa = simWas.get(c.aId), sb = simWas.get(c.bId);
    if (!sa || !sb) return;
    if (turned.size > 0) this.take([...turned.keys()], simWas);
    const start = (id: string, drawn: Root2, s: { x: number; z: number }): Off => {
      const was = this.back.get(id);
      this.back.delete(id);
      return { x: drawn.x - s.x, z: drawn.z - s.z, h: turned.get(id) ?? was?.h ?? 0 };
    };
    this.locks.push({
      aId: c.aId, bId: c.bId, lock, drive: drive?.driveMps ? drive : null, bull: bull?.driveMps ? bull : null,
      make: (v, A, B) => pairOf(v, A, B),
      t: 0, mode: 'lock', modeT: 0, from: { a: start(c.aId, a, sa), b: start(c.bId, b, sb) }, at: { a, b }, faces: { a: a.heading, b: b.heading }, was: { a: { x: sa.x, z: sa.z }, b: { x: sb.x, z: sb.z } },
      mid: { x: (sa.x + sb.x) / 2, z: (sa.z + sb.z) / 2 }, vel: null, along: 0, stage: 'held', stageT: 0, got: null, off: null, shed: null, pancake: null, handsOn,
    });
  }

  /** This tick's sheds: the man who got off (`shed`, or a made rush move) is leaving his block. */
  events(events: readonly SimEvent[], sim: Sim, c: BlocksConfig): void {
    for (const e of events) {
      const id = e.type === 'shed' ? e.rusherId : e.type === 'rushMove' && e.made ? e.defenderId : null;
      const i = id === null ? -1 : this.locks.findIndex((l) => l.bId === id && l.stage === 'held');
      const l = this.locks[i];
      if (!l) continue;
      const s = sim.get(l.bId);
      if (!s || l.t < c.shedMinAgeS) {
        // Beaten as they met: no throw off a block not yet drawn.
        this.release(l, sim);
        this.locks.splice(i, 1);
        continue;
      }
      l.stage = 'shedding';
      l.stageT = 0;
      l.got = s;
      l.off = offOf(l.at.b, s);
    }
  }

  private release(l: Lock, sim: Sim): void {
    for (const id of this.heldBy(l)) this.letGo(id, l.at[id === l.aId ? 'a' : 'b'], sim.get(id));
  }

  /** One frame on. A man something else already places this frame (`out`) is left to it. */
  frame(view: RenderView, sim: Sim, dtS: number, c: BlocksConfig, T: ContactTimingConfig, out: Map<string, Held>): void {
    const by = new Map(view.players.map((p) => [p.id, p]));
    // The first man left him to it (a combo block) or was taken away: the second has him squared up from this frame on.
    for (const h of [...this.helpers]) {
      const l = this.hostOf(h), sa = sim.get(h.aId), sb = sim.get(h.bId);
      if ((l && blockHolds(by.get(l.aId), by.get(l.bId))) || !sa || !sb || view.phase !== 'live' || out.has(h.aId) || out.has(h.bId) || !blockHolds(by.get(h.aId), by.get(h.bId))) continue;
      if (l) this.release(l, sim);
      this.locks = this.locks.filter((x) => x !== l);
      this.helpers = this.helpers.filter((x) => x !== h);
      this.letGo(h.aId, h.at, sa);
      const at = (id: string, s: Root2) => onto(s, this.back.get(id) ?? { x: 0, z: 0, h: 0 });
      this.add(h.own.c, h.own.make, at(h.aId, sa), at(h.bId, sb), sim, h.own.scale, c, true);
    }
    const taken = [...this.locks.flatMap((l) => this.heldBy(l)), ...this.helpers.map((h) => h.aId)].filter((id) => out.has(id));
    if (taken.length) this.take(taken, sim);
    this.locks = this.locks.filter((l) => {
      const sa = sim.get(l.aId), sb = sim.get(l.bId);
      if (!sa || !sb) return false;
      l.t += dtS;
      l.stageT += dtS;
      l.faces = { a: sa.heading, b: sb.heading };
      if (l.stage === 'held') {
        if (view.phase === 'resolved') {
          if (!this.pancakeNow(l, view, sim, c)) return this.end(l, sim);
        } else if (!blockHolds(by.get(l.aId), by.get(l.bId))) return this.end(l, sim);
        else this.hold(l, sa, sb, dtS, c, T, out);
      }
      if (l.stage === 'shedding') this.shedding(l, sa, sb, dtS, c, out);
      if (l.stage === 'shed') return this.shedOn(l, sa, sb, dtS, c, out);
      if (l.stage === 'pancake') {
        // Both are out of the play: they stay where the fall puts them.
        out.set(l.aId, { root: l.at.a, force: { action: l.pancake!.action.a } });
        out.set(l.bId, { root: l.at.b, force: { action: l.pancake!.action.b } });
      }
      return true;
    });
    this.helpers = this.helpers.filter((h) => {
      const s = sim.get(h.aId), l = this.hostOf(h);
      if (!s) return false;
      if (l && view.phase === 'live' && blockHolds(by.get(h.aId), by.get(h.bId))) {
        this.help(h, l, s, dtS, c, T, out);
        return true;
      }
      if (!out.has(h.aId)) this.letGo(h.aId, h.at, s);
      return false;
    });
    for (const [id, o] of this.back) {
      const s = sim.get(id);
      if (!s) {
        this.back.delete(id);
        continue;
      }
      if (out.has(id)) {
        // Whatever places him now started from where he was drawn.
        if (!this.locks.some((l) => this.heldBy(l).includes(id))) this.back.delete(id);
        continue;
      }
      const d = Math.hypot(o.x, o.z), k = d === 0 ? 1 : Math.max(0, d - c.backMps * dtS) / d;
      const next: Off = { x: o.x * k, z: o.z * k, h: o.h * Math.max(0, 1 - dtS / T.lockEaseS) };
      if (next.x === 0 && next.z === 0 && Math.abs(next.h) < 1e-3) {
        this.back.delete(id);
        continue;
      }
      this.back.set(id, next);
      out.set(id, { root: onto(s, next), force: null });
    }
  }

  /** The second man's place: the lock's own spacing, turned round the defender as drawn, playing what the first man plays. */
  private help(h: Helper, l: Lock, s: Root2, dtS: number, c: BlocksConfig, T: ContactTimingConfig, out: Map<string, Held>): void {
    h.t += dtS;
    const b = l.at.b, pair = l.mode === 'drive' ? l.drive! : l.mode === 'bull' ? l.bull! : l.lock;
    // On a bull rush the pair's roles are swapped, and so is its spacing: the lock's serves.
    const al = l.mode === 'bull' ? l.lock.align : pair.align, yaw = b.heading + h.round, cos = Math.cos(yaw), sin = Math.sin(yaw);
    const to = { x: b.x + cos * al.x + sin * al.z, z: b.z - sin * al.x + cos * al.z, heading: wrap(yaw + al.yaw) };
    const w = ease(h.t / Math.max(T.lockEaseS, Math.hypot(h.from.x, h.from.z) / c.easeInMps, Math.hypot(to.x - s.x, to.z - s.z) / c.easeInMps));
    const off = offOf(to, s), f = h.from;
    h.at = slewTo(h.at, onto(s, { x: f.x + (off.x - f.x) * w, z: f.z + (off.z - f.z) * w, h: f.h + wrap(off.h - f.h) * w }), Math.hypot(s.x - h.was.x, s.z - h.was.z), dtS, c.slewMps);
    h.was = { x: s.x, z: s.z };
    const mps = Math.hypot(l.vel?.x ?? 0, l.vel?.z ?? 0), rate = pair.driveMps ? { rate: Math.min(c.rate[1], Math.max(c.rate[0], mps / pair.driveMps)) } : {};
    out.set(h.aId, { root: h.at, force: l.mode !== 'loose' && w > 0.5 ? { action: pair.action[l.mode === 'bull' ? 'b' : 'a'], ...rate } : null });
  }

  private end(l: Lock, sim: Sim): false {
    this.release(l, sim);
    return false;
  }

  private hold(l: Lock, sa: Root2, sb: Root2, dtS: number, c: BlocksConfig, T: ContactTimingConfig, out: Map<string, Held>): void {
    const mid = { x: (sa.x + sb.x) / 2, z: (sa.z + sb.z) / 2 };
    if (dtS > 0) {
      const v = { x: (mid.x - l.mid.x) / dtS, z: (mid.z - l.mid.z) / dtS }, k = l.vel ? Math.min(1, dtS / 0.1) : 1;
      l.vel = l.vel ? { x: l.vel.x + (v.x - l.vel.x) * k, z: l.vel.z + (v.z - l.vel.z) * k } : v;
    }
    l.mid = mid;
    const v = l.vel ?? { x: 0, z: 0 }, mps = Math.hypot(v.x, v.z), d = Math.hypot(sb.x - sa.x, sb.z - sa.z) || 1;
    l.along = (v.x * (sb.x - sa.x) + v.z * (sb.z - sa.z)) / d;
    l.modeT += dtS;
    let want = blockModeOf(l.mode, l.along, mps, T.lockMaxMps, c);
    if ((want === 'drive' && !l.drive) || (want === 'bull' && !l.bull)) want = mps < T.lockMaxMps ? 'lock' : 'loose';
    // The first choice as soon as his pace is read; after it, held a while.
    if (want !== l.mode && (l.t <= T.lockEaseS || l.modeT >= c.holdS)) {
      l.mode = want;
      l.modeT = 0;
    }
    const pair = l.mode === 'drive' ? l.drive! : l.mode === 'bull' ? l.bull! : l.lock;
    const lp = l.mode === 'bull' ? lockPlace(sb, sa, pair.align) : lockPlace(sa, sb, pair.align);
    const to = l.mode === 'bull' ? { a: lp.b, b: lp.a } : lp;
    // A man who has farther to come takes longer, so nobody jumps into his place.
    const far = Math.max(Math.hypot(l.from.a.x, l.from.a.z), Math.hypot(l.from.b.x, l.from.b.z));
    const w = ease(l.t / Math.max(T.lockEaseS, far / c.easeInMps));
    const rate = pair.driveMps ? Math.min(c.rate[1], Math.max(c.rate[0], mps / pair.driveMps)) : 1;
    for (const [id, s, who] of [[l.aId, sa, 'a'], [l.bId, sb, 'b']] as const) {
      const off = offOf(to[who], s), f = l.from[who];
      const root = slewTo(l.at[who], onto(s, { x: f.x + (off.x - f.x) * w, z: f.z + (off.z - f.z) * w, h: f.h + wrap(off.h - f.h) * w }), Math.hypot(s.x - l.was[who].x, s.z - l.was[who].z), dtS, c.slewMps);
      l.at[who] = root;
      l.was[who] = { x: s.x, z: s.z };
      const action = l.mode === 'bull' ? pair.action[who === 'a' ? 'b' : 'a'] : pair.action[who];
      out.set(id, { root, force: l.mode !== 'loose' && (l.handsOn || w > 0.5) ? { action, ...(pair.driveMps ? { rate } : {}) } : null });
    }
  }

  /** Just off: the blocker holds his ground and the other man is on the sim, until the side he goes is clear. */
  private shedding(l: Lock, sa: Root2, sb: Root2, dtS: number, c: BlocksConfig, out: Map<string, Held>): void {
    if (l.stageT < c.shedDecideS) {
      l.at.b = this.toward(l, sb, dtS, c);
      out.set(l.aId, { root: l.at.a, force: { action: l.lock.action.a } });
      out.set(l.bId, { root: l.at.b, force: { action: l.lock.action.b } });
      return;
    }
    const h = l.at.b.heading, side = shedSideOf(h, { x: sb.x - l.got!.x, z: sb.z - l.got!.z });
    const pair = l.make({ shed: side }, l.at.a, l.at.b);
    if (!pair) {
      this.release(l, new Map([[l.aId, sa], [l.bId, sb]]));
      l.stage = 'shed';
      l.shed = { pair: l.lock, hips: { x: 0, z: 0 }, defender: false, out: null };
      l.stageT = Infinity;
      return;
    }
    // Where the blocker's clip takes his body from his root (the pair's own frame, turned to how he stands).
    const rest = pair.rest('a'), start = pair.place(pair.duration, { a: l.at.a, b: l.at.b }).a;
    const bx = rest.x - start.x, bz = rest.z - start.z, turn = wrap(l.at.a.heading - start.heading);
    l.shed = { pair, hips: { x: bx * Math.cos(turn) + bz * Math.sin(turn), z: -bx * Math.sin(turn) + bz * Math.cos(turn) }, defender: true, out: null };
    l.stage = 'shed';
    l.stageT = 0;
  }

  private shedOn(l: Lock, sa: Root2, sb: Root2, dtS: number, c: BlocksConfig, out: Map<string, Held>): boolean {
    const S = l.shed!, t = c.shedDecideS + l.stageT;
    if (!Number.isFinite(t)) return false;
    // His steps carry him out over this part of the clip.
    const k = ease((t - c.shedStepS[0]) / (c.shedStepS[1] - c.shedStepS[0])), body = { x: l.at.a.x + S.hips.x * k, z: l.at.a.z + S.hips.z * k };
    if (S.defender && (t >= c.shedderUntilS || Math.hypot(sb.x - l.got!.x, sb.z - l.got!.z) > c.shedderLeashM)) {
      S.defender = false;
      this.letGo(l.bId, l.at.b, sb);
    }
    if (S.defender) {
      l.at.b = this.toward(l, sb, dtS, c);
      out.set(l.bId, { root: l.at.b, force: { action: S.pair.action.b, from: c.shedDecideS } });
    }
    if (!S.out && (t >= S.pair.duration || Math.hypot(body.x - sa.x, body.z - sa.z) > c.blockerLeashM)) {
      S.out = { at: l.at.a, by: { x: body.x - l.at.a.x, z: body.z - l.at.a.z }, t: 0 };
      if (S.defender) this.letGo(l.bId, l.at.b, sb);
      S.defender = false;
    }
    if (S.out) {
      // The engine's cross-fade is linear, and so is this: half faded, his root is half way under him. He walks back from there.
      S.out.t += dtS;
      const u = Math.min(1, S.out.t / c.shedOutS);
      l.at.a = { x: S.out.at.x + S.out.by.x * u, z: S.out.at.z + S.out.by.z * u, heading: S.out.at.heading };
      if (u >= 1) {
        this.letGo(l.aId, l.at.a, sa);
        return false;
      }
      out.set(l.aId, { root: l.at.a, force: null, fade: c.shedOutS, speed: 0 });
      return true;
    }
    out.set(l.aId, { root: l.at.a, force: { action: S.pair.action.a, from: c.shedDecideS } });
    return true;
  }

  /** The man who got off, a frame on: with the sim, the gap he is still drawn at closing at `backMps`. */
  private toward(l: Lock, sim: Root2, dtS: number, c: BlocksConfig): Root2 {
    const o = l.off!, d = Math.hypot(o.x, o.z), k = d === 0 ? 0 : Math.max(0, d - c.backMps * dtS) / d;
    l.off = { x: o.x * k, z: o.z * k, h: o.h };
    return onto(sim, l.off);
  }

  /** The whistle on a held block: does it finish with the defender on his back? */
  private pancakeNow(l: Lock, view: RenderView, sim: Sim, c: BlocksConfig): boolean {
    const b = view.players.find((p) => p.id === l.bId);
    if (!b) return false;
    const a = l.at.a, far = l.at.b, hx = Math.sin(a.heading), hz = Math.cos(a.heading);
    // They fall forward along the blocker's facing: nobody else along the way.
    const clear = [...sim].every(([id, s]) => {
      if (id === l.aId || id === l.bId) return true;
      const u = Math.min(2, Math.max(-0.5, (s.x - far.x) * hx + (s.z - far.z) * hz));
      return Math.hypot(s.x - far.x - hx * u, s.z - far.z - hz * u) > c.pancakeClearM;
    });
    const ask = { aId: l.aId, bId: l.bId, timeMs: view.timeMs, ageS: l.t, drivenMps: l.along, ballYds: Math.hypot(b.pos.x - view.ball.pos.x, b.pos.y - view.ball.pos.y), clear };
    if (!pancakes(ask, c)) return false;
    const pair = l.make({ pancake: true }, l.at.a, l.at.b);
    if (!pair) return false;
    l.pancake = pair;
    l.stage = 'pancake';
    l.stageT = 0;
    return true;
  }
}
