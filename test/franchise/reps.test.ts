import { describe, expect, it } from 'vitest';
import {
  DEFAULT_FIT_CONFIG, DEFAULT_REPS_CONFIG, gameSnaps, gamesToLearn, gapsLine, generateFranchise, moveOutlook, outlookLine, placePlayer, playedGame, readSave,
  repsOf, slotFit, slotForPosition, snapsPerGameAt, teamChart, writeSave, type FranchiseState,
} from '../../src/franchise';

const F = generateFranchise(5);
const T = F.league.teams[0]!.id, U = F.league.teams[1]!.id;
/** The backup end with the most speed: the "buried DE moved to RB" of the play-test. */
const de = F.rosters[T]!.active.filter((id) => F.players[id]!.position === 'DE').sort((a, b) => F.players[b]!.ratings.speed - F.players[a]!.ratings.speed)
  .find((id) => teamChart(F, T).packages.def_base.LE?.[0] !== id && teamChart(F, T).packages.def_base.RE?.[0] !== id)!;
/** Moved to RB in every offense package that has one. */
const moved = (['off_base', 'off_2min', 'off_short', 'off_goal'] as const).reduce((s, pkg) => placePlayer(s, T, pkg, 'RB', de, 0), F);
const games = (s: FranchiseState, n: number): FranchiseState => Array.from({ length: n }).reduce<FranchiseState>((x) => playedGame(x, [T, U]), s);

describe('reps from games', () => {
  it('a game credits the starter his share of snaps at the slot position, backups practice snaps, and no special teams', () => {
    const snaps = gameSnaps(moved, T), mine = snaps.filter((l) => l.id === de);
    expect(mine.find((l) => l.position === 'RB')!.snaps).toBe(Math.round(snapsPerGameAt('RB')));
    const rb2 = teamChart(moved, T).packages.off_base.RB![1]!;
    expect(snaps.find((l) => l.id === rb2 && l.position === 'RB')!.snaps).toBeGreaterThanOrEqual(DEFAULT_REPS_CONFIG.practiceSnaps);
    expect(snaps.every((l) => l.snaps > 0 && l.position !== 'K' && l.position !== 'P')).toBe(true);
    expect(gameSnaps(moved, T)).toEqual(snaps);
  });

  it('familiarity grows over a season of games and the moved player gets better there', () => {
    const before = slotFit(moved, de, 'RB'), after = games(moved, 6), later = slotFit(after, de, 'RB');
    expect(repsOf(after, de).RB).toBe(6 * Math.round(snapsPerGameAt('RB')));
    expect(later.familiarity).toBeGreaterThan(before.familiarity);
    expect(later.overall).toBeGreaterThan(before.overall);
    const season = games(moved, 17);
    expect(slotFit(season, de, 'RB').familiarity).toBe(1);
  });

  it('the reps survive a save round-trip', () => {
    const s = games(moved, 3), r = readSave(writeSave(s, 'reps', '2026-12-02T00:00:00.000Z'));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(repsOf(r.state, de)).toEqual(repsOf(s, de));
    expect(slotFit(r.state, de, 'RB')).toEqual(slotFit(s, de, 'RB'));
  });

  it('a team without a roster gets nothing; the input is untouched', () => {
    const before = JSON.stringify(moved);
    expect(playedGame(moved, ['nobody'])).toEqual(moved);
    expect(JSON.stringify(moved)).toBe(before);
  });
});

describe('the bet, spelled out', () => {
  it('now → learned, about how many games as the starter, and the technique to learn', () => {
    const p = F.players[de]!, o = moveOutlook(p, 'RB', repsOf(moved, de))!;
    expect(o.learned).toBeGreaterThan(o.now);
    expect(o.games).toBe(Math.ceil(DEFAULT_FIT_CONFIG.familiarity.repsToLearn / snapsPerGameAt('RB')));
    expect(outlookLine(o)).toBe(`now ${o.now} → learned ${o.learned} (about ${o.games} games as the starter)`);
    expect(gapsLine(o)).toMatch(/^to learn: .*elusiveness \d+→\d+/);
    expect(moveOutlook(p, 'DE')).toBeNull();
    expect(slotForPosition('RB')).toBe('RB');
    expect(gamesToLearn(0, 50)).toBe(0);
    expect(gamesToLearn(100, 0)).toBeNull();
  });

  it('nothing to gain reads as that, not as "now 96 → learned 96"', () => {
    const o = moveOutlook(F.players[de]!, 'RB', repsOf(moved, de))!;
    expect(outlookLine({ ...o, now: 96, learned: 96 })).toBe('96 already');
  });
});
