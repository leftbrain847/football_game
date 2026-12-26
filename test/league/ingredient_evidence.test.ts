/**
 * The evidence for the ingredient film (src/league/adapt/ingredients.ts; docs/decisions/every_ingredient_evaluated.md),
 * measured on whole small leagues. `LONG=1` only: each run plays real seasons and prints one JSON line a season.
 * Nothing is asserted beyond the run having film: the numbers are the report.
 *
 * - `ARM=null`: a standard league (switch off). Beside the real ingredients, phantoms (an ingredient handed to
 *   programs at random, by program and by lineage, `DRAWS` of each): how often does the rule believe one, how much,
 *   and what does that do to an idea's odds? Read under several rules on the same film.
 * - `ARM=signal`: a league whose house rule pays 3 points (`PTS`) for a designed run that ends with a wide receiver
 *   (`RULE=carry`: the ingredient is `run/design=wide`) or for a catch by a tight end (the default), with the switch
 *   off and on from the same seed: the share of called snaps and of ideas carrying the ingredients, season by season,
 *   and what the league believes.
 *
 * `DUMP` (a folder): the null run keeps each season's residuals there and reads them back instead of playing again;
 * `CAP`: another `capSnaps`. `YEARS` (default 5), `SEED` (11), `QUARTER` (seconds, default 120), `TEAMS` (8 or 16).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { NEXT_ALL_ON, type CustomRule } from '../../engine/src';
import { generateFranchise } from '../../src/franchise';
import { DEFAULT_ADAPTIVE_CONFIG, expish } from '../../src/league/adapt/choose';
import { DEFAULT_INGREDIENT_CONFIG, addLines, ingredientLines, ingredientWorth, ingredientsOf, unitLines } from '../../src/league/adapt/ingredients';
import type { BinRule, HeightLine } from '../../src/league/usage/learn';
import { SMALL } from './fixtures';
import { ingredientsOn, phantomTags, playYears, type YearSeen } from './ingredients_measure';

const LONG = !!process.env.LONG, ARM = process.env.ARM ?? 'null';
const YEARS = Number(process.env.YEARS ?? 5), SEED = Number(process.env.SEED ?? 11), QUARTER = Number(process.env.QUARTER ?? 120), TEAMS = Number(process.env.TEAMS ?? 8);
const DRAWS = Number(process.env.DRAWS ?? 200), PTS = Number(process.env.PTS ?? 3);
const CFG = { ...SMALL, game: { ...SMALL.game, engine: { clock: { quarterSeconds: QUARTER }, ...NEXT_ALL_ON } } };
const teams = TEAMS === 8 ? undefined : () => generateFranchise(SEED, { league: { conferences: 2, divisionsPerConference: 2, teamsPerDivision: TEAMS / 4 } });
const r3 = (x: number): number => Math.round(x * 1000) / 1000;
const RULES: Record<string, BinRule> = {
  shipped: DEFAULT_INGREDIENT_CONFIG.rule,
  usage: { priorPlayers: 30, minPlayers: 12, minZ: 2 },
  bar1: { ...DEFAULT_INGREDIENT_CONFIG.rule, minZ: 1 },
  noBar: { ...DEFAULT_INGREDIENT_CONFIG.rule, minZ: 0 },
};
/** An idea's odds against one without the ingredient, at trust 1 (the chooser's pull, before its floor and cap). */
const odds = (worth: number): number => r3(expish(DEFAULT_ADAPTIVE_CONFIG.perEpa * Math.abs(worth)));

/** What a null analysis reads of a season: kept in a file (`DUMP`, a folder) so the rules can be compared without playing the league again. */
type Kept = Pick<YearSeen, 'year' | 'snaps' | 'ideas' | 'kept' | 'residuals' | 'lore' | 'units'>;
const DUMP = process.env.DUMP, CAP = Number(process.env.CAP ?? DEFAULT_INGREDIENT_CONFIG.capSnaps), KEEP = 0.5;
type Lines = Record<string, HeightLine>;

/**
 * One line a season: under each rule, the real ingredients believed (film alone, and film with practice), and the
 * phantoms: of `DRAWS` phantoms of each sort, how many the rule believes, their mean and largest worth, and the odds
 * that worth gives an idea (trust 1).
 */
