/**
 * Run precision, the drawing's half: a snap's engine states drawn the way `World.frame` draws them (blended roots,
 * `Contacts` with the real kit's paired clips, the ball in the carrier's arm or, under a downed pile, at the carrier's
 * hips), all 22 men, then held `afterS` past the whistle. Per frame it gives each man's distance from where the sim has
 * him and whether a declared pair holds him, and at the whistle and at rest the ball as drawn against the sim's spot.
 */
import { goalLineY, renderView, type PlayState, type RenderView, type ResolvedConfig } from '../../engine/src';
import { toWorld, yawOf } from '../../src/game';
import { DEFAULT_CONTACT_PICK, DEFAULT_CONTACT_TIMING, type ContactTimingConfig } from '../../src/game/motion_pick';
import { Contacts } from '../../src/client/game/contact';
import { kitContact } from '../../src/client/game/kit_contact';
import type { PlayerKit, Root2 } from '../../src/client/game/players';
import motionsMeta from '../../vendor/3d_engine/kits/football/assets/players/motions.json';
import { CLIP_SEC } from './move_anim_harness';

const YARD_M = 0.9144, FPS = 60;
/** World.ts's carry spot (DEFAULT_WORLD.carry): forward and to the side of the carrier's root, m. */
const CARRY = { fwd: 0.22, side: -0.2 };
const KIT = { name: 'precision', contact: kitContact(motionsMeta, CLIP_SEC) } as unknown as PlayerKit;

export interface DrawnSnap {
  /** Per frame, per player: |drawn − sim| (yd) and whether a pair (any contact the screen plays) holds him. */
  gaps: { id: string; yd: number; held: boolean; kind: string | null; phase: RenderView['phase'] }[][];
  /** The ball as drawn against where the sim has it (yd, along the field and in all), at the whistle and at rest. */
  whistle: { along: number; total: number } | null;
  rest: { along: number; total: number } | null;
  /**
   * A touchdown: the carrier's drawn root and the ball as drawn, yards short of the goal line, at the whistle and at rest,
   * and the engine's dead-ball spot (`spotShort`, yd short of the line; the spot the screen shows, not a drawn body).
   */
  td: { rootShort: number; ballShort: number; restRootShort: number; restBallShort: number; spotShort: number } | null;
  /**
   * Each paired hit (tackle, sack, truck, broken tackle) as drawn: the drawn root distance between the two less the pair's
   * own spacing (where its clips meet, `align`), m, per frame from the frame it began (`gapM[0]`), and when the carrier's
   * half starts (`bS`, s: before it he runs on into the hit).
   */
  hits: { kind: string; gapM: number[]; bS: number; contactS: number }[];
}

/**
 * Draw `states` (consecutive engine states of one snap, as `replayPlay`'s `each` gives them). `timing`: the screen's
 * contact timing by default; a test can draw with a part of it off to show what that part does.
 */
