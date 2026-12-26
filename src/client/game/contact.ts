/**
 * Contact on the field: the engine's collisions (src/game/motion_pick.ts `contactsOf` decides which, between whom, from
 * where) played as 3d_engine's paired clips. A pair takes the bodies it holds off the sim while it plays (placed by the
 * kit's `placeAt`), then hold their clip's last frame; one the sim still plays gets up (from `restAt`, the root under his
 * hips) and is eased back to where the sim has him. Two blockers locked up stay at their sim spots, squared up to the pair's spacing.
 * A carrier's move goes in before the two meet: its contact waits (`Contact.meet`) until the bodies as shown do. A man
 * run over or stiff-armed is knocked off the carrier's line (`ContactTimingConfig.knock`): the carrier runs on with the
 * sim, past him, never through him. A beaten man lies until the sim has him back in the play (`Contact.downMs`).
 * Presentation only: the sim never reads any of it.
 */
import type { RenderView } from '../../../engine/src';
import {
  blockHolds,
  clearOf,
  contactsOf,
  contactStage,
  hitAngleOf,
  DEFAULT_CONTACT_PICK,
  DEFAULT_CONTACT_TIMING,
  getUpRateOf,
  knockShare,
  leanOf,
  closingOf,
  lockPlace,
  releaseSeconds,
  type Contact,
  type ContactMemory,
  type ContactPickConfig,
  type ContactTimingConfig,
} from '../../game/motion_pick';
import { beatenAfter, nextContactsOf, wrapOf, type BeatenMemory } from '../../game/contact_next';
import { Blocks } from './contact_blocks';
import { Drags, placeExtras, toward, type Extra } from './contact_gang';
import { lungeIn, rootUnder, runBack } from './contact_steps';
import { cheersFor, placeUp, type Cheer, type Lying } from './contact_whistle';
import type { ContactExtra, ContactPair, PlayerKit, Root2 } from './players';

/** What a contact does to one player this frame: where his root goes and what he plays (null: his own pick). */
export interface Held {
  root: Root2;
  force: { action: string; rate?: number; from?: number } | null;
  /** Lane AN: the cross-fade into what he plays (s), and the ground speed to show it at (his root was re-based). */
  fade?: number;
  speed?: number;
}

interface Member {
  who: 'a' | 'b';
  id: string;
  rest: ReturnType<ContactPair['rest']> | null;
  /** Fixed once he starts back to the sim. */
  releaseS: number | null;
  /** Where the pair left him (the walk back starts here). */
  last: Root2 | null;
  /** Let go on the leash at this t (s), or null. */
  cutS: number | null;
  /** Lane AN (contact_steps.ts): where he was drawn last frame, where he lay as he started up and how long ago, and whether he is on his way back to the sim. */
  at: Root2;
  lay: Root2 | null;
  upT: number;
  back: boolean;
  home: boolean;
}

interface Run {
  c: Contact;
  pair: ContactPair;
  t: number;
  start: { a: Root2; b: Root2 };
  members: Member[];
  /** Lane AN: both clips start this far in, s (he already has him wrapped: no run-up, straight into the fall). */
  fromS?: number;
  /** Lane AN: the men who joined this pair or fell on its pile. */
  extras: Extra[];
  /** A lock's end (its t), easing back out. */
  ending: number | null;
  /** Where the knock takes a, in full (world m), and over how long. */
  knock: { x: number; z: number; s: number } | null;
  /** How long a lies before he gets up (s; null: the timing's own). */
  lieS: number | null;
  /** Near the goal line (`ContactTimingConfig.goalLine`): the whole pile's move along the field (world m), eased in over the clip. */
  goal: { x: number; z: number } | null;
  /** a kept at his place on the carrier until the hands land (`ContactTimingConfig.track`): b's root at t 0, and until when (s). */
  track: { b0: Root2; untilS: number; last: { x: number; z: number }; done: boolean } | null;
}

/** A move's contact waiting for the two to meet. */
/** Opening this far (m) past their closest means the two have passed it (a frame's jitter is far less). */
const PASSED_M = 0.1;
/** A man propped on others (his clip leaves him neither on his back nor flat) gets up as one lying on his front; the clip's length, s. */
const UP_FRONT = { action: 'get_up', s: 3.4 };
/** Nobody runs faster than this (m/s): a slow frame's step is not a teleport. */
const TOP_MPS = 14;

interface Pending {
  c: Contact;
  waited: number;
  /** The closest the two have been as shown, m. */
  minM: number;
}

const ease = (k: number) => {
  const x = Math.min(1, Math.max(0, k));
  return x * x * (3 - 2 * x);
};
const lerpAngle = (a: number, b: number, t: number) => {
  let d = (b - a) % (2 * Math.PI);
  if (d > Math.PI) d -= 2 * Math.PI;
  if (d < -Math.PI) d += 2 * Math.PI;
  return a + d * t;
};
const mix = (a: Root2, b: Root2, t: number): Root2 => ({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, heading: lerpAngle(a.heading, b.heading, t) });

