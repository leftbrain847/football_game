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
import type { ContactPair, PlayerKit, Root2 } from './players';

/** What a contact does to one player this frame: where his root goes and what he plays (null: his own pick). */
export interface Held {
  root: Root2;
  /** Where his body is (the root under his hips) when that is not his figure's root: a man lying down or getting up. Absent: his root. */
  at?: Root2;
  force: { action: string; rate?: number } | null;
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
  /** Where his body was drawn last frame (the root under his hips once he lies), or null before the pair's own frames. */
  at: Root2 | null;
  /** Where the sim had him when he went down (world m): he lies there and gets up from there, eased in (`settleMps`). */
  anchor: { x: number; z: number } | null;
  /** The lying figure's root less his hips' root, fixed when he goes down (world m); a pile man's, from the clip's end. */
  hipsOff: { x: number; z: number } | null;
  /** A pile man: how far his root is drawn from the sim (world m), eased at `settleMps`. */
  rel: { x: number; z: number } | null;
  /** Releasing: how far his drawn body is from the sim (world m), eased to nothing at `settleMps`. */
  off: { x: number; z: number } | null;
}

interface Run {
  c: Contact;
  pair: ContactPair;
  t: number;
  start: { a: Root2; b: Root2 };
  members: Member[];
  /** A lock's end (its t), easing back out. */
  ending: number | null;
  /** How far in the lock was (0–1) when it began to end: it eases out from there, not from full. */
  endW: number;
  /** Where the knock takes a, in full (world m), and over how long. */
  knock: { x: number; z: number; s: number } | null;
  /** How long a lies before he gets up (s; null: the timing's own). */
  lieS: number | null;
  /**
   * A whistle-ending pile (J's spec, B1-a attempt 2: "the downed man lies where the sim has him"): true when each man's
   * hips come to rest on his OWN sim position, by the slide in `applied` (world m, per man, eased at `settleMps`). The
   * dead-ball spot is not the target: the ball stays where the sim put it, a median 0.6 m from the carrier's hands.
   */
  pile: boolean;
  applied: { a: { x: number; z: number }; b: { x: number; z: number } };
  /** a kept at his place on the carrier until the hands land (`ContactTimingConfig.track`): b's root at t 0, and until when (s). */
  track: { b0: Root2; untilS: number; last: { x: number; z: number }; done: boolean } | null;
}

/** A move's contact waiting for the two to meet. */
/** Opening this far (m) past their closest means the two have passed it (a frame's jitter is far less). */
const PASSED_M = 0.1;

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
/** `p` moved toward `to` by at most `step` (m): a constant-speed approach, arriving exactly. */
const approach = (p: { x: number; z: number }, to: { x: number; z: number }, step: number): { x: number; z: number } => {
  const dx = to.x - p.x, dz = to.z - p.z, d = Math.hypot(dx, dz);
  return d <= step ? { x: to.x, z: to.z } : { x: p.x + (dx / d) * step, z: p.z + (dz / d) * step };
};
const mix = (a: Root2, b: Root2, t: number): Root2 => ({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, heading: lerpAngle(a.heading, b.heading, t) });

export class Contacts {
  private runs: Run[] = [];
  private pending: Pending[] = [];
  private memory: ContactMemory = {};
  /** Each leaning defender's lean now (world m): see `ContactTimingConfig.lean`. */
  private leans = new Map<string, { x: number; z: number }>();
  /** How far each man was drawn off the sim last frame (world m): a man let go, or pushed clear of a pile, eases from there at `settleMps`. */
  private offPrev = new Map<string, { x: number; z: number }>();
  private tick = -1;
  private resolved = false;
  private stageNow = new Map<string, string>();
  /** Each player's body size (the world sets it from his figure): a pair's offsets scale with the two bodies. */
  scaleOf: (id: string) => number = () => 1;
  /** Where a player's ball hand is drawn (world m), when the kit knows its bones: the pile settles the ball on the spot by it. */
  handOf: (id: string) => { x: number; z: number } | null = () => null;
  /** After its clip, a pile settles from the clip's end (its hips) onto the hand's real spot over this long, s. */
  static readonly SETTLE_S = 0.2;

  constructor(
    private readonly kit: PlayerKit,
    private readonly pick: ContactPickConfig = DEFAULT_CONTACT_PICK,
    private readonly timing: ContactTimingConfig = DEFAULT_CONTACT_TIMING,
  ) {}

