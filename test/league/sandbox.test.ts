import { describe, expect, it } from 'vitest';
import { applyPlay, deepMerge, DEFAULT_GAME_CONFIG, resolveConfig, runPlay, startSeries, type DeepPartial, type GameConfig, type SimEvent, type CustomRule } from '../../engine/src';
import { POSITIONS, SANDBOX_PLAYER_BOUNDS } from '../../src/franchise';
import { addScoutingClass } from '../../src/league/offseason';
import { playGame } from '../../src/league/match';
import { newWorld } from '../../src/league/world';
import { RULEBOOK, ruleChanges, ruleValue, withRule, withRules } from '../../src/league/rulebook';
import {
  applySandbox, coachLimits, coachValue, COACH_PARAMS, limitsOf, MEASURES, PHYSICS, physicsLayer, physicsLimits, physicsOfRules,
  quantile, reshapePlayer, SANDBOX_LIMITS, SANDBOX_PRESETS, sandboxEngine, shapeStaffs, standardCoachDist, standardDist, tidySandbox,
  valueAt, withPreset, withSandbox, houseRuleNotes, houseRuleProblems, pendingConfig, type Dist,
} from '../../src/league/sandbox';
import { SMALL, smallFranchise } from './fixtures';

describe('distributions', () => {
  const d: Dist = { median: 100, p25: 90, p75: 130, min: 50, max: 400 };
  it('the median at 0, the quartiles at ±0.6745, the limits as a wall', () => {
    expect(valueAt(d, 0)).toBe(100);
    expect(quantile(d, 0.25)).toBeCloseTo(90, 5);
    expect(quantile(d, 0.75)).toBeCloseTo(130, 5);
    expect(valueAt(d, 50)).toBe(400);
    expect(valueAt(d, -50)).toBe(50);
    expect(valueAt(d, Number.NaN)).toBe(100);
  });
});

describe('tripled extremes (J: "triple your extremes proportionally")', () => {
  it('widens every planned range 3× around today’s median, held above zero where zero means nothing (ratings: as far below as the engine plays)', () => {
    expect(limitsOf('RB', 'weightLb')).toEqual([20, 1072]);
    expect(limitsOf('QB', 'heightIn')).toEqual([12, 138]);
    for (const pos of POSITIONS) for (const m of MEASURES) {
      const [lo, hi] = limitsOf(pos, m), med = standardDist(pos, m).median;
      expect(lo).toBeLessThan(med);
      expect(hi).toBeGreaterThan(med);
      if (m === 'weightLb' || m === 'heightIn') expect(lo).toBeGreaterThan(0); else expect(lo).toBeGreaterThanOrEqual(SANDBOX_LIMITS.players.rating.floor);
    }
    expect(coachLimits('invent')).toEqual([0, 13.8]);
    expect(coachLimits('copycat')[1]).toBeGreaterThan(1);
  });
  it('the engine reaches the widest shapes: overdrive and mass units cover them', () => {
    let maxR = 0, maxW = 0;
    for (const pos of POSITIONS) { maxR = Math.max(maxR, ...MEASURES.filter((m) => m !== 'heightIn' && m !== 'weightLb').map((m) => limitsOf(pos, m)[1])); maxW = Math.max(maxW, limitsOf(pos, 'weightLb')[1]); }
    const E = SANDBOX_LIMITS.engine;
    // Ratings past the map's top are clamped there; that top counts in full under the overdrive.
    expect(50 + E.overdrive * 50).toBeGreaterThanOrEqual(E.ratingMapMax);
    expect(50 - E.underdrive * 50).toBeLessThanOrEqual(E.ratingMapMin);
    // The franchise's save checks allow the widest the sandbox can make.
    expect(SANDBOX_PLAYER_BOUNDS.rating[0]).toBeLessThanOrEqual(SANDBOX_LIMITS.players.rating.floor);
    expect(SANDBOX_PLAYER_BOUNDS.rating[1]).toBeGreaterThanOrEqual(SANDBOX_LIMITS.players.rating.ceiling);
    for (const pos of POSITIONS) {
      expect(limitsOf(pos, 'heightIn')[0]).toBeGreaterThanOrEqual(SANDBOX_PLAYER_BOUNDS.heightIn[0]);
      expect(limitsOf(pos, 'heightIn')[1]).toBeLessThanOrEqual(SANDBOX_PLAYER_BOUNDS.heightIn[1]);
      expect(limitsOf(pos, 'weightLb')[0]).toBeGreaterThanOrEqual(SANDBOX_PLAYER_BOUNDS.weightLb[0]);
      expect(limitsOf(pos, 'weightLb')[1]).toBeLessThanOrEqual(SANDBOX_PLAYER_BOUNDS.weightLb[1]);
      for (const m of MEASURES) if (m !== 'heightIn' && m !== 'weightLb') expect(limitsOf(pos, m)[0]).toBeGreaterThanOrEqual(SANDBOX_PLAYER_BOUNDS.rating[0]);
    }
    expect(E.maxUnits * DEFAULT_GAME_CONFIG.body.lbPerUnit).toBeGreaterThanOrEqual(maxW - Math.min(...Object.values(DEFAULT_GAME_CONFIG.body.neutral).map((n) => n.weightLb)));
    expect(maxR).toBeGreaterThan(100);
  });
  it('the engine extremes test covers the sandbox’s widest values', async () => {
    const src = await import('node:fs').then((fs) => fs.readFileSync('engine/test/extremes.test.ts', 'utf8'));
    expect(src).toContain(`overdrive: ${SANDBOX_LIMITS.engine.overdrive}`);
    expect(src).toContain(`maxUnits: ${SANDBOX_LIMITS.engine.maxUnits}`);
    expect(src).toContain(`rating: [${SANDBOX_LIMITS.engine.ratingMapMin}, ${SANDBOX_LIMITS.engine.ratingMapMax}]`);
    expect(src).toContain(`underdrive: ${SANDBOX_LIMITS.engine.underdrive}`);
  });
});

