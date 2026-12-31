import { it } from 'vitest';
import { DEFAULT_GAME_CONFIG, callDefense, runPlay, deepMerge, defenseLayer, resolveConfig, startSeries, type DefenseCall, type GameConfig, type PlaySetup } from '../../engine/src';
import { PB_PLAYS } from '../../engine/src/config/next/pb';
import { DEFAULT_LEAGUE_SIM_CONFIG } from '../../src/league';
import { lineupFor, matchLineups, withPersonnel } from '../../src/franchise';
import { conceptProgram } from '../../src/league/adapt/concept';
import { BASE_DEFENSES, DEFENSE_MOMENTS, type BaseDefense, type DefenseMoment } from '../../src/league/adapt/defense_base';
import { isDefenseLegal } from '../../src/league/adapt/defense_design';
import { repWith } from '../../src/league/adapt/defense_ideas';
import { packageSeats } from '../../src/league/adapt/defense_learn';
import { playKindOf } from '../../src/league/adapt/play_kinds';
import { worthOf, type Rep } from '../../src/league/adapt/practice_rep';
import { baseBook, callInputs, carrierIdOf, compileProgram, motionsOf, type PlayProgram } from '../../src/league/adapt/program';
import { leagueOf } from './harness';

/**
 * Does each defense in the starting book do what it says (docs/decisions/base_defenses.md)? Every defense against every
 * play a league can open with, in every situation, on paired snaps: the same teams, play, spot and seed, once with the
 * defense and once with what the engine's own coordinator calls there. EPA a snap, below 0 = fewer points given up.
 * `N` snaps a play and situation from `SEED`; `DEF=a,b` only these; `CLAIMS=1` only what each says it answers;
 * `SHARD=i/n`; a `ROW` line each (JSON: defense, situation, kind, snaps, sum, sum of squares, gains of 20 yards or more with it and without).
 */
const env = process.env, LONG_GAIN = 20;
/** What a snap gave up: expected points, and whether it was a long gain. */
const played = (rep: Rep): { epa: number; long: number } => { const end = runPlay({ config: rep.config, setup: rep.setup, inputs: rep.inputs, log: false }).state; return { epa: worthOf(rep, end, [], {}), long: (end.result?.yards ?? 0) >= LONG_GAIN ? 1 : 0 }; };
export const SPOTS: Record<DefenseMoment, readonly [down: number, distance: number, from: number, to: number][]> = {
  'early-short': [[2, 2, 25, 75], [2, 1, 25, 75]], 'early-medium': [[2, 5, 25, 75], [2, 4, 25, 75]], 'early-long': [[1, 10, 25, 75], [2, 8, 25, 75]],
  'late-short': [[3, 1, 25, 75], [3, 2, 25, 75]], 'late-medium': [[3, 5, 25, 75], [3, 4, 25, 75]], 'late-long': [[3, 9, 25, 75], [3, 12, 25, 75]],
  goalLine: [[1, 2, 2, 3], [2, 1, 1, 2]], twoMinute: [[1, 10, 45, 75], [2, 7, 45, 75]],
};
it('each defense against each kind of play', { timeout: 7_200_000 }, () => {
  const n = Number(env.N ?? 4), seed = Number(env.SEED ?? 1), [shard, of] = (env.SHARD ?? '0/1').split('/').map(Number) as [number, number];
  const base = deepMerge(DEFAULT_GAME_CONFIG, DEFAULT_LEAGUE_SIM_CONFIG.game.engine) as GameConfig, rc = resolveConfig(base), state = leagueOf(1), teams = state.league.teams.map((t) => t.id);
  const plays: PlayProgram[] = [...baseBook(), ...PB_PLAYS.map((e) => conceptProgram(e, `pb.${e.id}`, e.label ?? e.id))];
  const defs = BASE_DEFENSES.filter((d) => !env.DEF || env.DEF.split(',').includes(d.design.id.replace('def.base.', '')));
  for (const d of defs) if (!isDefenseLegal(d.design, base)) throw new Error(`${d.design.id} isn't legal`);
  const says = (d: BaseDefense, m: DefenseMoment, k: string): boolean => d.answers.when.includes(m) && (d.answers.plays as readonly string[]).includes(k);
  const rows = new Map<string, [number, number, number, number, number]>(), spotX0 = startSeries(rc).drive.spotX;
  let j = 0;
  for (const m of DEFENSE_MOMENTS) for (const [pi, p] of plays.entries()) {
    const kind = playKindOf(p), mine = defs.filter((d) => !env.CLAIMS || says(d, m, kind));
    if (!mine.length || j++ % of !== shard) continue;
    for (let i = 0; i < n; i++) {
      const s = (Math.imul(seed, 7919) + Math.imul(1 + i + 1000 * pi + 100_000 * DEFENSE_MOMENTS.indexOf(m), 2654435761)) >>> 0;
      const [down, distance, lo, hi] = SPOTS[m][i % SPOTS[m].length]!, yardsToGoal = lo + ((i * 17 + pi * 5 + seed * 11) % (hi - lo + 1));
      const setup: PlaySetup = { seed: s, down, distance: Math.min(distance, yardsToGoal), yardsToGoal, spotX: spotX0 + [0, -3.08, 3.08][i % 3]! };
      const h = (i * 5 + pi + seed * 3) % teams.length, a = (h + 1 + ((i * 7 + pi + seed) % (teams.length - 1))) % teams.length, two = matchLineups(state, teams[h]!, teams[a]!)!;
      const layer = compileProgram(p, 0.9, s ^ 0x2545f491), flip = { formation: { mirror: (i >> 1) % 2 === 1 } };
      const on = (call: DefenseCall): Rep => {
        const config = resolveConfig(base, layer, flip, defenseLayer(call));
        return { drive: rc, config, setup: withPersonnel(config, setup, lineupFor(two[0], 'offense', setup, call.packageId), lineupFor(two[1], 'defense', setup, call.packageId)).setup, inputs: callInputs(p.id, carrierIdOf(p), motionsOf(p)) };
      };
      const theirs = played(on(callDefense(setup, resolveConfig(base, layer), s * 7)));
      for (const d of mine) {
        const pkg = d.design.packageId!, its = played(repWith(on({ packageId: pkg, ...d.design.call! }), d.design, packageSeats(base, pkg))), diff = its.epa - theirs.epa;
        const key = `${d.design.id.replace('def.base.', '')}|${m}|${kind}`, r = rows.get(key) ?? [0, 0, 0, 0, 0];
        rows.set(key, [r[0] + 1, r[1] + diff, r[2] + diff * diff, r[3] + its.long, r[4] + theirs.long]);
      }
    }
  }
  for (const [k, r] of rows) console.log(`ROW ${JSON.stringify([...k.split('|'), ...r])}`);
});
