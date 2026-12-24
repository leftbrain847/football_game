/** Penalty flags on the game screen (lane WX): the words, your card at the whistle in quick play (the real screen, headless), and a league game's log. */
import { beforeEach, describe, expect, it } from 'vitest';
import { config, hooks, key, lineUp, rec, start, wait } from '../tap_screen_harness';
import { applyPlay, createPlay, DEFAULT_GAME_CONFIG, deepMerge, step, type DeepPartial, type GameConfig, type PlayerInput, type PlayResult, type PlayState, type ResolvedConfig, type SeriesState, type SimEvent } from '../../../engine/src';
import { DEFAULT_CONTROLS, dealReceiverKeys, DEFAULT_TUTORIAL } from '../../../src/game';
import { isRefused, LeagueGame, TakenInputs, type LayersFor } from '../../../src/game/league_game';
import { finishPlay, newGame, nextPlay, type GameState } from '../../../src/game/session';
import { flagBest } from '../../../src/game/next/wx_flag_clock';
import { addSnap, snapCounts } from '../../../src/game/quarter_report';
import { answerLayer, FLAG_SCREEN, flagAsk, flagPop, flagRecord, NO_FLAGS, withAnswer, type FlagAnswer } from '../../../src/game/next/wx_flags';
import { COL, replayPlay, startJob, stateCheck } from '../../../src/league';
import { NEXT_STORE } from '../../../src/client/game/next/panel';
import { parityGames } from '../../league/stepper_fixtures';

const ON = { next: { wx: { enabled: true } } } as const;
/** Interference on any pass past the line, holding on nothing: a flag on the defense whenever you throw. */
const PASS_FLAGS: DeepPartial<GameConfig> = { next: { wx: { flags: { holding: { grabBallYds: 0, shedBallYds: 0 }, interference: { ownYdsPerS: -999, earlyMs: 0, touchYds: 60, closeYdsPerS: -999, throughCos: -2, person: { closeYdsPerS: -999 } } } } } };
/** Holding on any block near the ball. */
const HOLD_FLAGS: DeepPartial<GameConfig> = { next: { wx: { flags: { holding: { grabCos: -1, grabBallYds: 60, chaseYdsPerS: -999 }, interference: { earlyMs: 1e9 } } } } };

