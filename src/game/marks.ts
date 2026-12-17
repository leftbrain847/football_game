/**
 * How the marks on the turf read (pure: the 3D layer in src/client/game/world.ts draws them). Which marks show at a
 * moment, how a catch dot looks for its openness, and how much a mark grows with the camera's distance so it keeps a
 * readable size on a phone in the wide shot (RedZone's dots and landing shadow are a few px whatever the zoom).
 */
import type { Phase } from '../../engine/src';

/** What the screen knows about the moment, for the marks. */
export interface MarkMoment {
  phase: Phase;
  /** Your play (not the AI's you watch). */
  yours: boolean;
  callType: 'run' | 'pass';
  /** The QB still has the ball. */
  qbHolds: boolean;
  /** Someone is carrying the ball after a catch or handoff (you steer him). */
  carrying: boolean;
  /** The play picker is up (nothing called yet). */
  picking: boolean;
}

export interface MarksShown {
  routes: boolean;
  /** Each receiver's tint ring at his feet. */
  tints: boolean;
  /** The ring under the man you steer. */
  carrierRing: boolean;
}

/** Route lines and tints while you set up and read a pass; the carrier's ring while you steer him, and never after the whistle. */
export function marksShown(m: MarkMoment): MarksShown {
  const setUp = m.yours && !m.picking;
  return {
    routes: setUp,
    tints: setUp && m.callType === 'pass' && (m.phase === 'presnap' || (m.phase === 'live' && m.qbHolds)),
    carrierRing: m.yours && m.carrying && m.phase === 'live',
  };
}

export interface MarkSizing {
  /** Marks are sized in metres for a camera this far away; further, they grow to hold their size on screen. */
  refDistM: number;
  /** ...up to this many times. */
  maxScale: number;
}

export const DEFAULT_MARK_SIZING: MarkSizing = { refDistM: 48, maxScale: 2.4 };

/** How much to grow a mark seen from `distM` metres. */
export function markScale(distM: number, s: MarkSizing = DEFAULT_MARK_SIZING): number {
  if (!(distM > 0)) return 1;
  return Math.min(s.maxScale, Math.max(1, distM / s.refDistM));
}

/** A catch dot, closed → open: a faint point when covered, a lit dot with a glow round it in the receiver's colour when open. */
export interface DotLook {
  /** Opacity of the dot, closed and open. */
  disc: [number, number];
  ring: [number, number];
  /** The glow: its opacity at full openness, and its radius in dot radii (it swells as the window opens). */
  glow: number;
  glowScale: [number, number];
  /** No glow below this openness (0-1): a covered dot stays quiet. */
  glowFrom: number;
}

export const DEFAULT_DOT_LOOK: DotLook = { disc: [0.22, 1], ring: [0.3, 0.95], glow: 0.75, glowScale: [2.2, 3.4], glowFrom: 0.15 };

/**
 * The dot's opacities and glow for an openness 0-1. `guide` (0-1, the difficulty's guide opacity) scales the disc, ring
 * and glow, so a guide of 0 hides the target entirely; 1 leaves the look as it was.
 */
export function dotLook(open: number, look: DotLook = DEFAULT_DOT_LOOK, guide = 1): { disc: number; ring: number; glow: number; glowScale: number } {
  const o = Math.min(1, Math.max(0, Number.isFinite(open) ? open : 0));
  const k = Math.min(1, Math.max(0, Number.isFinite(guide) ? guide : 0));
  const g = o <= look.glowFrom ? 0 : (o - look.glowFrom) / (1 - look.glowFrom);
  const eased = g * g * (3 - 2 * g);
  const mix = (r: [number, number]) => r[0] + (r[1] - r[0]) * o;
  return { disc: mix(look.disc) * k, ring: mix(look.ring) * k, glow: look.glow * eased * k, glowScale: look.glowScale[0] + (look.glowScale[1] - look.glowScale[0]) * eased };
}
