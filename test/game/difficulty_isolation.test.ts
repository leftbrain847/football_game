/**
 * Difficulty never reaches AI-vs-AI football (J, 2026-12-03: "confirm that ai vs ai will still put out expected
 * outcomes regardless of difficulty settings - this is especially important for adaptation").
 *
 * Structural: nothing under engine/src, src/league, src/franchise or src/teams can import the difficulty modules, even
 * through other files; only the game screen and the settings UI do. Behavioural: simmed drives, a full AI-vs-AI game
 * and (where src/league exists) league games come out bit-identical whatever difficulty is stored.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { applyPlay, callDefense, callOffense, defenseLayer, playSetupOf, resolveConfig, runPlay, startSeries, type SeriesState } from '../../engine/src';
import { generateFranchise, type FranchiseState } from '../../src/franchise';
import { DEFAULT_SCREEN, newGame, simTheirDrive, type GameState } from '../../src/game';
import { DIFFICULTY_STORE, loadDifficulty, saveDifficulty } from '../../src/client/difficulty';
import { saveRunRealism } from '../../src/client/run_realism';
import { base } from './difficulty_harness';

/** Every source file, by its path from the repo root (`src/game/difficulty.ts`). */
const SOURCES: Record<string, string> = Object.fromEntries(
  Object.entries({
    ...import.meta.glob<string>('../../src/**/*.{ts,js,mjs}', { query: '?raw', import: 'default', eager: true }),
    ...import.meta.glob<string>('../../engine/src/**/*.{ts,js,mjs}', { query: '?raw', import: 'default', eager: true }),
  })
    .filter(([k]) => !k.endsWith('.d.ts'))
    .map(([k, v]) => [k.replace(/^\.\.\/\.\.\//, ''), v]),
);
const DIFFICULTY_MODULES = ['src/game/difficulty.ts', 'src/client/difficulty.ts'];
/** AI-vs-AI football and everything it is built from. */
const AI_ROOTS = ['engine/src/', 'src/league/', 'src/franchise/', 'src/teams/'];
/** The only files allowed to import the difficulty modules directly. */
const ALLOWED_IMPORTERS = ['src/client/game/screen.ts', 'src/client/difficulty.ts', 'src/client/menu.ts', 'src/game/shared_level.ts'];

/** `a/b/../c/./d` → `a/c/d`. */
function normalize(path: string): string {
  const out: string[] = [];
  for (const part of path.split('/')) {
    if (part === '..') out.pop();
    else if (part && part !== '.') out.push(part);
  }
  return out.join('/');
}

/** Relative imports of a file (static, side-effect, re-export and dynamic), resolved to source files. */
function importsOf(file: string): string[] {
  const src = SOURCES[file] ?? '';
  const dir = file.slice(0, file.lastIndexOf('/'));
  const specs = [...src.matchAll(/(?:from\s+|import\s*\(\s*|import\s+)['"](\.[^'"]+)['"]/g)].map((m) => m[1]!);
  return specs.flatMap((s) => {
    const p = normalize(`${dir}/${s}`);
    const hit = [p, `${p}.ts`, `${p}.js`, `${p}/index.ts`, `${p}/index.js`, p.replace(/\.js$/, '.ts')].find((c) => c in SOURCES);
    return hit ? [hit] : [];
  });
}

/** Every file reachable by imports from `starts`. */
function reachable(starts: string[]): Set<string> {
  const seen = new Set<string>();
  const todo = [...starts];
  while (todo.length) {
    const f = todo.pop()!;
    if (seen.has(f)) continue;
    seen.add(f);
    todo.push(...importsOf(f));
  }
  return seen;
}

/** The run realism sliders (J, 2026-12-06, src/game/run_realism.ts): held apart the same way. */
const REALISM_MODULES = ['src/game/run_realism.ts', 'src/client/run_realism.ts'];
const REALISM_IMPORTERS = ['src/client/game/screen.ts', 'src/client/run_realism.ts', 'src/game/shared_level.ts'];

describe('run realism isolation: structural', () => {
  it('nothing under engine/src, src/league, src/franchise or src/teams reaches it; src/game does not re-export it; only the screen imports it', () => {
    expect(REALISM_MODULES.every((m) => m in SOURCES)).toBe(true);
    const reach = reachable(Object.keys(SOURCES).filter((f) => AI_ROOTS.some((r) => f.startsWith(r))));
    expect(REALISM_MODULES.filter((m) => reach.has(m))).toEqual([]);
    expect(reachable(['src/game/index.ts']).has(REALISM_MODULES[0]!)).toBe(false);
    const importers = Object.keys(SOURCES).filter((f) => importsOf(f).some((i) => REALISM_MODULES.includes(i)));
    expect(importers.every((f) => REALISM_IMPORTERS.includes(f))).toBe(true);
  });
});

describe('difficulty isolation: structural', () => {
  it('nothing under engine/src, src/league, src/franchise or src/teams reaches a difficulty module, even indirectly', () => {
    const starts = Object.keys(SOURCES).filter((f) => AI_ROOTS.some((r) => f.startsWith(r)));
    expect(starts.length).toBeGreaterThan(50);
    expect(DIFFICULTY_MODULES.every((m) => m in SOURCES)).toBe(true);
    const reach = reachable(starts);
    expect(DIFFICULTY_MODULES.filter((m) => reach.has(m))).toEqual([]);
  });

  it('src/game does not re-export it: `import … from "../game"` cannot pull it in', () => {
    expect(reachable(['src/game/index.ts']).has(DIFFICULTY_MODULES[0]!)).toBe(false);
    expect(reachable(['src/game/index.ts']).has('src/game/session.ts')).toBe(true);
  });

  it('only the game screen and the settings UI import it', () => {
    const importers = Object.keys(SOURCES)
      .filter((f) => importsOf(f).some((i) => DIFFICULTY_MODULES.includes(i)))
      .sort();
    expect(importers.every((f) => ALLOWED_IMPORTERS.includes(f))).toBe(true);
    expect(importers).toContain('src/client/game/screen.ts');
  });

  it('the engine resolves with no knowledge of it: the legacy engine level stays Pro (empty)', () => {
    expect(base.difficulty.selectedId).toBe('pro');
    expect(base.difficulty.levels.find((l) => l.id === 'pro')?.overrides).toEqual({});
  });
});

/** A stand-in for the browser's localStorage, so the stored setting is real for the code that reads it. */
class MemoryStore {
  private m = new Map<string, string>();
  getItem(k: string): string | null {
    return this.m.get(k) ?? null;
  }
  setItem(k: string, v: string): void {
    this.m.set(k, v);
  }
}

const g = globalThis as unknown as { window?: { localStorage: MemoryStore } };
function storeDifficulty(run: 'rookie' | 'hallOfFame', pass: 'rookie' | 'hallOfFame'): void {
  const store = new MemoryStore();
  saveDifficulty(store, { run, pass });
  g.window = { localStorage: store };
  expect(store.getItem(DIFFICULTY_STORE.key)).not.toBeNull();
  expect(loadDifficulty(store)).toEqual({ run, pass });
}
afterEach(() => {
  delete g.window;
});

/** A full game with the AI on both sides: every snap called by the coordinators and played to the whistle. */
function aiVsAi(seed: number, maxPlays = 120): SeriesState {
  const cfg = resolveConfig(base);
  let series = startSeries(cfg);
  for (let i = 0; i < maxPlays; i++) {
    const s = (Math.imul(seed ^ 0x9e3779b9, 31) + Math.imul(i + 1, 2654435761)) >>> 0;
    const setup = playSetupOf(series, s);
    const c = resolveConfig(base, defenseLayer(callDefense(setup, base, s)));
    const playId = callOffense(setup, base, s ^ 0x5bd1e995);
    const r = runPlay({ config: c, setup, inputs: [{ tick: 0, input: { type: 'callPlay', playId } }, { tick: 1, input: { type: 'snap' } }], log: false });
    series = applyPlay(series, r.state, c);
  }
  return series;
}

/** Their drives simmed (the game screen's Sim drive). */
function simmedDrives(seed: number): GameState[] {
  let game = newGame(seed, base);
  game = { ...game, series: { ...game.series, drive: { ...game.series.drive, offense: 1 } }, drives: [1, 1] };
  const out: GameState[] = [];
  for (let i = 0; i < 3 && !game.over; i++) {
    game = simTheirDrive(game, base, DEFAULT_SCREEN.flow).game;
    out.push(game);
    // Hand it back to them for the next drive (as if your drive ended at once).
    game = { ...game, series: { ...game.series, drive: { ...game.series.drive, offense: 1 } } };
  }
  return out;
}

type LeagueModule = { playGame?: (state: FranchiseState, home: string, away: string, seed: number) => unknown };
const leagueModules = import.meta.glob<LeagueModule>('../../src/league/index.ts', { eager: true });
const league = Object.values(leagueModules)[0];

describe('difficulty isolation: AI-vs-AI results are bit-identical whatever is stored', () => {
  const runAll = () => ({
    games: [3, 17].map((s) => aiVsAi(s)),
    drives: [5, 29].map((s) => simmedDrives(s)),
    league: league?.playGame ? (() => {
      const fr = generateFranchise(11, { league: { conferences: 1, divisionsPerConference: 2, teamsPerDivision: 2 } });
      const ids = fr.league.teams.map((t) => t.id);
      return league.playGame!(fr, ids[0]!, ids[1]!, 99);
    })() : null,
  });

  it('nothing stored, the easiest stored, the hardest stored: the same games, play for play', () => {
    const none = JSON.stringify(runAll());
    storeDifficulty('rookie', 'rookie');
    const easiest = JSON.stringify(runAll());
    storeDifficulty('hallOfFame', 'hallOfFame');
    const hardest = JSON.stringify(runAll());
    storeDifficulty('hallOfFame', 'rookie');
    const split = JSON.stringify(runAll());
    // Run realism's sliders stored at their ends change nothing either.
    saveRunRealism(g.window!.localStorage, { breakdown: 2, leverage: 2, armTackle: 2, turnCost: 2, fatigue: 2 });
    expect(JSON.stringify(runAll())).toBe(none);
    expect(easiest).toBe(none);
    expect(hardest).toBe(none);
    expect(split).toBe(none);
    // The games really were played (not empty results that would trivially match), the league's too once it exists.
    expect(none.length).toBeGreaterThan(1000);
    if ('src/league/index.ts' in SOURCES) expect(JSON.parse(none).league).not.toBeNull();
  }, 180_000);
});