describe('the words', () => {
  const x = 26, F = 60, plain = newGame(1, DEFAULT_GAME_CONFIG);
  const np = nextPlay(plain, DEFAULT_GAME_CONFIG, null, null, [ON]);
  const base = createPlay(np.config, np.setup);
  const done = (r: Partial<PlayResult>, e: Partial<SimEvent> & { foul: string; side: string }): { play: PlayState; events: SimEvent[] } => {
    const losY = 110 - F, result = { kind: 'run', outcome: 'ballDown', reason: 'tackle', points: 0, timeMs: 5000, yards: 0, yacYards: 0, targetId: null, winnerId: null, tacklerId: null, odds: null, missYds: null, ...r } as PlayResult;
    const flag = { type: 'flag', playerId: 'd9', timeMs: 100, spot: { x, y: losY + 20 }, ...e } as SimEvent;
    return { play: { ...base, phase: 'resolved', losY, result, ball: { status: 'dead', pos: { x, y: losY + result.yards } }, events: [] }, events: [flag] };
  };
  const at = (down: number, distance: number): SeriesState => ({ score: [0, 0], plays: 5, last: null, drive: { offense: 0, down, distance, yardsToGoal: F, spotX: x, plays: 1 } });
  const words = (s: SeriesState, d: ReturnType<typeof done>, a: FlagAnswer) => flagRecord(s, applyPlay(s, d.play, withAnswer({ config: np.config }, a).config, d.events));

  it('says the foul, what each answer gives, and what happened', () => {
    const hold = done({ yards: 4 }, { foul: 'holding', side: 'offense' }), s = at(2, 7);
    expect(flagPop(hold.events)).toBe('Flag: holding');
    expect(flagAsk(s, hold.play, np.config, hold.events, 1)).toEqual({ title: 'Holding on them', decline: '3rd and 3, up 4', accept: '2nd and 17, back 10' });
    // Their foul to answer, not yours: no card for the team that did it.
    expect(flagAsk(s, hold.play, np.config, hold.events, 0)).toBeNull();
    expect(words(s, hold, 'accept')).toEqual({ accepted: true, headline: 'Holding, offense', detail: '10 yards, replay 2nd down' });
    expect(words(s, hold, 'decline')).toEqual({ accepted: false, headline: '', detail: 'Holding declined' });
    const pi = done({ kind: 'noContest', outcome: 'incomplete' }, { foul: 'passInterference', side: 'defense' });
    expect(flagAsk(at(4, 9), pi.play, np.config, pi.events, 0)).toEqual({ title: 'Pass interference on them', decline: 'Turnover on downs', accept: '1st and 10, up 15' });
    expect(words(at(4, 9), pi, 'accept')).toEqual({ accepted: true, headline: 'Pass interference, defense', detail: '15 yards, 1st down' });
    // Dead before the snap: nothing to choose.
    const early = done({ yards: 4 }, { foul: 'falseStart', side: 'offense' });
    expect(flagAsk(s, early.play, np.config, early.events, 1)).toBeNull();
  });
  /** A game with `secondsLeft` in quarter `quarter`, you 7 and them 7 + `behind`, `offense` on the ball. */
  const late = (behind: number, secondsLeft: number, offense: 0 | 1 = 0, quarter = 4): GameState => {
    const g = newGame(1, DEFAULT_GAME_CONFIG, true), d = at(2, 7);
    return { ...g, clock: { ...g.clock!, quarter, secondsLeft, timeouts: [0, 0], twoMinuteWarned: true }, series: { ...d, score: [7, 7 + behind], drive: { ...d.drive, offense } } };
  };
  it('the better answer knows the clock: the team behind keeps a snap alive, the team ahead ends it', () => {
    const off = done({ yards: 18 }, { foul: 'offside', side: 'defense' }), best = (g: GameState) => flagBest(g, off.play, np.config, off.events);
    // With time left, eighteen yards beat five.
    expect(best(late(2, 600))).toBe('decline');
    // Four seconds left: declining would end it.
    expect(best(late(2, 4))).toBe('accept');
    expect(best(late(0, 4))).toBe('accept');
    expect(best(late(-2, 4))).toBe('decline');
    // The same for them on their ball. At the half the team with the ball keeps its snap, whatever the score.
    expect(best(late(-2, 4, 1))).toBe('accept');
    expect(best(late(2, 4, 1))).toBe('decline');
    for (const behind of [-2, 2]) expect(best(late(behind, 4, 0, 2))).toBe('accept');
    expect(best(late(2, 600, 0, 2))).toBe('decline');
    // A touchdown stands, however it leaves the clock.
    const td = done({ yards: F, outcome: 'touchdown', reason: 'touchdown' }, { foul: 'offside', side: 'defense' });
    for (const behind of [-3, 0, 5, 20]) expect(flagBest(late(behind, 4), td.play, np.config, td.events)).toBe('decline');
    // Ahead with a poor play that ends the game: five yards are no use.
    const none = done({ yards: 0 }, { foul: 'offside', side: 'defense' });
    expect(flagBest(late(-2, 600), none.play, np.config, none.events)).toBe('accept');
    expect(flagBest(late(-2, 4), none.play, np.config, none.events)).toBe('decline');
    // Nothing to answer.
    expect(flagBest(late(2, 4), off.play, np.config, [])).toBeNull();
  });
  it('the clock\'s answer, laid on the snap, is what the game does with it', () => {
    const off = done({ yards: 18 }, { foul: 'offside', side: 'defense' }), g = late(2, 4), flow = { drivesPerTeam: 4 };
    const end = (c: ResolvedConfig) => finishPlay(g, off.play, 'power', c, flow, { events: off.events, onField: {} }).game;
    expect(end(np.config).over).toBe(true);
    const saved = end(withAnswer({ config: np.config }, flagBest(g, off.play, np.config, off.events)!).config);
    expect(saved).toMatchObject({ over: false, clock: { quarter: 4 }, series: { drive: { offense: 0, down: 2, distance: 2 } } });
  });
  it('a play a penalty wiped out counts for nothing in the quarter report', () => {
    const events = [{ type: 'throw', receiverId: 'o1', timeMs: 900, target: { x, y: 60 }, arriveMs: 1900, style: 'touch' }, { type: 'catch', receiverId: 'o1', timeMs: 1900, yards: 30 }] as SimEvent[];
    const snap = { play: { ...base, call: { type: 'run', runId: 'power', dir: 1 } } as PlayState, events, outcome: 'firstDown' as const, yards: 30 };
    expect(snapCounts(snap).side).toMatchObject({ snaps: 1, attempts: 1, completions: 1, passYds: 30 });
    const none = snapCounts({ ...snap, ruling: 'noPlay' });
    expect(Object.values(none.side).every((n) => n === 0)).toBe(true);
    expect(none.moves).toEqual({});
    const note = { text: 'Late', tone: 'bad', key: 'late' } as unknown as NonNullable<Parameters<typeof addSnap>[1]['note']>;
    const notes = (ruling: 'noPlay' | null) => addSnap({}, { ...snap, quarter: 1, side: 'offense', note, ruling })[1]!.notes;
    expect(notes(null)).toEqual({ late: 1 });
    expect(notes('noPlay')).toEqual({});
    // Two first downs apart by their yards.
    const long = done({ kind: 'receiverWins', yards: 28 }, { foul: 'passInterference', side: 'defense' });
    expect(flagAsk(at(1, 10), long.play, np.config, long.events, 0)).toMatchObject({ decline: '1st and 10, up 28', accept: '1st and 10, up 15' });
  });
  it('no flag: no words, and the play\'s own record is as it was', () => {
    const d = done({ yards: 4 }, { foul: 'holding', side: 'offense' });
    expect(flagPop([])).toBeNull();
    expect(flagRecord(at(2, 7), applyPlay(at(2, 7), d.play, np.config, []))).toBeNull();
    const r = finishPlay({ ...plain, series: at(2, 7) }, d.play, 'power', np.config, { drivesPerTeam: 4 }, { events: [], onField: {} }).record;
    expect(r).not.toHaveProperty('flag');
    expect(r.headline).toBe('Gain of 4');
    expect(finishPlay({ ...plain, series: at(2, 7) }, d.play, 'power', np.config, { drivesPerTeam: 4 }, { events: d.events, onField: {} }).record).toMatchObject({ yards: -10, headline: 'Holding, offense', flag: { accepted: true } });
  });
});

