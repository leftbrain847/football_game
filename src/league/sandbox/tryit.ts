/**
 * "Try it": a house rule on a batch of seeded snaps (every play in the book, across downs and field positions), with
 * the sandbox's physics and laterals, counting how often it fires and what the first few were. When the rule needs
 * something the standard game never or seldom does (a lateral, a fumble), the tryout raises that knob for itself and
 * says so in plain words, so the answer isn't "0 of 48"; if it still hasn't fired it plays more batches, up to
 * `maxBatches`. The first snap it fired on comes back as a film (`snapFilm`) to show. Pure and seeded.
 */
import {
  DEFAULT_GAME_CONFIG, applyPlay, customRuleWords, deepMerge, matchCustomRule, resolveConfig, runPlay, startSeries,
  type CustomRule, type GameConfig, type SimEvent,
} from '../../../engine/src';
import { deriveSeed } from '../../franchise/seeds';
import { snapFilm, type PlayFilm } from '../playview';
import { sandboxEngine, type SandboxSettings } from './index';
import { PHYSICS } from './physics';

/** A knob the tryout may raise for a rule that needs it: which conditions need it and the value it raises it to. */
export interface TryBoost {
  /** Condition ids that need it. */
  needs: readonly string[];
  /** The settings with the knob raised (only ever upward from the person's own value). */
  raise: (s: SandboxSettings) => SandboxSettings | null;
  /** What to say when it's raised. */
  words: string;
}

export interface TryItConfig {
  snaps: number;
  /** Examples kept for the screen. */
  examples: number;
  /** Batches of `snaps` tried before giving up on a rule that hasn't fired. */
  maxBatches: number;
  boosts: readonly TryBoost[];
}

/** The AI lateral chance and fumble rate the tryout plays with when a rule needs them and they're lower. */
export const TRY_LATERALS = 0.15;
export const TRY_FUMBLES = 5;

const fumbleStd = PHYSICS.find((p) => p.id === 'fumbles')!.standard;

export const DEFAULT_TRY_IT: TryItConfig = {
  snaps: 48,
  examples: 3,
  maxBatches: 3,
  boosts: [
    {
      needs: ['lateral', 'lateralCaught', 'droppedLateral'],
      raise: (s) => ((s.aiLaterals ?? 0) >= TRY_LATERALS ? null : { ...s, aiLaterals: TRY_LATERALS }),
      words: `Coaches start with laterals off and learn how often to lateral from film, so this tryout had the computer’s ball carriers pitch it (AI laterals at ${Math.round(TRY_LATERALS * 100)}% a tick). In a league, staffs try laterals now and then and call more of them if they pay.`,
    },
    {
      needs: ['fumble', 'fumbleLost'],
      raise: (s) => ((s.physics?.fumbles ?? fumbleStd) >= TRY_FUMBLES ? null : { ...s, physics: { ...(s.physics ?? {}), fumbles: TRY_FUMBLES } }),
      words: `Fumbles are rare, so this tryout played with fumbles on contact at ${TRY_FUMBLES}×. Your games keep your setting.`,
    },
  ],
};

export interface TryItResult {
  rule: string;
  snaps: number;
  fired: number;
  /** "3rd & 7, 40 to go: slants, 8 yds → incomplete". */
  examples: string[];
  /** Plain words for every knob the tryout raised. */
  raised: string[];
  /** The first snap it fired on, to watch (absent when it never fired). */
  film?: PlayFilm;
  /** What that snap was, in words. */
  filmWords?: string;
}

/** What the series did after the rule, in words. */
const SERIES_WORDS: Record<string, string> = {
  continue: 'next down', firstDown: 'first down', touchdown: 'touchdown', safety: 'safety', turnoverOnDowns: 'turnover on downs',
  interception: 'interception', fumbleLost: 'lost fumble',
};
/** A play id in words: "outsideZone" → "outside zone". */
export const playWords = (id: string): string => id.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase();