/**
 * A dead ball, for the goal line (`ContactTimingConfig.goalLine`): where the engine spotted it (world m) and, for each side,
 * the goal line that side attacks (its world z, and +1 or -1: the way over it).
 */
export interface DeadBall {
  spot: { x: number; z: number };
  goal: Record<'offense' | 'defense', { z: number; dir: 1 | -1 }>;
}

export class Contacts {
  private runs: Run[] = [];
  private pending: Pending[] = [];
  private memory: ContactMemory = {};
  /** Each leaning defender's lean now (world m): see `ContactTimingConfig.lean`. */
  private leans = new Map<string, { x: number; z: number }>();
  private tick = -1;
  private drags = new Drags();
  private blocks = new Blocks();
  /** Lane AN: who celebrates the play that just ended, and seconds since the whistle. */
  private cheers: Cheer[] = [];
  private overS = 0;
  /** Lane AN: men a contact put down who are back on their feet. */
  private risen = new Set<string>();
  /** Lane AN: how far each man standing by the pile has been eased out of it (world m). */
  private stoodOff = new Map<string, { x: number; z: number }>();
  private beaten: BeatenMemory = {};
  /** The players at the last tick read (lane AN: how fast each was coming in). */
  private before = new Map<string, RenderView['players'][number]>();
  /** How far (world m) the drawing has moved back since this play began (`shift`): contacts are placed on ground that never moves. */
  private moved = { x: 0, z: 0 };
  /** Where the sim had each body last frame (`ContactTimingConfig.teleportM`). */
  private simWas = new Map<string, { x: number; z: number }>();
  /** Each player's body size (the world sets it from his figure): a pair's offsets scale with the two bodies. */
  scaleOf: (id: string) => number = () => 1;

  constructor(
    private readonly kit: PlayerKit,
    private pick: ContactPickConfig = DEFAULT_CONTACT_PICK,
    private readonly timing: ContactTimingConfig = DEFAULT_CONTACT_TIMING,
  ) {}

  /** The pick in force from here on (lane AN's switch, set as a snap lines up). */
  usePick(pick: ContactPickConfig): void {
    this.pick = pick;
  }

  /** Lane AN: who is dragging whom now. */
  dragging(): { holderId: string; carrierId: string; t: number }[] {
    return this.drags.dragging();
  }

  /** A new play: nobody is in contact. */
  reset(): void {
    this.runs = [];
    this.pending = [];
    this.memory = {};
    this.leans.clear();
    this.tick = -1;
    this.moved = { x: 0, z: 0 };
    this.simWas.clear();
    this.drags.reset();
    this.blocks.reset();
    this.cheers = [];
    this.overS = 0;
    this.risen.clear();
    this.stoodOff.clear();
    this.beaten = {};
    this.before.clear();
  }

  /** Everything is drawn (dx, dz) further back from now on (`FieldPlay.shiftDrawn`): the pairs playing go with it. */
  shift(dx: number, dz: number): void {
    this.moved = { x: this.moved.x + dx, z: this.moved.z + dz };
  }

  /** The pairs playing now (kind, who, seconds in): for the move harness and debugging. */
  playing(): { kind: Contact['kind']; aId: string; bId: string; t: number; held: string[] }[] {
    return [...this.runs.map((r) => ({ kind: r.c.kind, aId: r.c.aId, bId: r.c.bId, t: r.t, held: [...r.members.map((m) => m.id), ...r.extras.map((e) => e.id)] })), ...this.blocks.playing()];
  }

  /** The move contacts waiting for the two to meet. */
  waiting(): { kind: Contact['kind']; aId: string; bId: string }[] {
    return this.pending.map((p) => ({ kind: p.c.kind, aId: p.c.aId, bId: p.c.bId }));
  }

  /** Seconds (animation time) until every whistle-ending pair (tackle, sack, a pile) has played out: 0 when none plays. */
  endingLeftS(): number {
    let left = 0;
    for (const r of this.runs) if (r.c.holds === 'both' && !r.pair.loop) left = Math.max(left, r.pair.duration - r.t); // the men after the first never hold the next play up
    return Math.max(0, left);
  }

  /** The ball carrier a whistle-ending pair holds (the ball goes down in his hand), if any. */
  downedCarrier(): string | null {
    const r = this.runs.find((x) => x.c.holds === 'both');
    return r ? r.c.bId : null;
  }

  /**
   * One frame: start this tick's contacts (from the bodies as shown, `shown`), advance the rest, and say where each held
   * body goes. `sim`: where the sim has each body this frame. A whistle-ending pile lands where its clip puts it: nothing
   * slides it onto the dead-ball spot (J, 2026-12-19; the ball shows the spot at the next line-up), except near the goal
   * line (`dead`: the engine's spot and the goal lines; `ContactTimingConfig.goalLine`).
   */
  update(view: RenderView, dtS: number, shown: Map<string, Root2>, sim: Map<string, Root2>, dead: DeadBall | null = null): Map<string, Held> {
    const { x, z } = this.moved;
    if (x === 0 && z === 0) return this.advance(view, dtS, shown, sim, dead);
    const on = (m: Map<string, Root2>) => new Map([...m].map(([id, r]) => [id, { ...r, x: r.x + x, z: r.z + z }]));
    const goal = (g: DeadBall['goal']['offense']) => ({ ...g, z: g.z + z });
    const held = this.advance(view, dtS, on(shown), on(sim), dead && { spot: { x: dead.spot.x + x, z: dead.spot.z + z }, goal: { offense: goal(dead.goal.offense), defense: goal(dead.goal.defense) } });
    return new Map([...held].map(([id, h]) => [id, { ...h, root: { ...h.root, x: h.root.x - x, z: h.root.z - z } }]));
  }

