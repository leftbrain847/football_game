/**
 * Stamina (lane WX): the game's pool of each man's energy. Work is measured from what happened on the field, rest from
 * what happened between snaps, and the next snap gets its tired men as an engine layer (`next.wx.stamina.tired`).
 * The energy kept is as of the last whistle; reading it for a snap changes nothing, so a snap can be lined up again and
 * again (audibles, timeouts, the picker's cards). Pure: no DOM, no clock, no rolls.
 */
import type { DeepPartial, LayeredConfig, PlayState, ResolvedConfig, Team } from '../../../engine/src';
import type { NextStaminaConfig } from '../../../engine/src/config/next/wx_stamina';
import { diskParams } from '../../../engine/src/sim/diskParams';
import type { GameState, NextPlay } from '../session';

/** Who is in each engine slot, where the snap has franchise players. */
export type OnField = Readonly<Record<string, { id: string | number }>>;
/** What of a snap the pool reads. */
export type StaminaSnap = Pick<NextPlay, 'offense' | 'config'> & { onField: OnField };
/** What of the game the pool reads: which game, who has the ball, and what has happened to the clock. */
export type StaminaGame = Pick<GameState, 'seed' | 'drives' | 'hurry' | 'hurried' | 'gap'> & {
  series: Pick<GameState['series'], 'plays'>;
  clock?: { quarter: number; timeouts: readonly [number, number] } | null;
  /** A league game's own loop (src/league/match.ts): a hurried gap counts for whichever team has the ball, not only team 0 (you). */
  anyHurry?: boolean;
};

/** The game as the last snap found it: what the next gap is measured from. */
export interface StaminaMark {
  seed: number;
  plays: number;
  offense: Team;
  drives: [number, number];
  /**
   * A team whose new drive has had its rest but is not counted yet: a league game counts a drive that began in the gap
   * (the second half, overtime) only once its first snap is taken.
   */
  owed: Team | null;
  quarter: number | null;
  timeouts: number | null;
}

export interface StaminaPool {
  /** By man (`manKey`), 1 fresh to 0 spent, as of the last whistle. A man not here is fresh. */
  energy: Map<string, number>;
  mark: StaminaMark | null;
}

/** Work so far this snap, by engine slot, in sprinted yards (a heavier man's counts for more: `work.perLb`). */
export type WorkTally = Record<string, number>;

export const staminaPool = (): StaminaPool => ({ energy: new Map(), mark: null });

/** A man across snaps: his franchise id, else his team and slot (`0:o3`; the offense's index says whose slot it is). */
export function manKey(slot: string, offense: Team, onField: OnField): string {
  const p = onField[slot];
  if (p) return String(p.id);
  return `${slot.startsWith('o') ? offense : offense === 0 ? 1 : 0}:${slot}`;
}

const slotsOf = (config: ResolvedConfig): string[] => [
  ...Array.from({ length: config.formation.offenseCount }, (_, i) => `o${i}`),
  ...Array.from({ length: config.formation.defenseCount }, (_, i) => `d${i}`),
];

/** Add one tick's work (`prev` to `curr`) to the tally, which it changes and returns. */
export function addWork(tally: WorkTally, prev: PlayState, curr: PlayState, config: ResolvedConfig): WorkTally {
  if (prev === curr || prev.phase === 'resolved') return tally;
  const W = config.next.wx.stamina.work, dtS = config.sim.tickMs / 1000;
  const engaged = curr.line?.engagements;
  for (let i = 0; i < curr.disks.length; i++) {
    const d = curr.disks[i]!, was = prev.disks[i];
    if (!was || was.id !== d.id) continue;
    const dx = d.pos.x - was.pos.x, dy = d.pos.y - was.pos.y;
    const yds = Math.sqrt(dx * dx + dy * dy);
    let work = 0;
    if (yds > 0) work = yds * Math.min(1, yds / dtS / diskParams(config, d).maxSpeed) ** W.speedPower;
    let locked = d.block !== null;
    if (!locked && engaged) for (const e of engaged) if (e.rusherId === d.id || e.blockerIds.includes(d.id)) { locked = true; break; }
    if (locked) work += W.blockYdsPerS * dtS;
    if (work === 0) continue;
    work *= W.byRole[d.role] ?? 1;
    // No stamina rating exists: a man heavier than his position tires a little faster, a lighter one slower.
    if (d.body) work *= 1 + Math.max(-W.maxBodyShare, Math.min(W.maxBodyShare, W.perLb * (d.body.weightLb - config.body.neutral[d.role].weightLb)));
    tally[d.id] = (tally[d.id] ?? 0) + work;
  }
  return tally;
}

