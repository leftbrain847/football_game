import type { CoverageType } from './defense';

/**
 * A pass concept: routes per side, listed outside → in. Receivers beyond a
 * list's length repeat its last route. The strong side is the side with more
 * receivers (a coin flip on a tie).
 */
export const CONCEPT_DEPTHS = ['short', 'medium', 'deep'] as const;
export type ConceptDepth = (typeof CONCEPT_DEPTHS)[number];
export type DistanceBand = 'short' | 'medium' | 'long';

export interface Concept {
  id: string;
  label: string;
  /** Where the concept attacks; the caller leans on it by down and distance. */
  depth: ConceptDepth;
  strong: string[];
  weak: string[];
  /** How well the concept attacks each coverage (0–1). */
  fit: Record<CoverageType, number>;
}

export const ROUTE_BREAKS = ['in', 'out', 'vertical', 'stop'] as const;
/** Where a route ends up heading: across the field (`in` toward the middle, `out` toward the sideline), straight up, or settling. */
export type RouteBreak = (typeof ROUTE_BREAKS)[number];
export const ROUTE_ALIGNS = ['outside', 'inside', 'any'] as const;
/** Who runs it: the widest receiver on a side (`outside`), anyone inside him (`inside`), or either. */
export type RouteAlign = (typeof ROUTE_ALIGNS)[number];

/** What the generated play-caller knows about a route. */
export interface RouteTag {
  depth: ConceptDepth;
  breaks: RouteBreak;
  align: RouteAlign;
  /** How often it's drawn, relative to the others. */
  weight: number;
}

export const PLAYCALL_MODES = ['generated', 'concepts'] as const;
/** `generated`: a random but sensible combination every play (rules below). `concepts`: one of the fixed concepts. */
export type PlaycallMode = (typeof PLAYCALL_MODES)[number];

/** Rules for generated plays: draw a route per receiver, keep the combination only if it reads like football. */
export interface GeneratorRules {
  routes: Record<string, RouteTag>;
  /** Stretch the defense high and low: at least one deep route and one short one (with 3+ receivers). */
  needHighLow: boolean;
  /** At most this many receivers breaking the same way. */
  maxSameBreak: number;
  /** Routes that may be run twice in one play (e.g. paired verticals); any other appears once. */
  canRepeat: string[];
  /** Every two receivers' routes end at least this far apart, so nobody runs into the same spot, in yards. */
  minEndGapYds: number;
  /** Draws per play before settling for the best one found. */
  maxTries: number;
}

/** The automatic play-caller. */
export interface PlaybookConfig {
  mode: PlaycallMode;
  generator: GeneratorRules;
  concepts: Concept[];
  /** Pick weight = fit ^ this. Higher = the caller sticks to the best answer; 0 = any concept. */
  fitSharpness: number;
  /** Pre-snap motion is part of the game (off: no motion is called or offered). */
  allowMotion: boolean;
  /** Receivers put in motion each play by default. */
  motionsPerPlay: number;
  /** Motions the caller picks from. */
  motionIds: string[];
  /** Down-and-distance tendencies: yards to go up to `shortMaxYds` is short, from `longMinYds` long. */
  situational: {
    shortMaxYds: number;
    longMinYds: number;
    /** Multiplier on a concept's pick weight, by distance band and concept depth. */
    weights: Record<DistanceBand, Record<ConceptDepth, number>>;
  };
}