  private advance(view: RenderView, dtS: number, shown: Map<string, Root2>, sim: Map<string, Root2>, dead: DeadBall | null): Map<string, Held> {
    if (!this.kit.contact) return new Map();
    const simMps = new Map<string, number>();
    for (const [id, s] of sim) {
      const was = this.simWas.get(id);
      simMps.set(id, was && dtS > 0 ? Math.hypot(s.x - was.x, s.z - was.z) / dtS : 0);
      if (was && Math.hypot(s.x - was.x, s.z - was.z) > this.timing.teleportM + TOP_MPS * dtS) {
        this.pending = this.pending.filter((p) => p.c.aId !== id && p.c.bId !== id);
        for (const run of this.runs) {
          run.members = run.members.filter((m) => m.id !== id);
          run.extras = run.extras.filter((e) => e.id !== id);
        }
        this.drags.take([id], true);
        this.blocks.drop(id);
        this.leans.delete(id);
      }
      this.simWas.set(id, { x: s.x, z: s.z });
    }
    if (view.tick !== this.tick && view.phase !== 'presnap') {
      this.tick = view.tick;
      const N = this.pick.next?.enabled ? this.pick.next : null;
      const r = N
        ? nextContactsOf(view, this.memory, this.pick, { before: this.before, beaten: this.beaten, busy: new Set(this.runs.filter((x) => x.c.holds !== 'none').flatMap((x) => x.members.filter((m) => !m.back).map((m) => m.id))) })
        : contactsOf(view, this.memory, this.pick);
      this.memory = r.memory;
      if (N) {
        this.beaten = beatenAfter(view.events, view.timeMs, this.beaten, N.beatenMs);
        this.before = new Map(view.players.map((p) => [p.id, p]));
        const w = wrapOf(view.events);
        if (w) this.drag(w.holderId, w.carrierId, view, shown, sim);
        this.blocks.events(view.events, sim, N.blocks);
        const td = view.events.find((e) => e.type === 'touchdown'), big = r.contacts.find((c) => c.holds === 'both' && ((c.hit && !this.drags.holds(c.aId)) || c.sack));
        const hero = td ? td.scorerId : big?.aId;
        if (hero && N.whistle.enabled) this.cheers = cheersFor(view, hero, new Set([...this.runs.flatMap((x) => x.members.map((m) => m.id)), ...r.contacts.flatMap((c) => (c.kind === 'block' ? [] : [c.aId, c.bId, ...(c.join ?? []).map((m) => m.id), ...(c.pile ?? []).map((m) => m.id)]))]), N.whistle);
      }
      for (const c of r.contacts) {
        // A dragging man is in one contact at a time: a block waits; anything else takes him from where he is drawn.
        if (c.kind === 'block' && (this.drags.holds(c.aId) || this.drags.holds(c.bId))) continue;
        // Anything else that involves either man (a tackle, a block) replaces a move's contact still waiting.
        this.pending = this.pending.filter((p) => ![p.c.aId, p.c.bId].some((id) => id === c.aId || id === c.bId));
        if (c.meet) this.pending.push({ c, waited: 0, minM: Infinity });
        else this.begin(c, shown, view.timeMs, c.holds === 'both' && view.ball.status === 'dead' ? dead : null, view.players.find((p) => p.id === c.bId)?.side);
      }
    }
    // A move's contact starts when the two as shown meet, have passed their closest (the sim's shove, or the cut taking
    // the carrier by), or it has waited long enough.
    this.pending = this.pending.filter((p) => {
      const a = shown.get(p.c.aId), b = shown.get(p.c.bId);
      if (!a || !b || !p.c.meet) return false;
      const d = Math.hypot(a.x - b.x, a.z - b.z);
      p.waited += dtS;
      const go = d <= p.c.meet.m || (p.c.meet.passed && d > p.minM + PASSED_M) || p.waited >= p.c.meet.waitS;
      p.minM = Math.min(p.minM, d);
      if (go) this.begin(p.c, shown, view.timeMs, null, undefined);
      return !go;
    });
    const out = new Map<string, Held>();
    const by = new Map(view.players.map((p) => [p.id, p]));
    const steps = this.pick.next?.enabled ? this.pick.next.steps : null, upFadeS = this.pick.next?.whistle.fadeS ?? 0;
    // Lane AN: how far from his sim spot a beaten man may be drawn before he is let go: `leashM`, or less while the sim
    // has him back at the carrier's heels (`StepsConfig.nearLeashM`), so he is nearly back if he tackles him again.
    const ball = view.phase === 'live' && view.ball.status === 'held' && view.ball.carrierId ? by.get(view.ball.carrierId) : undefined;
    const leashOf = (id: string, t: number): number => {
      const p = by.get(id);
      if (!steps || t < steps.nearFromS || !ball || !p || p.side === ball.side) return this.timing.leashM;
      return Math.hypot(ball.pos.x - p.pos.x, ball.pos.y - p.pos.y) <= steps.nearYds && closingOf(p, ball) > -steps.nearLosingYps ? Math.min(this.timing.leashM, steps.nearLeashM) : this.timing.leashM;
    };
    for (const run of this.runs) run.t += dtS;
    this.runs = this.runs.filter((run) => {
      if (run.pair.loop) return this.lock(run, by, sim, out);
      const placed = run.pair.place(run.t, run.start);
      if (run.track) {
        const off = this.trackOf(run, run.c.holds === 'both' ? placed.b : (this.pairedAt(run.c.bId, run) ?? sim.get(run.c.bId)));
        placed.a = { ...placed.a, x: placed.a.x + off.x, z: placed.a.z + off.z };
        // Once the hands land his offset is fixed: where he lies (and gets up from) moves with it.
        if (run.t >= run.track.untilS && !run.track.done) {
          run.track.done = true;
          for (const m of run.members) if (m.who === 'a' && m.rest) m.rest = { ...m.rest, x: m.rest.x + off.x, z: m.rest.z + off.z };
        }
      }
      if (run.goal) {
        // Rides the fall: all of it in by `share` of the clip, none of it after.
        const k = this.goalShare(run);
        placed.a = { ...placed.a, x: placed.a.x + run.goal.x * k, z: placed.a.z + run.goal.z * k };
        placed.b = { ...placed.b, x: placed.b.x + run.goal.x * k, z: placed.b.z + run.goal.z * k };
      }
      if (run.knock) {
        // From the moment the hands land: before it he stands in the carrier's way (the hit has to land on him).
        const k = knockShare(run.t - (run.pair.contactS ?? 0), run.knock.s);
        placed.a = { ...placed.a, x: placed.a.x + run.knock.x * k, z: placed.a.z + run.knock.z * k };
      }
      run.members = run.members.filter((m) => {
        const s = sim.get(m.id);
        if (!s) return false;
        if (run.pair.follow && m.who === 'a') placed.a = s;
        const lying = !!m.rest?.action;
        const live = run.c.holds !== 'both';
        const put = (h: Held) => {
          out.set(m.id, h);
          m.at = h.root;
        };
        const stageOf = (releaseS: number) => contactStage(run.t, { duration: run.pair.duration, lying, live, getUpS: m.rest?.getUpS ?? 0, releaseS, cutS: m.cutS, ...(run.lieS !== null ? { lieS: run.lieS } : {}) }, this.timing);
        // The leash: a man the sim has back in the play, drawn too far from it in his clip or lying, is let go now. Not a
        // tracked a before the hands land (`ContactTimingConfig.track`): he is on the carrier by design, wherever the sim
        // has him (the man trucked is already knocked aside there), and cutting him then leaves the hit landing on air.
        const tracking = m.who === 'a' && !!run.track && run.t < run.track.untilS;
        if (live && m.cutS === null && !run.pair.follow && !tracking) {
          const at = m.last ?? placed[m.who], now = stageOf(0).stage;
          if ((now === 'pair' || now === 'down' || now === 'getup') && Math.hypot(at.x - s.x, at.z - s.z) > leashOf(m.id, run.t)) m.cutS = run.t;
        }
        const from = m.cutS !== null ? (m.last ?? placed[m.who]) : (m.rest ?? placed[m.who]);
        const releaseS = m.releaseS ?? releaseSeconds(Math.hypot(from.x - s.x, from.z - s.z), this.timing);
        const st = stageOf(releaseS);
        switch (st.stage) {
          case 'pair': {
            // Before his half starts he runs (b on to the hit; a his lunge to his place): his own gait at the drawn speed.
            const late = run.t < (m.who === 'b' ? run.pair.delayB : (run.pair.delayA ?? 0));
            if (steps && live && m.who === 'a' && !run.pair.follow) placed.a = lungeIn(m.at, placed.a, (run.track?.untilS ?? run.pair.contactS ?? 0) - run.t + dtS, dtS, steps);
            put({ root: placed[m.who], force: { action: late ? this.timing.leadAction[m.who] : run.pair.action[m.who], ...(run.fromS && !late ? { from: run.fromS } : {}) } });
            m.last = placed[m.who];
            return true;
          }
          case 'down':
            // Lying as his clip left him (its last frame); the get-up starts from the root under his hips.
            put({ root: placed[m.who], force: { action: run.pair.action[m.who] } });
            m.last = m.rest;
            return true;
          case 'getup':
            m.lay ??= m.at;
            m.upT += dtS;
            put({ root: steps ? rootUnder(m.lay, m.rest!, m.upT, upFadeS) : m.rest!, force: { action: m.rest!.getUp ?? 'idle', rate: getUpRateOf(m.rest!.getUpS, this.timing, m.cutS !== null) } });
            return true;
          case 'release':
          case 'done':
            // He runs back at a man's pace, however long that takes; a tackle or a drag can have him on the way (a block waits: he is not there yet).
            if (steps && live) {
              const to = runBack(m.at, s, simMps.get(m.id) ?? 0, dtS, steps);
              if (lying) this.risen.add(m.id);
              m.back = true;
              // The step that gets him there is still his.
              if (to || !m.home) put({ root: to ?? s, force: lying && view.phase !== 'live' && this.pick.next?.enabled && this.pick.next.whistle.enabled ? { action: to ? this.timing.leadAction.a : 'idle' } : null });
              if (to) return true;
              const last = !m.home;
              m.home = true;
              return last;
            }
            if (st.stage === 'done') return false;
            m.releaseS = releaseS;
            if (lying) this.risen.add(m.id);
            // Up by the whistle, he stays up: the sim's last tick may still have him falling.
            out.set(m.id, { root: mix(m.last ?? placed[m.who], s, ease(st.k)), force: lying && view.phase !== 'live' && this.pick.next?.enabled && this.pick.next.whistle.enabled ? { action: 'idle' } : null });
            return true;
        }
      });
      const shift = this.goalShare(run);
      if (run.extras.length) placeExtras(run.extras, run.t, { x: (run.goal?.x ?? 0) * shift, z: (run.goal?.z ?? 0) * shift }, dtS, this.pick.next!.maxMps, out);
      if (this.pick.next?.enabled && this.pick.next.whistle.enabled && run.c.holds === 'both' && run.t > run.pair.duration) placeUp(this.lying(run), run.t - Math.max(run.pair.duration, ...run.extras.map((e) => e.part.duration)), this.pick.next.whistle, out);
      return run.members.length > 0;
    });
    if (this.pick.next?.enabled) {
      this.drags.frame(view, sim, dtS, this.pick.next, this.pick.yardM, out);
      this.blocks.frame(view, sim, dtS, this.pick.next.blocks, this.timing, out);
    }
    // The reach before the hit: defenders closing on the carrier lean in toward him (the sim tackles at arm's length),
    // eased in and out at `lean.rateYps` so nobody pops (the whistle, a hand-off, a man running by).
    const L = this.timing.lean, yd = this.pick.yardM, target = new Map<string, { x: number; z: number }>();
    const carrier = view.phase === 'live' && view.ball.status === 'held' && view.ball.carrierId ? by.get(view.ball.carrierId) : undefined;
    const cs = carrier ? sim.get(carrier.id) : undefined;
    const busy = new Set(this.runs.flatMap((r) => [r.c.aId, r.c.bId, ...r.extras.map((e) => e.id)]));
    for (const d of this.drags.dragging()) busy.add(d.holderId).add(d.carrierId);
    if (carrier && cs && L.maxYds > 0)
      for (const p of view.players) {
        const s = sim.get(p.id);
        if (!s || p.side === carrier.side || p.action === 'engaged') continue;
        const dx = cs.x - s.x, dz = cs.z - s.z, d = Math.hypot(dx, dz), l = leanOf(d / yd, closingOf(p, carrier), L) * yd;
        if (l > 0) target.set(p.id, { x: (dx / d) * l, z: (dz / d) * l });
      }
    const step = L.rateYps * yd * dtS;
    for (const id of new Set([...this.leans.keys(), ...target.keys()])) {
      const s = sim.get(id);
      if (!s || out.has(id) || busy.has(id)) {
        this.leans.delete(id);
        continue;
      }
      const from = this.leans.get(id) ?? { x: 0, z: 0 }, to = target.get(id) ?? { x: 0, z: 0 };
      const ex = to.x - from.x, ez = to.z - from.z, e = Math.hypot(ex, ez), k = e > step ? step / e : 1;
      const now = { x: from.x + ex * k, z: from.z + ez * k };
      if (Math.hypot(now.x, now.z) < 1e-6) {
        this.leans.delete(id);
        continue;
      }
      this.leans.set(id, now);
      out.set(id, { root: { x: s.x + now.x, z: s.z + now.z, heading: s.heading }, force: null });
    }
    // Nobody stands inside a pile after the whistle: everyone else is eased out of the downed bodies.
    const circles: { x: number; z: number }[] = [];
    let w = 0;
    for (const run of this.runs) {
      if (run.c.holds !== 'both' || view.phase === 'live') continue;
      w = Math.max(w, Math.min(1, run.t / this.timing.clearEaseS));
      for (const e of run.extras) {
        circles.push(e.at);
        const rest = e.part.rest();
        if (rest) circles.push({ x: rest.x + (run.goal?.x ?? 0), z: rest.z + (run.goal?.z ?? 0) });
      }
      for (const m of run.members) {
        const h = out.get(m.id);
        if (h) circles.push(h.root);
        if (m.rest?.action) circles.push({ x: m.rest.x + (run.goal?.x ?? 0), z: m.rest.z + (run.goal?.z ?? 0) });
      }
    }
    if (circles.length > 0 && w > 0)
      for (const [id, s] of sim) {
        if (out.has(id)) continue;
        let c = clearOf(s, circles, this.timing.clearM, w * w * (3 - 2 * w));
        if (this.pick.next?.enabled && this.pick.next.whistle.enabled) {
          // He steps out of the way of men getting up; he isn't pushed along with them.
          const o = toward(this.stoodOff.get(id) ?? { x: 0, z: 0 }, { x: c.x - s.x, z: c.z - s.z }, this.pick.next.whistle.clearMps * dtS);
          this.stoodOff.set(id, o);
          c = { x: s.x + o.x, z: s.z + o.z };
        }
        if (c.x !== s.x || c.z !== s.z) out.set(id, { root: { x: c.x, z: c.z, heading: s.heading }, force: null });
      }
    // A beaten man who has got up by the whistle stays up, though the sim's last tick still has him out of the play.
    if (this.pick.next?.enabled && this.pick.next.whistle.enabled && view.phase !== 'live')
      for (const id of this.risen) {
        const s = sim.get(id), at = out.get(id);
        if (s && !busy.has(id) && !at?.force) out.set(id, { root: at?.root ?? s, force: { action: 'idle' } });
      }
    if (this.cheers.length && view.phase !== 'live') {
      this.overS += dtS;
      for (const c of this.cheers) {
        const at = out.get(c.id)?.root ?? sim.get(c.id);
        if (at && !busy.has(c.id) && this.overS >= c.fromS) out.set(c.id, { root: at, force: { action: 'celebrate' } });
      }
    }
    return out;
  }

