/**
 * Your defense: the calls you can make when the AI has the ball (a handful of coverages and pressures, each a layer
 * on the engine's defense config), and the coverage drawn on the formation (zones, man matches, rushers) as lines the
 * 3D layer and the picker's cards draw. Pure: no DOM.
 */
import {
  assignCoverage,
  callDefense,
  observedAt,
  rushersOf,
  type CoverageType,
  type DeepPartial,
  type DefenseCall,
  type GameConfig,
  type LayeredConfig,
  type PlayState,
  type ResolvedConfig,
  type Situation,
  type Vec,
} from '../../engine/src';
import { defenseDesignLayer, defenseProgramOf, isDefenseLegal } from '../league/adapt/defense_design';
import { defenseTitle, type DefenseBookEntry } from '../league/adapt/defense_book';

/** One call in your defensive book. */
export interface DefensivePlay {
  id: string;
  label: string;
  /** A few words under the name: what it takes away. */
  blurb: string;
  coverage: CoverageType;
  /** Linebackers who rush on top of the line. */
  blitzers: number;
  /** A fixed package (`null` = match the offense's personnel, as the AI coordinator does). */
  packageId: string | null;
}

/** How the coverage reads on the field and on the cards. */
export interface CoverageMarks {
  /** Zone circles: underneath and deep radii, in yards (smaller than the zones really are: a hint, not a wall). */
  zoneRadiusYds: number;
  deepRadiusYds: number;
  /** Points round a circle. */
  segments: number;
  /** A rusher's arrow: this long toward the passer, in yards. */
  rushYds: number;
  colors: { zone: string; deep: string; man: string; rush: string };
}

export interface DefenseCallsConfig {
  plays: DefensivePlay[];
  /** Your own defenses' cards: the standard call (by id) that a man you gave no job plays, and the words on the card. */
  yours: { under: string; mark: string; rest: string; own: string };
  marks: CoverageMarks;
}

export const DEFAULT_DEFENSE_CALLS: DefenseCallsConfig = {
  plays: [
    { id: 'cover2', label: 'Cover 2', blurb: 'Two deep, five under', coverage: 'zone', blitzers: 0, packageId: null },
    { id: 'cover3', label: 'Cover 3', blurb: 'Three deep, four under', coverage: 'cover3', blitzers: 0, packageId: null },
    { id: 'quarters', label: 'Quarters', blurb: 'Four deep: no big play', coverage: 'quarters', blitzers: 0, packageId: null },
    { id: 'cover1', label: 'Cover 1', blurb: 'Man, a safety over the top', coverage: 'cover1', blitzers: 0, packageId: null },
    { id: 'twoMan', label: '2-Man', blurb: 'Man under, two deep', coverage: 'hybrid', blitzers: 0, packageId: null },
    { id: 'fireZone', label: 'Fire zone', blurb: 'Linebacker blitz, three deep', coverage: 'cover3', blitzers: 1, packageId: null },
    { id: 'zeroBlitz', label: 'Zero blitz', blurb: 'Six rush, man, no help', coverage: 'man', blitzers: 2, packageId: null },
    { id: 'sink', label: 'Cover 2 sink', blurb: 'Wall the digs, give the drags', coverage: 'sink', blitzers: 0, packageId: null },
    { id: 'runBlitz', label: 'Run blitz', blurb: 'Safety down, fire the gaps', coverage: 'runBlitz', blitzers: 0, packageId: 'base43' },
  ],
  yours: { under: 'cover2', mark: '✎ ', rest: '{x} for the rest', own: 'Your own' },
  marks: { zoneRadiusYds: 3.2, deepRadiusYds: 4.5, segments: 20, rushYds: 3, colors: { zone: '#7fd3ff', deep: '#a7b8ff', man: '#ff9f6b', rush: '#ff6b6b' } },
};

/** A call of yours: the engine's, and the design that goes on it (none on a standard call). */
export interface YourCall extends DefenseCall { design?: Pick<DefenseBookEntry, 'design' | 'turns'> }

/** Your call as the engine's `DefenseCall`: its coverage and pressure, in its package or the one the personnel calls for, with the design of one of your own cards. */
export function yourDefenseCall(play: DefensivePlay | YourDefense, situation: Situation, base: Pick<GameConfig, 'defenseCaller' | 'formation'>, seed: number): YourCall {
  const packageId = play.packageId ?? callDefense(situation, base, seed).packageId;
  return { packageId, coverage: play.coverage, blitzers: play.blitzers, ...('entry' in play ? { design: play.entry } : {}) };
}

