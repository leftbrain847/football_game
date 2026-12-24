/**
 * Lane AN: what the bodies do once the whistle's pile has played out. The men get up in turn, last on first, each from
 * where he lies; the defenders near a big hit or a sack, and the scorer's nearest teammates, celebrate for a moment.
 * It fills whatever time the screen gives before the next line-up and never asks for more (`Contacts.endingLeftS` is
 * unchanged). Only with `ContactPickConfig.next.enabled`. Presentation only.
 */
import type { RenderView } from '../../../engine/src';
import type { ContactNextConfig } from '../../game/contact_next_config';
import type { Held } from './contact';
import type { Root2 } from './players';

/** A man on the ground when the pile has settled: where his root is once it is under his hips, and how he lies. */
export interface Lying { id: string; at: Root2; up: string; upS: number }

/**
 * Each man's place in line and what he plays `t` s after the pile settled: null while he still lies there. The last man
 * on is first up; `men` is bottom to top.
 */
export function upAt(k: number, men: number, t: number, upS: number, W: ContactNextConfig['whistle']): { stage: 'lying' | 'up' | 'stood'; rate: number; inS: number } {
  const start = W.lieS + (men - 1 - k) * W.eachS, rate = Math.max(W.upRate, upS / W.upMaxS);
  return { stage: t < start ? 'lying' : t < start + upS / rate ? 'up' : 'stood', rate, inS: Math.max(0, t - start) };
}

export function placeUp(men: readonly Lying[], t: number, W: ContactNextConfig['whistle'], out: Map<string, Held>): void {
  men.forEach((m, k) => {
    const { stage, rate, inS } = upAt(k, men.length, t, m.upS, W), lay = out.get(m.id)?.root;
    if (stage === 'lying') return;
    // His clip had carried his hips off his root; the get-up starts over it. The root goes under him as the one fades into
    // the other (3d_engine blends the two evenly over the clip's own fade), so his body stays where it lies.
    const w = Math.min(1, inS / Math.max(1e-6, W.fadeS)), at = lay && w < 1 ? { x: lay.x + (m.at.x - lay.x) * w, z: lay.z + (m.at.z - lay.z) * w, heading: m.at.heading } : m.at;
    out.set(m.id, { root: at, force: stage === 'up' ? { action: m.up, rate } : { action: 'idle' } });
  });
}

/** Who celebrates, and from when (s after the whistle). */
export interface Cheer { id: string; fromS: number }

/** The nearest `W.cheer.men` standing teammates of `heroId` within `W.cheer.yds`, one after the other. */
export function cheersFor(view: Pick<RenderView, 'players'>, heroId: string, taken: ReadonlySet<string>, W: ContactNextConfig['whistle']): Cheer[] {
  const hero = view.players.find((p) => p.id === heroId);
  if (!hero) return [];
  return view.players
    .filter((p) => p.side === hero.side && p.id !== heroId && !taken.has(p.id))
    .map((p) => ({ id: p.id, d: Math.hypot(p.pos.x - hero.pos.x, p.pos.y - hero.pos.y) }))
    .filter((x) => x.d <= W.cheer.yds)
    .sort((a, b) => a.d - b.d || (a.id < b.id ? -1 : 1))
    .slice(0, W.cheer.men)
    .map((x, i) => ({ id: x.id, fromS: W.cheer.fromS + i * W.cheer.eachS }));
}