  /** Lane AN: the men of a settled pile, bottom to top: the carrier, his tackler, whoever joined, whoever landed on them. */
  private lying(run: Run): Lying[] {
    const g = run.goal ?? { x: 0, z: 0 }, men: Lying[] = [];
    for (const who of ['b', 'a'] as const) {
      const m = run.members.find((x) => x.who === who);
      if (m?.rest) men.push({ id: m.id, at: { x: m.rest.x + g.x, z: m.rest.z + g.z, heading: m.rest.heading }, up: m.rest.getUp ?? UP_FRONT.action, upS: m.rest.getUpS || UP_FRONT.s });
    }
    for (const e of run.extras) {
      const r = e.part.rest();
      if (r) men.push({ id: e.id, at: { x: r.x + g.x, z: r.z + g.z, heading: e.at.heading }, up: UP_FRONT.action, upS: UP_FRONT.s });
    }
    return men;
  }

  /** The share of a goal-line move (`Run.goal`) in by `t` s: it rides the fall, all of it in by `share` of the clip. */
  private goalShare(run: Run): number {
    return run.goal ? ease(run.t / Math.max(1e-6, this.timing.goalLine.share * run.pair.duration)) : 0;
  }

  /**
   * Where another pair draws `id` as its b this frame (the carrier a tackle took a tick after `not`, a broken tackle
   * still reaching for him, began): a tracked man keeps his place on the carrier as drawn, not on the sim's spot the
   * tackle's skid has already left. Undefined when no other pair has him.
   */
  private pairedAt(id: string, not: Run): Root2 | undefined {
    const o = this.runs.find((r) => r !== not && !r.pair.loop && r.c.bId === id && r.members.some((m) => m.who === 'b' && !m.back));
    if (!o) return undefined;
    const b = o.pair.place(o.t, o.start).b, k = this.goalShare(o);
    return o.goal ? { ...b, x: b.x + o.goal.x * k, z: b.z + o.goal.z * k } : b;
  }