describe('nothing bent changes nothing', () => {
  it('empty settings are empty everywhere', () => {
    expect(tidySandbox({})).toEqual({});
    expect(sandboxEngine({})).toEqual({});
    expect(physicsLayer({})).toEqual({});
    const f = smallFranchise();
    expect(withSandbox(f, {})).toEqual({ ...f, extra: f.extra ?? {} });
    // Standard values are taken out.
    expect(tidySandbox({ physics: { topSpeed: 1, windSpeed: 0 }, players: { RB: { weightLb: standardDist('RB', 'weightLb') } }, coaches: { invent: standardCoachDist('invent') } })).toEqual({});
  });
  it('a world with an empty sandbox keeps its rules and franchise', () => {
    const w = newWorld(smallFranchise());
    const a = applySandbox(w, {});
    expect(a.rules).toEqual({});
    expect(a.franchise.extra?.sandbox).toBeUndefined();
  });
});

describe('player shapes', () => {
  it('a draft class moves into the shape; talent order is kept', () => {
    const f = smallFranchise();
    const plain = addScoutingClass(f, f.clock.year + 1);
    const shape = { RB: { weightLb: { median: 600, p25: 520, p75: 700, min: 300, max: 1072 } } };
    const bent = addScoutingClass(withSandbox(f, { players: shape }), f.clock.year + 1);
    const rbs = plain.ids.filter((id) => plain.state.players[id]!.position === 'RB');
    expect(rbs.length).toBeGreaterThan(3);
    for (const id of rbs) {
      const w = bent.state.players[id]!.weightLb;
      expect(w).toBeGreaterThanOrEqual(300);
      expect(w).toBeLessThanOrEqual(1072);
    }
    const order = (s: typeof plain.state) => [...rbs].sort((a, b) => s.players[a]!.weightLb - s.players[b]!.weightLb || a.localeCompare(b));
    const heavyPlain = order(plain.state).at(-1)!, w0 = bent.state.players[heavyPlain]!.weightLb;
    expect(Math.max(...rbs.map((id) => bent.state.players[id]!.weightLb))).toBe(w0);
    // Other positions are as they were.
    for (const id of plain.ids) if (plain.state.players[id]!.position !== 'RB') expect(bent.state.players[id]).toEqual(plain.state.players[id]);
  });
  it('testing numbers are measured again from the reshaped body and ratings', () => {
    const f = smallFranchise();
    const plain = addScoutingClass(f, f.clock.year + 1);
    const shape = { WR: { weightLb: { median: 320, p25: 300, p75: 340, min: 250, max: 400 }, athletic: { median: 30, p25: 25, p75: 35, min: 10, max: 50 } } };
    const bent = addScoutingClass(withSandbox(f, { players: shape }), f.clock.year + 1);
    const wrs = plain.ids.filter((id) => plain.state.players[id]!.position === 'WR');
    expect(wrs.length).toBeGreaterThan(3);
    for (const id of wrs) {
      expect(bent.testing[id]!.weightLb).toBe(bent.state.players[id]!.weightLb);
      expect(bent.testing[id]!.heightIn).toBe(bent.state.players[id]!.heightIn);
      expect(bent.testing[id]!.forty).toBeGreaterThan(plain.testing[id]!.forty);
    }
    // Untouched positions keep their numbers exactly.
    for (const id of plain.ids) if (plain.state.players[id]!.position !== 'WR') expect(bent.testing[id]).toEqual(plain.testing[id]);
  });
  it('ratings past 100 reach the engine through the rating map and the overdrive', () => {
    const f = smallFranchise();
    const p = Object.values(f.players).find((x) => x.position === 'WR')!;
    const fast = reshapePlayer(p, { WR: { athletic: { median: 170, p25: 160, p75: 185, min: 120, max: 210 } } });
    expect(fast.ratings.speed).toBeGreaterThan(100);
    const s = tidySandbox({ players: { WR: { athletic: { median: 170, p25: 160, p75: 185, min: 120, max: 210 } } } });
    expect(s.ratingMax).toBe(210);
    expect(sandboxEngine(s)).toMatchObject({ ratings: { overdrive: SANDBOX_LIMITS.engine.overdrive } });
  });
});

