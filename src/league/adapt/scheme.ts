/**
 * Defensive schemes that grow. A staff's scheme (`Style.scheme`, `Style.schemeMix`) is its prior on the calls: the
 * multiplier on the coordinator's odds for each one (`callCounter`). It starts as one of the named schemes
 * (`CallerConfig.schemes`) and moves every offseason:
 *
 * - **film**: the offenses it faced this season (each opponent's play mix, once per game against him) and what the
 *   league's film says each call allows against those plays. The calls that held them gain weight; the ones they beat
 *   lose it;
 * - **copying**: a staff whose defense allowed more points than the league's median may copy (its `copycat`) the
 *   scheme of one of the league's best defenses, as offenses copy programs (`learn.ts`);
 * - **taste**: a small seeded drift each offseason, so two staffs that saw the same film don't end up alike.
 *
 * It moves `rate` of the way each offseason, so a scheme follows sustained pressure over a few seasons, not one bad
 * week, and moves back when the offenses move on. Its label is the named scheme it is nearest to. Pure and seeded.
 */
import { COVERAGE_TYPES, type CoverageType } from '../../../engine/src';
import type { TeamId } from '../../franchise/types';
import { hashNormal, hashUnit } from '../../franchise/trade';
import { DEFAULT_CALLER_CONFIG, expish, type Belief, type CallerConfig, type Style, type TeamStaff } from './staff';

export interface SchemeConfig {
  /** Off: schemes stay where they started (the league before schemes grew). */
  enabled: boolean;
  /**
   * A season's summary keeps who changed defense and who copied whom (`SchemeMove`), for the season notes. No game reads
   * it, but it is part of the league's history, which the long fingerprint covers: off until J has that pin moved.
   */
  keepMoves: boolean;
  /** Share of the way a scheme moves toward this offseason's target. */
  rate: number;
  /** Film: how sharply the target favours the calls that held the offenses faced (per EPA per snap). */
  sharpness: number;
  /** A call's target multiplier runs from `min` (the film says it lost) to `max` (it held them best), before normalizing. */
  min: number;
  max: number;
  /** Snaps of prior on a call's film against one play (shrunk toward the call's mean against everything). */
  priorSnaps: number;
  /** Copying: share of the target taken from the copied scheme, chosen among the `peers` defenses that allowed the fewest points. */
  copyWeight: number;
  peers: number;
  /** Taste: each multiplier is scaled by 1 + `jitterSd` × a seeded normal draw each offseason. */
  jitterSd: number;
  /** Decimal places kept on the multipliers (a save stays small). */
  round: number;
}

export const DEFAULT_SCHEME_CONFIG: SchemeConfig = { enabled: true, keepMoves: false, rate: 0.35, sharpness: 4, min: 0.3, max: 3, priorSnaps: 15, copyWeight: 0.4, peers: 4, jitterSd: 0.08, round: 2 };

type Mix = Partial<Record<CoverageType, number>>;

/** Multipliers with a mean of 1 over every call (a missing call counts 1). */
function normalized(m: Readonly<Mix>): Record<CoverageType, number> {
  const raw = COVERAGE_TYPES.map((c) => Math.max(0, m[c] ?? 1));
  const mean = raw.reduce((a, b) => a + b, 0) / raw.length || 1;
  return Object.fromEntries(COVERAGE_TYPES.map((c, i) => [c, raw[i]! / mean])) as Record<CoverageType, number>;
}

/** The multipliers a staff's scheme puts on the calls: its own grown mix, else its named scheme, else none. */
export function schemeOf(style: Pick<Style, 'scheme' | 'schemeMix'>, cfg: CallerConfig = DEFAULT_CALLER_CONFIG): Mix {
  return style.schemeMix ?? (style.scheme !== undefined ? cfg.schemes[style.scheme] : undefined) ?? {};
}