function nullReport(years: readonly Kept[], say: (o: object) => void): void {
  const SORTS = [['program', 0.15], ['program', 0.4], ['lineage', 0.15], ['lineage', 0.4]] as const;
  // Practice lines build up season on season (faded), for the real ingredients and for each phantom draw.
  let realPractice: Lines = {};
  const phantomPractice: Lines[][] = SORTS.map(() => Array.from({ length: DRAWS }, () => ({})));
  for (const y of years) {
    const programOf = (pid: string) => y.lore[pid]?.program;
    const film = ingredientLines(y.residuals, programOf, (p) => ingredientsOf(p), CAP);
    realPractice = addLines(realPractice, unitLines(y.units, (p) => ingredientsOf(p)), KEEP, DEFAULT_INGREDIENT_CONFIG.forgetSnaps);
    const both = addLines(realPractice, film);
    const out: Record<string, unknown> = { year: y.year, programs: Object.keys(y.residuals).length, ideas: y.ideas, kept: y.kept };
    // An idea's lineage is its parent's (the lore knows a kept idea's; a dropped one's is its own id).
    const phantoms = SORTS.map(([by, share], k) => Array.from({ length: DRAWS }, (_, m) => {
      const tags = phantomTags(m, share, by, y.lore);
      phantomPractice[k]![m] = addLines(phantomPractice[k]![m], unitLines(y.units, tags), KEEP, DEFAULT_INGREDIENT_CONFIG.forgetSnaps);
      const f = ingredientLines(y.residuals, programOf, tags, CAP);
      return { film: f, both: addLines(phantomPractice[k]![m], f) };
    }));
    for (const [name, rule] of Object.entries(RULES)) for (const src of ['film', 'both'] as const) {
      const real = ingredientWorth(src === 'film' ? film : both, rule);
      const line: Record<string, unknown> = { real: `${Object.keys(real).length}/${Object.keys(src === 'film' ? film : both).length}`, realMax: r3(Math.max(0, ...Object.values(real).map(Math.abs))), believed: real };
      SORTS.forEach(([by, share], k) => {
        let tags = 0, believed = 0, sum = 0, most = 0;
        for (const ph of phantoms[k]!) { const lines = ph[src], w = ingredientWorth(lines, rule); for (const t of Object.keys(lines)) { tags++; const v = Math.abs(w[t] ?? 0); if (v) { believed++; sum += v; most = Math.max(most, v); } } }
        line[`${by}@${share}`] = `${believed}/${tags} rate ${r3(believed / (tags || 1))} meanAbs ${r3(believed ? sum / believed : 0)} max ${r3(most)} odds ${odds(most)}`;
      });
      out[`${name}.${src}`] = line;
    }
    say(out);
  }
}

describe.runIf(LONG)('ingredient evidence, measured', () => {
  it.runIf(ARM === 'null')('null: what the rule makes of a phantom ingredient', { timeout: 7_200_000 }, () => {
    const file = DUMP ? `${DUMP}/null_${TEAMS}_${SEED}_${QUARTER}_${YEARS}.json` : null, say = (o: object): void => console.log(`NULL ${JSON.stringify(o)}`);
    if (file && existsSync(file)) { nullReport(JSON.parse(readFileSync(file, 'utf8')) as Kept[], say); return; }
    const kept: Kept[] = [];
    playYears(SEED, YEARS, {}, CFG, undefined, (y) => kept.push({ year: y.year, snaps: y.snaps, ideas: y.ideas, kept: y.kept, residuals: y.residuals, lore: y.lore, units: y.units }), teams);
    if (file) { mkdirSync(DUMP!, { recursive: true }); writeFileSync(file, JSON.stringify(kept)); }
    nullReport(kept, say);
    expect(kept.at(-1)!.snaps).toBeGreaterThan(0);
  });

  it.runIf(ARM === 'signal')('signal: a rule pays for an ingredient', { timeout: 7_200_000 }, () => {
    const carry = process.env.RULE === 'carry';
    const PAYS: CustomRule = carry ? { name: 'Receiver carries pay', when: [{ id: 'run' }, { id: 'carrierIs', role: 'WR' }], then: { id: 'offensePoints', n: PTS } } : { name: 'Tight end catches pay', when: [{ id: 'caughtBy', role: 'TE' }], then: { id: 'offensePoints', n: PTS } };
    const TAGS = carry ? ['run/design=wide', 'run/concept=jetSweep', 'run/concept=endAround', 'run/concept=reverse'] : ['pass/first=Y', 'pass/pers=12', 'pass/route.Y=none'];
    for (const on of (process.env.ONLY ? [process.env.ONLY === 'on'] : [false, true])) {
      playYears(SEED, YEARS, { customRules: { list: [PAYS] } }, CFG, on ? ingredientsOn() : undefined, (y) => {
        const programOf = (pid: string) => y.lore[pid]?.program;
        // What the league's next offseason reads: its film, and (switch on) its practice so far.
        const lines = addLines(y.world.adapt!.practiced, ingredientLines(y.residuals, programOf, (p) => ingredientsOf(p), CAP)), worth = ingredientWorth(lines);
        const share = (m: Record<string, number>, n: number): Record<string, number> => Object.fromEntries(TAGS.map((t) => [t, r3((m[t] ?? 0) / (n || 1))]));
        console.log(`SIGNAL ${JSON.stringify({ on, year: y.year, snaps: y.snaps, passShare: r3(Object.entries(y.called).filter(([t]) => t.startsWith('pass/qbDepth=')).reduce((a, [, n]) => a + n, 0) / y.snaps), called: share(y.called, y.snaps), ideas: y.ideas, kept: y.kept, ideaShare: share(y.ideaTags, y.ideas), keptShare: share(y.keptTags, y.kept), believed: worth, line: Object.fromEntries(TAGS.map((t) => [t, (lines[t] ?? []).map(r3)])) })}`);
      }, teams);
    }
  });
});