describe('coach shapes', () => {
  it('each staff draws a stable value; copycat may pass 1', () => {
    const d: Dist = { median: 3, p25: 2.5, p75: 3.5, min: 2, max: 4 };
    expect(coachValue(1, 't1', 'copycat', d)).toBeGreaterThan(1);
    const wild: Dist = { median: 6, p25: 4, p75: 9, min: 0, max: 13.8 };
    const a = coachValue(7, 't3', 'invent', wild);
    expect(coachValue(7, 't3', 'invent', wild)).toBe(a);
    expect(a).toBeGreaterThanOrEqual(0);
    expect(a).toBeLessThanOrEqual(13.8);
  });
  it('shaping staffs sets the style fields and leaves the rest', () => {
    const w = newWorld(smallFranchise(), { adaptive: true });
    const shaped = shapeStaffs(w.adapt!, w.franchise.seed, { risk: { median: 3, p25: 2, p75: 4, min: 0, max: 10 } });
    for (const [t, st] of Object.entries(shaped.staffs)) {
      expect(st.style.risk).toBeGreaterThanOrEqual(0);
      expect(st.style.trust).toBe(w.adapt!.staffs[t]!.style.trust);
    }
    for (const p of COACH_PARAMS) expect(coachLimits(p.id)[1]).toBeGreaterThan(standardCoachDist(p.id).median);
  });
  it('a dial set back gives every staff the value the league gave it', () => {
    const w = newWorld(smallFranchise(), { adaptive: true }), wide: Dist = { median: 3, p25: 2, p75: 4, min: 1.9, max: 5 };
    const bent = applySandbox(w, { coaches: { film: wide, risk: wide, copycat: wide } });
    expect(bent.adapt!.staffs[w.franchise.league.teams[0]!.id]!.style).not.toEqual(w.adapt!.staffs[w.franchise.league.teams[0]!.id]!.style);
    // One set back, the others kept; then all of them.
    const some = applySandbox(bent, { coaches: { risk: wide } });
    for (const [t, st] of Object.entries(some.adapt!.staffs)) {
      expect(st.style.trust).toBe(w.adapt!.staffs[t]!.style.trust);
      expect(st.style.risk).toBe(bent.adapt!.staffs[t]!.style.risk);
    }
    expect(applySandbox(some, {}).adapt).toEqual(w.adapt);
    // Nothing was bent: nothing is touched.
    expect(applySandbox(w, {}).adapt).toBe(w.adapt);
  });
});