/** The named scheme a mix is nearest to (sum of differences, after normalizing both). */
export function schemeLabel(mix: Readonly<Mix>, cfg: CallerConfig = DEFAULT_CALLER_CONFIG): string | undefined {
  const m = normalized(mix);
  let best: { name: string; d: number } | undefined;
  for (const name of Object.keys(cfg.schemes).sort()) {
    const s = normalized(cfg.schemes[name]!);
    const d = COVERAGE_TYPES.reduce((a, c) => a + Math.abs(m[c] - s[c]), 0);
    if (!best || d < best.d) best = { name, d };
  }
  return best?.name;
}

const shrink = (b: Readonly<Belief> | undefined, prior: number, n: number): number => ((b?.[1] ?? 0) + n * prior) / ((b?.[0] ?? 0) + n);

/**
 * The film's target for one staff: each call's EPA allowed against the plays it faced (`faced`: play → weight; each
 * matchup shrunk toward the call's mean), turned into multipliers from `max` (the best call) down toward `min`.
 */
export function filmTarget(defense: Readonly<Record<string, Belief>>, faced: Readonly<Record<string, number>>, cfg: SchemeConfig = DEFAULT_SCHEME_CONFIG): Record<CoverageType, number> | null {
  const total = Object.values(faced).reduce((a, b) => a + b, 0);
  if (total <= 0) return null;
  // The staff's film by call (every pressure together): against each play, and against everything.
  const byCall = new Map<string, { all: Belief; plays: Map<string, Belief> }>();
  for (const [k, b] of Object.entries(defense)) {
    const bar = k.indexOf('|');
    if (bar < 0 || k.includes('@')) continue;
    const cov = k.slice(0, k.indexOf('+')), pid = k.slice(bar + 1);
    const e = byCall.get(cov) ?? { all: [0, 0], plays: new Map<string, Belief>() };
    e.all = [e.all[0] + b[0], e.all[1] + b[1]];
    const p = e.plays.get(pid) ?? [0, 0];
    e.plays.set(pid, [p[0] + b[0], p[1] + b[1]]);
    byCall.set(cov, e);
  }
  if (!byCall.size) return null;
  const exp = COVERAGE_TYPES.map((c) => {
    const e = byCall.get(c), mean = shrink(e?.all, 0, cfg.priorSnaps);
    let x = 0;
    for (const [pid, f] of Object.entries(faced)) x += (f / total) * shrink(e?.plays.get(pid), mean, cfg.priorSnaps);
    return x;
  });
  const best = Math.min(...exp);
  return normalized(Object.fromEntries(COVERAGE_TYPES.map((c, i) => [c, Math.max(cfg.min, cfg.max * expish(-cfg.sharpness * (exp[i]! - best)))])));
}

/** What a team's opponents ran against it this season: each game adds the opponent's play mix (as shares). */
export function facedMix(team: TeamId, games: readonly { home: TeamId; away: TeamId }[], mix: Readonly<Record<TeamId, Record<string, number>>>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const g of games) {
    const opp = g.home === team ? g.away : g.away === team ? g.home : null;
    const m = opp ? mix[opp] : undefined;
    if (!m) continue;
    const n = Object.values(m).reduce((a, b) => a + b, 0);
    if (n > 0) for (const [pid, v] of Object.entries(m)) out[pid] = (out[pid] ?? 0) + v / n;
  }
  return out;
}

export interface SchemeSeason {
  /** The season's games (who faced whom). */
  games: readonly { home: TeamId; away: TeamId }[];
  /** Points each defense allowed per game. */
  allowed: Readonly<Record<TeamId, number>>;
  /** Each team's play mix this season (`AdaptState.mix`). */
  mix: Readonly<Record<TeamId, Record<string, number>>>;
  /** Whose defenses a staff has seen for itself (../learning/film.ts `metBy`); null: everyone's. Absent: everyone's, as in classic. */
  met?: (team: TeamId) => ReadonlySet<TeamId> | null;
}

