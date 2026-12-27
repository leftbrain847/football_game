/**
 * The tackle gap, drawn (J, 2026-12-07: "too much of a gap at times" between a tackle in the sim and the drawn hit):
 * logged league snaps drawn as `World.frame` draws them (`run_precision_draw.ts`); for each paired hit, how far apart the
 * two are drawn (their root distance less the pair's own spacing, yd) when it fires and over the first frames of the pair,
 * how long until they meet (s, within `meetYds`) and how much of that the carrier spends already in his fall.
 */
import { isKickRow, replayPlay, type GameSimConfig } from '../../src/league';
import type { PlayState, ResolvedConfig } from '../../engine/src';
import { dist, loggedGames, type Dist } from './run_precision_measure';
import { drawSnap } from './run_precision_draw';

const YARD_M = 0.9144, FPS = 60;
export interface TackleGap { hits: number; atFire: Dist; at100ms: Dist; at200ms: Dist; meetS: Dist; contactS: Dist; atContact: Dist }

export function measureTackleGap(games: number, meetYds = 0.1, game?: GameSimConfig): Record<string, TackleGap> {
  const by: Record<string, { fire: number[]; g100: number[]; g200: number[]; meet: number[]; cs: number[]; ac: number[] }> = {};
  for (const wh of loggedGames(games, undefined, undefined, game))
    for (let i = 0; i < wh.plays.length; i++) {
      if (isKickRow(wh.plays[i]!)) continue;
      const st: PlayState[] = [];
      let cfg: ResolvedConfig | null = null;
      replayPlay(wh, i, { each: (s, c) => { st.push(s); cfg = c; } });
      for (const h of drawSnap(st, cfg!, 1).hits) {
        if (h.gapM.length < 13) continue;
        const { fire, g100, g200, meet, cs, ac } = (by[h.kind] ??= { fire: [], g100: [], g200: [], meet: [], cs: [], ac: [] });
        const yd = h.gapM.map((m) => Math.max(0, m) / YARD_M);
        fire.push(yd[0]!);
        g100.push(yd[6]!);
        g200.push(yd[12]!);
        cs.push(h.contactS);
        ac.push(yd[Math.min(yd.length - 1, Math.max(0, Math.round(h.contactS * FPS) - 1))]!);
        const k = yd.findIndex((g) => g <= meetYds);
        meet.push((k < 0 ? yd.length : k) / FPS);
      }
    }
  return Object.fromEntries(Object.entries(by).map(([k, v]) => [k, { hits: v.fire.length, atFire: dist(v.fire), at100ms: dist(v.g100), at200ms: dist(v.g200), meetS: dist(v.meet), contactS: dist(v.cs), atContact: dist(v.ac) }]));
}