/** A design of yours as a card: the call it goes on, and the design that goes on it. */
export interface YourDefense extends DefensivePlay { entry: Pick<DefenseBookEntry, 'design' | 'turns'> }

/** Your designs as cards beside the standard calls: each legal one, on its own call or, without one, the standard call that fills in the men it gives no job. */
export function yourDefenses(entries: readonly (Pick<DefenseBookEntry, 'design' | 'turns'> & { origin?: DefenseBookEntry['origin'] })[], base: GameConfig, cfg: DefenseCallsConfig = DEFAULT_DEFENSE_CALLS): YourDefense[] {
  const plain = cfg.plays.find((p) => p.id === cfg.yours.under) ?? cfg.plays[0]!;
  return entries.filter((e) => isDefenseLegal(e.design, base)).map((e) => {
    const d = e.design, call = d.call ?? plain, pkg = base.formation.defensePackages.find((p) => p.id === d.packageId)?.label;
    // A coverage of its own that no standard card names is only drawn, not said.
    const named = d.call ? cfg.plays.find((p) => p.coverage === d.call!.coverage && p.blitzers === d.call!.blitzers) : plain, rest = d.men.some((m) => !m.duty) && named;
    return {
      id: `design:${d.id}`, label: `${cfg.yours.mark}${defenseTitle(e, entries)}`, blurb: [...(pkg ? [pkg] : []), ...(rest ? [cfg.yours.rest.replace('{x}', named.label)] : [])].join(', ') || cfg.yours.own,
      coverage: call.coverage, blitzers: call.blitzers, packageId: d.packageId ?? null, entry: e,
    };
  });
}

/** A card's design as engine layers, for a snap the screen lines up itself (a league game's step puts it on: `SnapOverride.design`). */
export function yourDefenseLayers(p: DefensivePlay | YourDefense): DeepPartial<LayeredConfig>[] {
  const l = 'entry' in p ? defenseDesignLayer(defenseProgramOf(p.entry.design)) : null;
  return l ? [l] : [];
}

/** One line of the coverage drawing: an id (for its colour), the points (the offense's frame, yards), its colour. */
export interface CoverageLine {
  id: string;
  points: Vec[];
  color: string;
}

const circle = (c: Vec, r: number, n: number): Vec[] => Array.from({ length: n + 1 }, (_, i) => ({ x: c.x + r * Math.cos((2 * Math.PI * i) / n), y: c.y + r * Math.sin((2 * Math.PI * i) / n) }));

/**
 * The coverage as the defense lines up: a circle on each zone's landmark (bigger for deep zones), a line from each man
 * defender to his receiver, an arrow from each rusher toward the passer.
 */
export function coverageLines(state: PlayState, config: ResolvedConfig, m: CoverageMarks = DEFAULT_DEFENSE_CALLS.marks): CoverageLine[] {
  const a = assignCoverage(state, observedAt(state, 0), config);
  const qb = state.disks.find((d) => d.role === 'QB');
  const out: CoverageLine[] = [];
  for (const d of state.disks) {
    if (d.side !== 'defense') continue;
    const as = a[d.id];
    if (as?.type === 'zone') {
      const r = as.deep ? m.deepRadiusYds : m.zoneRadiusYds;
      out.push({ id: `cov:${d.id}`, points: circle(as.landmark, r, m.segments), color: as.deep ? m.colors.deep : m.colors.zone });
    } else if (as?.type === 'man') {
      const r = state.disks.find((o) => o.id === as.targetId);
      if (r) out.push({ id: `cov:${d.id}`, points: [d.pos, r.pos], color: m.colors.man });
    }
  }
  for (const id of rushersOf(state, config)) {
    const d = state.disks.find((x) => x.id === id);
    if (!d || !qb) continue;
    const dx = qb.pos.x - d.pos.x;
    const dy = qb.pos.y - d.pos.y;
    const len = Math.hypot(dx, dy) || 1;
    const k = Math.min(m.rushYds, len) / len;
    const tip = { x: d.pos.x + dx * k, y: d.pos.y + dy * k };
    // A small arrowhead: two short strokes back from the tip.
    const ux = dx / len;
    const uy = dy / len;
    const head = 0.9;
    out.push({ id: `rush:${d.id}`, points: [d.pos, tip, { x: tip.x - head * (ux + uy * 0.6), y: tip.y - head * (uy - ux * 0.6) }, tip, { x: tip.x - head * (ux - uy * 0.6), y: tip.y - head * (uy + ux * 0.6) }], color: m.colors.rush });
  }
  return out;
}
