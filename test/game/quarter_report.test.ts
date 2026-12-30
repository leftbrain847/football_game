import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, resolveConfig, runPlay, type SimEvent } from '../../engine/src';
import { coachNote, DEFAULT_COACH, DEFAULT_SCREEN, finishPlay, newGame, nextPlay, theirCall, type GameState } from '../../src/game';
import { loadQuarterReport, saveQuarterReport, QUARTER_REPORT_CHOICE } from '../../src/client/quarter_report';
import { addSnap, DEFAULT_QUARTER_REPORT as Q, endedQuarter, periodName, quarterReport, quarterTips, reportText, REPORT_MOVES, snapCounts, type QuarterLine, type QuarterTally } from '../../src/game/quarter_report';

const base = DEFAULT_GAME_CONFIG;
const cfg = resolveConfig(base);
const flow = { ...DEFAULT_SCREEN.flow, clocked: true };
// The engine runs your side too (as Watch does), so every snap is a real engine snap with AI carrier moves in it.
const ENGINE_RUNS_YOURS = [{ qb: { policy: DEFAULT_GAME_CONFIG.qb.policy }, yac: { carrier: { control: DEFAULT_GAME_CONFIG.yac.carrier.control } } }];

interface Played { quarter: number; offense: 0 | 1; events: SimEvent[]; outcome: string; yards: number; isTry: boolean }

/** A whole clocked game through the screen's session functions; each snap's events, and the cards the screen would show. */
function playClocked(seed: number, max = 400): { game: GameState; tally: QuarterTally; snaps: Played[]; cards: number[] } {
  let g = newGame(seed, base, true), tally: QuarterTally = {}, shown = 0;
  const snaps: Played[] = [], cards: number[] = [];
  for (let i = 0; i < max && !g.over; i++) {
    const n = nextPlay(g, base, null, null, ENGINE_RUNS_YOURS);
    const id = theirCall(g, base);
    const events: SimEvent[] = [];
    const r = runPlay({ config: n.config, setup: n.setup, inputs: [{ tick: 0, input: { type: 'callPlay', playId: id } }, { tick: 1, input: { type: 'snap' } }], inputsAt: (s) => { events.push(...s.events); return []; }, log: false });
    const all = [...events, ...r.state.events];
    const quarter = g.clock!.quarter, isTry = !!g.try;
    const done = finishPlay(g, r.state, id, n.config, flow);
    snaps.push({ quarter, offense: n.offense, events: all, outcome: done.record.outcome, yards: done.record.yards, isTry });
    if (!isTry) {
      const note = n.offense === 0 ? coachNote(all, [], n.config.moves, DEFAULT_COACH) : null;
      tally = addSnap(tally, { quarter, side: n.offense === 0 ? 'offense' : 'defense', play: r.state, events: all, outcome: done.record.outcome, yards: done.record.yards, note });
    }
    g = done.game;
    const q = endedQuarter(g.clock, shown);
    if (q !== null) { cards.push(q); shown = q; }
  }
  return { game: g, tally, snaps, cards };
}

