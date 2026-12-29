/**
 * No post-whistle pile slide (J, 2026-12-18 12:50, reconfirmed 2026-12-19 00:28): "Let the post-play animation play
 * out: remove the post-whistle pile slide onto the spot; the carrier and tackler land where the tackle animation puts
 * them. Show the spot by placing the ball on it when the next line-up forms." His report: after a tackle the carrier and
 * tackler slide about a yard. The cause was `Contacts.spotFix`: it slid the whistle pile so the ball in the carrier's
 * hand sat on the sim's dead-ball spot, and after the clip re-aimed it at the drawn hand, moving bodies already at rest.
 * Test: the spot moves nobody; a pile man is drawn exactly where the pair's clips put him (`ContactPair.place`: the
 * fall, its skid and coast; nothing added after it); and after the whistle no man of a pile moves more in one frame than
 * the per-frame cap (`ContactTimingConfig.catchUpMps`, the fastest the screen eases a drawn man) beyond what the clip
 * itself moves him. The clip alone is not capped: a tackle's first 0.4 s carries a running carrier and his tackler on at
 * up to about 12 m/s (the hit's momentum, 3d_engine's skid), and J's call is to let that animation play out.
 *
 * The goal line (J, 2026-12-19 01:30): "Keep no-slide everywhere; on plays spotted inside about the 6, blend the
 * correction into the fall so nobody lies in the end zone without a TD" (`ContactTimingConfig.goalLine`). Inside that
 * zone the pile moves along the field during the clip only, so: no downed carrier's root or ball hand ends past the goal
 * line on a play the engine did not score, none ends short on one it scored, and nobody moves beyond the clip after it.
 */
import { describe, expect, it } from 'vitest';
import type { SimEvent } from '../../engine/src';
import { goalLineY, renderView, type PlayState, type ResolvedConfig } from '../../engine/src';
import { DEFAULT_CONTACT_PICK as C, DEFAULT_CONTACT_TIMING as T, toWorld, yawOf, type ContactBody } from '../../src/game';
import { Contacts } from '../../src/client/game/contact';
import { kitContact } from '../../src/client/game/kit_contact';
import type { PlayerKit, Root2 } from '../../src/client/game/players';
import motionsMeta from '../../vendor/3d_engine/kits/football/assets/players/motions.json';
import { isKickRow, replayPlay, type Warehouse } from '../../src/league';
import { CLIP_SEC } from './move_anim_harness';
import { loggedGames } from './run_precision_measure';

const FPS = 60, yardM = C.yardM, up = Math.PI / 2;
/** The per-frame cap: the fastest the screen eases a drawn man anywhere (`catchUpMps`), per 60 fps frame. */
const CAP_M = T.catchUpMps / FPS;
/** Where a downed carrier's ball hand is, off his root in his own frame (m): a stand-in for the kit's bones (`World` sets `handOf` from the figure). */
const HAND = { fwd: 0.3, side: -0.25 };
/** Goal-line games: enough logged games for well over 20 downed carriers spotted inside the zone. */
const GOAL_GAMES = 12;
/** The goal-line zone (`goalLine.zoneYds`), read so the file also runs, and fails by assertion, on a build without it. */
const ZONE_YDS = (T as { goalLine?: { zoneYds: number } }).goalLine?.zoneYds ?? 6;
const KIT = { name: 't', contact: kitContact(motionsMeta, CLIP_SEC) } as unknown as PlayerKit;
type Run = { c: { bId: string; holds: string }; t: number; start: { a: Root2; b: Root2 }; members: { id: string; who: 'a' | 'b' }[]; pair: { duration: number; loop: boolean; follow?: boolean; place(t: number, from: { a: Root2; b: Root2 }): { a: Root2; b: Root2 } } };
type Runs = { runs: Run[] };
/** How far (m) a pile man is drawn from where the tackle animation itself (the pair's clips, `place`) puts him now. */
const offClip = (run: Run, id: string, r: Root2) => {
  const m = run.members.find((x) => x.id === id)!, p = run.pair.place(run.t, run.start)[m.who];
  return Math.hypot(r.x - p.x, r.z - p.z);
};

