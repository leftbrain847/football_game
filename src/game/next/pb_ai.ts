/**
 * New plays on their ball (lane PB): in a game with no staff behind the computer, some of its calls become an added
 * play of the same kind. Pure and seeded by the snap, so the same game gets the same calls. `screen.ts` calls it only
 * where New plays are on.
 */
import { DEFAULT_NEXT_PB } from '../../../engine/src/config/next/pb';
import { drawer, type GameConfig } from '../../../engine/src';
import { playSeed, type AiPlay, type GameState } from '../session';

export interface PbAiConfig {
  /** Chance a call becomes an added play, by the kind it was. */
  share: { run: number; pass: number };
  /** How often each comes up among its kind (absent: never). The gadgets are rare: they work once. */
  weights: Record<string, number>;
  /** With less than this to the goal line they keep to the standard book, yards. */
  fromYds: number;
  /** A long yardage pass isn't thrown short: from this distance only the plays in `deep` may replace it. */
  longYds: number;
  deep: string[];
  /** Mixed into the snap's seed, so this draw is no other draw. */
  salt: number;
}

export const PB_AI: PbAiConfig = {
  share: { run: 0.35, pass: 0.3 },
  weights: { readOption: 4, jetSweep: 1.5, endAround: 0.6, reverse: 0.4, rpoGlance: 2, rpoStick: 2, rbScreen: 1, bubbleScreen: 1, tunnelScreen: 1, teScreen: 0.7, paPostCross: 1.2 },
  fromYds: 6,
  longYds: 11,
  deep: ['paPostCross', 'rbScreen', 'tunnelScreen'],
  salt: 0x70625f61,
};

/** Their call, or an added play in its place. A staff's own play (`entry`) and a try stay as they are. */
export function pbAiPlay(play: AiPlay, g: GameState, base: GameConfig, c: PbAiConfig = PB_AI): AiPlay {
  const d = g.series.drive, kind = base.plays.entries.find((p) => p.id === play.playId)?.type;
  if (play.entry || g.try || !kind || d.yardsToGoal < c.fromYds) return play;
  const rand = drawer((playSeed(g) ^ c.salt) >>> 0);
  if (rand() >= c.share[kind]) return play;
  const long = kind === 'pass' && d.distance >= c.longYds;
  const pool = DEFAULT_NEXT_PB.entries.filter((e) => e.type === kind && (c.weights[e.id] ?? 0) > 0 && (!long || c.deep.includes(e.id)));
  let at = rand() * pool.reduce((sum, e) => sum + c.weights[e.id]!, 0);
  for (const e of pool) if ((at -= c.weights[e.id]!) < 0) return { playId: e.id };
  return play;
}
