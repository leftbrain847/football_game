/**
 * The defense takes away your men (lane AD, docs/decisions/next_ad.md; numbers in config/next/ad_men.ts). It keeps count
 * of who you throw to and how often your passer runs. Throw to the same spot again and again and some snaps it doubles
 * him: the safety on his side plays over him and a spare backer sinks under him, so the other side is a man short. Run
 * with the passer and a backer spies him, so the hooks are.
 *
 * Built only from the coach's jobs the engine has (`defense.duties`, `defense.areas`). Pure and seeded. It sees the film,
 * the call and how you line up, never the play.
 */
import { techniquesOf } from '../../config/defense';
import type { LayeredConfig, ResolvedConfig } from '../../config/game';
import type { ReceiverSlot } from '../../config/plays';
import * as det from '../../math/det';
import type { DeepPartial } from '../../math/merge';
import { drawer } from '../../math/rng';
import { createPlay, type PlaySetup } from '../createPlay';
import { slotsOf } from '../playbook';
import { compareIds, type Stone } from '../state';
import { rushersOf } from '../trenches';
import type { AdSnap } from './ad_learn';

export interface AdMen {
  id: 'double' | 'spy';
  /** The spot doubled. */
  slot?: ReceiverSlot;
  layer: DeepPartial<LayeredConfig>;
}

/** What the film says about your men: the spot you throw to most and its share, and how often the passer runs. */
export interface AdMenRead {
  slot: ReceiverSlot | null;
  share: number;
  throws: number;
  runs: number;
  runShare: number;
}

const ramp = (v: number, from: number, full: number): number => Math.max(0, Math.min(1, (v - from) / Math.max(1e-6, full - from)));
const r1 = (v: number): number => Math.round(v * 100) / 100 + 0;

export function adMenRead(film: readonly AdSnap[], config: ResolvedConfig): AdMenRead {
  const M = config.next.ad.men, drops = film.filter((s) => s.kind !== 'run').slice(-M.window);
  const by = new Map<ReceiverSlot, { w: number; n: number }>();
  let thrown = 0, all = 0, ran = 0, runs = 0;
  drops.forEach((s, i) => {
    const w = det.pow(0.5, (drops.length - 1 - i) / M.halfLifeSnaps);
    all += w;
    if (s.ran) { ran += w; runs++; }
    if (!s.to) return;
    thrown += w;
    const b = by.get(s.to) ?? { w: 0, n: 0 };
    by.set(s.to, { w: b.w + w, n: b.n + 1 });
  });
  let slot: ReceiverSlot | null = null, best = { w: 0, n: 0 };
  for (const [k, b] of by) if (b.w > best.w) { slot = k; best = b; }
  return { slot, share: slot ? (best.w + M.double.priorThrows / 5) / (thrown + M.double.priorThrows) : 0, throws: best.n, runs, runShare: all > 0 ? ran / (all + 1) : 0 };
}

/** The jobs it hands out on this snap, or null: nothing to take away, not this time, or the call has nobody spare. */
export function adMen(film: readonly AdSnap[], config: ResolvedConfig, setup: PlaySetup): AdMen | null {
  const M = config.next.ad.men;
  if (!config.next.ad.enabled || !M.enabled || config.formation.defenseSpots !== null || Object.keys(config.defense.duties).length > 0) return null;
  const read = adMenRead(film, config), rand = drawer((setup.seed ^ M.salt) >>> 0), t = techniquesOf(config, config.defense.coverage);
  if (t.runBlitz || t.tampa || t.poach) return null;
  const spyRoll = rand(), doubleRoll = rand();
  const wantSpy = read.runs >= M.spy.minRuns && M.spy.shells.includes(t.shell) && spyRoll < M.spy.maxChance * ramp(read.runShare, M.spy.from, M.spy.full);
  const wantDouble = read.slot !== null && read.throws >= M.double.minThrows && M.double.shells.includes(t.shell) && doubleRoll < M.double.maxChance * ramp(read.share, M.double.from, M.double.full);
  if (!wantSpy && !wantDouble) return null;
  const state = createPlay(config, setup), rush = new Set(rushersOf(state, config)), cx = state.spotX;
  const spare = (role: Stone['role'], x: number) => state.disks.filter((d) => d.side === 'defense' && d.role === role && !rush.has(d.id)).sort((a, b) => Math.abs(a.home.x - x) - Math.abs(b.home.x - x) || compareIds(a.id, b.id));
  if (wantSpy) {
    const lb = spare('LB', cx)[0];
    if (lb) return { id: 'spy', layer: { defense: { duties: { [lb.id]: { kind: 'watch' } } } } };
  }
  if (!wantDouble) return null;
  const slots = slotsOf(state), him = state.disks.find((d) => d.side === 'offense' && slots[d.id] === read.slot);
  if (!him) return null;
  const D = M.double, inside = (yds: number) => r1(him.home.x - cx + (him.home.x < cx ? yds : him.home.x > cx ? -yds : 0));
  const safeties = spare('S', him.home.x);
  // Cover 1's other safety has a man of his own: only the free one (the deepest) can go.
  const over = t.shell === 'cover1' ? [...safeties].sort((a, b) => b.home.y - a.home.y || Math.abs(a.home.x - cx) - Math.abs(b.home.x - cx) || compareIds(a.id, b.id))[0] : safeties[0];
  if (!over) return null;
  const under = t.shell === 'zone' || t.shell === 'cover3' ? spare('LB', him.home.x)[0] : undefined;
  return {
    id: 'double',
    slot: read.slot!,
    layer: {
      defense: {
        duties: { [over.id]: { kind: 'cover', area: 'adOver' }, ...(under ? { [under.id]: { kind: 'cover', area: 'adUnder' } } : {}) },
        areas: { adOver: { x: inside(D.over.insideYds), y: D.over.depthYds, deep: true }, ...(under ? { adUnder: { x: inside(D.under.insideYds), y: D.under.depthYds, deep: false } } : {}) },
      },
    },
  };
}