/** `handOf` was the slide's hook (World set it from the figure); set it where it still exists, so the slide, if any, sees a hand. */
const setHand = (c: Contacts, f: (id: string) => { x: number; z: number } | null) => { (c as unknown as { handOf: typeof f }).handOf = f; };
const handAt = (r: Root2) => ({ x: r.x + Math.sin(r.heading) * HAND.fwd + Math.cos(r.heading) * HAND.side, z: r.z + Math.cos(r.heading) * HAND.fwd - Math.sin(r.heading) * HAND.side });

/**
 * A dead ball as `World` hands it to `Contacts` (the engine's spot, each side's goal line; the offense attacks +z here).
 * It also carries the spot's own x and z, the shape main's `update` took, so the same test runs against main.
 */
const deadOf = (spot: { x: number; z: number }, goalZ: number, ownZ: number) => ({ ...spot, spot, goal: { offense: { z: goalZ, dir: 1 as const }, defense: { z: ownZ, dir: -1 as const } } });

describe('the whistle pile is not slid onto the spot', () => {
  const body = (id: string, x: number, y: number, facing: number, mps: number, side: 'offense' | 'defense', action: string): ContactBody =>
    ({ id, pos: { x, y }, facing, vel: { x: (Math.cos(facing) * mps) / yardM, y: (Math.sin(facing) * mps) / yardM }, side, action }) as ContactBody;
  const down: SimEvent = { type: 'ball_down', timeMs: 1000, result: { kind: 'run', outcome: 'gain', reason: 'tackle', points: 0, timeMs: 1000, yards: 3, yacYards: 0, targetId: 'rb', winnerId: 'rb', tacklerId: null, odds: null, missYds: null } as never };
  const w = (x: number, y: number): Root2 => ({ x: x * yardM, z: y * yardM, heading: 0 });
  /** A tackle at the whistle on a carrier at `atY` running up the field at 6 m/s, the dead ball at `spotY` (null: none given), the goal line at 110. */
  /** `o.scale`: the carrier's body scale; `o.timing`: the contact timing; `o.defense`: the carrier is a defender running back toward the 10 (his goal line). */
  const pile = (spotY: number | null, atY = 50, o: { scale?: number; timing?: typeof T; defense?: boolean } = {}) => {
    const c = new Contacts(KIT, undefined, o.timing ?? T);
    c.scaleOf = (id) => (id === 'rb' ? (o.scale ?? 1) : 1);
    const dy = o.defense ? -1.5 : 1.5, rbSide = o.defense ? 'defense' : 'offense', lbSide = o.defense ? 'offense' : 'defense';
    const view = { timeMs: 1000, tick: 20, phase: 'resolved', players: [body('rb', 25, atY, o.defense ? -up : up, 6, rbSide, 'down'), body('lb', 25, atY + dy, o.defense ? up : -up, 3, lbSide, 'tackle')], events: [{ type: 'tackle', tacklerId: 'lb', carrierId: 'rb', timeMs: 1000, yards: 3 }, down], ball: { carrierId: null, status: 'dead', pos: { x: 25, y: spotY ?? atY } } } as never;
    const sim = new Map([['rb', w(25, atY)], ['lb', w(25, atY + dy)]]);
    const dead = spotY === null ? null : deadOf({ x: 25 * yardM, z: spotY * yardM }, 110 * yardM, 10 * yardM);
    const frames: Map<string, Root2>[] = [], off: number[] = [];
    let held = new Map<string, { root: Root2 }>();
    setHand(c, (id) => (id === 'rb' && held.get('rb') ? handAt(held.get('rb')!.root) : null));
    const update = c.update.bind(c) as (...a: unknown[]) => Map<string, { root: Root2 }>;
    for (let k = 0; k < 150; k++) {
      held = update(view, 1 / FPS, new Map([...sim].map(([id, r]) => [id, held.get(id)?.root ?? r])), sim, dead);
      frames.push(new Map([...held].map(([id, h]) => [id, h.root])));
      const run = (c as unknown as Runs).runs[0]!;
      off.push(Math.max(...['rb', 'lb'].map((id) => offClip(run, id, held.get(id)!.root))));
    }
    return { frames, off, duration: (c as unknown as Runs).runs[0]!.pair.duration };
  };

  it('the spot moves nobody: the pile is drawn the same wherever the ball was spotted', () => {
    const plain = pile(null);
    for (const ahead of [0, 1.5, -0.8]) {
      const p = pile(50 + ahead);
      p.frames.forEach((f, k) => {
        for (const id of ['rb', 'lb']) {
          const a = f.get(id)!, b = plain.frames[k]!.get(id)!;
          expect(Math.hypot(a.x - b.x, a.z - b.z), `${id} frame ${k}, spot ${ahead} yd ahead`).toBeLessThan(1e-9);
        }
      });
    }
  });

  it('the carrier and tackler are where the tackle animation puts them, through the clip and after it, the hand known', () => {
    for (const ahead of [0, 1.5, -0.8]) {
      const p = pile(50 + ahead);
      expect(p.frames.length).toBeGreaterThan(Math.ceil(p.duration * FPS) + 30);
      p.off.forEach((m, k) => expect(m, `frame ${k}, spot ${ahead} yd ahead`).toBeLessThan(1e-9));
    }
  });

  it('near the goal line: short of it on a stop, over it on a touchdown, and still once the clip is over', () => {
    const goalZ = 110 * yardM, clipEnd = (p: ReturnType<typeof pile>) => Math.ceil(p.duration * FPS) + 1;
    // Stopped at the 1 and at the 4 running in (no touchdown): root and hand end short.
    for (const [at, spot] of [[108.5, 109], [105.5, 106]] as const) {
      const p = pile(spot, at), end = p.frames[p.frames.length - 1]!.get('rb')!;
      expect(end.z, `root, stopped at ${spot}`).toBeLessThan(goalZ);
      expect(handAt(end).z, `hand, stopped at ${spot}`).toBeLessThan(goalZ);
      for (let k = clipEnd(p) + 1; k < p.frames.length; k++) expect(Math.abs(p.off[k]! - p.off[k - 1]!)).toBeLessThan(1e-9);
    }
    // A touchdown on forward progress, his body short of the plane: root and hand end over it.
    const td = pile(110, 108.8), end = td.frames[td.frames.length - 1]!.get('rb')!;
    expect(end.z).toBeGreaterThan(goalZ);
    expect(handAt(end).z).toBeGreaterThan(goalZ);
    // A big carrier (1.4x) stopped at the 1: even his hand at the kit's measured farthest (1.06 m from the hips,
    // fall_back, times his scale) ends short.
    const big = pile(109, 108.5, { scale: 1.4 }), bigEnd = big.frames[big.frames.length - 1]!.get('rb')!;
    expect(bigEnd.z + 1.06 * 1.4, 'a 1.4x carrier\'s hand at full reach').toBeLessThan(goalZ);
    // Outside the zone (spotted at the 7) nothing moves the pile.
    expect(Math.max(...pile(103, 102.5).off)).toBeLessThan(1e-9);
  });
  it('the zone edge is inclusive, whatever the float rounding, toward either goal line', () => {
    // A reach so long that any pile in the zone is moved: moved = in the zone.
    const timing = { ...T, goalLine: { ...T.goalLine, handReachM: 50 } }, Z = T.goalLine.zoneYds, E = T.goalLine.edgeYds;
    const moved = (spotY: number, atY: number, defense = false) => Math.max(...pile(spotY, atY, { timing, defense }).off) > 1e-6;
    for (const jitter of [0, 1e-9, -1e-9]) {
      expect(moved(110 - Z + jitter, 110 - Z - 0.5), `offense, edge ${jitter}`).toBe(true);
      expect(moved(10 + Z + jitter, 10 + Z + 0.5, true), `defense, edge ${jitter}`).toBe(true);
    }
    expect(moved(110 - Z - 2 * E, 110 - Z - 2.5)).toBe(false);
    expect(moved(10 + Z + 2 * E, 10 + Z + 2.5, true)).toBe(false);
  });
});