/** What happened since the last snap, as it bears on rest. */
export interface StaminaGap { changed: boolean; timeouts: number; quarters: number; half: boolean; hurry: boolean }

/** The mark a snap by `offense` leaves (`prev`: the one before it). */
export function markOf(g: StaminaGame, offense: Team, prev: StaminaMark | null = null): StaminaMark {
  const drives: [number, number] = [g.drives[0], g.drives[1]];
  const owed = prev && drives[offense] === prev.drives[offense] && (offense !== prev.offense || prev.owed === offense) ? offense : null;
  return {
    seed: g.seed, plays: g.series.plays, offense, drives, owed,
    quarter: g.clock?.quarter ?? null, timeouts: g.clock ? g.clock.timeouts[0] + g.clock.timeouts[1] : null,
  };
}

/** Another game than the mark's (Play again: a new seed, or the same one from the top): everyone starts fresh. */
const newGameSince = (mark: StaminaMark, g: StaminaGame): boolean => g.seed !== mark.seed || g.series.plays < mark.plays;

/** This gap ran on the hurry-up's clock, whether or not it is still on (turning it off keeps the time saved). */
function ranHurried(g: StaminaGame): boolean {
  const p = g.gap;
  if (g.hurried) return true;
  return p ? (p.you.hurry ?? (!!p.hurry && p.clock.running)) : !!g.hurry;
}

export function gapOf(mark: StaminaMark | null, g: StaminaGame, config: ResolvedConfig, offense: Team): StaminaGap | null {
  if (!mark || newGameSince(mark, g)) return null;
  const now = markOf(g, offense), halfQ = Math.ceil(config.clock.quarters / 2);
  // A new drive for either side: the ball has changed hands (or been kicked) since, whether that drive was played or simmed.
  const newDrive = ([0, 1] as const).some((t) => now.drives[t] !== mark.drives[t] && !(mark.owed === t && now.drives[t] === mark.drives[t] + 1));
  const changed = now.offense !== mark.offense || newDrive;
  const quarters = now.quarter !== null && mark.quarter !== null ? Math.max(0, now.quarter - mark.quarter) : 0;
  return {
    changed, quarters,
    half: quarters > 0 && mark.quarter! <= halfQ && now.quarter! > halfQ,
    timeouts: now.timeouts !== null && mark.timeouts !== null ? Math.max(0, mark.timeouts - now.timeouts) : 0,
    hurry: !changed && (g.anyHurry || now.offense === 0) && ranHurried(g),
  };
}

/** A man's energy going into this snap: the last whistle's plus the gap's rest (`playing`: he is on the field for it). */
function rested(energy: number, gap: StaminaGap | null, playing: boolean, S: NextStaminaConfig): number {
  if (!gap) return energy;
  const R = S.rest;
  const back = (playing ? (gap.hurry ? R.hurry : R.huddle) : R.bench)
    + (gap.changed ? R.change : 0) + gap.timeouts * R.timeout + gap.quarters * R.quarter + (gap.half ? R.half : 0);
  return Math.min(1, energy + back);
}

/** This snap's tired men by slot (two decimals; men at or under the threshold left out). Changes nothing. */
export function tiredFor(pool: StaminaPool, snap: StaminaSnap, game: StaminaGame): Record<string, number> {
  const out: Record<string, number> = {};
  if (pool.mark && newGameSince(pool.mark, game)) return out;
  const S = snap.config.next.wx.stamina, gap = gapOf(pool.mark, game, snap.config, snap.offense);
  for (const slot of slotsOf(snap.config)) {
    const energy = pool.energy.get(manKey(slot, snap.offense, snap.onField));
    if (energy === undefined) continue;
    const tired = Math.round((1 - rested(energy, gap, true, S)) * 100) / 100;
    if (tired > S.effects.from) out[slot] = tired;
  }
  return out;
}

