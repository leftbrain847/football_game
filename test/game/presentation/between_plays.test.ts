/** Which cards go up between plays (src/game/presentation/between_plays.ts). */
import { describe, expect, it } from 'vitest';
import { betweenPlays, DEFAULT_BETWEEN_PLAYS as C, noteSnap, startBetween, type BetweenPlays } from '../../../src/game/presentation/between_plays';
import type { DriveSnap } from '../../../src/game/presentation/drive_story';
import type { PlayRecord } from '../../../src/game';
import { emptyBox, matchLineups } from '../../../src/franchise';
import { smallFranchise } from '../../league/fixtures';

type Game = Parameters<typeof betweenPlays>[1];
const rec = (playId: string, headline: string, offense: 0 | 1 = 0): PlayRecord => ({ offense, playId, outcome: 'continue', yards: 0, headline, detail: '' });
const snap = (o: Partial<DriveSnap> = {}): DriveSnap => ({ offense: 0, down: 1, distance: 10, yardsToGoal: 60, yards: 4, outcome: 'continue', kind: 'run', start: null, after: null, ...o });
const game = (log: PlayRecord[], drive: Partial<Game['series']['drive']> = {}, more: Partial<Game> = {}): Game => ({
  log, box: emptyBox(), try: null, clock: null,
  series: { score: [0, 0], plays: log.length, last: null, drive: { offense: 0, down: 2, distance: 6, yardsToGoal: 56, spotX: 0, plays: 1, ...drive } }, ...more,
});
/** Snaps played on the screen, each with its record. */
function played(snaps: Partial<DriveSnap>[], b: BetweenPlays = startBetween(), log: PlayRecord[] = [], opens = true): { b: BetweenPlays; log: PlayRecord[] } {
  for (const s of snaps) {
    log = [...log, rec('insideZone', 'Gain of 4', s.offense ?? 0)];
    b = noteSnap(b, snap(s), opens, log);
    opens = false;
  }
  return { b, log };
}
const kinds = (r: ReturnType<typeof betweenPlays>) => r.cards.map((c) => c.kind);