/** `lost`: the ball was knocked loose from him, live, before the whistle: he is no downed ball carrier, and the engine lets a hit man coast as he falls, so he can end over the line without it. */
interface PileRec { inZone: boolean; scored: boolean; lost: boolean; rootOver: number; handOver: number; spotGap: number }

/**
 * Every pile of these logged league games drawn as `World.frame` draws it, the carrier's hand known (`HAND`): per-frame
 * stats split by the goal-line zone, and each downed carrier's root and hand at rest against the goal line he attacks
 * (m over it; negative: short), with whether the engine scored (its touchdown event names him).
 */
function measureAfresh(whs: Warehouse[]) {
  const out = { piles: 0, frames: 0, overCap: 0, maxExtra: 0, maxOffClip: 0, zoneAfterClipMax: 0, recs: [] as PileRec[] };
  for (const wh of whs)
    for (let i = 0; i < wh.plays.length; i++) {
      if (isKickRow(wh.plays[i]!)) continue;
      const st: PlayState[] = [];
      let cfg: ResolvedConfig | null = null;
      replayPlay(wh, i, { each: (s, c) => { st.push(s); cfg = c; } });
      const config = cfg! as ResolvedConfig;
      const size = { widthYds: config.sport.field.widthYds, totalYds: config.sport.field.lengthYds + 2 * config.sport.field.endZoneYds };
      const at = (p: { x: number; y: number }) => toWorld(p, 0, 0, size, yardM);
      const goalZ = at({ x: 0, y: goalLineY(config.sport) }).z, ownZ = at({ x: 0, y: config.sport.field.endZoneYds }).z;
      const views = st.map((s) => renderView(s, config));
      const contacts = new Contacts(KIT), last = new Map<string, Root2>();
      setHand(contacts, (id) => (last.get(id) ? handAt(last.get(id)!) : null));
      const update = contacts.update.bind(contacts) as (...a: unknown[]) => Map<string, { root: Root2 }>;
      const n = Math.round((config.sim.tickMs / 1000) * FPS), extra = Math.ceil(3000 / config.sim.tickMs);
      let pileRun: Run | null = null, inZone = false, carrierSide: string | undefined;
      const clipWas = new Map<string, Root2>();
      for (let k = 1; k < views.length + extra; k++) {
        const prev = views[Math.min(k - 1, views.length - 1)]!, curr = views[Math.min(k, views.length - 1)]!;
        if (curr.phase === 'presnap') continue;
        const byId = new Map(prev.players.map((p) => [p.id, p]));
        for (let f = 1; f <= n; f++) {
          const alpha = f / n, sim = new Map<string, Root2>(), shown = new Map<string, Root2>();
          for (const p of curr.players) {
            const a = byId.get(p.id) ?? p, q = at({ x: a.pos.x + (p.pos.x - a.pos.x) * alpha, y: a.pos.y + (p.pos.y - a.pos.y) * alpha });
            sim.set(p.id, { x: q.x, z: q.z, heading: yawOf(p.facing, 0) });
            shown.set(p.id, last.get(p.id) ?? sim.get(p.id)!);
          }
          const sp = curr.ball.status === 'dead' ? at(curr.ball.pos) : null;
          const held = update(curr, 1 / FPS, shown, sim, sp ? deadOf({ x: sp.x, z: sp.z }, goalZ, ownZ) : null);
          const run = (contacts as unknown as Runs).runs.find((r) => r.c.holds === 'both' && !r.pair.loop);
          if (curr.phase === 'resolved' && run && !pileRun && sp) {
            pileRun = run;
            out.piles++;
            carrierSide = curr.players.find((p) => p.id === run.c.bId)?.side;
            // The zone, read from the engine: the dead ball within `zoneYds` of the goal line the carrier attacks.
            const toGo = carrierSide === 'defense' ? curr.ball.pos.y - config.sport.field.endZoneYds : goalLineY(config.sport) - curr.ball.pos.y;
            inZone = toGo <= ZONE_YDS;
          }
          for (const p of curr.players) {
            const r = held.get(p.id)?.root ?? sim.get(p.id)!, before = last.get(p.id);
            const m = run && !run.pair.follow ? run.members.find((x) => x.id === p.id) : undefined;
            const clip = m ? run!.pair.place(run!.t, run!.start)[m.who] : undefined, clipBefore = clipWas.get(p.id);
            if (before && clip && clipBefore && pileRun === run && curr.phase === 'resolved') {
              // His move this frame beyond what the tackle animation itself moved him (the fall carries a running man on).
              const ex = Math.hypot(r.x - before.x - (clip.x - clipBefore.x), r.z - before.z - (clip.z - clipBefore.z));
              out.frames++;
              if (!inZone) {
                out.maxExtra = Math.max(out.maxExtra, ex);
                if (ex > CAP_M + 1e-9) out.overCap++;
                out.maxOffClip = Math.max(out.maxOffClip, offClip(run!, p.id, r));
              } else if (run!.t >= run!.pair.duration + 1 / FPS) out.zoneAfterClipMax = Math.max(out.zoneAfterClipMax, ex);
            }
            if (clip) clipWas.set(p.id, clip);
            else clipWas.delete(p.id);
            last.set(p.id, r);
          }
        }
      }
      if (pileRun) {
        const end = st[st.length - 1]!, id = pileRun.c.bId, root = last.get(id)!, hand = handAt(root);
        const g = carrierSide === 'defense' ? { z: ownZ, dir: -1 } : { z: goalZ, dir: 1 };
        const scored = end.events.concat(st.flatMap((s) => s.events)).some((e) => e.type === 'touchdown' && e.scorerId === id);
        const spotW = at(end.ball.status === 'dead' ? end.ball.pos : views[views.length - 1]!.ball.pos);
        const lost = st.some((s) => s.events.some((e) => e.type === 'looseBall' && e.carrierId === id));
        out.recs.push({ inZone, scored, lost, rootOver: (root.z - g.z) * g.dir, handOver: (hand.z - g.z) * g.dir, spotGap: Math.hypot(root.x - spotW.x, root.z - spotW.z) });
      }
    }
  return out;
}