  /** How far b has run on from the pair's start until the hands land (or now, before): a keeps his place on him that far. */
  private trackOf(run: Run, bNow: Root2 | undefined): { x: number; z: number } {
    const tr = run.track!;
    if (run.t < tr.untilS && bNow) tr.last = { x: bNow.x - tr.b0.x, z: bNow.z - tr.b0.z };
    return tr.last;
  }

  /** How long a's get-up clip is (s; 0 when he doesn't lie). */
  private getUpOf(pair: ContactPair): number {
    return pair.loop ? 0 : pair.rest('a').getUpS;
  }

  /**
   * A whistle pile near the goal line (`ContactTimingConfig.goalLine`): the move along the field that keeps the carrier's
   * root, hips and ball hand short of the line when the engine did not score, over it when it did; null elsewhere.
   */
  private goalMove(pair: ContactPair, start: { a: Root2; b: Root2 }, dead: DeadBall | null, side: 'offense' | 'defense' | undefined, scale: number): Run['goal'] {
    const G = this.timing.goalLine;
    if (!dead || !side || pair.loop) return null;
    const g = dead.goal[side], over = (z: number) => (z - g.z) * g.dir;
    const spotOver = over(dead.spot.z);
    // The zone's edge is inclusive, `edgeYds` either side of it, so a spot at exactly the edge is in whatever the rounding.
    if (-spotOver > (G.zoneYds + G.edgeYds) * this.pick.yardM) return null;
    const scored = spotOver >= -1e-6;
    // Where he ends: his root once the skid and coast have stopped, his hips as far from it as the clip's end puts them.
    const atEnd = pair.place(pair.duration, start).b, root = pair.place(pair.duration + G.settleS, start).b, hips = pair.rest('b');
    const pts = [over(root.z), over(hips.z + root.z - atEnd.z)], reach = G.handReachM * scale;
    const s = scored ? Math.max(0, G.clearM - (Math.min(...pts) - reach)) : Math.min(0, -G.clearM - (Math.max(...pts) + reach));
    return s === 0 ? null : { x: 0, z: s * g.dir };
  }

