import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG } from '../../engine/src';
import { epAt, refitEp, situationOf, snapEpa } from '../../src/league/adapt/epa';
import { callCounter, type TeamStaff } from '../../src/league/adapt/staff';
import { playGame } from '../../src/league/match';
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
    const g = playGame(f, a!.id, b!.id, 5, {});
    const plays = Object.values(g.tape.plays), sits = Object.values(g.tape.sits);
    const snaps = plays.reduce((x, l) => x + l[0], 0);
    expect(sits.reduce((x, l) => x + l[0], 0)).toBe(snaps);
    expect(plays.reduce((x, l) => x + l[5], 0)).toBe(sits.reduce((x, l) => x + l[5], 0));
    expect(Object.values(g.tape.ep).reduce((x, v) => x + v[0], 0)).toBe(snaps);
  }, 60_000);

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