describe('between plays', () => {
  it('an ordinary down: nothing; the same line-up again: nothing', () => {
    const { b, log } = played([{}]);
    const r = betweenPlays(b, game(log), null);
    expect(r.cards).toEqual([]);
    const third = betweenPlays(b, game(log, { down: 3 }), null);
    expect(kinds(third)).toEqual(['down']);
    expect(betweenPlays(third.next, game(log, { down: 3 }), null).cards).toEqual([]);
  });
  it('their punt, their field goal, good and not: the drive in the kick’s words', () => {
    const { b, log } = played([{ offense: 1 }, { offense: 1, down: 2 }, { offense: 1, down: 3 }]);
    for (const [kick, title] of [[rec('punt', 'Punt', 1), 'Punt'], [rec('punt', 'Punt blocked', 1), 'Blocked punt'], [rec('fieldGoal', 'Field goal no good', 1), 'Missed field goal'], [rec('fieldGoal', 'Field goal good', 1), 'Field goal'], [rec('fieldGoal', 'Field goal blocked', 1), 'Blocked field goal']] as const) {
      const r = betweenPlays(b, game([...log, kick], { down: 1, plays: 0 }), null);
      expect(r.cards[0]).toMatchObject({ kind: 'drive', card: { title, plays: 3, team: 1 } });
    }
  });
  it('a touchdown: the drive once, at the try or after it, whatever kicks follow', () => {
    const { b, log } = played([{}, {}, { outcome: 'touchdown', yards: 52 }]);
    const atTry = betweenPlays(b, game(log, {}, { try: { team: 0 } as Game['try'] }), null);
    expect(atTry.cards).toMatchObject([{ kind: 'drive', card: { title: 'Touchdown' } }]);
    const after = [...log, rec('extraPoint', 'Extra point good'), rec('kickoff', 'Kickoff')];
    expect(kinds(betweenPlays(atTry.next, game(after, { offense: 1, down: 1, plays: 0 }), null))).toEqual([]);
    expect(betweenPlays(b, game(after, { offense: 1, down: 1, plays: 0 }), null).cards).toMatchObject([{ kind: 'drive', card: { title: 'Touchdown' } }]);
  });
  it('the half ends a drive; the end of the first quarter does not', () => {
    const at = (quarter: number, secondsLeft: number) => ({ quarter, secondsLeft });
    const q = (quarter: number) => played([1, 2, 3].map(() => ({ start: at(quarter, 60), after: at(quarter, 30) })));
    const first = q(1), second = q(2);
    expect(betweenPlays(first.b, game(first.log, {}, { clock: at(2, 300) }), null).cards).toEqual([]);
    expect(betweenPlays(second.b, game(second.log, { offense: 1, down: 1 }, { clock: at(3, 300) }), null).cards).toMatchObject([{ kind: 'drive', card: { title: 'End of half' } }]);
  });
  it('regulation ends a drive under its own name', () => {
    const c = { quarter: 4, secondsLeft: 20 }, { b, log } = played([1, 2, 3].map(() => ({ start: c, after: c })));
    expect(betweenPlays(b, game(log, { down: 1 }, { clock: { quarter: 5, secondsLeft: 600 } }), null).cards).toMatchObject([{ kind: 'drive', card: { title: 'End of regulation' } }]);
  });
  it('a league with five downs: the last two are the money downs, by their own names', () => {
    const cfg = { ...C, story: { ...C.story, lastDown: 5 } };
    let b = startBetween(), log: PlayRecord[] = [];
    for (const down of [3, 5]) { log = [...log, rec('slant', 'Gain of 1')]; b = noteSnap(b, snap({ down }), false, log, cfg); }
    expect(betweenPlays(b, game(log, { down: 3 }), null, cfg).cards).toEqual([]);
    expect(betweenPlays(b, game(log, { down: 4 }), null, cfg).cards).toMatchObject([{ card: { kicker: 'Fourth down', title: '4th & 6', fact: null } }]);
    expect(betweenPlays(b, game(log, { down: 5 }), null, cfg).cards).toMatchObject([{ card: { kicker: 'Fifth down', title: '5th & 6', fact: '0 of 1 on fifth down today' } }]);
  });
  it('a step the log refused, with a kick in its place: no snap is counted; a game picked up part-way is not counted whole', () => {
    const { b, log } = played([{}]);
    expect(noteSnap(b, snap({ down: 3 }), false, [...log, rec('punt', 'Punt')])).toBe(b);
    expect([startBetween([], 0).whole, startBetween([], 31).whole]).toEqual([true, false]);
  });
  it('a drive joined part-way has no summary; the next one has', () => {
    const { b, log } = played([{ offense: 1 }, { offense: 1 }, { offense: 1, outcome: 'touchdown', yards: 30 }], startBetween([], 6), [], false);
    expect(betweenPlays(b, game(log, { down: 1, plays: 0 }), null).cards).toEqual([]);
    const next = played([{}, {}, { outcome: 'touchdown' }], b, log);
    expect(betweenPlays(next.b, game(next.log, { offense: 1, down: 1, plays: 0 }), null).cards).toMatchObject([{ kind: 'drive', card: { title: 'Touchdown', plays: 3 } }]);
  });
  it('a league game’s blocked kick, whose words don’t say so', () => {
    const { b, log } = played([{ offense: 1 }, { offense: 1 }, { offense: 1 }]);
    expect(betweenPlays(b, game([...log, { ...rec('punt', 'Punt', 1), blocked: true }], { down: 1, plays: 0 }), null).cards).toMatchObject([{ card: { title: 'Blocked punt' } }]);
  });
  it('a drive simmed past: no drive card, and no count that would be short', () => {
    const thirds = played([{ down: 3 }, { down: 3 }, { down: 3, outcome: 'firstDown' }]);
    const said = betweenPlays(thirds.b, game(thirds.log, { down: 3 }), null).cards[0];
    expect(said).toMatchObject({ kind: 'down', card: { fact: '1 of 3 on third down today' } });
    const simmed = [...thirds.log, rec('slant', 'Gain of 9', 1), rec('slant', 'Touchdown!', 1), rec('extraPoint', 'Extra point good', 1)];
    const r = betweenPlays(thirds.b, game(simmed, { down: 1, plays: 0 }), null);
    expect(r.cards).toEqual([]);
    const next = played([{ down: 3 }], r.next, simmed);
    expect(betweenPlays(next.b, game(next.log, { down: 3 }), null).cards[0]).toMatchObject({ kind: 'down', card: { fact: null } });
  });
  it('a try’s snap in the log is not a scrimmage snap', () => {
    const { b, log } = played([{ outcome: 'touchdown' }]);
    const r = betweenPlays(b, game([...log, rec('slant', 'Try good · +2')], { offense: 1, down: 1, plays: 0 }), null);
    expect(r.next.whole).toBe(true);
  });
  it('a drive starts: a matchup of two men on these teams, never the same twice', () => {
    const f = smallFranchise(), ids = Object.keys(f.rosters).slice(0, 2) as [string, string];
    const ls = matchLineups(f, ids[0], ids[1])!;
    let b = startBetween(), log: PlayRecord[] = [];
    const seen: string[] = [];
    for (let i = 0; i < 6; i++) {
      const offense = (i % 2) as 0 | 1;
      const r = betweenPlays(b, game(log, { offense, down: 1, plays: 0 }), ls);
      const m = r.cards.find((c) => c.kind === 'matchup');
      if (m?.kind === 'matchup') {
        seen.push(m.card.key);
        expect(ls[offense].pool.some((p) => p.id === m.card.offense.id)).toBe(true);
      }
      ({ b, log } = played([{ offense, outcome: 'interception' }], r.next, log));
    }
    expect(seen.length).toBeGreaterThan(0);
    expect(new Set(seen).size).toBe(seen.length);
  });
  it('the cards are up for a moment, not a wait', () => {
    expect(Math.max(...Object.values(C.ms))).toBeLessThanOrEqual(6000);
  });
});