  /** Lane AN: a wrap starts the first holder's drag, unless either man is in a whistle or move contact, or the kit has no pair. */
  private drag(holderId: string, carrierId: string, view: RenderView, shown: Map<string, Root2>, sim: Map<string, Root2>): void {
    const h = shown.get(holderId), c = sim.get(carrierId), a = view.players.find((p) => p.id === holderId), b = view.players.find((p) => p.id === carrierId);
    if (!h || !c || !a || !b || !this.kit.contact) return;
    const mine = (r: Run) => r.members.some((m) => !m.back && (m.id === holderId || m.id === carrierId));
    if (this.runs.some((r) => r.c.holds !== 'none' && mine(r))) return;
    // One drag per carrier (`Drags.start`): a man who cannot have him stays in whatever he is in.
    if (this.drags.dragging().some((d) => d.carrierId === carrierId)) return;
    const contact: Contact = { kind: 'drag', aId: holderId, bId: carrierId, angle: hitAngleOf(a.pos, b), frontRad: this.pick.frontRad, dive: false, sack: false, speedMps: speedOf(b) * this.pick.yardM, holds: 'a' };
    const pair = this.kit.contact(contact, h, c, { a: this.scaleOf(holderId), b: this.scaleOf(carrierId) });
    if (!pair?.loop) return;
    this.pending = this.pending.filter((p) => ![p.c.aId, p.c.bId].some((id) => id === holderId || id === carrierId));
    // Out of whatever he was in, a man still running back from a miss too: he is in one contact at a time.
    for (const r of this.runs) r.members = r.members.filter((m) => m.id !== holderId && m.id !== carrierId);
    this.runs = this.runs.filter((r) => r.members.length > 0);
    this.blocks.take([holderId, carrierId], sim);
    this.drags.start(holderId, carrierId, pair, h, c, sim.get(holderId) ?? h);
  }

