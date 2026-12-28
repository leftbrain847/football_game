/**
 * The key matchup of a drive: two men worth watching, the rating between them and one line to decide by.
 * Pure: no DOM, no clock, no rolls. Every number is in `DEFAULT_MATCHUP`.
 *
 * What the engine really does, and so what a card may say (engine/src/sim/formation.ts, bridge.ts `personnelFor`):
 * - Edge v tackle is a known pairing: linemen are filled left to right on both sides, so LE always stands across
 *   from LT and RE from RT (also with the play flipped), and pass protection takes the nearest man across.
 * - Receiver v corner, back v linebacker and tight end v safety are NOT known pairings before the call: corners line
 *   up over receivers by side (flipping the play swaps CB1 and CB2), the default call is zone, and in man the TE and
 *   back usually fall to linebackers. Those kinds set two men side by side ("their top corner", "their strong
 *   safety") and never say one covers the other.
 *
 * Numbers shown are the franchise 0–100 ratings at the slot (what player cards and the depth chart use), recovered
 * from the lineup's engine ratings. An edge is only claimed when the engine agrees: its own ratings are relative to
 * the position and its roles have their own top speeds, so a higher card number alone is not always faster on the field.
 * And a gap every such pair has (a safety is faster than a tight end) is not news: an edge counts only as far as it
 * is also beyond the gap between two league-average starters.
 */
import { DEFAULT_GAME_CONFIG, roleSpeed, ratingDelta, ratingFactor, type DiskRole, type RatingKey } from '../../../engine/src';
import { shortName, type LineupPlayer, type TeamLineup } from '../../franchise/bridge';
import type { GameBox, StatLine } from '../../franchise/career/stats';
import type { ChartSlot } from '../../franchise/chart';
import type { Position } from '../../franchise/positions';
import { baselineOf, DEFAULT_RATING_MAP, type RatingMapConfig } from '../../franchise/ratings';
import type { PlayerId } from '../../franchise/types';
import { boxWords } from '../pause_menu';

export type MatchupKind = 'receiverCorner' | 'edgeTackle' | 'backLinebacker' | 'tightEndSafety';
/** What the two are measured on: speed v speed, hands v coverage, pass block v pass rush, elusiveness v tackling. */
export type MatchupRating = 'speed' | 'hands' | 'rush' | 'moves';
type Side = 'offense' | 'defense';

/** One side of a pairing: the depth chart slot, the position its ratings are read at, and the engine role he plays. */
interface Spot { slot: ChartSlot; position: Position; role: DiskRole }

export interface MatchupPairing {
  kind: MatchupKind;
  offense: Spot;
  defense: Spot;
  ratings: MatchupRating[];
}

/** Sentences by who holds the edge; `attack` is read with your offense out there, `defend` with your defense. */
export interface MatchupLines {
  offenseEdge: { attack: string; defend: string };
  defenseEdge: { attack: string; defend: string };
}

export interface MatchupConfig {
  /** The pairings looked at. */
  pairings: MatchupPairing[];
  /** Ties on score: the earlier kind wins, then the offense man's id, then the defender's. */
  order: MatchupKind[];
  /** Rating points (card scale) before an edge counts and is claimed, both between the two men and beyond the
   * position norm. Default 8. */
  minGap: number;
  /** Score per point of a counted edge. Default 1. */
  gapWeight: number;
  /** Overall at which a man is a star (default 85), and the score when both are (default 8). */
  starOverall: number;
  starsBonus: number;
  /** A big day is any one of these reached in this game's box; its score (default 8, once a pairing). */
  bigDay: { offense: Partial<Record<keyof StatLine, number>>; defense: Partial<Record<keyof StatLine, number>> };
  bigDayBonus: number;
  /** A matchup scoring under this is not shown. Default 8. */
  minScore: number;
  /** How the lineups' engine ratings were mapped (to get the card numbers back). */
  ratingMap: RatingMapConfig;
  words: {
    /** The label between the two numbers, and what each number is. */
    ratings: Record<MatchupRating, { label: string; offense: string; defense: string }>;
    /** `{o}` offense man's last name, `{d}` the defender's. */
    lines: Record<MatchupKind, Partial<Record<MatchupRating, MatchupLines>>>;
    /** No counted edge: shown for a big day, else for two stars. */
    offenseDay: { attack: string; defend: string };
    defenseDay: { attack: string; defend: string };
    stars: { attack: string; defend: string };
  };
}