/** A staff whose defense is another named scheme after an offseason than before it, or that copied one: `from` and `to` the names, `of` whose it took from. */
export interface SchemeMove { t: TeamId; from: string; to: string; of?: TeamId }

/** Every staff's scheme after the offseason (film, copying, taste), labelled by the named scheme it's nearest to. `moves`: filled with who changed and who copied whom. `rate`: how fast the league's defenses learn (./speed.ts): how far each scheme moves, how readily it copies and how much it wanders. */
export function evolveSchemes(staffs: Readonly<Record<TeamId, TeamStaff>>, season: SchemeSeason, seed: number, year: number, cfg: SchemeConfig = DEFAULT_SCHEME_CONFIG, caller: CallerConfig = DEFAULT_CALLER_CONFIG, moves?: SchemeMove[], rate = 1): Record<TeamId, TeamStaff> {
  const toward = Math.min(1, cfg.rate * rate);
  if (!cfg.enabled || rate <= 0) return { ...staffs };
  const ids = Object.keys(staffs).sort();
  const allowed = ids.filter((t) => season.allowed[t] !== undefined).sort((a, b) => season.allowed[a]! - season.allowed[b]! || (a < b ? -1 : 1));
  const median = allowed.length ? season.allowed[allowed[Math.floor(allowed.length / 2)]!]! : Infinity;
  const out: Record<TeamId, TeamStaff> = {};
  for (const t of ids) {
    const st = staffs[t]!;
    const old = normalized(schemeOf(st.style, caller));
    const film = filmTarget(st.defense, facedMix(t, season.games, season.mix), cfg) ?? old;
    let target = film, of: TeamId | undefined;
    // Copying a better defense's scheme.
    const met = season.met?.(t), peers = allowed.filter((x) => x !== t && (!met || met.has(x))).slice(0, cfg.peers);
    if (peers.length && (season.allowed[t] ?? -Infinity) > median && hashUnit(seed, 'scheme-copy', year, t) < st.style.copycat * rate) {
      const from = peers[Math.floor(hashUnit(seed, 'scheme-peer', year, t) * peers.length) % peers.length]!;
      of = from;
      const theirs = normalized(schemeOf(staffs[from]!.style, caller));
      target = Object.fromEntries(COVERAGE_TYPES.map((c) => [c, (1 - cfg.copyWeight) * film[c] + cfg.copyWeight * theirs[c]])) as Record<CoverageType, number>;
    }
    const f = Math.pow(10, cfg.round);
    const next = normalized(Object.fromEntries(COVERAGE_TYPES.map((c) => [c, Math.max(cfg.min, ((1 - toward) * old[c] + toward * target[c]) * (1 + cfg.jitterSd * (st.style.drift ?? 1) * rate * hashNormal(seed, 'scheme-taste', year, t, c)))])));
    const schemeMix = Object.fromEntries(COVERAGE_TYPES.map((c) => [c, Math.round(next[c] * f) / f])) as Mix;
    const label = schemeLabel(schemeMix, caller), was = moves && schemeLabel(schemeOf(st.style, caller), caller);
    if (moves && was !== undefined && label !== undefined && (was !== label || of)) moves.push({ t, from: was, to: label, ...(of ? { of } : {}) });
    out[t] = { ...st, style: { ...st.style, schemeMix, ...(label !== undefined ? { scheme: label } : {}) } };
  }
  return out;
}

/** How many staffs are nearest each named scheme. */
export function schemeCounts(staffs: Readonly<Record<TeamId, TeamStaff>>, caller: CallerConfig = DEFAULT_CALLER_CONFIG): Record<string, number> {
  const out: Record<string, number> = {};
  for (const st of Object.values(staffs)) {
    const l = schemeLabel(schemeOf(st.style, caller), caller) ?? 'none';
    out[l] = (out[l] ?? 0) + 1;
  }
  return out;
}