  /** The stage each held man is in this frame (`contactStage`: pair, down, getup, release), for the probe and debugging. */
  stages(): Map<string, string> {
    return new Map(this.stageNow);
  }

  /** A new play: nobody is in contact. */
  reset(): void {
    this.runs = [];
    this.pending = [];
    this.memory = {};
    this.leans.clear();
    this.offPrev.clear();
    this.stageNow.clear();
    this.tick = -1;
  }

  /** The pairs playing now (kind, who, seconds in): for the move harness and debugging. */
  playing(): { kind: Contact['kind']; aId: string; bId: string; t: number; held: string[] }[] {
    return this.runs.map((r) => ({ kind: r.c.kind, aId: r.c.aId, bId: r.c.bId, t: r.t, held: r.members.map((m) => m.id) }));
  }

  /** The move contacts waiting for the two to meet. */
  waiting(): { kind: Contact['kind']; aId: string; bId: string }[] {
    return this.pending.map((p) => ({ kind: p.c.kind, aId: p.c.aId, bId: p.c.bId }));
  }

  /** Seconds (animation time) until every whistle-ending pair (tackle, sack, a pile) has played out and settled: 0 when none plays. */
  endingLeftS(): number {
    let left = 0;
    for (const r of this.runs) if (r.c.holds === 'both' && !r.pair.loop) left = Math.max(left, r.pair.duration + Contacts.SETTLE_S - r.t);
    return Math.max(0, left);
  }

  /** The ball carrier a whistle-ending pair holds (the ball goes down in his hand), if any. */
  downedCarrier(): string | null {
    const r = this.runs.find((x) => x.c.holds === 'both');
    return r ? r.c.bId : null;
  }