/** A house rule that hands the ball over on any forward pass. */
const EVERY_PASS_TURNS_IT_OVER = { customRules: { list: [{ when: [{ id: 'forwardPass' }], then: { id: 'turnover' } }] } } as DeepPartial<GameConfig>;

type Node = { className?: string; textContent?: string; children?: Node[]; listeners?: Map<string, (() => void)[]> };
const all = (n: Node): Node[] => [n, ...(n.children ?? []).flatMap((c) => (c && typeof c === 'object' ? all(c) : []))];
const nodes = (): Node[] => (rec.controls as Node[]).flatMap(all);
const card = (): Node | undefined => nodes().find((n) => n.className?.includes('flag-card'));
const button = (word: string): Node => nodes().find((n) => n.className === 'try-opt' && all(n).some((c) => c.textContent === word))!;
const press = (n: Node): void => { for (const f of n.listeners!.get('click')!) f(); };
const flagsOf = () => (config() as unknown as ResolvedConfig).next.wx.flags;

describe('your card, on the real screen', () => {
  beforeEach(() => {
    (window as unknown as { localStorage: Storage }).localStorage = localStorage;
    localStorage.setItem(NEXT_STORE.key, JSON.stringify({ on: true, off: [] }));
  });
  const base = deepMerge(DEFAULT_GAME_CONFIG, PASS_FLAGS);
  /** Your pass to the man furthest downfield, by his key, to the whistle. */
  async function pass(opts: Record<string, unknown> = {}): Promise<void> {
    await lineUp(390, 844, 'pass', { base, ...opts });
    const keys = dealReceiverKeys(hooks.play(), DEFAULT_CONTROLS);
    key(' ');
    await wait(1400);
    const deep = Object.entries(keys).map(([k, id]) => ({ k, y: hooks.play().disks.find((d) => d.id === id)!.pos.y })).sort((a, b) => b.y - a.y)[0]!;
    expect(deep.y).toBeGreaterThan(hooks.play().losY);
    key(deep.k);
    for (let i = 0; i < 200 && hooks.play().phase !== 'resolved'; i++) await wait(100);
    expect(hooks.play().phase).toBe('resolved');
    await wait(200);
  }
  it('asks at the whistle and holds the play until you answer; the answer goes on the snap', async () => {
    for (const [word, answer] of [['Accept', 'accept'], ['Decline', 'decline']] as const) {
      await pass();
      expect(hooks.play().flags?.thrown).toMatchObject({ foul: 'passInterference', side: 'defense' });
      expect(card()).toBeDefined();
      expect(flagsOf().answer).toBe('auto');
      await wait(2000);
      expect(card()).toBeDefined();
      press(button(word));
      await wait(200);
      expect(card()).toBeUndefined();
      expect(flagsOf().answer).toBe(answer);
      expect(nodes().some((n) => n.textContent === 'Next ▸')).toBe(true);
    }
  });
  it('takes the keys while it is up: A accepts, D declines, nothing else moves the game on', async () => {
    for (const [k, answer] of [['a', 'accept'], ['d', 'decline']] as const) {
      await pass();
      for (const other of ['s', 't', ' ', '1', 'r', 'o', 'h', 'ArrowDown']) key(other);
      await wait(300);
      expect(card()).toBeDefined();
      expect(flagsOf().answer).toBe('auto');
      key(k);
      await wait(200);
      expect(card()).toBeUndefined();
      expect(flagsOf().answer).toBe(answer);
    }
  });
  it('on their ball, S (sim the drive) waits for your answer, and the menu offers no Sim, Watch or Take over', async () => {
    await start({ base: deepMerge(DEFAULT_GAME_CONFIG, HOLD_FLAGS, EVERY_PASS_TURNS_IT_OVER) });
    key('p'); key('1');
    await wait(3000);
    key(' ');
    await wait(1400);
    key(Object.keys(dealReceiverKeys(hooks.play(), DEFAULT_CONTROLS))[0]!);
    const until = async (ok: () => boolean): Promise<void> => { for (let i = 0; i < 400 && !ok(); i++) await wait(100); expect(ok()).toBe(true); };
    await until(() => hooks.play().phase === 'resolved');
    await wait(3000);
    // Whatever flag that snap had is answered; on to their ball, your first call against it.
    if (card()) key('a');
    await until(() => { if (hooks.play().phase === 'resolved') key('Enter'); key('1'); key(' '); return hooks.play().phase === 'live'; });
    await until(() => hooks.play().phase === 'resolved');
    await wait(200);
    expect(hooks.play().flags?.thrown).toMatchObject({ side: 'offense' });
    expect(card()).toBeDefined();
    const snap = hooks.play();
    key('s');
    await wait(500);
    expect(card()).toBeDefined();
    expect(hooks.play()).toBe(snap);
    key('m');
    await wait(100);
    const words = ((rec.sheet as { body: Node[] }).body).flatMap(all).map((n) => n.textContent);
    for (const w of ['Take over', 'Sim ▸▸', 'Sim drive ▸▸', 'Watch ▸']) expect(words).not.toContain(w);
    key('Escape');
    await wait(100);
    key('a');
    await wait(200);
    expect(card()).toBeUndefined();
    expect(flagsOf().answer).toBe('accept');
  });
  it('left alone, the better answer is taken for you', async () => {
    await pass();
    expect(card()).toBeDefined();
    await wait(FLAG_SCREEN.holdMs + 500);
    expect(card()).toBeUndefined();
    const better = flagsOf().answer;
    expect(['accept', 'decline']).toContain(better);
    // Enter (Next, by habit) takes the same one.
    await pass();
    key('Enter');
    await wait(200);
    expect(card()).toBeUndefined();
    expect(flagsOf().answer).toBe(better);
  });
  it('no card and no flags with Conditions off, or at a shared level', async () => {
    localStorage.setItem(NEXT_STORE.key, JSON.stringify({ on: true, off: ['wx'] }));
    await pass();
    expect(card()).toBeUndefined();
    expect(hooks.play()).not.toHaveProperty('flags');
    localStorage.setItem(NEXT_STORE.key, JSON.stringify({ on: true, off: [] }));
    await pass({ sharedScore: 'the Daily Drive' });
    expect(card()).toBeUndefined();
    expect(hooks.play()).not.toHaveProperty('flags');
  });
  it('flags never fly on a try', async () => {
    const td = { customRules: { list: [{ when: [{ id: 'forwardPass' }], then: { id: 'touchdown' } }] }, specialTeams: { tries: { mode: 'xfl' } } } as DeepPartial<GameConfig>;
    await pass({ base: deepMerge(base, td) });
    expect(flagsOf().on).toBe(true);
    if (card()) key('d');
    for (let i = 0; i < 100 && !nodes().some((n) => n.className === 'try-opt'); i++) { key('Enter'); await wait(100); }
    press(nodes().find((n) => n.className === 'try-opt')!);
    await wait(3000);
    key('p'); key('1');
    await wait(3000);
    key(' ');
    await wait(500);
    expect(hooks.play().situation.yardsToGoal).toBeLessThanOrEqual(10);
    expect(hooks.play().phase).toBe('live');
    expect(flagsOf().on).toBe(false);
  });
  it('flags never fly in a lesson or a play rep', async () => {
    await start({ base, tutorial: { config: DEFAULT_TUTORIAL, onDone: () => {} } });
    expect(flagsOf().on).toBe(false);
    await start({ base, rep: { play: 'slants', name: 'Slants', side: 'offense', calls: [] } });
    expect(flagsOf().on).toBe(false);
    expect(NO_FLAGS).toEqual({ next: { wx: { flags: { on: false } } } });
  });
});

