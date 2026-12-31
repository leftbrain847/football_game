import { it } from 'vitest';
import { DEFAULT_GAME_CONFIG, deepMerge, defenseLayer, resolveConfig, startSeries, type GameConfig, type PlaySetup } from '../../engine/src';
import { PB_PLAYS } from '../../engine/src/config/next/pb';
import { DEFAULT_LEAGUE_SIM_CONFIG } from '../../src/league';
import { RATING_KEYS } from '../../engine/src';
import { overall } from '../../src/franchise/player';
import { lineupFor, matchLineups, withPersonnel, type FranchiseState } from '../../src/franchise';
import { conceptProgram } from '../../src/league/adapt/concept';
import { BASE_DEFENSES } from '../../src/league/adapt/defense_base';
import { repWith } from '../../src/league/adapt/defense_ideas';
import { packageSeats } from '../../src/league/adapt/defense_learn';
import { repEpa } from '../../src/league/adapt/practice_rep';
import { baseBook, callInputs, carrierIdOf, compileProgram, motionsOf } from '../../src/league/adapt/program';
import { leagueOf } from './harness';

/**
 * Which defenses gain from which men (docs/decisions/base_defenses.md)? Every team's men at a position are made `UP` better and
 * `UP` worse, on one rating or all of them (`all`), from the `from`th best man on, and the same snaps are played with each
 * by every defense in the book. Below 0: better men make it give up less. `WHO=CB:coverage:0,CB:all:2` (position:rating:from),
 * `N` snaps each from `SEED`; `SHARD=i/n`.
 */
const env = process.env;
it('the men each defense gains from', { timeout: 7_200_000 }, () => {
  const n = Number(env.N ?? 460), seed = Number(env.SEED ?? 1), up = Number(env.UP ?? 12), [shard, of] = (env.SHARD ?? '0/1').split('/').map(Number) as [number, number];
  const base = deepMerge(DEFAULT_GAME_CONFIG, DEFAULT_LEAGUE_SIM_CONFIG.game.engine) as GameConfig, rc = resolveConfig(base), state = leagueOf(1), teams = state.league.teams.map((t) => t.id), spotX = startSeries(rc).drive.spotX;
  const plays = [...baseBook(), ...PB_PLAYS.map((e) => conceptProgram(e, `pb.${e.id}`, e.label ?? e.id))];
  const bent = (who: string, by: number): FranchiseState => {
    const [pos, attr, from] = who.split(':') as [string, string, string], players = { ...state.players };
    for (const t of teams) for (const id of state.rosters[t]!.active.filter((x) => players[x]!.position === pos).sort((a, b) => overall(state.players[b]!) - overall(state.players[a]!) || (a < b ? -1 : 1)).slice(Number(from))) {
      const p = players[id]!;
      players[id] = { ...p, ratings: Object.fromEntries(RATING_KEYS.map((k) => [k, p.ratings[k] + (attr === 'all' || k === attr ? by : 0)])) as unknown as typeof p.ratings };
    }
    return { ...state, players };
  };
  for (const who of (env.WHO ?? 'CB:coverage:0,CB:speed:0,S:speed:0,LB:speed:0,CB:all:2,LB:all:1').split(',')) {
    const arms = [bent(who, up), bent(who, -up)], sum = new Map(BASE_DEFENSES.map((b) => [b, [0, 0, 0]]));
    for (let i = shard; i < n; i += of) {
      const r = (Math.imul(seed, 7919) + Math.imul(i + 1, 2654435761)) >>> 0, p = plays[(i * 3 + Math.floor(i / BASE_DEFENSES.length)) % plays.length]!, ytg = 25 + ((i * 17) % 50), b = BASE_DEFENSES[i % BASE_DEFENSES.length]!;
      const [down, distance] = ([[1, 10], [2, 7], [2, 4], [3, 9], [3, 4], [3, 1]] as const)[Math.floor(i / 7) % 6]!, setup: PlaySetup = { seed: r, down, distance, yardsToGoal: ytg, spotX };
      const h = teams[i % teams.length]!, a = teams[(i + 1 + (i % 7)) % teams.length]!, pkg = b.design.packageId!, config = resolveConfig(base, compileProgram(p, 0.9, r), defenseLayer({ packageId: pkg, ...b.design.call! }));
      const [hi, lo] = arms.map((x) => { const two = matchLineups(x, h, a)!; return repEpa(repWith({ drive: rc, config, setup: withPersonnel(config, setup, lineupFor(two[0], 'offense', setup, pkg), lineupFor(two[1], 'defense', setup, pkg)).setup, inputs: callInputs(p.id, carrierIdOf(p), motionsOf(p)) }, b.design, packageSeats(base, pkg)), {}); });
      const d = hi! - lo!, t = sum.get(b)!;
      t[0]!++; t[1]! += d; t[2]! += d * d;
    }
    for (const [b, t] of sum) console.log(`SUIT ${JSON.stringify([who, b.design.id.replace('def.base.', ''), b.design.packageId, b.design.call!.coverage, ...t])}`);
  }
});
