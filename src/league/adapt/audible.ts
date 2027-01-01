/**
 * AI audibles (Q9, A7, #241): at the line an adaptive staff's offense looks at what the defense shows and may change what
 * it was about to run: a hot route against pressure, a man in motion against man coverage, the better back on a
 * designed run. Pure and seeded: each change is a side draw on the snap's seed (its own salt, so no play roll moves),
 * every number is in `AudibleConfig`, and the league's rules have the last word: the caller passes `legal`, which
 * `plan()` (match.ts) answers with `lineChangeViolations`, so an audible never lines up an illegal formation.
 * It never knows the call (J, 2027-01-01: "Hot routes shouldn't see the opposing defense"): it has the calls that line up
 * the way this defense does, by how often they are made (./line.ts `callsBehind`), and acts as often as they are a blitz,
 * or man. So a disguise fools it, and a look its film doesn't know gets no hot route and no motion.
 * Only the AI's offense audibles, on snaps nobody plays (match.ts). `enabled: false` is today's football bit for bit.
 */
import { isReceiver, type PlayState, type PlayerInput, type ResolvedConfig } from '../../../engine/src';
import { unit } from './staff';
import { CARRIER_ROLES } from './program';
import type { LineChange } from './legality/line_change';

export interface AudibleConfig {
  /** Off: no staff audibles (every snap is the call as made). */
  enabled: boolean;
  /** What it goes by: `look`, what the defense shows; `call`, the call itself, as it was before 2027-01-01 (kept to measure against). */
  reads: 'look' | 'call';
  /** Salt of the first draw on the snap seed; each audible kind adds its own offset (hot +0, motion +1, carrier +2, which receiver +3), so no other draw moves. */
  salt: number;
  /**
   * Hot route: expecting pressure (`minBlitzers` or more rushers sent beyond the line, or one of `coverages`), a pass
   * play's deepest route (at least `minRouteYds` of depth, run by a man in `roles`) becomes `routeId`, with this chance
   * times the share of the look that is such a call.
   */
  hot: { chance: number; minBlitzers: number; coverages: string[]; roles: string[]; minRouteYds: number; routeId: string };
  /**
   * Motion: seeing one of `coverages` (man looks, where motion shows whether it is man), one man in `roles` takes one of
   * `motionIds` with this chance, unless the design already has a man in motion. The league's motion rule (a back, never
   * toward the line) still decides; an illegal one is never sent.
   */
  motion: { chance: number; coverages: string[]; roles: string[]; motionIds: string[] };
  /** Carrier: on a designed run that names none, a back in `roles` rated at least `minOverallGap` over the first one carries, with this chance. */
  carrier: { chance: number; roles: string[]; minOverallGap: number };
}

/**
 * Defaults: on; a hot route (a slant for the deepest route) on 10% of pass snaps whose look is a blitz; a back in motion (jet,
 * shiftOut or orbit) on 4% of snaps against man (`man`, `cover1`) looks; the better back carries on 50% of two-back runs
 * when he is 3 points better; salts 41-44. Measured (PR #241 A7, docs/decisions/ai_audibles.md): with `reads` at `call`, forced on every eligible
 * snap a hot route gains +0.64 yd a snap (a blitzed pass; not measured on `look`) and a motion +0.04 (nothing); in 14 seeded seasons these chances
 * moved points per team game 33.8 -> 35.4 (a control that perturbs without audibling: 34.1), turnovers, the pass share
 * and snaps a game not at all. Higher chances (0.2/0.08, 0.4/0.15) read no larger.
 */
export const DEFAULT_AUDIBLE_CONFIG: AudibleConfig = {
  enabled: true,
  reads: 'look',
  salt: 41,
  hot: { chance: 0.1, minBlitzers: 1, coverages: ['runBlitz'], roles: ['WR', 'TE'], minRouteYds: 12, routeId: 'slant' },
  motion: { chance: 0.04, coverages: ['man', 'cover1'], roles: ['RB'], motionIds: ['jet', 'shiftOut', 'orbit'] },
  carrier: { chance: 0.5, roles: ['RB'], minOverallGap: 3 },
};

/** What the offense sees at the line. */
export interface AudibleSight {
  kind: 'pass' | 'run';
  /** The calls the defense could be in, by what it shows, as shares summing to 1 (`callKey`: coverage and rushers); null: a look it doesn't know. Asked at most once, and only when a draw says to. */
  calls: () => Readonly<Record<string, number>> | null;
  /** The design already has a man in motion. */
  hasMotion: boolean;
  /** The program names its carrier (a designed run for him: it stands). */
  carrierNamed: boolean;
  /** The snap's seed. */
  seed: number;
}

/** The pre-snap state the audible reads (built only when a draw says to audible), and each man's overall at his slot. */
export interface AudibleLook { state: PlayState; config: ResolvedConfig; overall: (diskId: string) => number | undefined }

