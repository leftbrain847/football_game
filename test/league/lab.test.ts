/**
 * The rules lab (src/league/lab) and league setup before the first draft (src/league/lab/setup.ts): the lab is the
 * real engine on designed snaps, its parts fold the same in any order, under a house rule that kills passing no forward
 * pass is completed (counted), receivers and quarterbacks are worth less and the AI drafts fewer receivers and corners
 * early, and setup applies from season 1.
 */
import { describe, expect, it } from 'vitest';
import { CHART_SLOTS, draftOf, simRest, startFranchise, type FranchiseState, type Position } from '../../src/franchise';
import {
  DEFAULT_LAB_CONFIG, LAB_GROUPS, foldLab, groupPrefs, labLineup, labOf, labParts, labPrefs, runLab, runLabPart, standardLab, type LabConfig,
} from '../../src/league/lab';
import { applySetup, beforeFirstSeason, labIsCurrent, rulesOf, setupRules, withStudy } from '../../src/league/lab/setup';
import { PLAY_TEST, playTestLineups, playTestTeams } from '../../src/league/lab/playtest';
import { validateTeam } from '../../src/teams';
import { SANDBOX_PRESETS, sandboxOf } from '../../src/league/sandbox';
import { leagueOf, worldOf } from '../../src/league/saved';
import { startYear } from '../../src/league/runner';
import type { CustomRule } from '../../engine/src';
import { quickLearn } from './quick_learn';
import { DEFAULT_LEAGUE_SIM_CONFIG } from '../../src/league/config';

const NO_PASSING: CustomRule = { name: 'No forward passes', when: [{ id: 'forwardPass' }], then: { id: 'incomplete' } };
const SMALL: LabConfig = { ...DEFAULT_LAB_CONFIG, snaps: 20 };
const g = (id: string) => LAB_GROUPS.find((x) => x.id === id)!;

describe('lab teams', () => {
  it('a strong or weak group moves only its own positions', () => {
    const avg = labLineup('a'), strong = labLineup('a', DEFAULT_LAB_CONFIG, g('WR'), 1), weak = labLineup('a', DEFAULT_LAB_CONFIG, g('WR'), -1);
    for (const s of Object.keys(avg.slots) as (keyof typeof avg.slots)[]) {
      const a = avg.slots[s][0], b = strong.slots[s][0], c = weak.slots[s][0];
      if (!a) continue;
      if (CHART_SLOTS[s].position === 'WR') {
        expect(b!.ratings.hands).toBeGreaterThan(a.ratings.hands);
        expect(c!.ratings.hands).toBeLessThan(a.ratings.hands);
      } else {
        expect(b!.ratings).toEqual(a.ratings);
        expect(c!.ratings).toEqual(a.ratings);
      }
    }
  });
});

describe('the lab', () => {
  it('folds its parts the same in any order, and is seeded', () => {
    const parts = labParts([g('QB'), g('CB')]).map((p) => runLabPart({}, p, SMALL));
    const a = foldLab(parts), b = foldLab([...parts].reverse());
    expect(b).toEqual(a);
    expect(a.snaps).toBe(20);
    expect(Object.keys(a.groups).sort()).toEqual(['CB', 'QB']);
    expect(runLab({}, SMALL, { groups: [g('QB'), g('CB')] })).toEqual(a);
    // Every snap counted once by type and by play.
    expect(Object.values(a.byType).reduce((n, l) => n + l![0], 0)).toBe(20);
    expect(Object.values(a.byPlay).reduce((n, l) => n + l[0], 0)).toBe(20);
  });

  it('a house rule rewrites the snaps as in a league game: no forward pass gains a yard', () => {
    const r = runLab({ customRules: { list: [NO_PASSING] } }, SMALL, { groups: [] });
    for (const t of ['short', 'medium', 'deep', 'playAction'] as const) expect(r.byType[t]?.[3] ?? 0).toBeLessThanOrEqual(0);
    expect(r.byType.run![3]).toBe(runLab({}, SMALL, { groups: [] }).byType.run![3]);
  });

  it('with every forward pass incomplete, none is completed, receivers and quarterbacks are worth less and the AI drafts fewer early', { timeout: 240_000 }, () => {
    const t0 = performance.now();
    const standard = standardLab();
    const here = runLab({ customRules: { list: [NO_PASSING] } });
    const ms = Math.round(performance.now() - t0);
    const v = (r: typeof here, id: string): number => r.groups[id]!.value;
    // eslint-disable-next-line no-console
    console.log(`lab: 2 × ${labParts().length} parts × ${DEFAULT_LAB_CONFIG.snaps} snaps in ${ms} ms\nforward passes [thrown, completed, yards]: standard ${JSON.stringify(standard.passes)}, no forward passes ${JSON.stringify(here.passes)}\n${LAB_GROUPS.map((x) => `${x.id} ${v(standard, x.id)} → ${v(here, x.id)}`).join(', ')}\nprefs ${JSON.stringify(groupPrefs(here, standard))}`);
    // The rule itself, counted (J, 2026-12-28: confirm "passes aren't being thrown" directly, not by how little
    // receivers and corners are worth: receivers still block and carry, corners still tackle runs). Teams still throw
    // (the lab's calls are fixed); no forward pass is completed.
    const [thrown, completed, passYards] = here.passes!;
    expect(thrown).toBeGreaterThan(0);
    expect(completed).toBe(0);
    expect(passYards).toBe(0);
    expect(standard.passes![0]).toBe(thrown);
    expect(standard.passes![1]).toBeGreaterThan(0);
    expect(standard.passes![2]).toBeGreaterThan(0);
    // Under standard rules the passing game's groups clearly matter; with no passing they matter less.
    expect(v(standard, 'WR')).toBeGreaterThan(0.1);
    expect(v(here, 'WR')).toBeLessThan(v(standard, 'WR'));
    expect(v(here, 'QB')).toBeLessThan(v(standard, 'QB'));
    const prefs = groupPrefs(here, standard);
    expect(prefs['WR']).toBeLessThan(0);
    expect(prefs['QB']).toBeLessThan(0);
    // Every staff's board: WRs, QBs worth less here; trust differs by team but the sign doesn't.
    const teams = ['a', 'b', 'c'];
    const per = labPrefs({ here, standard }, teams, 7);
    for (const t of teams) expect(per[t]!.WR).toBeLessThan(0);
    expect(labPrefs({ here, standard }, teams, 7)).toEqual(per);

    // The draft: the same pre-draft league, with and without the lab's values on the boards.
    const base = startFranchise(11, 'pre_draft');
    const early = (s: FranchiseState, rounds: number): number => {
      const d = draftOf(simRest(s))!;
      return d.picks.filter((p) => p.round <= rounds && (['WR', 'CB'] as Position[]).includes(s.players[p.playerId]!.position)).length;
    };
    const ruled = withStudy(applySetup(base, { houseRules: [NO_PASSING] }), here, standard);
    expect(draftOf(ruled)!.posPrefs).toBeTruthy();
    const plain = early(base, 3), lab = early(ruled, 3);
    // eslint-disable-next-line no-console
    console.log(`WR + CB taken in rounds 1–3: standard ${plain}, no forward passes ${lab}`);
    expect(lab).toBeLessThan(plain);
  });
});