  /**
   * One frame: start this tick's contacts (from the bodies as shown, `shown`), advance the rest, and say where each held
   * body goes. `sim`: where the sim has each body this frame; `spot`: where the sim spotted a dead ball (world m), if it is.
   */
  update(view: RenderView, dtS: number, shown: Map<string, Root2>, sim: Map<string, Root2>, spot: { x: number; z: number } | null = null): Map<string, Held> {
    if (!this.kit.contact) return new Map();
    this.resolved = view.phase === 'resolved';
    if (view.tick !== this.tick && view.phase !== 'presnap') {
      this.tick = view.tick;
      const r = contactsOf(view, this.memory, this.pick);
      this.memory = r.memory;
      for (const c of r.contacts) {
        // Anything else that involves either man (a tackle, a block) replaces a move's contact still waiting.
        this.pending = this.pending.filter((p) => ![p.c.aId, p.c.bId].some((id) => id === c.aId || id === c.bId));
        if (c.meet) this.pending.push({ c, waited: 0, minM: Infinity });
        else this.begin(c, shown, view.timeMs, c.holds === 'both' ? spot : null);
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
      if (go) this.begin(p.c, shown, view.timeMs, null);
      return !go;
    });
    const out = new Map<string, Held>();
    this.stageNow.clear();
    const by = new Map(view.players.map((p) => [p.id, p]));
    this.runs = this.runs.filter((run) => {
      run.t += dtS;
      if (run.pair.loop) return this.lock(run, by, sim, out);
      const placed = run.pair.place(run.t, run.start);
      if (run.track) {
        const off = this.trackOf(run, run.c.holds === 'both' ? placed.b : sim.get(run.c.bId));
        placed.a = { ...placed.a, x: placed.a.x + off.x, z: placed.a.z + off.z };
        // Once the hands land his offset is fixed: where he lies (and gets up from) moves with it.
        if (run.t >= run.track.untilS && !run.track.done) {
          run.track.done = true;
          for (const m of run.members) if (m.who === 'a' && m.rest) m.rest = { ...m.rest, x: m.rest.x + off.x, z: m.rest.z + off.z };
        }
      }
      if (run.knock) {
        // From the moment the hands land: before it he stands in the carrier's way (the hit has to land on him).
        const k = knockShare(run.t - (run.pair.contactS ?? 0), run.knock.s);
        placed.a = { ...placed.a, x: placed.a.x + run.knock.x * k, z: placed.a.z + run.knock.z * k };
      }
      if (run.pile) {
        run.applied = this.pileFix(run, sim, dtS);
        placed.a = { ...placed.a, x: placed.a.x + run.applied.a.x, z: placed.a.z + run.applied.a.z };
        placed.b = { ...placed.b, x: placed.b.x + run.applied.b.x, z: placed.b.z + run.applied.b.z };
      }
      run.members = run.members.filter((m) => {
        const s = sim.get(m.id);
        if (!s) return false;
        if (run.pair.follow && m.who === 'a') placed.a = s;
        const lying = !!m.rest?.action;
        const live = run.c.holds !== 'both';
        const stageOf = (releaseS: number) => contactStage(run.t, { duration: run.pair.duration, lying, live, getUpS: m.rest?.getUpS ?? 0, releaseS, cutS: m.cutS, ...(run.lieS !== null ? { lieS: run.lieS } : {}) }, this.timing);
        // The leash: a man the sim has back in the play, drawn too far from it in his clip or lying, is let go now. Not a
        // tracked a before the hands land (`ContactTimingConfig.track`): he is on the carrier by design, wherever the sim
        // has him (the man trucked is already knocked aside there), and cutting him then leaves the hit landing on air.
        const tracking = m.who === 'a' && !!run.track && run.t < run.track.untilS;
        if (live && m.cutS === null && !run.pair.follow && !tracking) {
          const at = m.last ?? placed[m.who], now = stageOf(0).stage;
          if ((now === 'pair' || now === 'down' || now === 'getup') && Math.hypot(at.x - s.x, at.z - s.z) > this.timing.leashM) m.cutS = run.t;
        }
        // How far he is from the sim before he is released: his body as drawn (cut, or already eased), else the pair's rest.
        const from = m.cutS !== null || m.anchor ? (m.last ?? placed[m.who]) : (m.rest ?? placed[m.who]);
        const releaseS = m.releaseS ?? Math.max(releaseSeconds(Math.hypot(from.x - s.x, from.z - s.z), this.timing), Math.hypot(from.x - s.x, from.z - s.z) / this.timing.settleMps);
        const st = stageOf(releaseS);
        this.stageNow.set(m.id, st.stage);
        const step = this.timing.settleMps * dtS;
        switch (st.stage) {
          case 'pair': {
            // Before his half starts he runs (b on to the hit; a his lunge to his place): his own gait at the drawn speed.
            const late = run.t < (m.who === 'b' ? run.pair.delayB : (run.pair.delayA ?? 0));
            let root = placed[m.who];
            if (this.resolved) {
              // After the whistle any clip's travel (the pile's fall and slide, a broken tackle's dive, a lunge) reaches the drawn man at no more
              // than `settleMps` relative to the sim: his offset from it eases to where the clip puts him.
              m.rel = approach(m.rel ?? this.offPrev.get(m.id) ?? { x: 0, z: 0 }, { x: root.x - s.x, z: root.z - s.z }, step);
              root = { x: s.x + m.rel.x, z: s.z + m.rel.z, heading: root.heading };
            }
            // A pile man's body place: his root less the clip's root-to-hips offset at its end (so the end lands on the sim).
            const at = run.pile && m.hipsOff ? { x: root.x - m.hipsOff.x, z: root.z - m.hipsOff.z, heading: root.heading } : undefined;
            out.set(m.id, { root, ...(at ? { at } : {}), force: { action: late ? this.timing.leadAction[m.who] : run.pair.action[m.who] } });
            m.last = root;
            return true;
          }
          case 'down':
          case 'getup': {
            // One drawn position per man, anchored to the sim: he lies where the sim had him when he went down, and gets
            // up from that same place. His body (the root under his hips) comes there from where the clip left it,
            // eased at `settleMps`, never snapped; the lying figure's root is a fixed offset from it (`hipsOff`).
            const rest = m.rest!;
            if (!m.anchor) {
              m.anchor = { x: s.x, z: s.z };
              m.at = { x: rest.x, z: rest.z, heading: rest.heading };
              m.hipsOff = { x: placed[m.who].x - rest.x, z: placed[m.who].z - rest.z };
            }
            const at = approach(m.at!, m.anchor, step);
            m.at = { x: at.x, z: at.z, heading: rest.heading };
            m.last = m.at;
            if (st.stage === 'down') out.set(m.id, { root: { x: at.x + m.hipsOff!.x, z: at.z + m.hipsOff!.z, heading: placed[m.who].heading }, at: m.at, force: { action: run.pair.action[m.who] } });
            else out.set(m.id, { root: m.at, at: m.at, force: { action: rest.getUp ?? 'idle', rate: getUpRateOf(rest.getUpS, this.timing, m.cutS !== null) } });
            return true;
          }
          case 'release': {
            // Back to the sim: his drawn offset from it shrinks at `settleMps` (it moves with the sim, so he never chases a runner).
            const was = m.at ?? m.last ?? placed[m.who];
            m.off ??= { x: was.x - s.x, z: was.z - s.z };
            // Long enough for the whole offset at `settleMps` (the estimate above was from the frame before; the sim moved).
            m.releaseS = Math.max(releaseS, Math.hypot(m.off.x, m.off.z) / this.timing.settleMps + dtS);
            m.off = approach(m.off, { x: 0, z: 0 }, step);
            const root = { x: s.x + m.off.x, z: s.z + m.off.z, heading: lerpAngle(was.heading, s.heading, ease(st.k)) };
            m.at = root;
            out.set(m.id, { root, force: null });
            return true;
          }
          default:
            return false;
        }
      });
      return run.members.length > 0;
    });
    // The reach before the hit: defenders closing on the carrier lean in toward him (the sim tackles at arm's length),
    // eased in and out at `lean.rateYps` so nobody pops (the whistle, a hand-off, a man running by).
    const L = this.timing.lean, yd = this.pick.yardM, target = new Map<string, { x: number; z: number }>();
    const carrier = view.phase === 'live' && view.ball.status === 'held' && view.ball.carrierId ? by.get(view.ball.carrierId) : undefined;
    const cs = carrier ? sim.get(carrier.id) : undefined;
    const busy = new Set(this.runs.flatMap((r) => [r.c.aId, r.c.bId]));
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
      if (!s || out.has(id)) {
        this.leans.delete(id);
        continue;
      }
      // A man a pair names but no longer holds is eased out of his lean, not dropped from it.
      const from = this.leans.get(id) ?? { x: 0, z: 0 }, to = busy.has(id) ? { x: 0, z: 0 } : (target.get(id) ?? { x: 0, z: 0 });
      const ex = to.x - from.x, ez = to.z - from.z, e = Math.hypot(ex, ez), k = e > step ? step / e : 1;
      const now = { x: from.x + ex * k, z: from.z + ez * k };
      if (Math.hypot(now.x, now.z) < 1e-6) {
        this.leans.delete(id);
        continue;
      }
      this.leans.set(id, now);
      out.set(id, { root: { x: s.x + now.x, z: s.z + now.z, heading: s.heading }, force: null });
    }
    // Nobody stands inside a pile after the whistle: everyone else is eased out of the downed bodies, at most `settleMps`
    // a second (a pile that starts or a man who gets up moves the circle: nobody jumps out of it).
    const circles: { x: number; z: number }[] = [];
    let w = 0;
    for (const run of this.runs) {
      if (run.c.holds !== 'both') continue;
      w = Math.max(w, Math.min(1, run.t / this.timing.clearEaseS));
      for (const m of run.members) {
        const h = out.get(m.id);
        if (h) circles.push(h.root);
        if (h?.at) circles.push(h.at);
        else if (m.rest?.action) circles.push({ x: m.rest.x + run.applied[m.who].x, z: m.rest.z + run.applied[m.who].z });
      }
    }
    const pushStep = this.timing.settleMps * dtS;
    for (const [id, s] of sim) {
      if (out.has(id)) continue;
      const c = circles.length > 0 && w > 0 ? clearOf(s, circles, this.timing.clearM, w * w * (3 - 2 * w)) : s;
      const now = approach(this.offPrev.get(id) ?? { x: 0, z: 0 }, { x: c.x - s.x, z: c.z - s.z }, pushStep);
      if (Math.hypot(now.x, now.z) < 1e-6) continue;
      out.set(id, { root: { x: s.x + now.x, z: s.z + now.z, heading: s.heading }, force: null });
    }
    this.offPrev.clear();
    for (const [id, h] of out) {
      const s = sim.get(id);
      if (s) this.offPrev.set(id, { x: h.root.x - s.x, z: h.root.z - s.z });
    }
    return out;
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
   * The slide that puts each pile man's hips (the clip's end, `rest`) on his own sim position: toward (sim − rest) over
   * `spotShare` of the clip (the fall carries him there), and after it, with the sim. Moved at most `settleMps`, so
   * a sim that still moves never drags a man. The ball's spot is not the target (see `Run.pile`).
   */
  private pileFix(run: Run, sim: Map<string, Root2>, dtS: number): Run['applied'] {
    const T = this.timing, w = ease(run.t / Math.max(1e-6, T.spotShare * run.pair.duration)), step = T.settleMps * dtS;
    const next = { a: run.applied.a, b: run.applied.b };
    for (const m of run.members) {
      const s = sim.get(m.id);
      if (!s || !m.rest) continue;
      next[m.who] = approach(run.applied[m.who], { x: (s.x - m.rest.x) * w, z: (s.z - m.rest.z) * w }, step);
    }
    return next;
  }

  private begin(c: Contact, shown: Map<string, Root2>, nowMs: number, spot: { x: number; z: number } | null): void {
    const a = shown.get(c.aId), b = shown.get(c.bId);
    if (!a || !b || !this.kit.contact) return;
    // A player is in one contact at a time: a block gives way to anything; anything else ends what he was in.
    const busy = this.runs.filter((r) => r.c.aId === c.aId || r.c.bId === c.aId || r.c.aId === c.bId || r.c.bId === c.bId);
    if (c.kind === 'block' && busy.length > 0) return;
    for (const r of busy) r.members = r.members.filter((m) => m.id !== c.aId && m.id !== c.bId);
    this.runs = this.runs.filter((r) => r.members.length > 0);
    const pair = this.kit.contact(c, a, b, { a: this.scaleOf(c.aId), b: this.scaleOf(c.bId) }, { lungeMps: this.timing.lungeMps, lungeMaxS: this.timing.lungeMaxS });
    if (!pair) return;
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
      // A pile man: his root less his hips at the clip's end, to say where his body is mid-clip (`Held.at`).
      const endRoot = rest && !!spot && !pair.loop ? pair.place(pair.duration, { a, b })[who] : null;
      const hipsOff = rest && endRoot ? { x: endRoot.x - rest.x, z: endRoot.z - rest.z } : null;
      return { who, id: who === 'a' ? c.aId : c.bId, rest, releaseS: null, last: null, cutS: null, at: null, anchor: null, hipsOff, off: null, rel: null };
    });
    // A beaten man is up again when the sim has him back in the play (he lies at least `minLieS`).
    const lieS = c.downMs !== undefined && c.atMs !== undefined ? Math.max(this.timing.minLieS, c.downMs / 1000 - (nowMs - c.atMs) / 1000 - pair.duration - this.getUpOf(pair) / getUpRateOf(this.getUpOf(pair), this.timing)) : null;
    this.runs.push({ c, pair, t: 0, start: { a, b }, members, ending: null, endW: 1, knock, lieS, pile: !!spot && !pair.loop, applied: { a: { x: 0, z: 0 }, b: { x: 0, z: 0 } }, track });
  }

  /** Two blockers locked up: squared up about their sim spots while both are engaged, eased in and back out. */
  private lock(run: Run, by: Map<string, RenderView['players'][number]>, sim: Map<string, Root2>, out: Map<string, Held>): boolean {
    const A = by.get(run.c.aId), B = by.get(run.c.bId), sa = sim.get(run.c.aId), sb = sim.get(run.c.bId);
    if (!sa || !sb || run.members.length < 1) return false;
    // The lock ends when the blockers let go, or when a tackle or a move takes one of them (`begin`): the other eases out of it, never drops out.
    if (run.ending === null && (run.members.length < 2 || !blockHolds(A, B))) {
      run.ending = run.t;
      run.endW = ease(run.t / this.timing.lockEaseS);
    }
    const T = this.timing;
    const w = run.ending === null ? ease(run.t / T.lockEaseS) : run.endW * (1 - ease((run.t - run.ending) / T.lockEaseS));
    if (w <= 0) return false;
    const lp = lockPlace(sa, sb, run.pair.align);
    const slow = Math.max(speedOf(A), speedOf(B)) * this.pick.yardM < T.lockMaxMps;
    for (const [id, s, to, who] of [[run.c.aId, sa, lp.a, 'a'], [run.c.bId, sb, lp.b, 'b']] as const)
      if (run.members.some((m) => m.id === id)) out.set(id, { root: mix(s, to, w), force: slow && w > 0.5 ? { action: run.pair.action[who] } : null });
    return true;
  }
}

const speedOf = (p: { vel: { x: number; y: number } } | undefined) => (p ? Math.hypot(p.vel.x, p.vel.y) : 0);
