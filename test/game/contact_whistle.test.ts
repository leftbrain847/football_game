/** Lane AN, after the whistle: the pile gets up last man on first, a beaten man stays up, and a big play is celebrated. */
import { describe, expect, it } from 'vitest';
import { renderView, type RenderView } from '../../engine/src';
import motionsMeta from '../../vendor/3d_engine/kits/football/assets/players/motions.json';
import { toWorld, yawOf } from '../../src/game';
import { DEFAULT_CONTACT_NEXT, withNextWhistle } from '../../src/game/contact_next';
import { isKickRow, replayPlay } from '../../src/league';
import { Contacts, type Held } from '../../src/client/game/contact';
import { cheersFor, placeUp, upAt, type Lying } from '../../src/client/game/contact_whistle';
import { kitContact } from '../../src/client/game/kit_contact';
import type { PlayerKit, Root2 } from '../../src/client/game/players';
import { CLIP_SEC } from './move_anim_harness';
import { loggedGames } from './run_precision_measure';

const W = DEFAULT_CONTACT_NEXT.whistle, SIZE = { widthYds: 53.3, totalYds: 120 }, YARD_M = 0.9144, DT = 1 / 60;
const kit = { name: 'real', contact: kitContact(motionsMeta, CLIP_SEC) } as unknown as PlayerKit;

/** Nobody standing by a pile should move faster than a brisk walk. */
const WALK_MPS = 3;

/** Plays play `i`, then holds its last view for `holdS`: every frame's bodies, and how fast anyone standing by moves after the whistle (m/s). */
function film(i: number, on: boolean, holdS = 5) {
  const views: RenderView[] = [];
  replayPlay(wh, i, { each: (s, c) => { views.push(renderView(s, c)); } });
  const c = new Contacts(kit, withNextWhistle(on)), last = new Map<string, Root2>();
  let held = new Map<string, Held>();
  const left: number[] = [], acts: Map<string, string>[] = [];
  let near = 0;
  const frame = (v: RenderView, over = false) => {
    const sim = new Map(v.players.map((p) => { const q = toWorld(p.pos, 0, 0, SIZE, YARD_M); return [p.id, { x: q.x, z: q.z, heading: yawOf(p.facing, 0) }]; }));
    held = c.update(v, DT, new Map([...sim].map(([id, s]) => [id, last.get(id) ?? s])), sim);
    const inIt = new Set(c.playing().flatMap((r) => r.held));
    for (const [id, s] of sim) {
      const r = held.get(id)?.root ?? s, w = last.get(id);
      if (over && w && !inIt.has(id)) near = Math.max(near, Math.hypot(r.x - w.x, r.z - w.z) / DT);
      last.set(id, r);
    }
    left.push(c.endingLeftS());
    acts.push(new Map([...held].flatMap(([id, h]) => (h.force ? [[id, h.force.action] as const] : []))));
  };
  for (const v of views) for (let f = 0; f < 3; f++) frame(v);
  const ended = c.playing().find((r) => r.kind === 'tackle');
  for (let t = 0; t < holdS; t += DT) frame(views.at(-1)!, t > 0.5); // a lean before the hit eases back out first
  return { ended, near, acts, left, last: new Map(last), view: views.at(-1)! };
}
const wh = loggedGames(1)[0]!;
const plays = wh.plays.map((_, i) => i).filter((i) => !isKickRow(wh.plays[i]!)).slice(0, 40);

