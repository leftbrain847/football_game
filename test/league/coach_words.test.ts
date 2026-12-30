/** Coaches in words, what a game you played taught yours, and who changed defense: every number the league's own. */
import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG } from '../../engine/src';
import { PB_PLAYS } from '../../engine/src/config/next/pb';
import { callsMoved, coachLearned, gamesIn, LEARNED, simRules } from '../../src/game/coach_learned';
import { franchiseOf, newWorld } from '../../src/league';
import { schemeNotes } from '../../src/league/almanac';
import { coachOf, coachTraits, ideasOf, runLeanOf } from '../../src/league/adapt/coach';
import { conceptProgram } from '../../src/league/adapt/concept';
import { programLegal } from '../../src/league/adapt/legality/view';
import { DEFAULT_ADAPT_CONFIG, leagueStyle } from '../../src/league/adapt/learn';
import { evolveSchemes, schemeLabel, schemeOf, type SchemeMove } from '../../src/league/adapt/scheme';
import { playPriors, playWeights } from '../../src/league/adapt/staff';
import { addLiveFilm, withLiveFilm } from '../../src/league/livefilm';
import { COACH_PARAMS } from '../../src/league/sandbox/coaches';
import { smallFranchise } from './fixtures';

const f0 = smallFranchise(11), me = f0.league.teams[0]!.id, w = newWorld(f0, { adaptive: true }), state = franchiseOf(w, me), staffs = w.adapt!.staffs;

describe('a coach in words', () => {
  it('is the same man before a league is saved and after', () => {
    for (const t of f0.league.teams) expect(coachOf(f0, t.id)).toEqual(staffs[t.id]!.style);
    expect(coachOf(franchiseOf(newWorld(f0), me), me)).toBeNull();
  });

  it('sizes his run lean as his calls have it', () => {
    const st = { ...staffs[me]!, style: { ...staffs[me]!.style, runLean: 0.07 } }, sit = { down: 1, distance: 10, yardsToGoal: 60 };
    const runs = (s: typeof st): number => playPriors(s, sit, DEFAULT_GAME_CONFIG).reduce((a, p, i) => a + (s.book[i]!.program.kind === 'run' ? p : 0), 0);
    expect(100 * (runs(st) - runs({ ...st, style: { ...st.style, runLean: 0 } }))).toBeCloseTo(runLeanOf(st.style), 6);
    expect(coachTraits(st.style)[0]!.says).toContain('Calls 7 more runs in 100');
    expect(coachTraits({ ...st.style, runLean: -0.01 })[0]!.says).toContain('1 fewer run in 100');
    expect(ideasOf({ curiosity: 0.9 })).toBe(4);
    expect(ideasOf({ curiosity: 0.9 }, true)).toBe(7);
    expect(ideasOf({ curiosity: 50 })).toBe(DEFAULT_ADAPT_CONFIG.invent.maxTried);
  });

  it('shows every dial a person can turn, and meets you with only the ones that say something', () => {
    const style = leagueStyle(5, me), fields = { invent: 'curiosity', mutation: 'mutation', copycat: 'copycat', film: 'trust', risk: 'risk', drift: 'drift', explore: 'explore' } as const;
    const all = coachTraits(style, true).map((t) => t.id);
    for (const p of COACH_PARAMS) expect(all).toContain(fields[p.id]);
    expect(coachTraits(style).map((t) => t.id)).toEqual(['runLean', 'trust', 'curiosity', 'copycat', 'scheme']);
    expect(coachTraits({ ...style, risk: 2 }).find((t) => t.id === 'risk')!.says).toContain('2 times the standard distance');
  });
});

describe('what a game you played taught him', () => {
  const film = { games: 1, plays: { 'base.slants': [20, 24] as [number, number], 'base.slants@late-medium': [20, 24] as [number, number] }, defense: {} };
  it('is his own calls before that film and after', () => {
    const next = addLiveFilm(state, me, film), got = coachLearned(next, me, undefined), top = got[0]!;
    expect(top.name.toLowerCase()).toContain('slants');
    expect(top.now).toBeGreaterThan(top.was + LEARNED.least);
    const sit = top.where.startsWith('3rd') ? { down: 3, distance: 5, yardsToGoal: 50 } : { down: 1, distance: 5, yardsToGoal: 50 }, i = staffs[me]!.book.findIndex((e) => e.program.id === 'base.slants');
    expect(top.where).toContain('medium');
    expect(top.now).toBeCloseTo(playWeights(withLiveFilm(staffs[me]!, { [String(f0.clock.year)]: film }, f0.clock.year), sit, DEFAULT_GAME_CONFIG)[i]!, 10);
    expect(gamesIn({ 2027: film, 2028: { ...film, games: 2 } }, 2028)).toBe(2);
    expect(gamesIn({ 2027: film }, 2028)).toBe(0);
  });
  it('counts the new kinds of play, which the league’s games allow', () => {
    // A screen in the book: legal in the league's own games, not in the engine's bare settings.
    const screen = conceptProgram(PB_PLAYS.find((e) => e.screen)!, 't.screen', 'Screen'), book = [...staffs[me]!.book, { program: screen, mastery: 1, since: 1, origin: 'invented' as const }], base = simRules(state);
    expect(programLegal(screen, base)).toBe(true);
    const held = franchiseOf({ ...w, adapt: { ...w.adapt!, staffs: { ...staffs, [me]: { ...staffs[me]!, book } } } }, me);
    const played = addLiveFilm(held, me, { games: 1, plays: { [screen.id]: [60, 60] }, defense: {} });
    expect(coachLearned(played, me, undefined).some((x) => x.play === screen.id && x.now > x.was)).toBe(true);
  });
  it('is nothing with nothing new', () => {
    expect(callsMoved(staffs[me]!, staffs[me]!, DEFAULT_GAME_CONFIG)).toEqual([]);
    expect(coachLearned(state, me, undefined)).toEqual([]);
  });
});

describe('who changed defense', () => {
  it('names exactly the teams whose defense has another name, and who copied whom, and changes no staff', () => {
    const allowed = Object.fromEntries(f0.league.teams.map((t, i) => [t.id, 10 + 3 * i])), games = f0.league.teams.map((t, i) => ({ home: t.id, away: f0.league.teams[(i + 1) % 8]!.id }));
    const eager = Object.fromEntries(Object.entries(staffs).map(([t, s]) => [t, { ...s, style: { ...s.style, copycat: 1 } }]));
    const run = (moves?: SchemeMove[]) => evolveSchemes(eager, { games, allowed, mix: {} }, 7, 2028, { ...DEFAULT_ADAPT_CONFIG.scheme, rate: 0.9, jitterSd: 0.6 }, undefined, moves);
    const moves: SchemeMove[] = [], after = run(moves);
    expect(after).toEqual(run());
    const changed = Object.keys(eager).filter((t) => schemeLabel(schemeOf(eager[t]!.style)) !== after[t]!.style.scheme).sort();
    expect(changed.length).toBeGreaterThan(0);
    expect(moves.filter((m) => m.from !== m.to).map((m) => m.t).sort()).toEqual(changed);
    expect(moves.some((m) => m.of)).toBe(true);
    for (const m of moves) if (m.of) expect(allowed[m.of]!).toBeLessThan(allowed[m.t]!);
    const notes = schemeNotes({ franchise: f0 }, { adapt: { schemeMoves: moves } } as never, 1);
    expect(notes[0]).toContain('Changed defense after the season');
    expect(schemeNotes({ franchise: f0 }, {})).toEqual([]);
  });
});