export function drawSnap(states: PlayState[], cfg: ResolvedConfig, afterS = 2.5, timing: ContactTimingConfig = DEFAULT_CONTACT_TIMING): DrawnSnap {
  const size = { widthYds: cfg.sport.field.widthYds, totalYds: cfg.sport.field.lengthYds + 2 * cfg.sport.field.endZoneYds };
  const w = (p: { x: number; y: number }) => toWorld(p, 0, 0, size, YARD_M);
  const contacts = new Contacts(KIT, DEFAULT_CONTACT_PICK, timing);
  const last = new Map<string, Root2>();
  const views = states.map((s) => renderView(s, cfg));
  const out: DrawnSnap = { gaps: [], whistle: null, rest: null, td: null, hits: [] };
  const hitOf = new Map<object, DrawnSnap['hits'][number]>();
  const n = Math.round((cfg.sim.tickMs / 1000) * FPS);
  const extra = Math.ceil((afterS * 1000) / cfg.sim.tickMs);
  const goalZ = w({ x: 0, y: goalLineY(cfg.sport) }).z;
  let ballDrawn: { x: number; z: number } | null = null;
  const final = views[views.length - 1]!;
  // The offense's touchdowns (a return the other way has its own goal line), by the man who scored.
  const res = states[states.length - 1]!.result, scorer = res?.winnerId ?? null;
  const td = res?.outcome === cfg.sport.outcomeMapping.receiverWinsInGoal && !!scorer && final.players.find((p) => p.id === scorer)?.side === 'offense';
  for (let k = 1; k < views.length + extra; k++) {
    const prev = views[Math.min(k - 1, views.length - 1)]!, curr = views[Math.min(k, views.length - 1)]!;
    if (curr.phase === 'presnap') continue;
    const byId = new Map(prev.players.map((p) => [p.id, p]));
    for (let f = 1; f <= n; f++) {
      const alpha = f / n;
      const sim = new Map<string, Root2>(), shown = new Map<string, Root2>();
      for (const p of curr.players) {
        const a = byId.get(p.id) ?? p;
        const q = w({ x: a.pos.x + (p.pos.x - a.pos.x) * alpha, y: a.pos.y + (p.pos.y - a.pos.y) * alpha });
        let df = (p.facing - a.facing) % (2 * Math.PI);
        if (df > Math.PI) df -= 2 * Math.PI;
        if (df < -Math.PI) df += 2 * Math.PI;
        sim.set(p.id, { x: q.x, z: q.z, heading: yawOf(a.facing + df * alpha, 0) });
        shown.set(p.id, last.get(p.id) ?? sim.get(p.id)!);
      }
      const held = contacts.update(curr, 1 / FPS, shown, sim);
      const inPair = new Map(contacts.playing().flatMap((r) => r.held.map((id) => [id, r.kind] as const)));
      const row: DrawnSnap['gaps'][number] = [];
      for (const p of curr.players) {
        const s = sim.get(p.id)!, h = held.get(p.id), r = h ? h.root : s;
        last.set(p.id, r);
        row.push({ id: p.id, yd: Math.hypot(r.x - s.x, r.z - s.z) / YARD_M, held: inPair.has(p.id), kind: inPair.get(p.id) ?? (h ? 'clear' : null), phase: curr.phase });
      }
      out.gaps.push(row);
      for (const r of (contacts as unknown as { runs: { c: { kind: string; aId: string; bId: string }; t: number; pair: { loop: boolean; align: { x: number; z: number }; delayB: number; contactS?: number } }[] }).runs) {
        if (r.pair.loop || !['tackle', 'truck', 'broken'].includes(r.c.kind)) continue;
        let h = hitOf.get(r);
        if (!h) hitOf.set(r, (h = { kind: r.c.kind + ((r.c as { dive?: boolean }).dive ? ':dive' : '') + ((r.c as { sack?: boolean }).sack ? ':sack' : ''), gapM: [], bS: r.pair.delayB, contactS: r.pair.contactS ?? 0 }));
        const a = last.get(r.c.aId), b = last.get(r.c.bId);
        if (a && b) h.gapM.push(Math.hypot(a.x - b.x, a.z - b.z) - Math.hypot(r.pair.align.x, r.pair.align.z));
      }
      // The ball as World.placeBall draws it: in a downed carrier's hand (here his hips at rest, his root before), in the arm, or the sim's.
      const downed = contacts.downedCarrier();
      const cid = curr.ball.carrierId;
      if (downed && (curr.ball.status === 'dead' || curr.ball.carrierId === downed)) {
        // No bones here: the ball lies at his hips at the clip's end, at his root before.
        const run = (contacts as unknown as { runs: { c: { bId: string; holds: string }; t: number; pair: { duration: number; rest(w: 'b'): Root2 } }[] }).runs.find((x) => x.c.bId === downed && x.c.holds === 'both');
        const r = last.get(downed)!, end = run?.pair.rest('b');
        ballDrawn = run && end && run.t >= run.pair.duration ? { x: end.x, z: end.z } : { x: r.x, z: r.z };
      } else if (cid && curr.ball.status === 'held') {
        const r = last.get(cid)!;
        ballDrawn = { x: r.x + Math.sin(r.heading) * CARRY.fwd + Math.cos(r.heading) * CARRY.side, z: r.z + Math.cos(r.heading) * CARRY.fwd - Math.sin(r.heading) * CARRY.side };
      } else ballDrawn = w(curr.ball.pos); // In the air or dead with no pile: where the sim has it.
    }
    const ballSim = w(curr.ball.pos);
    const gap = ballDrawn ? { along: Math.abs(ballDrawn.z - ballSim.z) / YARD_M, total: Math.hypot(ballDrawn.x - ballSim.x, ballDrawn.z - ballSim.z) / YARD_M } : null;
    if (curr.phase === 'resolved' && prev.phase !== 'resolved') {
      out.whistle = gap;
      if (td && scorer) {
        const r = last.get(scorer)!;
        out.td = { rootShort: (goalZ - r.z) / YARD_M, ballShort: ballDrawn ? (goalZ - ballDrawn.z) / YARD_M : NaN, restRootShort: NaN, restBallShort: NaN, spotShort: (goalZ - w(final.ball.pos).z) / YARD_M };
      }
    }
    if (k === views.length + extra - 1) {
      out.rest = gap;
      if (out.td && scorer) {
        const r = last.get(scorer)!;
        out.td.restRootShort = (goalZ - r.z) / YARD_M;
        out.td.restBallShort = ballDrawn ? (goalZ - ballDrawn.z) / YARD_M : NaN;
      }
    }
  }
  out.hits = [...hitOf.values()];
  return out;
}
