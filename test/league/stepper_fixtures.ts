/**
 * Games for the per-snap stepper's parity tests (test/league/stepper.test.ts): a standard league, a standard league
 * under XFL tries and a house rule, an adaptive league one season in (film, win probability, usage, learned rotation,
 * decision records) with house rules, and an adaptive game with injuries raised and rotation lowered so both happen.
 */
import { vi } from 'vitest';
import type { CustomRule, DeepPartial, GameConfig } from '../../engine/src';
import { DEFAULT_LEAGUE_SIM_CONFIG, coachingOf, newSeason, newWorld, setRules, simYears, weekJobs, type GameContext, type GameJob, type GameSimConfig, type InjuryConfig, type LeagueSimConfig, type LeagueWorld } from '../../src/league';
import type { FranchiseState } from '../../src/franchise';
import { DEFAULT_FREAK_CLASS_CONFIG } from '../../src/franchise';
import { DEFAULT_AUDIBLE_CONFIG } from '../../src/league/adapt/audible';
import { DEFAULT_DEFENSE_IDEAS } from '../../src/league/adapt/defense_ideas';
import { DEFAULT_MENTOR_CONFIG } from '../../src/league/mind/mentor';
import { DEFAULT_STAY_CONFIG } from '../../src/league/mind/stay';
import { SMALL, smallFranchise } from './fixtures';
import { QUICK_PRACTICE } from './quick_learn';

// Every file that uses these builds a season first: about 13 s alone, up to 28 on a slow CI machine, so the usual 30 s
// is no guard against a hang here. How fast the engine is has its own check (engine/test/speedBudget.test.ts).
vi.setConfig({ testTimeout: 90_000 });

/** A tiny league: 4 teams, 3 games, so one adaptive season is quick. */
export const TINY: LeagueSimConfig = { ...SMALL, calendar: { ...SMALL.calendar, regularSeasonWeeks: 4 }, schedule: { ...SMALL.schedule, gamesPerSeason: 3, byeWindow: { first: 2, last: 3 } }, playoffs: { ...SMALL.playoffs, perConference: 2 } };
const tinyFranchise = (): FranchiseState => smallFranchise(11);

const PAYS: CustomRule = { name: 'Laterals pay', when: [{ id: 'lateralCaught' }], then: { id: 'offensePoints', n: 3 } };
const NO_CATCH: CustomRule = { name: 'No catches behind the line', when: [{ id: 'catchBehindLine' }], then: { id: 'incomplete' } };
export const HOUSE: DeepPartial<GameConfig> = { customRules: { list: [PAYS] }, specialTeams: { tries: { mode: 'xfl' }, kickoff: { mode: 'return' } } };

/** One played game's inputs: the franchise, the teams, the seed and the options `playGame` takes (via `playJob`'s context). */
export interface ParityGame { name: string; ctx: GameContext; job: GameJob }

let world: LeagueWorld | null = null;
/** The adaptive league with house rules, one season in (built once per test file). */
export function adaptedWorld(): LeagueWorld {
  // Its first season's practice of the house rule is short: the full one gave up on a rule that seldom pays and found
  // nothing, so the world is the same but for the practice's own record (`traits`; checked 2026-12-29), in 60% of the time.
  // Built with audibles off (A7): the world is the one these fixtures were pinned on; the games played on it are the ones with audibles.
  // So are the defenses its staffs would draw up (`defenseIdeas`): that is a summer's practice for each of the files that build this world, and has its own tests.
  // Its one summer is played with no say for a man whose deal ends (`stay`), nobody taught (`mentor`) and no rare bodies in its draft class (`freaks`), for the same reason: they move rosters, and nothing here is about summers.
  return (world ??= simYears(setRules(newWorld(tinyFranchise(), { adaptive: true }), HOUSE), 1, { ...TINY, traits: { ...TINY.traits, ...QUICK_PRACTICE }, stay: { ...DEFAULT_STAY_CONFIG, enabled: false }, mentor: { ...DEFAULT_MENTOR_CONFIG, enabled: false }, freaks: { ...DEFAULT_FREAK_CLASS_CONFIG, enabled: false }, game: { ...TINY.game, audible: { ...DEFAULT_AUDIBLE_CONFIG, enabled: false }, defenseIdeas: { ...DEFAULT_DEFENSE_IDEAS, enabled: false } } }));
}

const injuryUp = (i: InjuryConfig, k: number): InjuryConfig => ({ ...i, contact: Object.fromEntries(Object.entries(i.contact).map(([c, v]) => [c, { ...v, base: v.base * k }])) as InjuryConfig['contact'] });