export const ordinal = (n: number): string => `${n}${n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'}`;

/** The settings a tryout of `rule` plays with: each knob the rule needs raised (`boosts`), and the words for those raised. */
export function raisedFor(rule: CustomRule, settings: SandboxSettings, boosts: readonly TryBoost[] = DEFAULT_TRY_IT.boosts): { settings: SandboxSettings; raised: string[] } {
  let s: SandboxSettings = settings;
  const raised: string[] = [];
  for (const b of boosts) {
    if (!rule.when.some((c) => b.needs.includes(c.id))) continue;
    const next = b.raise(s);
    if (next) { s = next; raised.push(b.words); }
  }
  return { settings: s, raised };
}

export function tryRule(rule: CustomRule, settings: SandboxSettings, seed: number, cfg: TryItConfig = DEFAULT_TRY_IT): TryItResult {
  const { settings: s, raised } = raisedFor(rule, settings, cfg.boosts);
  const engine = sandboxEngine({ ...s, houseRules: [{ ...rule, off: false }] });
  const c = resolveConfig(deepMerge<GameConfig>(DEFAULT_GAME_CONFIG, engine as GameConfig));
  const ids = c.plays.entries.map((p) => p.id);
  const len = c.sport.field.lengthYds;
  let fired = 0, snaps = 0;
  const examples: string[] = [];
  let first: { setup: { seed: number; down: number; distance: number; yardsToGoal: number }; playId: string; words: string } | null = null;
  for (let i = 0; i < cfg.snaps * cfg.maxBatches; i++) {
    if (i > 0 && i % cfg.snaps === 0 && fired > 0) break;
    snaps++;
    const down = 1 + (i % c.sport.series.downsPerSeries), ytg = Math.max(2, Math.min(len - 2, Math.round(len * (0.15 + 0.7 * (((i * 37) % 100) / 100)))));
    const distance = Math.min(ytg, [10, 7, 3, 1, 15][i % 5]!);
    const playId = ids[i % ids.length]!;
    const setup = { seed: deriveSeed(seed, 'try-it', i), down, distance, yardsToGoal: ytg };
    const ev: SimEvent[] = [];
    const r = runPlay({ config: c, setup, inputs: [{ tick: 0, input: { type: 'callPlay', playId } }, { tick: 1, input: { type: 'snap' } }], inputsAt: (st) => { ev.push(...st.events); return []; }, log: false });
    const series = { ...startSeries(c), drive: { offense: 0 as const, down, distance, yardsToGoal: ytg, spotX: c.sport.field.widthYds / 2, plays: 0 } };
    const all = [...ev, ...r.state.events];
    if (!r.state.result || !matchCustomRule(series.drive, r.state, c, all)) continue;
    fired++;
    if (examples.length < cfg.examples || !first) {
      const out = applyPlay(series, r.state, c, all);
      const y = r.state.result.yards, ruled = out.last?.yards ?? y;
      // What the snap did, then what the rule made of it ("2 yd loss, by the rule 0 yds"), then the series.
      const yds = (v: number): string => (Math.round(v) >= 0 ? `${Math.max(0, Math.round(v))} yds` : `${Math.round(-v)} yd loss`); // a loss under half a yard is 0 yds, not "0 yd loss"
      const words = `${ordinal(down)} & ${distance}, ${ytg} to the goal: ${playWords(playId)}, ${yds(y)}${Math.round(ruled) !== Math.round(y) ? `, by the rule ${yds(ruled)}` : ''} → ${SERIES_WORDS[out.last?.outcome ?? ''] ?? out.last?.outcome ?? '—'}`;
      if (examples.length < cfg.examples) examples.push(words);
      first ??= { setup, playId, words };
    }
  }
  const out: TryItResult = { rule: customRuleWords(rule), snaps, fired, examples, raised };
  if (first) {
    out.film = snapFilm(c, first.setup, first.playId).film;
    out.filmWords = first.words;
  }
  return out;
}