describe('the quarter report', () => {
  const run = playClocked(7);

  it('a card at the end of every quarter, in order, the last at the final whistle', () => {
    expect(run.game.over).toBe(true);
    const last = run.game.clock!.quarter;
    expect(run.cards).toEqual(Array.from({ length: last }, (_, i) => i + 1));
    expect(endedQuarter(run.game.clock, last)).toBeNull();
    expect(endedQuarter(null, 0)).toBeNull();
  });

  it('counts each quarter from the engine events of the snaps in it (brute force over the same snaps)', () => {
    for (const q of [1, 2, 3, 4]) {
      const line = run.tally[q]!;
      const mine = run.snaps.filter((s) => s.quarter === q && !s.isTry);
      for (const [side, team] of [['offense', 0], ['defense', 1]] as const) {
        const ss = mine.filter((s) => s.offense === team);
        const c = line[side];
        expect(c.snaps).toBe(ss.length);
        expect(c.attempts).toBe(ss.reduce((n, s) => n + s.events.filter((e) => e.type === 'throw').length, 0));
        expect(c.completions).toBe(ss.reduce((n, s) => n + s.events.filter((e) => e.type === 'catch').length, 0));
        expect(c.sacks).toBe(ss.reduce((n, s) => n + s.events.filter((e) => e.type === 'sack').length, 0));
        expect(c.turnovers).toBe(ss.filter((s) => s.outcome === 'interception' || s.outcome === 'fumbleLost').length);
        expect(c.touchdowns).toBe(ss.filter((s) => s.outcome === 'touchdown').length);
        // Yards: every gained yard is a run's or a catch's, sacks and incompletions none.
        const gained = ss.filter((s) => s.outcome !== 'interception' && s.outcome !== 'fumbleLost' && !s.events.some((e) => e.type === 'sack') && (s.events.some((e) => e.type === 'catch') || s.events.some((e) => ['handoff', 'scramble', 'directSnap'].includes(e.type))));
        expect(c.rushYds + c.passYds).toBe(gained.reduce((n, s) => n + Math.round(s.yards), 0));
      }
      // Moves: your carriers' aimed moves at a man, tried and won.
      const offense = mine.filter((s) => s.offense === 0).flatMap((s) => s.events);
      for (const m of REPORT_MOVES) {
        const tried = offense.filter((e) => e.type === 'move' && e.move === m && e.defenderId).length;
        const won = offense.filter((e) => e.type === 'move' && e.move === m && e.defenderId && e.outcome === 'beat').length;
        expect(line.moves[m] ?? [0, 0]).toEqual([tried, won]);
      }
    }
    // The engine's AI carriers made moves in this game, so the moves rows are real.
    expect(REPORT_MOVES.some((m) => [1, 2, 3, 4].some((q) => (run.tally[q]!.moves[m]?.[0] ?? 0) > 0))).toBe(true);
  });

  it('the card reads its counts, and the same game gives the same card', () => {
    const r = quarterReport(run.tally, 1, cfg.clock.quarters)!;
    expect(r.title).toBe('End of Q1');
    const o = run.tally[1]!.offense;
    const runs = r.offense.find((x) => x.label === Q.words.rows.runs)!.value;
    expect(runs).toBe(o.carries ? `${o.carries} for ${o.rushYds} yd · ${(o.rushYds / o.carries).toFixed(1)} a carry` : Q.words.values.none);
    expect(r.tips.length).toBeGreaterThan(0);
    expect(r.tips.length).toBeLessThanOrEqual(Q.maxTips);
    expect(reportText(r)).toBe(reportText(quarterReport(playClocked(7).tally, 1, cfg.clock.quarters)!));
    // A quarter with none of your snaps gets no card.
    expect(quarterReport(run.tally, 9, cfg.clock.quarters)).toBeNull();
  });

  it('tips: the moves that lost, with what the notes said, most first; throwing habits; sacks', () => {
    const line: QuarterLine = {
      offense: { ...snapCounts({ play: { call: { type: 'pass' } }, events: [], outcome: 'continue', yards: 0 }).side, sacks: 2 },
      defense: snapCounts({ play: { call: { type: 'pass' } }, events: [], outcome: 'continue', yards: 0 }).side,
      moves: { truck: [4, 1], juke: [3, 1], spin: [2, 2] },
      notes: { 'late:truck': 2, 'early:truck': 1, 'early:juke': 2, lateThrow: 1, caughtLate: 1 },
    };
    expect(quarterTips(line)).toEqual([
      'Your trucks won 1 of 4: flick ↑ when the cue lights, not after contact',
      'Your jukes won 1 of 3: wait for the cue to light, then flick ← or →',
      '2 throws came late: let it go as his dot lights',
    ]);
    // Nothing to fix: the move that paid; nothing at all: the clean line.
    const good: QuarterLine = { ...line, offense: { ...line.offense, sacks: 0 }, moves: { spin: [3, 2] }, notes: {} };
    expect(quarterTips(good)).toEqual(['Your spins won 2 of 3: keep flicking ↙ or ↘ on the cue']);
    expect(quarterTips({ ...good, moves: {} })).toEqual([Q.words.clean]);
  });

  it('what they changed because of you: counted snap by snap, in its own quarter, and only when something was', () => {
    const snap = { quarter: 1, side: 'offense', play: { call: { type: 'run' } }, events: [], outcome: 'continue', yards: 3 } as unknown as Parameters<typeof addSnap>[1];
    let t: QuarterTally = {};
    const quiet = quarterReport(addSnap(t, { ...snap, answered: { swapped: false, did: null } }), 1, 4)!;
    expect(quiet.they).toEqual([]);
    expect(quarterReport(addSnap(t, snap), 1, 4)!.they).toEqual([]);
    for (const [swapped, did] of [[true, 'run'], [false, 'run'], [true, 'man'], [false, null]] as const) t = addSnap(t, { ...snap, answered: { swapped, did } });
    // A snap it read nothing on isn't counted among its calls, and a flag on the wrong side of the ball is nobody's.
    t = addSnap(t, { ...snap, checked: true });
    t = addSnap(t, { ...snap, side: 'defense', checked: true, answered: { swapped: true, did: 'run' } });
    t = addSnap(t, { ...snap, quarter: 2 });
    const r = quarterReport(t, 1, 4)!;
    expect(r.they.map((x) => [x.label, x.value])).toEqual([['Defensive calls', '2 of 4'], ['Sat on the run', '2 of 4 snaps'], ['Switched plays on your loaded box', 'once']]);
    expect(reportText(r)).toContain('What they changed');
    expect(quarterReport(t, 2, 4)!.they).toEqual([]);
  });

  it('periods: Q1…Q4, then OT, OT2', () => {
    expect([1, 4, 5, 6].map((q) => periodName(q, 4))).toEqual(['Q1', 'Q4', 'OT', 'OT2']);
  });

  it('the setting: on unless stored off, kept in localStorage', () => {
    const m = new Map<string, string>();
    const store = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
    expect(loadQuarterReport(store)).toBe(true);
    expect(loadQuarterReport(null)).toBe(true);
    saveQuarterReport(store, false);
    expect(m.get(QUARTER_REPORT_CHOICE.key)).toBe('0');
    expect(loadQuarterReport(store)).toBe(false);
    saveQuarterReport(store, true);
    expect(loadQuarterReport(store)).toBe(true);
  });

  it('prints a sample card', () => {
    if (process.env['PRINT']) console.log(reportText(quarterReport(run.tally, 1, cfg.clock.quarters)!));
  });
});
