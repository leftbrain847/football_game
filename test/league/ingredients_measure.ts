/**
 * Shared by the ingredient tests (src/league/adapt/ingredients.ts): a small adaptive league played year by year with
 * a given adaptive config, keeping what a measurement needs (each season's film by ingredient, every idea taken to
 * practice, the programs' residuals folded as the offseason folds them), and the phantom: an ingredient given to
 * programs at random, which cannot matter.
 */
import type { DeepPartial, GameConfig } from '../../engine/src';
import { deepMerge } from '../../engine/src';
import { DEFAULT_FRANCHISE_CONFIG } from '../../src/franchise';
import { hashUnit } from '../../src/franchise/trade';
import { newWorld, setRules, type LeagueSimConfig, type LeagueWorld } from '../../src/league';
import { DEFAULT_INGREDIENT_CONFIG, foldResiduals, ingredientsOf, type IngredientConfig, type PlayUnit, type Residuals } from '../../src/league/adapt/ingredients';
import { DEFAULT_ADAPT_CONFIG, type AdaptConfig, type PlayLore } from '../../src/league/adapt/learn';
import type { PlayProgram } from '../../src/league/adapt/program';
import { playSeason } from '../../src/league/season';
import { afterSeason, coachingOf, weekStep } from '../../src/league/world';
import { smallFranchise } from './fixtures';

/** The adaptive config with the ingredient film on (what the switch-on sets), or with other numbers. */
export const ingredientsOn = (over: Partial<IngredientConfig> = {}): AdaptConfig => ({ ...DEFAULT_ADAPT_CONFIG, ingredients: { ...DEFAULT_INGREDIENT_CONFIG, enabled: true, ...over } });

export interface YearSeen {
  year: number;
  /** The season's scrimmage snaps, and those of programs carrying each ingredient. */
  snaps: number;
  called: Record<string, number>;
  /** Ideas taken to practice this offseason, those kept, and each by ingredient. */
  ideas: number; kept: number;
  ideaTags: Record<string, number>; keptTags: Record<string, number>;
  /** Every idea practiced this offseason as the offseason counts it (its snaps, its EPA in hundredths). */
  units: PlayUnit[];
  /** The programs' residuals after this season's film (folded as the offseason folds them), and the lore they are read with. */
  residuals: Residuals;
  lore: Record<string, PlayLore>;
  world: LeagueWorld;
}

/** A small adaptive league, `years` seasons under `rules`, its offseasons run with `acfg`. */
export function playYears(seed: number, years: number, rules: DeepPartial<GameConfig>, cfg: LeagueSimConfig, acfg: AdaptConfig = DEFAULT_ADAPT_CONFIG, onYear?: (y: YearSeen) => void, teams?: () => ReturnType<typeof smallFranchise>): YearSeen[] {
  let w = setRules(newWorld(teams ? teams() : smallFranchise(seed), { adaptive: true }, acfg), rules);
  const out: YearSeen[] = [], icfg = acfg.ingredients ?? DEFAULT_INGREDIENT_CONFIG;
  let residuals: Residuals = {};
  for (let i = 0; i < years; i++) {
    const ruled: LeagueSimConfig = { ...cfg, game: { ...cfg.game, engine: deepMerge(cfg.game.engine as GameConfig, w.rules) as DeepPartial<GameConfig> } };
    const season = playSeason(w.franchise, ruled, undefined, coachingOf(w), w.tendencies ?? {}, weekStep(w, cfg));
    const lore = w.adapt!.lore, called: Record<string, number> = {};
    let snaps = 0;
    for (const [pid, l] of Object.entries(season.tape.plays)) {
      snaps += l[0];
      const p = lore[pid]?.program;
      if (p) for (const t of ingredientsOf(p, icfg)) called[t] = (called[t] ?? 0) + l[0];
    }
    // The same fold the offseason makes (its `keep`: the rules change only before the first season here).
    const changed = JSON.stringify(w.rules) !== w.adapt!.rulesKey;
    residuals = foldResiduals(residuals, season.tape.sits, (pid) => lore[pid]?.program, changed ? acfg.keepOnRuleChange : acfg.keep, icfg);
    const seen: YearSeen = { year: season.year, snaps, called, ideas: 0, kept: 0, ideaTags: {}, keptTags: {}, units: [], residuals, lore, world: w };
    w = afterSeason(w, season, ruled, cfg, DEFAULT_FRANCHISE_CONFIG, acfg, {
      onIdea: (_t, idea, kept, practice) => {
        seen.units.push({ p: idea, w: practice.snaps, e: practice.epa * 100 });
        seen.ideas++;
        if (kept) seen.kept++;
        for (const t of ingredientsOf(idea, icfg)) { seen.ideaTags[t] = (seen.ideaTags[t] ?? 0) + 1; if (kept) seen.keptTags[t] = (seen.keptTags[t] ?? 0) + 1; }
      },
    });
    seen.world = w;
    // What the league's own offseason kept (switch on) is the fold above.
    out.push(seen);
    onYear?.(seen);
  }
  return out;
}

/** The first program of a play's lineage (its parents followed through the lore; itself when it has none on record). */
export function rootOf(pid: string, lore: Readonly<Record<string, Pick<PlayLore, 'parent'>>>): string {
  let at = pid;
  for (let i = 0; i < 64; i++) { const up = lore[at]?.parent; if (!up || up === at) break; at = up; }
  return at;
}

/**
 * A phantom ingredient: `share` of the programs carry it, by a hash of the program's id (`by: 'program'`) or of its
 * lineage's first program (`by: 'lineage'`: a play's children inherit it, as real ingredients are inherited). Draw `m`.
 */
export const phantomTags = (m: number, share: number, by: 'program' | 'lineage', lore: Readonly<Record<string, PlayLore>>) => (p: PlayProgram): string[] =>
  (hashUnit(7, 'phantom', m, by === 'program' ? p.id : rootOf(p.id, lore)) < share ? [`${p.kind}/phantom`] : []);
