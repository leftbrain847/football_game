import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, type CustomRule } from '../../engine/src';
import { DEFAULT_EPA_CONFIG, epAt, refitEp, rulePoints, situationOf, snapEpa } from '../../src/league/adapt/epa';
import { callCounter, type TeamStaff } from '../../src/league/adapt/staff';
import { playGame } from '../../src/league/match';
import { DEFAULT_LEAGUE_SIM_CONFIG } from '../../src/league';
import { DEFAULT_LATE_CONFIG } from '../../src/league/adapt/late';
import { smallFranchise } from './fixtures';

const spot = (down: number, distance: number, yardsToGoal: number) => ({ down, distance, yardsToGoal });

describe('EPA by down and distance', () => {
  it('allowing 2 yards is a win for the defense on 1st and 10, a loss on 4th and 1', () => {
    const early = snapEpa({}, spot(1, 10, 50), 'continue', { ...spot(2, 8, 48), sameOffense: true });
    const fourth = snapEpa({}, spot(4, 1, 50), 'continue', { ...spot(1, 10, 48), sameOffense: true });
    expect(early).toBeLessThan(0);
    expect(fourth).toBeGreaterThan(0);
    // Stopping him on 4th and 1 hands the ball over: a big win for the defense.
    expect(snapEpa({}, spot(4, 1, 50), 'continue', { ...spot(1, 10, 50), sameOffense: false })).toBeLessThan(-2);
  });

  it('scores and turnovers are worth what they hand over', () => {
    expect(snapEpa({}, spot(1, 10, 20), 'touchdown', { ...spot(1, 10, 20), sameOffense: true })).toBeGreaterThan(2);
    expect(snapEpa({}, spot(1, 10, 20), 'interception', { ...spot(1, 10, 80), sameOffense: false })).toBeLessThan(-4);
  });

  it('expected points are refit from the league film, so a rule change moves them', () => {
    const s = spot(3, 8, 45);
    const prior = epAt({}, s);
    const film = refitEp({}, { '3|2|4': [400, -400] }, 0.5);
    expect(epAt(film, s)).toBeLessThan(prior);
    expect(epAt(film, s)).toBeGreaterThan(-1);
  });

  it('situations: early or late downs × the distance band, late following the rulebook', () => {
    expect(situationOf(spot(4, 1, 50), DEFAULT_GAME_CONFIG)).toBe('late-short');
    expect(situationOf(spot(1, 10, 50), DEFAULT_GAME_CONFIG).startsWith('early')).toBe(true);
    const three = { ...DEFAULT_GAME_CONFIG, sport: { ...DEFAULT_GAME_CONFIG.sport, series: { ...DEFAULT_GAME_CONFIG.sport.series, downsPerSeries: 3 } } };
    expect(situationOf(spot(2, 9, 50), three).startsWith('late')).toBe(true);
  });

  it('a game tapes EPA for every snap, by play and situation, and next-score samples', () => {
    const f = smallFranchise();
    const [a, b] = f.league.teams;
    // The end of a half stated off: with it on (the default since 2026-12-27) a play the clock forced is kept off the play
    // film by design (docs/decisions/league_checks.md; asserted in checks.test.ts), so the play film would not hold every snap.
    const g = playGame(f, a!.id, b!.id, 5, { config: { ...DEFAULT_LEAGUE_SIM_CONFIG.game, late: { ...DEFAULT_LATE_CONFIG, enabled: false } } });
    const plays = Object.values(g.tape.plays), sits = Object.values(g.tape.sits);
    const snaps = plays.reduce((x, l) => x + l[0], 0);
    expect(sits.reduce((x, l) => x + l[0], 0)).toBe(snaps);
    expect(plays.reduce((x, l) => x + l[5], 0)).toBe(sits.reduce((x, l) => x + l[5], 0));
    expect(Object.values(g.tape.ep).reduce((x, v) => x + v[0], 0)).toBe(snaps);
  }, 60_000);

  it('rule points: what a house rule put on the scoreboard, beyond what the outcome is already worth', () => {
    const at = (score: [number, number], outcome: string) => ({ score, outcome });
    // no rule fired: the snap as ruled is the snap without rules
    expect(rulePoints([7, 3], at([13, 3], 'touchdown'), at([13, 3], 'touchdown'), 0)).toBe(0);
    // a return score by the defense is the standard game's, not a rule's
    expect(rulePoints([7, 3], at([7, 9], 'interception'), at([7, 9], 'interception'), 0)).toBe(0);
    // a bonus to the offense, on an ordinary play and on top of a touchdown
    expect(rulePoints([7, 3], at([8, 3], 'continue'), at([7, 3], 'continue'), 0)).toBe(1);
    expect(rulePoints([0, 0], at([8, 0], 'touchdown'), at([6, 0], 'touchdown'), 0)).toBe(2);
    // a bonus to the defense counts against the offense; the away side on offense reads the same
    expect(rulePoints([7, 3], at([7, 5], 'interception'), at([7, 3], 'interception'), 0)).toBe(-2);
    expect(rulePoints([7, 3], at([7, 6], 'firstDown'), at([7, 3], 'firstDown'), 1)).toBe(3);
    // a rule that only changes the ruling adds nothing here: snapEpa already reads the ruled outcome
    expect(rulePoints([0, 0], at([0, 0], 'incomplete'), at([6, 0], 'touchdown'), 0)).toBe(0);
    expect(rulePoints([0, 0], at([6, 0], 'touchdown'), at([0, 0], 'continue'), 0)).toBe(0);
  });

  it('a house rule that pays the offense for a run is on the film and in what the backs learn from', () => {
    const f = smallFranchise();
    const [a, b] = f.league.teams;
    const game = (rules: CustomRule[], rulePoints = true) => playGame(f, a!.id, b!.id, 5, { config: { ...DEFAULT_LEAGUE_SIM_CONFIG.game, rulePoints, engine: { clock: { quarterSeconds: 60 }, customRules: { list: rules } } } });
    // What every back's lane read earned a try (the `runLane` decision is made on designed runs only).
    const perLane = (g: ReturnType<typeof game>) => {
      let n = 0, e = 0;
      for (const t of Object.values(g.learned ?? {})) { const r = t.runLane ?? []; for (let i = 0; i < r.length; i += 2) { n += r[i] ?? 0; e += r[i + 1] ?? 0; } }
      expect(n).toBeGreaterThan(5);
      return e / 100 / n;
    };
    const plain = perLane(game([])), paid = perLane(game([{ when: [{ id: 'run' }], then: { id: 'offensePoints', n: 3 } }]));
    expect(Math.abs(plain)).toBeLessThan(1.5);
    expect(paid - plain).toBeGreaterThan(2);
    // On by default. Switched off, the rule's points stay out of the film: the game is what it was.
    expect(DEFAULT_EPA_CONFIG.rulePoints).toBe(true);
    const off = perLane(game([{ when: [{ id: 'run' }], then: { id: 'offensePoints', n: 3 } }], false));
    expect(Math.abs(off - plain)).toBeLessThan(1.5);
  }, 120_000);

  it("a defense avoids the call that's been beaten in this situation, not in others", () => {
    const staff: TeamStaff = { teamId: 't', style: { runLean: 0, trust: 1, curiosity: 0, copycat: 0 }, book: [], beliefs: {},
      defense: { 'man+0@late-short': [200, 160], 'man+0@early-long': [200, -60] } };
    // Other calls on film in both situations at an average snap: what the situation itself is worth (a call is judged
    // against the situation's mean, so one call's film alone can't tell the call from the situation).
    for (const c of ['zone', 'cover3', 'hybrid', 'cover1']) for (const sk of ['late-short', 'early-long']) staff.defense[`${c}+0@${sk}`] = [200, 0];
    const count = (sit: ReturnType<typeof spot>) => {
      let man = 0;
      for (let i = 0; i < 400; i++) if (callCounter(staff, sit, DEFAULT_GAME_CONFIG, {}, {}, i * 7919 + 1).coverage === 'man') man++;
      return man;
    };
    const base = { ...staff, defense: {} };
    let plain = 0;
    for (let i = 0; i < 400; i++) if (callCounter(base, spot(4, 1, 50), DEFAULT_GAME_CONFIG, {}, {}, i * 7919 + 1).coverage === 'man') plain++;
    expect(count(spot(4, 1, 50))).toBeLessThan(plain);
    expect(count(spot(1, 15, 50))).toBeGreaterThan(count(spot(4, 1, 50)));
  });

  it('the counter calls are on every staff\'s menu, and film that shows one stops a play makes it the call', () => {
    const staff: TeamStaff = { teamId: 't', style: { runLean: 0, trust: 1, curiosity: 0, copycat: 0 }, book: [], beliefs: {}, defense: {} };
    const calls = (st: TeamStaff, mix: Record<string, number>) => {
      const n: Record<string, number> = {};
      for (let i = 0; i < 600; i++) {
        const c = callCounter(st, spot(1, 10, 60), DEFAULT_GAME_CONFIG, {}, mix, i * 7919 + 1).coverage;
        n[c] = (n[c] ?? 0) + 1;
      }
      return n;
    };
    const plain = calls(staff, {});
    for (const c of ['sink', 'trap', 'runBlitz']) expect(plain[c], c).toBeGreaterThan(0);
    // The film: the sink holds the dig-and-drag to −0.4 a snap; everything else gives up +0.4.
    const film: TeamStaff['defense'] = { 'sink+0|digDrag': [300, -120] };
    for (const c of ['zone', 'cover3', 'man', 'hybrid', 'cover1', 'trap', 'runBlitz']) film[`${c}+0|digDrag`] = [300, 120];
    const seen = calls({ ...staff, defense: film }, { digDrag: 1 });
    expect(seen.sink ?? 0).toBeGreaterThan(300);
    expect(seen.sink ?? 0).toBeGreaterThan(4 * (plain.sink ?? 0));
  });
});
