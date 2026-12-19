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
 */
import { describe, expect, it } from 'vitest';
import type { SimEvent } from '../../engine/src';
import { renderView, type PlayState, type ResolvedConfig } from '../../engine/src';
import { DEFAULT_CONTACT_PICK as C, DEFAULT_CONTACT_TIMING as T, toWorld, yawOf, type ContactBody } from '../../src/game';
import { Contacts } from '../../src/client/game/contact';
import { kitContact } from '../../src/client/game/kit_contact';
import type { PlayerKit, Root2 } from '../../src/client/game/players';
import motionsMeta from '../../vendor/3d_engine/kits/football/assets/players/motions.json';
import { isKickRow, replayPlay } from '../../src/league';
import { CLIP_SEC } from './move_anim_harness';
import { loggedGames } from './run_precision_measure';

const FPS = 60, yardM = C.yardM, up = Math.PI / 2;
/** The per-frame cap: the fastest the screen eases a drawn man anywhere (`catchUpMps`), per 60 fps frame. */
const CAP_M = T.catchUpMps / FPS;
/** Where a downed carrier's ball hand is, off his root in his own frame (m): a stand-in for the kit's bones (`World` sets `handOf` from the figure). */
const HAND = { fwd: 0.3, side: -0.25 };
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

describe('the whistle pile is not slid onto the spot', () => {
  const body = (id: string, x: number, y: number, facing: number, mps: number, side: 'offense' | 'defense', action: string): ContactBody =>
    ({ id, pos: { x, y }, facing, vel: { x: (Math.cos(facing) * mps) / yardM, y: (Math.sin(facing) * mps) / yardM }, side, action }) as ContactBody;
  const down: SimEvent = { type: 'ball_down', timeMs: 1000, result: { kind: 'run', outcome: 'gain', reason: 'tackle', points: 0, timeMs: 1000, yards: 3, yacYards: 0, targetId: 'rb', winnerId: 'rb', tacklerId: null, odds: null, missYds: null } as never };
  const w = (x: number, y: number): Root2 => ({ x: x * yardM, z: y * yardM, heading: 0 });
  /** A tackle at the whistle, the dead ball `ahead` yd from the carrier (null: no spot given), drawn 150 frames with the hand known. */
  const pile = (ahead: number | null) => {
    const c = new Contacts(KIT);
    const view = { timeMs: 1000, tick: 20, phase: 'resolved', players: [body('rb', 25, 50, up, 6, 'offense', 'down'), body('lb', 25, 51.5, -up, 3, 'defense', 'tackle')], events: [{ type: 'tackle', tacklerId: 'lb', carrierId: 'rb', timeMs: 1000, yards: 3 }, down], ball: { carrierId: null, status: 'dead', pos: { x: 25, y: 50 + (ahead ?? 0) } } } as never;
    const sim = new Map([['rb', w(25, 50)], ['lb', w(25, 51.5)]]);
    const spot = ahead === null ? null : { x: 25 * yardM, z: (50 + ahead) * yardM };
    const frames: Map<string, Root2>[] = [], off: number[] = [];
    let held = new Map<string, { root: Root2 }>();
    setHand(c, (id) => (id === 'rb' && held.get('rb') ? handAt(held.get('rb')!.root) : null));
    // The spot as the screen used to pass it (a 5th argument); a Contacts without it ignores it.
    const update = c.update.bind(c) as (...a: unknown[]) => Map<string, { root: Root2 }>;
    for (let k = 0; k < 150; k++) {
      held = update(view, 1 / FPS, new Map([...sim].map(([id, r]) => [id, held.get(id)?.root ?? r])), sim, spot);
      frames.push(new Map([...held].map(([id, h]) => [id, h.root])));
      const run = (c as unknown as Runs).runs[0]!;
      off.push(Math.max(...['rb', 'lb'].map((id) => offClip(run, id, held.get(id)!.root))));
    }
    return { frames, off, duration: (c as unknown as Runs).runs[0]!.pair.duration };
  };

  it('the spot moves nobody: the pile is drawn the same wherever the ball was spotted', () => {
    const plain = pile(null);
    for (const ahead of [0, 1.5, -0.8]) {
      const p = pile(ahead);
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
      const p = pile(ahead);
      expect(p.frames.length).toBeGreaterThan(Math.ceil(p.duration * FPS) + 30);
      p.off.forEach((m, k) => expect(m, `frame ${k}, spot ${ahead} yd ahead`).toBeLessThan(1e-9));
    }
  });
});