describe('getting up', () => {
  it('the last man on is first up, each in turn, and everyone ends on his feet', () => {
    const ups = [0, 1, 2].map((k) => { let t = 0; while (upAt(k, 3, t, 3.4, W).stage === 'lying') t += 0.01; return t; });
    expect(ups[2]!).toBeLessThan(ups[1]!);
    expect(ups[1]!).toBeLessThan(ups[0]!);
    for (const k of [0, 1, 2]) expect(upAt(k, 3, 5, 4.4, W).stage).toBe('stood');
  });
  it('his root goes under him over the clip\'s own fade, not at once', () => {
    const men: Lying[] = [{ id: 'a', at: { x: 1, z: 0, heading: 0 }, up: 'get_up', upS: 3.4 }], at = (t: number) => {
      const out = new Map<string, Held>([['a', { root: { x: 0, z: 0, heading: 0 }, force: { action: 'tk_front' } }]]);
      placeUp(men, t, W, out);
      return out.get('a')!;
    };
    expect(at(W.lieS - 0.01).force!.action).toBe('tk_front');
    expect(at(W.lieS + W.fadeS / 2).root.x).toBeCloseTo(0.5, 6);
    expect(at(W.lieS + W.fadeS + 0.01)).toEqual({ root: men[0]!.at, force: { action: 'get_up', rate: Math.max(W.upRate, 3.4 / W.upMaxS) } });
  });
  it('over seeded plays: with it on the pile stands up, off it lies as it did, and neither waits longer for the next play', () => {
    let stood = 0;
    for (const i of plays) {
      const on = film(i, true);
      if (!on.ended) continue;
      const off = film(i, false);
      const end = on.acts.at(-1)!, was = off.acts.at(-1)!;
      for (const id of on.ended.held) { expect(end.get(id), `${i} ${id}`).toBe('idle'); stood++; }
      expect(was.get(on.ended.bId)).not.toBe('idle');
      // a big hit's own clip may run a little longer or shorter than the plain tackle's: never by much
      const waits = (l: number[]) => l.filter((x) => x > 0).length * DT;
      expect(waits(on.left)).toBeLessThan(waits(off.left) + 0.25);
    }
    expect(stood).toBeGreaterThan(20);
  }, 120_000);
});

describe('men standing by', () => {
  it('nobody is shoved along by the pile getting up, and a man who got up never starts to fall again', () => {
    let ups = 0;
    for (const i of plays) {
      const on = film(i, true);
      expect(on.near, `${i}`).toBeLessThan(WALK_MPS);
      const up = new Set<string>(), from = on.acts.length - Math.round(5 / DT);
      on.acts.forEach((a, k) => {
        for (const [id, act] of a) {
          if (act.startsWith('get_up')) up.add(id);
        }
        // once up after the whistle he always has something of ours to play: his own pick could be the fall again
        if (k > from) for (const id of up) { ups++; expect(a.get(id), `${i} ${id} ${k}`).toBeDefined(); }
      });
    }
    expect(ups).toBeGreaterThan(100);
  }, 120_000);
});

describe('celebrating', () => {
  it('the nearest teammates, one after the other, nobody already in the pile and nobody far off', () => {
    const p = (id: string, side: string, x: number) => ({ id, side, pos: { x, y: 0 }, vel: { x: 0, y: 0 } });
    const view = { players: [p('hero', 'defense', 0), p('near', 'defense', 2), p('pile', 'defense', 1), p('foe', 'offense', 1), p('mid', 'defense', 5), p('third', 'defense', 6), p('far', 'defense', 30)] } as unknown as RenderView;
    expect(cheersFor(view, 'hero', new Set(['pile']), W)).toEqual([{ id: 'near', fromS: W.cheer.fromS }, { id: 'mid', fromS: W.cheer.fromS + W.cheer.eachS }]);
    expect(cheersFor(view, 'nobody', new Set(), W)).toEqual([]);
  });
  it('happens after some plays and not most of them, and never with it off', () => {
    const cheered = (on: boolean) => plays.filter((i) => film(i, on, 2).acts.some((a) => [...a.values()].includes('celebrate'))).length;
    const n = cheered(true);
    expect(n).toBeGreaterThan(0);
    expect(n).toBeLessThan(plays.length / 2);
    expect(cheered(false)).toBe(0);
  }, 120_000);
});