/**
 * The standard-league games alone. They need no adapted league, so a test that plays only one of these does not build
 * that league's season (and, with the one table on by default, the practice games it learns from first).
 */
export function standardGames(): ParityGame[] {
  const out: ParityGame[] = [];
  const f = tinyFranchise(), t = f.league.teams.map((x) => x.id);
  const std: GameSimConfig = SMALL.game;
  for (const seed of [1, 2, 3]) out.push({ name: `standard ${seed}`, ctx: { franchise: f, game: std, log: true }, job: { home: t[0]!, away: t[1]!, seed, injuries: [], season: 1, week: 1 } });
  out.push({ name: 'standard full length', ctx: { franchise: f, game: DEFAULT_LEAGUE_SIM_CONFIG.game, log: true }, job: { home: t[1]!, away: t[2]!, seed: 5, injuries: [] } });
  const ot: GameSimConfig = { ...SMALL.game, engine: { clock: { quarterSeconds: 60, overtime: { rule: 'bothPossess', maxPeriods: 2 } } } };
  // Seed 2 (was 1): once every caller flips (docs/decisions/ai_flip.md), seed 1 no longer goes to overtime.
  // Seed 7 (was 2) since the fourth switch-on (docs/decisions/switch_on_4.md), for the same reason; its ablation was run on seed 2.
  out.push({ name: 'standard overtime', ctx: { franchise: f, game: ot, log: true }, job: { home: t[0]!, away: t[3]!, seed: 7, injuries: [] } });
  const ruled: GameSimConfig = { ...DEFAULT_LEAGUE_SIM_CONFIG.game, engine: { clock: { quarterSeconds: 300 }, customRules: { list: [NO_CATCH] }, specialTeams: { tries: { mode: 'xfl' } } } };
  out.push({ name: 'standard xfl + house rule', ctx: { franchise: f, game: ruled, log: true }, job: { home: t[2]!, away: t[3]!, seed: 44, injuries: [] } });
  return out;
}

/** A game with kicks run back as snaps, whatever the league's default says (`GameSimConfig.kicking`): the one with `return` rows. */
export function returnsGame(): ParityGame {
  const f = tinyFranchise(), t = f.league.teams.map((x) => x.id), D = DEFAULT_LEAGUE_SIM_CONFIG.game;
  const game: GameSimConfig = { ...D, engine: { ...(D.engine as object), clock: { quarterSeconds: 300 } } as DeepPartial<GameConfig>, kicking: { enabled: true } };
  return { name: 'standard kicks run back', ctx: { franchise: f, game, log: true }, job: { home: t[0]!, away: t[2]!, seed: 3, injuries: [] } };
}

export function parityGames(): ParityGame[] {
  const out = standardGames();
  const w = adaptedWorld(), c = coachingOf(w)!;
  const s = newSeason(w.franchise, TINY);
  const game: GameSimConfig = { ...TINY.game, engine: { ...(TINY.game.engine as object), ...HOUSE } as DeepPartial<GameConfig> };
  const base: GameContext = { franchise: w.franchise, game, coaching: c, film: s.tape, log: true, ...(w.tendencies ? { tendencies: w.tendencies } : {}) };
  weekJobs(w.franchise, s).forEach((j, i) => out.push({ name: `adaptive ${i}`, ctx: base, job: j }));
  const hurtful: GameSimConfig = { ...game, engine: { ...(game.engine as object), clock: { quarterSeconds: 300 } } as DeepPartial<GameConfig>, injury: injuryUp(game.injury, 25), rotation: { RB: 0.4, LE: 0.5, RE: 0.5, LDT: 0.5, RDT: 0.5, X: 0.6, Z: 0.6, H: 0.5 } };
  const j0 = weekJobs(w.franchise, s)[0]!;
  out.push({ name: 'adaptive injuries + rotation', ctx: { ...base, game: hurtful }, job: { ...j0, seed: 909 } });
  return out;
}

/** A 64-bit hex fingerprint of any JSON value (two FNV-1a passes). */
export function fingerprint(v: unknown): string {
  const t = JSON.stringify(v);
  let a = 0x811c9dc5, b = 0x9747b28c;
  for (let i = 0; i < t.length; i++) {
    const c = t.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193) >>> 0;
    b = Math.imul(b ^ c, 0x5bd1e995) >>> 0; b ^= b >>> 15;
  }
  return `${a.toString(16).padStart(8, '0')}${(b >>> 0).toString(16).padStart(8, '0')}:${t.length}`;
}