describe('a flag in a league game', () => {
  const g = parityGames().find((x) => x.name === 'standard 2')!;
  /** Your first snap with a flag on them (their ball: holding; yours: interference), lined up, played and answered. */
  function flagged(answer: FlagAnswer) {
    const lg = new LeagueGame(startJob(g.ctx, g.job));
    const layers: LayersFor = (_t, side) => [ON, side === 'offense' ? PASS_FLAGS : HOLD_FLAGS] as ReturnType<LayersFor>;
    for (let n = 0; n < 40 && !lg.done; n++) {
      const l = lg.lineUp({}, layers);
      if (!l || isRefused(l) || !('ov' in l)) { lg.step(); continue; }
      const taken = new TakenInputs(), events: SimEvent[] = [], cfg = l.snap.config, before = lg.state(l.peeked);
      let s = createPlay(cfg, l.snap.setup);
      while (s.phase !== 'resolved') {
        const inputs: PlayerInput[] = s.tick === 0 ? [{ type: 'callPlay', playId: l.snap.playId }] : s.tick === 5 ? [{ type: 'snap' }] : s.tick === 40 && s.call.type === 'pass' ? [{ type: 'throwAt', x: 20, y: s.losY + 12 }] : [];
        taken.add(s.tick, inputs);
        s = step(s, inputs, cfg);
        events.push(...s.events);
      }
      const ask = flagAsk(before.series, s, cfg, events, 0);
      if (!ask) { lg.playYours(l, taken.all, s); continue; }
      const mine = lg.answerFlag(l, answer), box = JSON.stringify(before.box);
      const r = lg.playYours(mine, taken.all, s);
      if (isRefused(r)) throw new Error(r.refused);
      return { lg, r, s, events, before, box, expected: applyPlay(before.series, s, mine.snap.config, events) };
    }
    throw new Error('no flag on them');
  }
  it('your answer is in the row: it is the snap you played, it replays bit for bit, and the game goes on from it', () => {
    for (const answer of ['accept', 'decline'] as const) {
      const { lg, r, s, events, box, expected } = flagged(answer), wh = lg.view().log!, row = r.row!;
      expect(r.matched).toBe(true);
      expect(JSON.parse(wh.layers[wh.plays[row]![COL.layer]!]!)).toContainEqual(answerLayer(answer));
      const again = replayPlay(wh, row);
      expect(stateCheck(again.state)).toBe(wh.plays[row]![COL.check]);
      expect(again.state).toEqual(s);
      expect(again.events.filter((e) => e.type === 'flag')).toEqual(events.filter((e) => e.type === 'flag'));
      const rec0 = r.records[0]!;
      expect(rec0.flag?.accepted).toBe(answer === 'accept');
      expect(rec0.outcome).toBe(expected.last!.outcome);
      expect(rec0.yards).toBeCloseTo(expected.last!.yards, 1);
      // A play a penalty wiped out is in nobody's stats.
      if (answer === 'accept') expect(JSON.stringify(lg.state().box)).toBe(box);
      else expect(JSON.stringify(lg.state().box)).not.toBe(box);
    }
  });
});