const speedLines = (who: string): MatchupLines => ({
  offenseEdge: { attack: `{o} has the speed on their ${who}: look deep`, defend: `{o} has the speed on your ${who}: keep help deep` },
  defenseEdge: { attack: `Their ${who} has the speed on {o}: don't count on deep balls`, defend: `Your ${who} has the speed on {o}: he can play him tight` },
});
const handsLines = (who: string): MatchupLines => ({
  offenseEdge: { attack: `{o}'s hands beat their ${who}: trust him in traffic`, defend: `{o}'s hands beat your ${who}: get help over there` },
  defenseEdge: { attack: `Their ${who} can win the ball from {o}: throw only if open`, defend: `Your ${who} can win the ball from {o}: trust him one on one` },
});

export const DEFAULT_MATCHUP: MatchupConfig = {
  pairings: [
    ...(['X', 'Z'] as const).map((slot): MatchupPairing => ({ kind: 'receiverCorner', offense: { slot, position: 'WR', role: 'WR' }, defense: { slot: 'CB1', position: 'CB', role: 'CB' }, ratings: ['speed', 'hands'] })),
    { kind: 'edgeTackle', offense: { slot: 'LT', position: 'OT', role: 'OL' }, defense: { slot: 'LE', position: 'DE', role: 'DL' }, ratings: ['rush'] },
    { kind: 'edgeTackle', offense: { slot: 'RT', position: 'OT', role: 'OL' }, defense: { slot: 'RE', position: 'DE', role: 'DL' }, ratings: ['rush'] },
    { kind: 'backLinebacker', offense: { slot: 'RB', position: 'RB', role: 'RB' }, defense: { slot: 'MLB', position: 'LB', role: 'LB' }, ratings: ['speed', 'moves'] },
    { kind: 'tightEndSafety', offense: { slot: 'Y', position: 'TE', role: 'TE' }, defense: { slot: 'SS', position: 'S', role: 'S' }, ratings: ['speed', 'hands'] },
  ],
  order: ['receiverCorner', 'edgeTackle', 'backLinebacker', 'tightEndSafety'],
  minGap: 8,
  gapWeight: 1,
  starOverall: 85,
  starsBonus: 8,
  bigDay: { offense: { rc: 5, cy: 75, ct: 1, ry: 60, rt: 1 }, defense: { sk: 2, ik: 1, tk: 7 } },
  bigDayBonus: 8,
  minScore: 8,
  ratingMap: DEFAULT_RATING_MAP,
  words: {
    ratings: {
      speed: { label: 'Speed', offense: 'speed', defense: 'speed' },
      hands: { label: 'At the catch', offense: 'hands', defense: 'coverage' },
      rush: { label: 'Pass rush', offense: 'pass block', defense: 'pass rush' },
      moves: { label: 'Open field', offense: 'elusiveness', defense: 'tackling' },
    },
    lines: {
      receiverCorner: { speed: speedLines('top corner'), hands: handsLines('top corner') },
      tightEndSafety: { speed: speedLines('strong safety'), hands: handsLines('strong safety') },
      edgeTackle: {
        rush: {
          offenseEdge: { attack: '{o} has the edge on {d}: you have time to look deep', defend: '{o} has the edge on {d}: blitz if you need pressure' },
          defenseEdge: { attack: '{d} can beat {o}: get the ball out fast', defend: '{d} can beat {o}: rush four and let him work' },
        },
      },
      backLinebacker: {
        speed: {
          offenseEdge: { attack: '{o} can outrun their middle linebacker: get him in space', defend: '{o} can outrun your middle linebacker: get help to him' },
          defenseEdge: { attack: "Their middle linebacker can run with {o}: don't count on outrunning him", defend: 'Your middle linebacker can run with {o}: trust him one on one' },
        },
        moves: {
          offenseEdge: { attack: '{o} can make their middle linebacker miss: get him the ball', defend: '{o} can make your middle linebacker miss: rally to him' },
          defenseEdge: { attack: "Their middle linebacker tackles surely: don't count on a miss", defend: "Your middle linebacker tackles surely: {o} won't shake him easily" },
        },
      },
    },
    offenseDay: { attack: '{o} is having a big day: keep going to him', defend: '{o} is having a big day: send help his way' },
    defenseDay: { attack: '{d} is having a big day: attack somewhere else', defend: '{d} is having a big day: let him hunt' },
    stars: { attack: '{o} meets {d}, two stars: pick your moment', defend: '{o} meets {d}, two stars: think about help' },
  },
};

