import { describe, expect, it } from 'vitest';
import { anyRewindable, defaultFileName, pickRow, REWIND_WORDS, rewindTimeline, weekChoices, weeksDiffer, type TimelineSeason } from '../../src/league/store/timeline';

const H: TimelineSeason[] = [
  { year: 2026, champion: 'a', records: { a: [12, 5, 0], u: [6, 11, 0] } },
  { year: 2027, champion: 'b', records: { b: [13, 4, 0], u: [10, 7, 0] } },
  { year: 2028, champion: null, records: { u: [8, 8, 1] } },
];
const names: Record<string, string> = { a: 'Harbor', b: 'Toledo', u: 'Yours' };
const base = { history: H, current: 2029, playedWeeks: 0, user: 'u', teamName: (id: string) => names[id]! };

describe('rewind timeline', () => {
  it('lists the season now and every finished one, newest first, with champion and your record', () => {
    const rows = rewindTimeline({ ...base, choices: [{ season: 2029, weeks: 17 }, { season: 2028, weeks: 17 }, { season: 2027, weeks: 17 }] });
    expect(rows.map((r) => r.season)).toEqual([2029, 2028, 2027, 2026]);
    expect(rows[0]).toMatchObject({ now: true, line: REWIND_WORDS.now, rewindable: true, weeks: 0 });
    expect(rows[1]!.line).toBe('No champion · You: 8–8–1');
    expect(rows[2]).toMatchObject({ line: 'Champions: Toledo · You: 10–7', rewindable: true, why: null, weeks: 17 });
    // Simmed before rewind existed: still on the timeline, greyed, with why.
    expect(rows[3]).toMatchObject({ season: 2026, rewindable: false, why: REWIND_WORDS.noStart, weeks: 0 });
    expect(anyRewindable(rows)).toBe(true);
  });

  it('the season now offers only the weeks already played', () => {
    const rows = rewindTimeline({ ...base, playedWeeks: 4, choices: [{ season: 2029, weeks: 17 }] });
    expect(rows[0]).toMatchObject({ weeks: 4, line: `${REWIND_WORDS.now} · 4 weeks played` });
    expect(weekChoices(rows[0]!).map((w) => w.label)).toEqual([REWIND_WORDS.start, 'After week 1', 'After week 2', 'After week 3', 'After week 4']);
  });

  it('nothing to go back to: every season greyed; an unreadable store says so', () => {
    const none = rewindTimeline({ ...base, choices: [] });
    expect(anyRewindable(none)).toBe(false);
    expect(none.every((r) => r.why === REWIND_WORDS.noStart)).toBe(true);
    expect(rewindTimeline({ ...base, choices: null }).every((r) => r.why === REWIND_WORDS.noStore)).toBe(true);
  });

  it('opens on the asked season, else the newest it can go back to', () => {
    const rows = rewindTimeline({ ...base, choices: [{ season: 2027, weeks: 17 }] });
    expect(pickRow(rows, 2026)?.season).toBe(2026);
    expect(pickRow(rows)?.season).toBe(2027);
    expect(pickRow([], 2026)).toBeNull();
  });

  it('week choices: the start, each week, the last one before the playoffs', () => {
    expect(weekChoices({ weeks: 3, now: false })).toEqual([
      { week: 0, label: REWIND_WORDS.start }, { week: 1, label: 'After week 1' }, { week: 2, label: 'After week 2' }, { week: 3, label: 'After week 3 · before the playoffs' },
    ]);
    expect(weekChoices({ weeks: 0, now: false })).toHaveLength(1);
  });

  it('says when a season changed part-way, so its weeks may come out differently', () => {
    const choices = [2026, 2027, 2028, 2029].map((season) => ({ season, weeks: 17 })), history = [{ ...H[0]!, changedWhilePlayed: false }, { ...H[1]!, changedWhilePlayed: true }, H[2]!];
    const said = (changedNow: boolean, week: number): number[] => rewindTimeline({ ...base, history, choices, playedWeeks: 4, changedNow }).filter((r) => weeksDiffer(r, week)).map((r) => r.season);
    expect(said(false, 3)).toEqual([2027]);
    expect(said(true, 3)).toEqual([2029, 2027]);
    // Its start is the same start, whatever came after.
    expect(said(true, 0)).toEqual([]);
    expect(weeksDiffer({ season: 2027, changed: true }, 3)).toBe(REWIND_WORDS.changed(2027));
    expect(weeksDiffer(null, 3)).toBeNull();
  });

  it('default name: team, season and week, within the length', () => {
    expect(defaultFileName('Harbor Hawks', 2028, 4)).toBe('Harbor Hawks from 2028 wk 4');
    expect(defaultFileName('Harbor Hawks', 2028, 0)).toBe('Harbor Hawks from 2028');
    const long = defaultFileName('A very long team name that goes on and on', 2028, 12, 40);
    expect(long.length).toBeLessThanOrEqual(40);
    expect(long.endsWith(' from 2028 wk 12')).toBe(true);
    expect(defaultFileName('  ', 2030, 1)).toBe('Franchise from 2030 wk 1');
  });
});
