/**
 * The defense takes away your favourite receiver (lane AD, docs/decisions/next_ad.md; numbers in config/next/ad_men.ts).
 * It keeps count of who you throw to. Go to the same spot again and again and some zone snaps the man across from him
 * goes with him wherever he goes, so the zone behind is a man short: throw to somebody else.
 *
 * Only the coach's job the engine has (`defense.duties`, `guard`), and only by a man the call plays underneath: a deep
 * man who left would give up the long ball. Pure and seeded. It sees the film, the call and how you line up, never the play.
 */
import { techniquesOf } from '../../config/defense';
import type { LayeredConfig, ResolvedConfig } from '../../config/game';
import type { AdMenConfig } from '../../config/next/ad_men';
import type { ReceiverSlot } from '../../config/plays';
import * as det from '../../math/det';
import type { DeepPartial } from '../../math/merge';
import { drawer } from '../../math/rng';
import { assignCoverage } from '../../policies/coverageDefense';
import { createPlay, type PlaySetup } from '../createPlay';
import { observedAt } from '../observe';
import { slotsOf, strongSideOf } from '../playbook';
import { compareIds } from '../state';
import type { AdSnap } from './ad_learn';

/** The spot taken away, and the layer that does it. */
export interface AdMen { slot: ReceiverSlot; layer: DeepPartial<LayeredConfig> }

/** Your favourite: his spot, his share of your throws, how many he has had, and the side of your formation they went to (the sum: + strong, − weak). */
export interface AdFavourite { slot: ReceiverSlot; share: number; throws: number; side: number }

/** The spot you throw to most, his share of your throws (held toward an even spread) and how many he has had. */
export function adFavourite(film: readonly AdSnap[], M: AdMenConfig): AdFavourite | null {
  const drops = film.filter((s) => s.kind !== 'run').slice(-M.window), by = new Map<ReceiverSlot, { w: number; n: number; side: number }>();
  let thrown = 0;
  drops.forEach((s, i) => {
    if (!s.to) return;
    const w = det.pow(0.5, (drops.length - 1 - i) / M.halfLifeSnaps), b = by.get(s.to) ?? { w: 0, n: 0, side: 0 };
    thrown += w;
    by.set(s.to, { w: b.w + w, n: b.n + 1, side: b.side + s.side });
  });
  let out: AdFavourite | null = null;
  for (const [slot, b] of by) {
    const share = (b.w + M.priorThrows / 5) / (thrown + M.priorThrows);
    if (!out || share > out.share) out = { slot, share, throws: b.n, side: b.side };
  }
  return out;
}

/** Who goes with him on this snap, or null: no favourite, not this time, or the call has nobody underneath to send. */
export function adMen(film: readonly AdSnap[], config: ResolvedConfig, setup: PlaySetup): AdMen | null {
  const M = config.next.ad.men;
  if (!config.next.ad.enabled || !M.enabled || config.formation.defenseSpots !== null || Object.keys(config.defense.duties).length > 0) return null;
  const t = techniquesOf(config, config.defense.coverage), fav = adFavourite(film, M);
  if (!fav || fav.throws < M.minThrows || t.runBlitz || !M.shells.includes(t.shell)) return null;
  const sure = Math.max(0, Math.min(1, (fav.share - M.from) / Math.max(1e-6, M.full - M.from)));
  if (drawer((setup.seed ^ M.salt) >>> 0)() >= M.maxChance * sure) return null;
  const state = createPlay(config, setup), slots = slotsOf(state), strong = strongSideOf(state);
  // Two men can share a spot's name (two slots, two tight ends): the one on the side those throws went to.
  const him = state.disks.filter((d) => d.side === 'offense' && slots[d.id] === fav.slot).sort((a, b) => (b.home.x - a.home.x) * strong * Math.sign(fav.side) || compareIds(a.id, b.id))[0];
  if (!him) return null;
  const jobs = assignCoverage(state, observedAt(state, 0), config), off = (d: { home: { x: number } }) => Math.abs(d.home.x - him.home.x);
  // Nearest across from him, rushers and safeties apart. If that man is deep in this call, it stays a zone.
  const man = state.disks.filter((d) => d.side === 'defense' && (d.role === 'CB' || d.role === 'LB') && jobs[d.id]).sort((a, b) => off(a) - off(b) || compareIds(a.id, b.id))[0];
  const job = man && jobs[man.id];
  if (!man || job?.type !== 'zone' || job.deep) return null;
  return { slot: fav.slot, layer: { defense: { duties: { [man.id]: { kind: 'guard', targetId: him.id } } } } };
}