export const DEFAULT_PLAYBOOK: PlaybookConfig = {
  mode: 'generated',
  generator: {
    routes: {
      go: { depth: 'deep', breaks: 'vertical', align: 'any', weight: 1 },
      fade: { depth: 'deep', breaks: 'vertical', align: 'outside', weight: 0.6 },
      seam: { depth: 'deep', breaks: 'vertical', align: 'inside', weight: 0.8 },
      post: { depth: 'deep', breaks: 'in', align: 'any', weight: 1 },
      corner: { depth: 'deep', breaks: 'out', align: 'any', weight: 0.9 },
      wheel: { depth: 'deep', breaks: 'out', align: 'inside', weight: 0.6 },
      dig: { depth: 'medium', breaks: 'in', align: 'any', weight: 1 },
      curl: { depth: 'medium', breaks: 'stop', align: 'outside', weight: 0.9 },
      comeback: { depth: 'medium', breaks: 'stop', align: 'outside', weight: 0.7 },
      deepOut: { depth: 'medium', breaks: 'out', align: 'outside', weight: 0.8 },
      out: { depth: 'short', breaks: 'out', align: 'any', weight: 0.9 },
      hitch: { depth: 'short', breaks: 'stop', align: 'outside', weight: 0.8 },
      slant: { depth: 'short', breaks: 'in', align: 'any', weight: 1 },
      in: { depth: 'short', breaks: 'in', align: 'any', weight: 0.7 },
      drag: { depth: 'short', breaks: 'in', align: 'inside', weight: 0.9 },
      flat: { depth: 'short', breaks: 'out', align: 'inside', weight: 0.9 },
    },
    needHighLow: true,
    maxSameBreak: 2,
    canRepeat: ['go'],
    minEndGapYds: 6,
    maxTries: 40,
  },
  concepts: [
    { id: 'smash', depth: 'medium', label: 'Smash', strong: ['hitch', 'corner'], weak: ['slant'], fit: { zone: 1, cover3: 0.6, man: 0.4, hybrid: 0.9, cover1: 0.4, quarters: 0.7, sink: 0.9, trap: 0.4, runBlitz: 0.5, tampa: 0.8, poach: 0.7 } },
    { id: 'flood', depth: 'medium', label: 'Flood', strong: ['go', 'out', 'flat'], weak: ['post'], fit: { zone: 1, cover3: 1, man: 0.4, hybrid: 0.7, cover1: 0.4, quarters: 0.8, sink: 0.9, trap: 0.5, runBlitz: 0.5, tampa: 0.9, poach: 0.8 } },
    { id: 'curlFlat', depth: 'short', label: 'Curl-flat', strong: ['curl', 'flat'], weak: ['curl', 'flat'], fit: { zone: 1, cover3: 1, man: 0.3, hybrid: 0.6, cover1: 0.3, quarters: 1, sink: 0.7, trap: 0.3, runBlitz: 0.4, tampa: 1, poach: 1 } },
    { id: 'slants', depth: 'short', label: 'Slants', strong: ['slant', 'slant'], weak: ['slant'], fit: { zone: 0.5, cover3: 0.8, man: 1, hybrid: 0.7, cover1: 1, quarters: 0.6, sink: 0.8, trap: 0.7, runBlitz: 1, tampa: 0.7, poach: 0.6 } },
    { id: 'verticals', depth: 'deep', label: 'Verticals', strong: ['go', 'go'], weak: ['go', 'go'], fit: { zone: 0.6, cover3: 0.9, man: 0.7, hybrid: 0.9, cover1: 0.7, quarters: 0.4, sink: 0.8, trap: 0.8, runBlitz: 0.8, tampa: 0.4, poach: 0.5 } },
    { id: 'postWheel', depth: 'deep', label: 'Post-wheel', strong: ['post', 'wheel'], weak: ['dig'], fit: { zone: 0.5, cover3: 0.6, man: 1, hybrid: 0.8, cover1: 1, quarters: 0.5, sink: 0.9, trap: 0.6, runBlitz: 1, tampa: 0.6, poach: 0.7 } },
    { id: 'digPost', depth: 'deep', label: 'Dig-post', strong: ['post', 'dig'], weak: ['hitch'], fit: { zone: 0.9, cover3: 0.8, man: 0.5, hybrid: 0.9, cover1: 0.5, quarters: 0.6, sink: 0.3, trap: 1, runBlitz: 0.6, tampa: 0.5, poach: 0.8 } },
  ],
  fitSharpness: 2,
  allowMotion: false,
  motionsPerPlay: 1,
  motionIds: ['jet', 'shiftIn', 'shiftOut', 'orbit'],
  situational: {
    shortMaxYds: 3,
    longMinYds: 8,
    weights: {
      short: { short: 2, medium: 1, deep: 0.5 },
      medium: { short: 1, medium: 1.5, deep: 1 },
      long: { short: 0.4, medium: 1.2, deep: 2 },
    },
  },
};