/** Every pile of one logged league game drawn as `World.frame` draws it, the carrier's hand known (`HAND`). */
function measurePiles() {
  const wh = loggedGames(1)[0]!;
  let piles = 0, frames = 0, overCap = 0, maxExtra = 0, maxOffClip = 0;
  for (let i = 0; i < wh.plays.length; i++) {
    if (isKickRow(wh.plays[i]!)) continue;
    const st: PlayState[] = [];
    let cfg: ResolvedConfig | null = null;
    replayPlay(wh, i, { each: (s, c) => { st.push(s); cfg = c; } });
    const config = cfg! as ResolvedConfig;
    const size = { widthYds: config.sport.field.widthYds, totalYds: config.sport.field.lengthYds + 2 * config.sport.field.endZoneYds };
    const at = (p: { x: number; y: number }) => toWorld(p, 0, 0, size, yardM);
    const views = st.map((s) => renderView(s, config));
    const contacts = new Contacts(KIT), last = new Map<string, Root2>();
    setHand(contacts, (id) => (last.get(id) ? handAt(last.get(id)!) : null));
    const update = contacts.update.bind(contacts) as (...a: unknown[]) => Map<string, { root: Root2 }>;
    const n = Math.round((config.sim.tickMs / 1000) * FPS), extra = Math.ceil(3000 / config.sim.tickMs);
    let pileIds: string[] | null = null;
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
        const held = update(curr, 1 / FPS, shown, sim, sp ? { x: sp.x, z: sp.z } : null);
        const run = (contacts as unknown as Runs).runs.find((r) => r.c.holds === 'both' && !r.pair.loop);
        if (curr.phase === 'resolved' && run && !pileIds) { pileIds = run.members.map((m) => m.id); piles++; }
        for (const p of curr.players) {
          const r = held.get(p.id)?.root ?? sim.get(p.id)!, before = last.get(p.id);
          const m = run && !run.pair.follow ? run.members.find((x) => x.id === p.id) : undefined;
          const clip = m ? run!.pair.place(run!.t, run!.start)[m.who] : undefined, clipBefore = clipWas.get(p.id);
          if (before && clip && clipBefore && pileIds?.includes(p.id) && curr.phase === 'resolved') {
            // His move this frame beyond what the tackle animation itself moved him (the fall carries a running man on).
            const extra = Math.hypot(r.x - before.x - (clip.x - clipBefore.x), r.z - before.z - (clip.z - clipBefore.z));
            frames++;
            maxExtra = Math.max(maxExtra, extra);
            if (extra > CAP_M + 1e-9) overCap++;
            maxOffClip = Math.max(maxOffClip, offClip(run!, p.id, r));
          }
          if (clip) clipWas.set(p.id, clip);
          else clipWas.delete(p.id);
          last.set(p.id, r);
        }
      }
    }
  }
  return { piles, frames, overCap, maxExtra, maxOffClip };
}

describe('logged league snaps: after the whistle the pile plays out its clip and stays', () => {
  it(`every pile man is where the tackle animation puts him, and none moves more than ${CAP_M.toFixed(3)} m (catchUpMps) in one frame beyond it`, () => {
    const m = measurePiles();
    expect(m.piles).toBeGreaterThan(50);
    expect(m.frames).toBeGreaterThan(10000);
    expect(m.maxOffClip, `pile men drawn up to ${m.maxOffClip.toFixed(3)} m off their clip`).toBeLessThan(1e-9);
    expect(m.overCap, `${m.overCap} pile frames over the cap beyond the clip (max ${m.maxExtra.toFixed(3)} m)`).toBe(0);
  }, 300_000);
});