/** A few snaps under a config: each ends, everything stays finite. */
function snapsHold(rules: DeepPartial<GameConfig>, label: string): void {
  const cfg = resolveConfig(deepMerge<GameConfig>(DEFAULT_GAME_CONFIG, rules as GameConfig));
  const ytg = Math.min(cfg.sport.series.startYardsToGoal, cfg.sport.field.lengthYds - 1);
  for (const [i, playId] of ['slants', 'fourVerticals', 'power', 'sweep'].entries()) {
    const ev: SimEvent[] = [];
    const r = runPlay({ config: cfg, setup: { seed: 11 + i, down: 1, distance: Math.min(10, ytg), yardsToGoal: ytg }, inputs: [{ tick: 0, input: { type: 'callPlay', playId } }, { tick: 1, input: { type: 'snap' } }], inputsAt: (s) => { ev.push(...s.events); return []; }, log: false });
    expect(r.state.phase, `${label} ${playId}`).toBe('resolved');
    for (const d of r.state.disks) expect(Number.isFinite(d.pos.x) && Number.isFinite(d.pos.y), `${label} ${playId} ${d.id}`).toBe(true);
    const s = applyPlay(startSeries(cfg), r.state, cfg, ev);
    expect(Number.isFinite(s.drive.yardsToGoal) && s.drive.yardsToGoal > 0 && s.drive.yardsToGoal <= cfg.sport.field.lengthYds, label).toBe(true);
  }
}

describe('physics: every dial, both ends of its tripled range', () => {
  for (const p of PHYSICS) {
    it(`${p.id}`, () => {
      const [lo, hi] = physicsLimits(p.id);
      expect(lo).toBeLessThanOrEqual(p.standard);
      expect(hi).toBeGreaterThanOrEqual(p.standard);
      for (const v of [lo, hi]) {
        const vals = p.group === 'Wind' && p.id !== 'windSpeed' ? { windSpeed: 10, [p.id]: v } : { [p.id]: v };
        const layer = physicsLayer(vals);
        snapsHold(layer, `${p.id}=${v}`);
        // The rules log reads the dial back.
        if (v !== p.standard) expect(physicsOfRules(layer)[p.id]).toBeCloseTo(v, 1);
      }
    });
  }
  it('untouched physics writes nothing; the log lists a change in words', () => {
    expect(physicsLayer({ topSpeed: 1, fieldLength: 100 })).toEqual({});
    const changes = ruleChanges({}, physicsLayer({ windSpeed: 12 }));
    expect(changes.map((c) => c.text)).toEqual(['Wind: 0 yd/s → 12 yd/s']);
  });
});

describe('presets', () => {
  it('every preset is inside the limits and plays', () => {
    for (const p of SANDBOX_PRESETS) {
      const { rules, sandbox } = withPreset({ rules: {}, sandbox: {} }, p);
      for (const [pos, ms] of Object.entries(sandbox.players ?? {})) for (const [m, d] of Object.entries(ms!)) {
        const [lo, hi] = limitsOf(pos as never, m as never);
        expect(d!.min, `${p.id} ${pos} ${m}`).toBeGreaterThanOrEqual(lo);
        expect(d!.max, `${p.id} ${pos} ${m}`).toBeLessThanOrEqual(hi);
      }
      for (const [k, d] of Object.entries(sandbox.coaches ?? {})) { const [lo, hi] = coachLimits(k as never); expect(d!.min).toBeGreaterThanOrEqual(lo); expect(d!.max).toBeLessThanOrEqual(hi); }
      snapsHold(deepMerge<GameConfig>(rules as GameConfig, sandboxEngine(sandbox) as GameConfig), p.id);
    }
  });
  it('a league game under the wildest presets finishes with finite scores', () => {
    const f = smallFranchise();
    const [a, b] = f.league.teams;
    for (const id of ['chaos', 'backyard', 'hurricane']) {
      const p = SANDBOX_PRESETS.find((x) => x.id === id)!;
      const { rules, sandbox } = withPreset({ rules: {}, sandbox: {} }, p);
      const engine = deepMerge<GameConfig>(deepMerge<GameConfig>(SMALL.game.engine as GameConfig, rules as GameConfig), sandboxEngine(sandbox) as GameConfig);
      const g = playGame(f, a!.id, b!.id, 3, { config: { ...SMALL.game, engine } });
      expect(g.score.every((s) => Number.isFinite(s) && s >= 0), id).toBe(true);
    }
  });
});