export interface MatchupMan {
  id: PlayerId;
  /** "#84 R. Wexler". */
  name: string;
  jersey: number;
  position: Position;
  /** 0 is you. */
  team: 0 | 1;
  /** His number for the matchup's rating, 0–100 as player cards show it, and what it is. */
  value: number;
  what: string;
  /** His line in this game's box ("5 rec 80 yds"), or null when he has none. */
  today: string | null;
}

export interface MatchupCard {
  /** Keep it and pass it back in `shown`: the same two men are not shown twice. */
  key: string;
  kind: MatchupKind;
  rating: MatchupRating;
  label: string;
  offense: MatchupMan;
  defense: MatchupMan;
  /** Who the rating favours, or null when neither clearly. */
  edge: Side | null;
  sentence: string;
  score: number;
}

export interface MatchupInput {
  /** Index 0 is you. Whole or packaged lineups; take hurt players out first (`withoutPlayers`). */
  lineups: readonly [TeamLineup, TeamLineup];
  /** The team with the ball. */
  offense: 0 | 1;
  box: GameBox;
  shown: readonly string[];
}

const KEYS: Record<MatchupRating, [RatingKey, RatingKey]> = { speed: ['speed', 'speed'], hands: ['hands', 'coverage'], rush: ['passBlock', 'passRush'], moves: ['elusiveness', 'tackling'] };

/** The franchise-scale number behind an engine rating (the inverse of `toEngineRatings`). */
const cardValue = (p: LineupPlayer, at: Position, key: RatingKey, map: RatingMapConfig): number =>
  Math.max(map.min ?? 0, Math.min(map.max, Math.round(baselineOf(at, key) + (p.ratings[key] - map.neutral) / map.scale)));

/** Offense minus defense as the sim itself weighs it; only its sign is used. */
function engineEdge(rating: MatchupRating, o: LineupPlayer, d: LineupPlayer, pair: MatchupPairing): number {
  const { ratings: r, disks, line } = DEFAULT_GAME_CONFIG;
  if (rating === 'speed') return roleSpeed(DEFAULT_GAME_CONFIG, pair.offense.role) * ratingFactor(o, 'speed', r.effects.speed, r) - roleSpeed(DEFAULT_GAME_CONFIG, pair.defense.role) * ratingFactor(d, 'speed', r.effects.speed, r);
  if (rating === 'hands') return disks.roles[pair.offense.role].contestAttribute + r.effects.hands * ratingDelta(o, 'hands', r) - disks.roles[pair.defense.role].contestAttribute - r.effects.coverage * ratingDelta(d, 'coverage', r);
  if (rating === 'rush') {
    const w = line.power;
    return w.passBlock * ratingDelta(o, 'passBlock', r) + w.strength * ratingDelta(o, 'strength', r) - w.passRush * ratingDelta(d, 'passRush', r) - w.strength * ratingDelta(d, 'strength', r);
  }
  return ratingDelta(o, 'elusiveness', r) - ratingDelta(d, 'tackling', r);
}