describe('league setup before the first draft', () => {
  it('applies rules, physics and house rules from season 1, and reshapes this draft’s pool now', () => {
    const s0 = startFranchise(5, 'pre_draft');
    expect(beforeFirstSeason(s0)).toBe(true);
    const giants = SANDBOX_PRESETS.find((p) => p.id === 'giants')!;
    const s = applySetup(s0, { ...giants.settings, houseRules: [NO_PASSING] }, { downs: 3 });
    // The league's rules hold it all, and season 1 (the next year started) plays under them.
    const rules = setupRules(s) as { customRules?: { list: CustomRule[] }; sport?: { series?: { downsPerSeries?: number } } };
    expect(rules.customRules?.list).toEqual([NO_PASSING]);
    expect(rules.sport?.series?.downsPerSeries).toBe(3);
    // States its config (./quick_learn.ts): a small bootstrap, the one expected-points table still on. It reads the year's rules.
    const engine = startYear(worldOf(s), quickLearn(DEFAULT_LEAGUE_SIM_CONFIG)).ruled.game.engine as typeof rules;
    expect(engine.customRules?.list).toEqual([NO_PASSING]);
    expect(engine.sport?.series?.downsPerSeries).toBe(3);
    expect(rulesOf(s0, { ...giants.settings, houseRules: [NO_PASSING] }, { downs: 3 })).toEqual(setupRules(s));
    // The draft pool is reshaped now (giant backs), the draft itself is untouched.
    const d = draftOf(s)!, d0 = draftOf(s0)!;
    expect(d).toEqual(d0);
    const meanRb = (st: FranchiseState): number => { const rbs = d.pool.map((id) => st.players[id]!).filter((p) => p.position === 'RB'); return rbs.reduce((a, p) => a + p.weightLb, 0) / rbs.length; };
    expect(meanRb(s)).toBeGreaterThan(meanRb(s0) + 50);
    expect(sandboxOf(s).houseRules).toEqual([NO_PASSING]);
    expect(s.rosters).toBe(s0.rosters);
    // Standard rules: nothing applied, nothing in the save but an untouched league.
    expect(setupRules(applySetup(s0, {}))).toEqual({});
  });

  it('keeps the lab with the rules it was run under; after the first season setup is refused', () => {
    const s0 = applySetup(startFranchise(6, 'full_draft'), { houseRules: [NO_PASSING] });
    const r = runLab(setupRules(s0), SMALL, { groups: [g('WR')] }), std = runLab({}, SMALL, { groups: [g('WR')] });
    const s = withStudy(s0, r, std);
    expect(labOf(s)!.here).toEqual(r);
    expect(labIsCurrent(s)).toBe(true);
    expect(labIsCurrent(applySetup(s, { houseRules: [] }))).toBe(false);
    const played = { ...s, extra: { ...s.extra, league: { ...leagueOf(s)!, history: [{} as never] } } };
    expect(() => applySetup(played, {})).toThrow();
  });
});

describe('the play test teams', () => {
  it('Red and Blue: valid teams in one plain colour whatever set is worn, average men with their own numbers', () => {
    const [red, blue] = playTestTeams();
    for (const t of [red, blue]) {
      expect(validateTeam(t).errors).toEqual([]);
      expect(t.uniforms.away).toEqual(t.uniforms.home);
      expect(t.uniforms.alternate).toEqual(t.uniforms.home);
    }
    expect(red.palette.primary).toBe(PLAY_TEST.red.primary);
    expect(blue.palette.primary).toBe(PLAY_TEST.blue.primary);
    const [a, b] = playTestLineups();
    for (const l of [a, b]) {
      const nums = l.pool.map((p) => p.jersey);
      expect(new Set(nums).size).toBe(nums.length);
      expect(nums.every((n) => n > 0)).toBe(true);
      expect(new Set(l.pool.map((p) => p.id)).size).toBe(l.pool.length);
    }
    expect(a.slots.QB[0]!.ratings).toEqual(labLineup('x').slots.QB[0]!.ratings);
  });
});