  private begin(c: Contact, shown: Map<string, Root2>, nowMs: number, dead: DeadBall | null, side: 'offense' | 'defense' | undefined): void {
    const a = shown.get(c.aId), b = shown.get(c.bId);
    if (!a || !b || !this.kit.contact) return;
    // A player is in one contact at a time: a block gives way to anything; anything else ends what he was in.
    const busy = this.runs.filter((r) => r.c.aId === c.aId || r.c.bId === c.aId || r.c.aId === c.bId || r.c.bId === c.bId);
    if (c.kind === 'block' && busy.length > 0) return;
    if (this.pick.next?.enabled) {
      // Lane AN: blocks are their own (lock, drive, shed, pancake); anything else takes a man from his.
      if (c.kind === 'block') {
        if (!this.drags.holds(c.aId) && !this.drags.holds(c.bId)) this.blocks.add(c, this.kit.contact, a, b, this.simWas, { a: this.scaleOf(c.aId), b: this.scaleOf(c.bId) }, this.pick.next.blocks);
        return;
      }
      this.blocks.take([c.aId, c.bId], this.simWas);
    }
    for (const r of busy) r.members = r.members.filter((m) => m.id !== c.aId && m.id !== c.bId);
    for (const r of this.runs) r.extras = r.extras.filter((e) => e.id !== c.aId && e.id !== c.bId);
    this.runs = this.runs.filter((r) => r.members.length > 0);
    // The man already hanging on him brings him down from where he is drawn on him (the side the drag has him on, which
    // the sim's angle at the whistle need not be), his fall from a man bent over his run. At his place there is no lunge;
    // one still on his way in when the whistle goes covers what is left as any tackler does, never in one frame.
    const wrapped = c.kind === 'tackle' && this.drags.dragging().some((d) => d.holderId === c.aId && d.carrierId === c.bId);
    const pair = this.kit.contact(wrapped ? { ...c, hit: false, dive: false, angle: drawnAngle(a, b) } : c, a, b, { a: this.scaleOf(c.aId), b: this.scaleOf(c.bId) }, { lungeMps: this.timing.lungeMps, lungeMaxS: this.timing.lungeMaxS });
    if (!pair) return;
    this.drags.take([c.aId, c.bId], c.holds === 'both');
    const held: ('a' | 'b')[] = c.holds === 'both' ? ['a', 'b'] : c.holds === 'a' ? ['a'] : ['a', 'b'];
    // Knocked off the carrier's line: back along his heading, to the side a stands on (where the pair puts him).
    const kn = this.timing.knock[c.kind];
    let knock: Run['knock'] = null;
    if (kn) {
      const at = pair.place(0, { a, b }).a, hx = Math.sin(b.heading), hz = Math.cos(b.heading), lx = Math.cos(b.heading), lz = -Math.sin(b.heading);
      const side = (at.x - b.x) * lx + (at.z - b.z) * lz >= 0 ? 1 : -1, back = kn.backPerMps * c.speedMps;
      knock = { x: hx * back + lx * side * kn.sideM, z: hz * back + lz * side * kn.sideM, s: kn.s };
    }
    // a's half not carried on with b's run (a broken tackle, a man trucked): kept on him until the hands land.
    const track: Run['track'] = this.timing.track.includes(c.kind) && !pair.loop && !pair.follow && pair.contactS ? { b0: b, untilS: pair.contactS, last: { x: 0, z: 0 }, done: false } : null;
    const members: Member[] = held.map((who) => {
      let rest = pair.loop ? null : pair.rest(who);
      if (rest && knock && who === 'a') rest = { ...rest, x: rest.x + knock.x, z: rest.z + knock.z };
      return { who, id: who === 'a' ? c.aId : c.bId, rest, releaseS: null, last: null, cutS: null, at: who === 'a' ? a : b, lay: null, upT: 0, back: false, home: false };
    });
    // A beaten man is up again when the sim has him back in the play (he lies at least `minLieS`).
    const lieS = c.downMs !== undefined && c.atMs !== undefined ? Math.max(this.timing.minLieS, c.downMs / 1000 - (nowMs - c.atMs) / 1000 - pair.duration - this.getUpOf(pair) / getUpRateOf(this.getUpOf(pair), this.timing)) : null;
    const fromS = wrapped ? this.pick.next!.wrappedFromS : this.pick.next?.enabled && this.pick.next.whistle.enabled && c.kind === 'tackle' ? this.pick.next.fromS[pair.action.b] : undefined;
    // The third bodies: only those the kit has a clip for; the rest stay as today (leaning, stood clear).
    const extras: Extra[] = [];
    const extra = (id: string, part: ContactExtra | null | undefined, from: Root2): boolean => {
      if (!part || (part.pair && extras.some((e) => e.part.pair === part.pair))) return false;
      for (const r of this.runs) {
        r.members = r.members.filter((m) => m.id !== id);
        r.extras = r.extras.filter((e) => e.id !== id);
      }
      this.runs = this.runs.filter((r) => r.members.length > 0);
      this.pending = this.pending.filter((p) => p.c.aId !== id && p.c.bId !== id);
      this.leans.delete(id);
      this.drags.take([id], true);
      this.blocks.take([id], this.simWas);
      extras.push({ id, part, from, at: from });
      return true;
    };
    for (const m of c.join ?? []) {
      const root = shown.get(m.id);
      // Too late or on the wrong side to go down with him: he lands on the pile.
      if (root && !extra(m.id, pair.join?.(root, m.angle, this.scaleOf(m.id)), root)) extra(m.id, pair.pile?.(root, this.scaleOf(m.id)), root);
    }
    for (const m of c.pile ?? []) {
      const root = shown.get(m.id);
      if (root) extra(m.id, pair.pile?.(root, this.scaleOf(m.id)), root);
    }
    this.runs.push({ c, pair, extras, ...(fromS ? { fromS } : {}), t: 0, start: { a, b }, members, ending: null, knock, lieS, track, goal: this.goalMove(pair, { a, b }, dead, side, this.scaleOf(c.bId)) });
  }

