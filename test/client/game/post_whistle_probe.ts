/**
 * The post-whistle probe (B1): every non-kick snap of the first logged league game, replayed (`replayReel`) and drawn at
 * 60 fps the way `World.frame` draws it: each man's sim root (`toWorld`, `yawOf`), the paired contacts (`Contacts` with the
 * real kit's clips, `kitContact`), what he was shown last frame. Per frame it records every man's sim and drawn root, so a
 * test can read how far a man moves in one frame and how far he is drawn from where the sim has him. No three.js.
 */
import { renderView, type RenderView } from '../../../engine/src';
import { footballMotionTable } from '3d_engine/kits/football/motions.js';
import motionsMeta from '../../../vendor/3d_engine/kits/football/assets/players/motions.json';
import { isKickRow, type Warehouse } from '../../../src/league';
import { replayReel } from '../../../src/game/replay_reel';
import { toWorld, yawOf } from '../../../src/game';
import { Contacts } from '../../../src/client/game/contact';
import { kitContact } from '../../../src/client/game/kit_contact';
import type { PlayerKit, Root2 } from '../../../src/client/game/players';

const SIZE = { widthYds: 53.3, totalYds: 120 };
const YARD_M = 0.9144;
const FPS = 60;
/** The screen keeps drawing a dead ball after the last state: this long (s), long enough for the longest get-up. */
export const HOLD_S = 4;

const TABLE = footballMotionTable(motionsMeta);
const CLIP_SEC: Record<string, number> = Object.fromEntries(Object.entries(TABLE.clips).map(([k, c]) => [k, c.duration]));
const KIT = { name: 'probe', contact: kitContact(motionsMeta, CLIP_SEC) } as unknown as PlayerKit;

export interface ProbeFrame {
  /** Seconds since the whistle (negative before). */
  sinceWhistleS: number;
  phase: RenderView['phase'];
  sim: Map<string, Root2>;
  /** His figure's root. */
  drawn: Map<string, Root2>;
  /** His body's place where it differs from the root (lying, getting up): the root under his hips. */
  at: Map<string, Root2>;
  /** Who a contact holds this frame, and the stage he is in (`Contacts.stages`; empty where the Contacts has none). */
  held: Map<string, string>;
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Play row `i` of `wh` through the screen's per-frame draw; frames from the snap on. */
export function probePlay(wh: Warehouse, i: number, kit: PlayerKit = KIT): ProbePlay {
  const reel = replayReel(wh, i);
  const views = reel.views, cfg = reel.config, offense = reel.offense;
  const contacts = new Contacts(kit);
  const last = new Map<string, Root2>();
  const frames: ProbeFrame[] = [];
  const n = Math.round((cfg.sim.tickMs / 1000) * FPS);
  let whistleS: number | null = null;
  const draw = (prev: RenderView, curr: RenderView, alpha: number, tS: number) => {
    const byId = new Map(prev.players.map((p) => [p.id, p]));
    const sim = new Map<string, Root2>(), shown = new Map<string, Root2>();
    for (const p of curr.players) {
      const a = byId.get(p.id) ?? p;
      const q = toWorld({ x: lerp(a.pos.x, p.pos.x, alpha), y: lerp(a.pos.y, p.pos.y, alpha) }, 0, offense, SIZE, YARD_M);
      let df = (p.facing - a.facing) % (2 * Math.PI);
      if (df > Math.PI) df -= 2 * Math.PI;
      if (df < -Math.PI) df += 2 * Math.PI;
      sim.set(p.id, { x: q.x, z: q.z, heading: yawOf(a.facing + df * alpha, offense) });
      shown.set(p.id, last.get(p.id) ?? sim.get(p.id)!);
    }
    const spotW = curr.ball.status === 'dead' ? toWorld(curr.ball.pos, 0, offense, SIZE, YARD_M) : null;
    const held = curr.phase !== 'presnap' ? contacts.update(curr, 1 / FPS, shown, sim, spotW ? { x: spotW.x, z: spotW.z } : null) : new Map();
    const drawn = new Map<string, Root2>(), at = new Map<string, Root2>();
    for (const p of curr.players) {
      const h = held.get(p.id), r = h ? h.root : sim.get(p.id)!;
      // His drawn place is where his body is: the root under his hips when he lies (the figure's root sits a hip's width off it).
      drawn.set(p.id, r);
      if (h?.at) at.set(p.id, h.at);
      last.set(p.id, r);
    }
    if (curr.phase === 'resolved' && whistleS === null) whistleS = tS;
    frames.push({ sinceWhistleS: whistleS === null ? -1 : tS - whistleS, phase: curr.phase, sim, drawn, at, held: contacts.stages?.() ?? new Map() });
  };
  let t = 0;
  for (let k = reel.snap; k < views.length; k++) {
    const prev = views[k - 1]!, curr = views[k]!;
    for (let f = 1; f <= n; f++, t += 1 / FPS) draw(prev, curr, f / n, t);
  }
  const end = views[views.length - 1]!;
  for (let f = 0; f < HOLD_S * FPS; f++, t += 1 / FPS) draw(end, end, 1, t);
  const tackles = views.flatMap((v) => v.events).filter((e) => e.type === 'tackle') as { type: 'tackle'; carrierId: string; tacklerId: string }[];
  const first = tackles[0];
  return { frames, pile: first ? { carrierId: first.carrierId, tacklerIds: [...new Set(tackles.map((e) => e.tacklerId))] } : null };
}

export interface ProbePlay {
  frames: ProbeFrame[];
  /** The tackle that ended the play, from the engine's events: the carrier and his tacklers (null: no tackle). */
  pile: { carrierId: string; tacklerIds: string[] } | null;
}

/** Every non-kick row of `wh`. */
export const snapRows = (wh: Warehouse): number[] => wh.plays.map((_, i) => i).filter((i) => !isKickRow(wh.plays[i]!));
