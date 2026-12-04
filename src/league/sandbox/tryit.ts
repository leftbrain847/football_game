/**
 * "Try it": a house rule on a batch of seeded snaps (every play in the book, across downs and field positions), with
 * the sandbox's physics and laterals, counting how often it fires and what the first few were. Pure and seeded.
 */
import {
  DEFAULT_GAME_CONFIG, applyPlay, customRuleWords, deepMerge, matchCustomRule, resolveConfig, runPlay, startSeries,
  type CustomRule, type GameConfig, type SimEvent,
} from '../../../engine/src';
import { deriveSeed } from '../../franchise/seeds';
import { sandboxEngine, type SandboxSettings } from './index';

export interface TryItConfig {
  snaps: number;
  /** Examples kept for the screen. */
  examples: number;
}

export const DEFAULT_TRY_IT: TryItConfig = { snaps: 48, examples: 3 };

export interface TryItResult {
  rule: string;
  snaps: number;
  fired: number;
  /** "3rd & 7 at the 40: slants, an 8-yard catch → incomplete pass". */
  examples: string[];
}

const ordinal = (n: number): string => `${n}${n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'}`;

export function tryRule(rule: CustomRule, settings: SandboxSettings, seed: number, cfg: TryItConfig = DEFAULT_TRY_IT): TryItResult {
  const engine = sandboxEngine({ ...settings, houseRules: [{ ...rule, off: false }] });
  const c = resolveConfig(deepMerge<GameConfig>(DEFAULT_GAME_CONFIG, engine as GameConfig));
  const ids = c.plays.entries.map((p) => p.id);
  const len = c.sport.field.lengthYds;
  let fired = 0;
  const examples: string[] = [];
  for (let i = 0; i < cfg.snaps; i++) {
    const down = 1 + (i % c.sport.series.downsPerSeries), ytg = Math.max(2, Math.min(len - 2, Math.round(len * (0.15 + 0.7 * (((i * 37) % 100) / 100)))));
    const distance = Math.min(ytg, [10, 7, 3, 1, 15][i % 5]!);
    const playId = ids[i % ids.length]!;
    const ev: SimEvent[] = [];
    const r = runPlay({ config: c, setup: { seed: deriveSeed(seed, 'try-it', i), down, distance, yardsToGoal: ytg }, inputs: [{ tick: 0, input: { type: 'callPlay', playId } }, { tick: 1, input: { type: 'snap' } }], inputsAt: (s) => { ev.push(...s.events); return []; }, log: false });
    const series = { ...startSeries(c), drive: { offense: 0 as const, down, distance, yardsToGoal: ytg, spotX: c.sport.field.widthYds / 2, plays: 0 } };
    const all = [...ev, ...r.state.events];
    if (!r.state.result || !matchCustomRule(series.drive, r.state, c, all)) continue;
    fired++;
    if (examples.length < cfg.examples) {
      const out = applyPlay(series, r.state, c, all);
      const y = r.state.result.yards;
      examples.push(`${ordinal(down)} & ${distance}, ${ytg} to go: ${playId}, ${y >= 0 ? `${Math.round(y)} yds` : `${Math.round(-y)} yd loss`} → ${out.last?.outcome === 'continue' ? 'next down' : out.last?.outcome ?? '—'}`);
    }
  }
  return { rule: customRuleWords(rule), snaps: cfg.snaps, fired, examples };
}