describe('house rules against the rules they will play under', () => {
  const fourthDown: CustomRule = { when: [{ id: 'down', n: 4 }, { id: 'touchdown' }], then: { id: 'offensePoints', n: 2 } };
  const downs3 = withRules({}, { downs: 3 });

  it('reads the league rulebook, pending picks and the sandbox together', () => {
    expect(pendingConfig({}, {}, {}).sport.series.downsPerSeries).toBe(4);
    expect(pendingConfig(downs3, {}, {}).sport.series.downsPerSeries).toBe(3);
    expect(pendingConfig({}, { downs: 3 }, {}).sport.series.downsPerSeries).toBe(3);
    // A pending pick overrides the league's rule; the sandbox's own engine part goes on top.
    expect(pendingConfig(downs3, { downs: 4 }, {}).sport.series.downsPerSeries).toBe(4);
    expect(pendingConfig({}, {}, { aiLaterals: 0.004 }).yac.lateral.aiChancePerTick).toBe(0.004);
  });

  it('flags a rule that can never fire under the pending downs, not the standard ones', () => {
    expect(houseRuleProblems([fourthDown], pendingConfig({}, {}, {}))).toEqual([]);
    const ps = houseRuleProblems([fourthDown], pendingConfig(downs3, {}, {}));
    expect(ps[0]?.problems.join(' ')).toMatch(/no down 4 with 3 downs/);
    expect(houseRuleProblems([fourthDown], pendingConfig({}, { downs: 3 }, {}))).toHaveLength(1);
  });

  it('notes lateral rules that rarely fire while AI carriers start never lateraling', () => {
    const lat: CustomRule = { when: [{ id: 'lateralCaught' }], then: { id: 'offensePoints', n: 3 } };
    expect(houseRuleNotes(lat, {}, true).join(' ')).toMatch(/coach learns/);
    expect(houseRuleNotes(lat, {}, false).join(' ')).toMatch(/your own laterals/);
    expect(houseRuleNotes(lat, { aiLaterals: 0.002 }, true)).toEqual([]);
    expect(houseRuleNotes(fourthDown, {}, true)).toEqual([]);
  });
});

describe('the touchback spot has one writer (rules audit #1)', () => {
  const tb = (r: DeepPartial<GameConfig>): unknown => (r as GameConfig).specialTeams?.kickoff?.touchbackYardsToGoal;
  const rule = RULEBOOK.find((r) => r.id === 'touchback')!;
  it('the field length scales it, and setting the field back takes the scaled spot with it', () => {
    const w = newWorld(smallFranchise(5));
    const short = applySandbox(w, { physics: { fieldLength: 60 } });
    expect(tb(short.rules)).toBeLessThan(DEFAULT_GAME_CONFIG.specialTeams.kickoff.touchbackYardsToGoal);
    // Not the commissioner's: the rulebook part leaves it out.
    expect(ruleValue(short.rules, rule)).not.toBe(DEFAULT_GAME_CONFIG.specialTeams.kickoff.touchbackYardsToGoal);
    const back = applySandbox(short, {});
    expect(tb(back.rules)).toBeUndefined();
    expect(back.rules).toEqual({});
  });
  it("the commissioner's own pick wins over the field length's", () => {
    const w = newWorld(smallFranchise(5));
    const picked = { ...w, rules: withRule({}, rule, 70) };
    expect(tb(applySandbox(picked, { physics: { fieldLength: 60 } }).rules)).toBe(70);
    expect(tb(withPreset({ rules: picked.rules, sandbox: { physics: { fieldLength: 60 } } }, SANDBOX_PRESETS[0]!).rules)).toBe(70);
  });
});