/** The engine layer for this snap's tired men, or null (nobody: the snap is as it would be without stamina). */
export function tiredLayer(pool: StaminaPool, snap: StaminaSnap, game: StaminaGame): DeepPartial<LayeredConfig> | null {
  if (!snap.config.next.wx.stamina.on) return null;
  const tired = tiredFor(pool, snap, game);
  return Object.keys(tired).length > 0 ? { next: { wx: { stamina: { tired } } } } : null;
}

/** What a yard of work costs in this weather. */
function costOf(config: ResolvedConfig): number {
  const W = config.next.wx.stamina.work, sky = config.next.wx.weather;
  return W.costPerYd * (sky?.on && sky.sky === 'heat' ? 1 + W.heat * sky.strength : 1);
}

/** A man's energy partway through a snap: what he came into it with (`tired`, 0 when fresh), less `work` so far. What `settle` will take. */
export function energyDuring(config: ResolvedConfig, slot: string, work: number): number {
  const S = config.next.wx.stamina;
  return Math.max(0, 1 - (S.tired[slot] ?? 0) - Math.min(work, S.work.maxPerSnap) * costOf(config));
}

/** The whistle: the gap before this snap is given back to everyone, then this snap's work comes off the men who did it. */
export function settle(pool: StaminaPool, tally: WorkTally, snap: StaminaSnap, game: StaminaGame): void {
  if (pool.mark && newGameSince(pool.mark, game)) {
    pool.energy.clear();
    pool.mark = null;
  }
  const S = snap.config.next.wx.stamina, gap = gapOf(pool.mark, game, snap.config, snap.offense);
  const slots = slotsOf(snap.config), cost = costOf(snap.config);
  const playing = new Set(slots.map((s) => manKey(s, snap.offense, snap.onField)));
  for (const [key, energy] of pool.energy) pool.energy.set(key, rested(energy, gap, playing.has(key), S));
  for (const slot of slots) {
    const key = manKey(slot, snap.offense, snap.onField);
    pool.energy.set(key, Math.max(0, (pool.energy.get(key) ?? 1) - Math.min(tally[slot] ?? 0, S.work.maxPerSnap) * cost));
  }
  pool.mark = markOf(game, snap.offense, pool.mark);
}

/** The word for a man clearly tired on this snap, or none. */
export function windedWord(config: Pick<ResolvedConfig, 'next'>, slot: string): string {
  const S = config.next?.wx?.stamina;
  return S && (S.tired[slot] ?? 0) > S.windedFrom ? 'winded' : '';
}

/**
 * One game's stamina on the screen. `active` is read each time (the gear sheet can switch it mid-game); while it says
 * no, nothing is tallied or layered, and a snap whistled then empties the pool.
 */
export class StaminaTrack {
  private readonly pool = staminaPool();
  private tally: WorkTally = {};

  constructor(private readonly active: () => boolean) {}

  /** A config saved before this slot existed has no `next.wx.stamina`: no stamina. */
  private on(config: ResolvedConfig): boolean { return this.active() && !!config.next?.wx?.stamina?.on; }

  /** A snap is lined up (again): nothing worked on it yet. */
  begin(): void { this.tally = {}; }

  tick(prev: PlayState, curr: PlayState, config: ResolvedConfig): void {
    if (this.on(config)) addWork(this.tally, prev, curr, config);
  }

  whistle(snap: StaminaSnap, game: StaminaGame): void {
    if (this.on(snap.config)) settle(this.pool, this.tally, snap, game);
    else {
      this.pool.energy.clear();
      this.pool.mark = null;
    }
    this.tally = {};
  }

  /** The layers for this snap (none, or the tired men). */
  layers(snap: StaminaSnap, game: StaminaGame): DeepPartial<LayeredConfig>[] {
    const layer = this.on(snap.config) ? tiredLayer(this.pool, snap, game) : null;
    return layer ? [layer] : [];
  }

  /** A snap lined up once to see who is on the field, and again with his tired men when there are any. */
  lineUp(build: (more: DeepPartial<LayeredConfig>[]) => NextPlay, game: StaminaGame): NextPlay {
    const first = build([]);
    const layers = this.layers(first, game);
    return layers.length ? build(layers) : first;
  }
}