const bigDay = (l: StatLine | undefined, bar: Partial<Record<keyof StatLine, number>>): boolean =>
  !!l && (Object.entries(bar) as [keyof StatLine, number][]).some(([k, n]) => (l[k] ?? 0) >= n);

/** The best matchup not yet shown, or null when none clears the bar. */
export function keyMatchup(input: MatchupInput, cfg: MatchupConfig = DEFAULT_MATCHUP): MatchupCard | null {
  const off = input.offense, def: 0 | 1 = off === 0 ? 1 : 0;
  const view = off === 0 ? 'attack' : 'defend';
  const found: MatchupCard[] = [];
  for (const pair of cfg.pairings) {
    const o = input.lineups[off].slots[pair.offense.slot]?.[0], d = input.lineups[def].slots[pair.defense.slot]?.[0];
    if (!o || !d) continue;
    const key = `${pair.kind}:${o.id}:${d.id}`;
    if (input.shown.includes(key)) continue;
    // The rating with the widest claimable edge (else the widest card gap, unclaimed).
    const measured = pair.ratings.map((rating) => {
      const [ok, dk] = KEYS[rating];
      const ov = cardValue(o, pair.offense.position, ok, cfg.ratingMap), dv = cardValue(d, pair.defense.position, dk, cfg.ratingMap);
      const gap = ov - dv, unusual = gap - (baselineOf(pair.offense.position, ok) - baselineOf(pair.defense.position, dk));
      const size = Math.min(Math.abs(gap), Math.abs(unusual)), sign = Math.sign(gap);
      const counted = size >= cfg.minGap && Math.sign(unusual) === sign && Math.sign(engineEdge(rating, o, d, pair)) === sign ? size : 0;
      return { rating, ov, dv, counted };
    });
    const best = measured.reduce((a, b) => (b.counted > a.counted || (b.counted === a.counted && Math.abs(b.ov - b.dv) > Math.abs(a.ov - a.dv)) ? b : a));
    const oLine = input.box.lines[o.id], dLine = input.box.lines[d.id];
    const oDay = bigDay(oLine, cfg.bigDay.offense), dDay = bigDay(dLine, cfg.bigDay.defense);
    const stars = o.overall >= cfg.starOverall && d.overall >= cfg.starOverall;
    const score = best.counted * cfg.gapWeight + (stars ? cfg.starsBonus : 0) + (oDay || dDay ? cfg.bigDayBonus : 0);
    if (score < cfg.minScore || score <= 0) continue;
    const edge: Side | null = best.counted ? (best.ov > best.dv ? 'offense' : 'defense') : null;
    const lines = cfg.words.lines[pair.kind][best.rating];
    const template = edge && lines ? (edge === 'offense' ? lines.offenseEdge : lines.defenseEdge) : oDay ? cfg.words.offenseDay : dDay ? cfg.words.defenseDay : stars ? cfg.words.stars : null;
    if (!template) continue;
    const words = cfg.words.ratings[best.rating];
    const man = (p: LineupPlayer, team: 0 | 1, value: number, what: string, l: StatLine | undefined): MatchupMan =>
      ({ id: p.id, name: shortName(p), jersey: p.jersey, position: p.position, team, value, what, today: (l && boxWords(l)) || null });
    found.push({
      key, kind: pair.kind, rating: best.rating, label: words.label, edge, score,
      offense: man(o, off, best.ov, words.offense, oLine),
      defense: man(d, def, best.dv, words.defense, dLine),
      sentence: template[view].replaceAll('{o}', () => o.lastName).replaceAll('{d}', () => d.lastName),
    });
  }
  const at = (k: MatchupKind): number => cfg.order.indexOf(k);
  const by = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
  found.sort((a, b) => b.score - a.score || at(a.kind) - at(b.kind) || by(a.offense.id, b.offense.id) || by(a.defense.id, b.defense.id));
  return found[0] ?? null;
}