  /** Two blockers locked up: squared up about their sim spots while both are engaged, eased in and back out. */
  private lock(run: Run, by: Map<string, RenderView['players'][number]>, sim: Map<string, Root2>, out: Map<string, Held>): boolean {
    const A = by.get(run.c.aId), B = by.get(run.c.bId), sa = sim.get(run.c.aId), sb = sim.get(run.c.bId);
    if (!sa || !sb || run.members.length < 2) return false;
    if (run.ending === null && !blockHolds(A, B)) run.ending = run.t;
    const T = this.timing;
    const w = run.ending === null ? ease(run.t / T.lockEaseS) : 1 - ease((run.t - run.ending) / T.lockEaseS);
    if (w <= 0) return false;
    const lp = lockPlace(sa, sb, run.pair.align);
    const slow = Math.max(speedOf(A), speedOf(B)) * this.pick.yardM < T.lockMaxMps;
    for (const [id, s, to, who] of [[run.c.aId, sa, lp.a, 'a'], [run.c.bId, sb, lp.b, 'b']] as const)
      out.set(id, { root: mix(s, to, w), force: slow && w > 0.5 ? { action: run.pair.action[who] } : null });
    return true;
  }
}

const speedOf = (p: { vel: { x: number; y: number } } | undefined) => (p ? Math.hypot(p.vel.x, p.vel.y) : 0);
/** Where `a` stands on `b` as the two are drawn (the kit's `hitAngle`: 0 dead ahead of him, +π/2 from his left). */
const drawnAngle = (a: Root2, b: Root2): number => {
  const dx = a.x - b.x, dz = a.z - b.z, c = Math.cos(b.heading), s = Math.sin(b.heading);
  return Math.atan2(c * dx - s * dz, s * dx + c * dz);
};