/** What the staff changed: the carrier named on the call (if it changed it) and the inputs to add before the snap, in order. */
export interface Audible { carrierId?: string; inputs: PlayerInput[]; changes: LineChange[] }

/** The depth of a route: yards downfield of its last waypoint (`0` for an unknown route). */
export function routeDepth(config: ResolvedConfig, routeId: string): number {
  const def = config.routes.entries.find((r) => r.id === routeId);
  return def ? def.waypoints.reduce((a, w) => a + w.dy, 0) : 0;
}

const byId = (a: { id: string }, b: { id: string }): number => Number(a.id.slice(1)) - Number(b.id.slice(1));

/**
 * The audibles a staff makes at this look, in the order the line rules read them (carrier, motion, hot route). `look`
 * is called at most once, and only when a draw says to audible. `legal(change)` says whether the league's rules take it
 * (and, when it does, counts it for the next): the first legal candidate of each kind is taken, or none.
 */
export function audiblesOf(cfg: AudibleConfig, sight: AudibleSight, look: () => AudibleLook, legal: (c: LineChange) => boolean): Audible | null {
  if (!cfg.enabled) return null;
  const out: Audible = { inputs: [], changes: [] };
  const take = (c: LineChange): boolean => {
    if (!legal(c)) return false;
    out.changes.push(c);
    return true;
  };
  let l: AudibleLook | undefined;
  const seen = (): AudibleLook => (l ??= look());
  const draw = (k: number): number => unit(sight.seed, cfg.salt + k);
  // How much of what it could be facing is `is`. The draw is under the chance first, so most snaps never ask.
  let calls: Readonly<Record<string, number>> | null | undefined;
  const share = (is: (coverage: string, blitzers: number) => boolean): number => {
    if (calls === undefined) calls = sight.calls();
    let x = 0;
    for (const [k, w] of Object.entries(calls ?? {})) { const plus = k.lastIndexOf('+'); if (is(k.slice(0, plus), Number(k.slice(plus + 1)))) x += w; }
    return x;
  };
  const acts = (k: number, chance: number, is: (coverage: string, blitzers: number) => boolean): boolean => draw(k) < chance && draw(k) < chance * share(is);

  // The better back carries (a designed run that names no carrier).
  if (sight.kind === 'run' && !sight.carrierNamed && draw(2) < cfg.carrier.chance) {
    const backs = seen().state.disks.filter((d) => d.side === 'offense' && cfg.carrier.roles.includes(d.role) && (CARRIER_ROLES as readonly string[]).includes(d.role)).sort(byId);
    const first = backs[0], o = (id: string): number => seen().overall(id) ?? 0;
    const best = backs.reduce<typeof first>((b, d) => (!b || o(d.id) > o(b.id) ? d : b), undefined);
    if (first && best && best.id !== first.id && o(best.id) - o(first.id) >= cfg.carrier.minOverallGap && take({ type: 'carrier', carrierId: best.id })) out.carrierId = best.id;
  }

  // A man in motion against a man look (the design's own motion stands alone).
  if (!sight.hasMotion && cfg.motion.motionIds.length && acts(1, cfg.motion.chance, (coverage) => cfg.motion.coverages.includes(coverage))) {
    const men = seen().state.disks.filter((d) => d.side === 'offense' && isReceiver(d) && cfg.motion.roles.includes(d.role)).sort(byId);
    const ids = cfg.motion.motionIds;
    const start = Math.floor(draw(3) * men.length * ids.length);
    for (let i = 0; i < men.length * ids.length; i++) {
      const k = (start + i) % (men.length * ids.length), man = men[Math.floor(k / ids.length)]!, motionId = ids[k % ids.length]!;
      if (take({ type: 'setMotion', diskId: man.id, motionId })) { out.inputs.push({ type: 'setMotion', diskId: man.id, motionId }); break; }
    }
  }

  // A hot route against pressure: the deepest route becomes a quick one.
  if (sight.kind === 'pass' && acts(0, cfg.hot.chance, (coverage, blitzers) => blitzers >= cfg.hot.minBlitzers || cfg.hot.coverages.includes(coverage))) {
    const { state, config } = seen();
    const deep = state.disks
      .filter((d) => d.side === 'offense' && isReceiver(d) && cfg.hot.roles.includes(d.role) && d.routeId && d.routeId !== cfg.hot.routeId)
      .map((d) => ({ d, depth: routeDepth(config, d.routeId!) }))
      .filter((x) => x.depth >= cfg.hot.minRouteYds)
      .sort((a, b) => b.depth - a.depth || byId(a.d, b.d));
    for (const { d } of deep) {
      const c: LineChange = { type: 'setRoute', diskId: d.id, routeId: cfg.hot.routeId };
      if (take(c)) { out.inputs.push({ type: 'setRoute', diskId: d.id, routeId: cfg.hot.routeId }); break; }
    }
  }

  return out.changes.length ? out : null;
}
