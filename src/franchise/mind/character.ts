/**
 * Who a man is, as far as you can tell: his five scores (work ethic, composure, leadership, loyalty, ambition) read
 * through looks, never the numbers themselves. Everyone gets a big first look before the draft (and a sharper one
 * if you interviewed him, interviews.ts), then one more look for every season he has been in the league: a sharp one in a season he spent on your team, a blurry one from outside.
 * Each look is his true score plus a seeded miss, folded in by how much it can be trusted (`fold`, the scouting
 * model's step), so what you know gets surer and can start out wrong. Nothing is stored: the same save always gives
 * the same reads. Pure.
 *
 * A screen shows `wordsOf`, never a mean: the words say how sure you are.
 */
import { PERSONALITY_KEYS, type PersonalityKey } from '../config';
import { fold } from '../scouting/estimate';
import type { Estimate } from '../scouting/types';
import { hashNormal } from '../trade/noise';
import type { Player } from '../types';

export interface CharacterConfig {
  /** What anyone would guess of a man they know nothing about: between the two kinds of players a league has (made with it: 55 and 16; drafted into it: 50 and 18). */
  prior: { mean: number; sd: number };
  /** How far off a look can be (one sd, in score points): before the draft, an interview, a season on another team, a season on yours. */
  lookSd: { first: number; interview: number; season: number; own: number };
  /** Where a score changes words: under the first is the lowest, at or over the last the highest. */
  levels: readonly [number, number, number, number];
  /** Known to within this much (sd) or better: `sure` drops the hedge, `likely` says "looks to be", anything wider "might be". */
  sureness: { sure: number; likely: number };
}

export const DEFAULT_CHARACTER_CONFIG: CharacterConfig = {
  prior: { mean: 53, sd: 17 },
  lookSd: { first: 11, interview: 7, season: 20, own: 8 },
  levels: [30, 43, 63, 76],
  sureness: { sure: 4.5, likely: 7.5 },
};

/** The seasons he has been looked at in: every one he finished in the league, and those of them on your team; and whether you interviewed him before his draft. */
export interface Looks { seasons: readonly number[]; own: readonly number[]; interviewed?: boolean }

export type Character = Record<PersonalityKey, Estimate>;

/** The seasons a man has finished in the league by `year` (the season now or next to be played). */
export const seasonsIn = (p: Pick<Player, 'experience'>, year: number): number[] =>
  Array.from({ length: Math.max(0, p.experience) }, (_, i) => year - p.experience + i);

/** What you know of him. A season's miss is the same draw whichever team he was on, only bigger from outside. */
export function characterOf(seed: number, p: Pick<Player, 'id' | 'personality'>, looks: Looks, cfg: CharacterConfig = DEFAULT_CHARACTER_CONFIG): Character {
  const own = new Set(looks.own), out = {} as Character;
  for (const k of PERSONALITY_KEYS) {
    const look = (e: Estimate, when: string | number, sd: number): Estimate => fold(e, p.personality[k] + sd * hashNormal(seed, 'mind-look', p.id, k, when), sd);
    let e = look({ ...cfg.prior }, 'first', cfg.lookSd.first);
    if (looks.interviewed) e = look(e, 'interview', cfg.lookSd.interview);
    for (const y of looks.seasons) e = look(e, y, own.has(y) ? cfg.lookSd.own : cfg.lookSd.season);
    out[k] = { mean: Math.min(99, Math.max(0, e.mean)), sd: e.sd };
  }
  return out;
}

export type Sureness = 'sure' | 'likely' | 'guess';
export const surenessOf = (e: Estimate, cfg: CharacterConfig = DEFAULT_CHARACTER_CONFIG): Sureness =>
  e.sd <= cfg.sureness.sure ? 'sure' : e.sd <= cfg.sureness.likely ? 'likely' : 'guess';

/** 0 (lowest) to 4 (highest); 2 is ordinary. */
export const levelOf = (score: number, cfg: CharacterConfig = DEFAULT_CHARACTER_CONFIG): number => cfg.levels.filter((v) => score >= v).length;

/** Lowest to highest. Each reads after "looks to be" and "might be", and on its own. */
export const CHARACTER_WORDS: Record<PersonalityKey, readonly [string, string, string, string, string]> = {
  workEthic: ['a man who does the minimum', 'a light worker', 'an ordinary worker', 'a hard worker', 'one of the hardest workers around'],
  composure: ['easily rattled', 'quick to lose his cool', 'steady enough', 'calm', 'unshakeable'],
  leadership: ['a man who keeps to himself', 'more follower than leader', 'one voice among many', 'a leader', 'a man the whole room follows'],
  loyalty: ['out for himself', 'quick to move on', 'no more loyal than most', 'loyal', 'loyal to the bone'],
  ambition: ['content where he is', 'easygoing about his career', 'as ambitious as most', 'ambitious', 'never satisfied'],
};

/** One score as a screen lays it out: the hedge ('' when you are sure) apart from the words it hedges. */
export function readOf(key: PersonalityKey, e: Estimate, cfg: CharacterConfig = DEFAULT_CHARACTER_CONFIG): { hedge: string; words: string } {
  const level = levelOf(e.mean, cfg), words = CHARACTER_WORDS[key][level]!, how = surenessOf(e, cfg);
  if (how === 'guess') return level === 2 ? { hedge: 'Nothing stands out yet', words: '' } : { hedge: 'Might be', words };
  return how === 'likely' ? { hedge: 'Looks to be', words } : { hedge: '', words: words[0]!.toUpperCase() + words.slice(1) };
}

/** One score in words, hedged by how sure you are: "Might be a hard worker", "Looks to be a hard worker", "A hard worker". */
export function wordsOf(key: PersonalityKey, e: Estimate, cfg: CharacterConfig = DEFAULT_CHARACTER_CONFIG): string {
  const r = readOf(key, e, cfg);
  return [r.hedge, r.words].filter(Boolean).join(' ');
}

const seasons = (n: number): string => `${n} season${n === 1 ? '' : 's'}`;

/** What the read stands on: "A first look before the draft and 4 seasons in the league, 2 of them on your team". */
export function basisOf(l: Looks): string {
  const n = l.seasons.length, own = l.own.length;
  const before = l.interviewed ? 'A first look and your interview before the draft' : 'A first look before the draft';
  if (!n) return l.interviewed ? before : 'Only a first look, from before the draft';
  const mine = !own ? '' : own === n ? (n === 1 ? ', on your team' : ', all on your team') : `, ${own} of them on your team`;
  return `${before}${l.interviewed ? ', then' : ' and'} ${seasons(n)} in the league${mine}`;
}
