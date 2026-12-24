/**
 * Lane AN, blocks: seeded plays drawn as `FieldPlay.frame` draws them (the sim's roots, `Contacts` with the game's own
 * adapter and 3d_engine's real block pairs, no three.js), for the tests and the foot-slide measure.
 */
import { renderView, type PlayState, type RenderView, type ResolvedConfig } from '../../engine/src';
import motionsMeta from '../../vendor/3d_engine/kits/football/assets/players/motions.json';
import { toWorld, yawOf } from '../../src/game';
import { withNextContacts } from '../../src/game/contact_next';
import { DEFAULT_CONTACT_PICK } from '../../src/game/motion_pick';
import { Contacts, type Held } from '../../src/client/game/contact';
import { kitContact } from '../../src/client/game/kit_contact';
import type { PlayerKit, Root2 } from '../../src/client/game/players';
import { isKickRow, replayPlay } from '../../src/league';
import { CLIP_SEC } from './move_anim_harness';
import { loggedGames } from './run_precision_measure';

export const SIZE = { widthYds: 53.3, totalYds: 120 };
export const YARD_M = 0.9144;
export const DT = 1 / 60;
const KIT = { name: 'blocks', contact: kitContact(motionsMeta, CLIP_SEC) } as unknown as PlayerKit;

export function playViews(games = 1, seed = 2027): RenderView[][] {
  const out: RenderView[][] = [];
  for (const wh of loggedGames(games, seed))
    wh.plays.forEach((p, i) => {
      if (isKickRow(p)) return;
      const views: RenderView[] = [];
      replayPlay(wh, i, { each: (s: PlayState, c: ResolvedConfig) => { views.push(renderView(s, c)); } });
      out.push(views);
    });
  return out;
}

export interface BlockFrame {
  view: RenderView;
  sim: Map<string, Root2>;
  drawn: Map<string, Root2>;
  held: Map<string, Held>;
  playing: ReturnType<Contacts['playing']>;
  dragging: ReturnType<Contacts['dragging']>;
}

/** One play, 60 frames a second, `extraS` past its last tick; `each` sees every frame. */
export function drawPlay(views: readonly RenderView[], on: boolean, each: (f: BlockFrame) => void, extraS = 0): void {
  const c = new Contacts(KIT, on ? withNextContacts(true) : DEFAULT_CONTACT_PICK);
  const last = new Map<string, Root2>();
  const tickMs = views.length > 1 ? views[1]!.timeMs - views[0]!.timeMs || 50 : 50;
  const per = Math.max(1, Math.round(tickMs / 1000 / DT));
  const frames = (views.length - 1) * per + Math.round(extraS / DT);
  for (let f = 0; f <= frames; f++) {
    const u = f / per, k = Math.min(views.length - 1, Math.ceil(u)), prev = views[Math.max(0, k - 1)]!, view = views[k]!;
    if (view.phase === 'presnap') continue;
    const alpha = u >= views.length - 1 ? 1 : u - (k - 1);
    const was = new Map(prev.players.map((p) => [p.id, p]));
    const sim = new Map(view.players.map((p) => {
      const a = was.get(p.id) ?? p;
      const q = toWorld({ x: a.pos.x + (p.pos.x - a.pos.x) * alpha, y: a.pos.y + (p.pos.y - a.pos.y) * alpha }, 0, 0, SIZE, YARD_M);
      return [p.id, { x: q.x, z: q.z, heading: yawOf(p.facing, 0) }];
    }));
    const held = c.update(view, DT, new Map([...sim].map(([id, s]) => [id, last.get(id) ?? s])), sim);
    for (const [id, s] of sim) last.set(id, held.get(id)?.root ?? s);
    each({ view, sim, drawn: last, held, playing: c.playing(), dragging: c.dragging() });
  }
}