/** One game is measured once: the first test's game is also the first of the goal-line test's. */
const measured = new WeakMap<Warehouse, ReturnType<typeof measureAfresh>>();
function measurePiles(whs: Warehouse[]) {
  return whs.map((wh) => measured.get(wh) ?? measured.set(wh, measureAfresh([wh])).get(wh)!).reduce((a, b) => ({
    piles: a.piles + b.piles, frames: a.frames + b.frames, overCap: a.overCap + b.overCap, maxExtra: Math.max(a.maxExtra, b.maxExtra),
    maxOffClip: Math.max(a.maxOffClip, b.maxOffClip), zoneAfterClipMax: Math.max(a.zoneAfterClipMax, b.zoneAfterClipMax), recs: [...a.recs, ...b.recs],
  }));
}

/** The logged games, played once: both tests below read them (the first, the first game alone). */
let games: Warehouse[] | null = null;
const logged = (): Warehouse[] => (games ??= loggedGames(GOAL_GAMES));

describe('logged league snaps: after the whistle the pile plays out its clip and stays', () => {
  it(`every pile man outside the goal-line zone is where the tackle animation puts him, and none moves more than ${CAP_M.toFixed(3)} m (catchUpMps) in one frame beyond it`, () => {
    const m = measurePiles(logged().slice(0, 1));
    expect(m.piles).toBeGreaterThan(50);
    expect(m.frames).toBeGreaterThan(10000);
    expect(m.maxOffClip, `pile men drawn up to ${m.maxOffClip.toFixed(3)} m off their clip`).toBeLessThan(1e-9);
    expect(m.overCap, `${m.overCap} pile frames over the cap beyond the clip (max ${m.maxExtra.toFixed(3)} m)`).toBe(0);
    expect(m.zoneAfterClipMax, 'goal-line piles move beyond their clip after it').toBeLessThan(1e-9);
  }, 300_000);

  it(`near the goal line (${GOAL_GAMES} games): no downed carrier's root or ball hand past the goal line without a touchdown, none short on one`, () => {
    const m = measurePiles(logged());
    const near = m.recs.filter((r) => r.inZone && !r.scored && !r.lost), tds = m.recs.filter((r) => r.scored);
    const over = near.filter((r) => r.rootOver >= 0 || r.handOver >= 0), short = tds.filter((r) => r.rootOver <= 0 || r.handOver <= 0);
    expect(near.length, 'downed carriers spotted inside the zone, no touchdown').toBeGreaterThan(20);
    expect(over.length, `${over.length} of ${near.length} past the line without a TD (deepest ${Math.max(0, ...over.map((r) => Math.max(r.rootOver, r.handOver))).toFixed(2)} m)`).toBe(0);
    expect(short.length, `${short.length} of ${tds.length} touchdown piles short of the line`).toBe(0);
    expect(m.zoneAfterClipMax, 'goal-line piles move beyond their clip after it').toBeLessThan(1e-9);
  }, 600_000);
});
