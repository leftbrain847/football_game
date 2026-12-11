/**
 * One game loop (docs/decisions/one_game_loop.md): `playGame` is `startGame`, a step per snap, `finishGame`. Its
 * results and play logs are pinned to fingerprints recorded on main before the split (28e22fd), stepping equals
 * playing, and an override changes only its own snap's call and inputs, which replay bit for bit from the log.
 */
import { describe, expect, it } from 'vitest';
import type { DefenseCall, PlayerInput } from '../../engine/src';
import { COL, finishGame, isKickRow, PLAY_KINDS, playJob, replayPlay, startJob, stateCheck, stepSnap, type GameResult, type GameRun, type SnapOverride, type StepResult, type TimedInput } from '../../src/league';
import { fingerprint, parityGames, type ParityGame } from './stepper_fixtures';

/** `[result without log, log]` fingerprints of each parity game, recorded on main at 28e22fd before the stepper. */
const EXPECTED: Record<string, [string, string]> = {
  'standard 1': ['268f422c64df47f3:6996', '4eece27357ecbe31:29561'],
  'standard 2': ['4b6395870b7f8df8:7789', '5b874aa3e24e2bd2:28588'],
  'standard 3': ['30435b0f29ac427d:8397', 'a7b86c01220330b8:30446'],
  'standard full length': ['03ff19fdac44ce97:16298', '61c0456940718b28:55598'],
  'standard xfl + house rule': ['a600dff459b53e3c:11552', 'caea014c7a5cb311:40592'],
  'adaptive 0': ['ae5deba2a6c54620:11254', '096a6d3c29f1aa9b:34796'],
  'adaptive 1': ['4a4da12e0838efc6:12836', 'aa80771399536460:39693'],
  'adaptive 2': ['c10e74a00b3785b5:13772', '19c8bc8ea0563ecd:39971'],
  'adaptive 3': ['927d5bbd1b4dc068:12146', '75c53688c086b7d9:38308'],
  'adaptive injuries + rotation': ['a64165b1181bcc45:18322', '4ac00d0d7d335f3c:50446'],
};

const games = parityGames();
const byName = (n: string): ParityGame => games.find((g) => g.name === n)!;
const played = new Map(games.map((g) => [g.name, playJob(g.ctx, g.job)]));

/** Step a game to the end; `at` gives an override (or none) for step n. Returns the result and every step's result. */
function stepAll(g: ParityGame, at: (n: number, run: GameRun) => SnapOverride | undefined = () => undefined): { result: GameResult; steps: StepResult[] } {
  const run = startJob(g.ctx, g.job), steps: StepResult[] = [];
  for (;;) {
    const r = stepSnap(run, at(run.view().n + 1, run));
    steps.push(r);
    if (r.done) break;
  }
  return { result: finishGame(run), steps };
}

describe('the league sim is one per-snap loop', () => {
  it('playGame is bit for bit what it was before the split (results and play logs)', () => {
    for (const g of games) {
      const { log, ...rest } = played.get(g.name)!;
      expect([fingerprint(rest), fingerprint(log)], g.name).toEqual(EXPECTED[g.name]);
    }
    // The fixtures cover what they claim: tries, kicks, injuries and rotation, an adaptive game's film.
    const hurt = played.get('adaptive injuries + rotation')!;
    expect(hurt.injuries.length).toBeGreaterThan(0);
    expect(Object.keys(hurt.tape.usage?.rot ?? {}).length).toBeGreaterThan(0);
    expect(hurt.tape.wp).toBeDefined();
    const kinds = new Set(games.flatMap((g) => played.get(g.name)!.log!.plays.map((r) => PLAY_KINDS[r[COL.kind]!])));
    expect([...kinds].sort()).toEqual([...PLAY_KINDS].sort());
  });

  it('stepping with no override is playGame, and each step reports its rows in order', () => {
    for (const g of games) {
      const { result, steps } = stepAll(g);
      expect(JSON.stringify(result), g.name).toBe(JSON.stringify(played.get(g.name)));
      const rows = steps.flatMap((s) => s.rows);
      expect(rows).toEqual(result.log!.plays.map((_, i) => i));
      // Every row of a step carries its n (the seed counter).
      for (const s of steps) for (const i of s.rows) expect(result.log!.plays[i]![COL.n]).toBe(s.n);
    }
  });

  it('live stepping with the sim\'s own inputs handed back is playGame too', () => {
    const g = byName('adaptive injuries + rotation'), run = startJob(g.ctx, g.job);
    let views = 0;
    for (;;) {
      const it = run.live();
      let r = it.next();
      while (!r.done) r = it.next([...r.value.inputs]);
      const v = run.view();
      views++;
      expect(v.score[0] + v.score[1]).toBeGreaterThanOrEqual(0);
      if (r.value.done) break;
    }
    expect(views).toBeGreaterThan(10);
    const res = finishGame(run);
    expect(JSON.stringify(res)).toBe(JSON.stringify(played.get(g.name)));
    expect(run.view().injuries).toEqual(res.injuries);
    expect(() => run.step()).not.toThrow();
  });

  it('a game not over has no result yet', () => {
    const g = byName('standard 1'), run = startJob(g.ctx, g.job);
    stepSnap(run);
    expect(() => finishGame(run)).toThrow(/not over/);
    const v = run.view();
    expect(v.n).toBe(1);
    expect(v.log!.plays.length).toBeGreaterThan(0);
  });
});

/** The first step n (from 1) whose one row is a scrimmage snap by `team`, not on a last down. */
function firstSnapOf(res: GameResult, steps: StepResult[], team: 0 | 1): StepResult {
  return steps.find((s) => s.rows.length === 1 && res.log!.plays[s.rows[0]!]![COL.kind] === 0 && res.log!.plays[s.rows[0]!]![COL.offense] === team && res.log!.plays[s.rows[0]!]![COL.down]! < 4)!;
}

/** Row columns a call can't change: the situation, the snap's seeds, the clock. */
const SAME: (keyof typeof COL)[] = ['n', 'kind', 'quarter', 'clock', 'offense', 'scoreOff', 'scoreDef', 'down', 'distance', 'yardsToGoal', 'spotX', 'seed', 'layerSeed'];

describe('an override is one team\'s call for one snap, and the rest is the sim', () => {
  for (const name of ['standard full length', 'adaptive injuries + rotation']) {
    it(`${name}: another play and a defensive call change only that snap, and it replays bit for bit`, () => {
      const g = byName(name), base = played.get(name)!, plain = stepAll(g);
      const s = firstSnapOf(base, plain.steps, 0), i = s.rows[0]!, row = base.log!.plays[i]!;
      const wh0 = base.log!, aiPlay = (() => { const p = wh0.programs[row[COL.program]!]!; return p.kind === 'program' ? p.program.id : p.id; })();
      let other = '';
      const call: DefenseCall = { packageId: 'nickel', coverage: 'cover3', blitzers: 1 };
      const res = stepAll(g, (n, run) => {
        if (n !== s.n) return undefined;
        const v = run.view();
        other = v.staffs ? v.staffs[0].staff.book.find((e) => e.program.id !== aiPlay)!.program.id : v.base.plays.entries.find((p) => p.id !== aiPlay)!.id;
        return { team: 0, play: other };
      });
      const wh = res.result.log!, r2 = wh.plays[i]!;
      // Everything before it is the same game.
      expect(JSON.stringify(wh.plays.slice(0, i))).toBe(JSON.stringify(wh0.plays.slice(0, i)));
      for (const c of SAME) expect(r2[COL[c]], c).toBe(row[COL[c]]);
      const p2 = wh.programs[r2[COL.program]!]!;
      expect(p2.kind === 'program' ? p2.program.id : p2.id).toBe(other);
      const re = replayPlay(wh, i);
      expect(re.state.tick).toBe(r2[COL.ticks]);
      expect(stateCheck(re.state)).toBe(r2[COL.check]);
      // The defense's call, the same way (team 1 defends that snap).
      const d = stepAll(g, (n) => (n === s.n ? { team: 1, defense: call } : undefined)).result.log!;
      expect(d.calls[d.plays[i]![COL.call]!]).toBe('nickel|cover3|1');
      for (const c of SAME) expect(d.plays[i]![COL[c]], c).toBe(row[COL[c]]);
      expect(stateCheck(replayPlay(d, i).state)).toBe(d.plays[i]![COL.check]);
    });
  }

  it('live inputs are logged with the row and replay bit for bit', () => {
    const g = byName('adaptive injuries + rotation'), base = played.get(g.name)!, plain = stepAll(g);
    const s = firstSnapOf(base, plain.steps, 0), i = s.rows[0]!;
    const run = startJob(g.ctx, g.job);
    while (run.view().n + 1 < s.n) stepSnap(run);
    const it = run.live({ team: 0 });
    const prep = it.next();
    expect(prep.done).toBe(false);
    if (prep.done) return;
    expect(prep.value.kind).toBe('scrimmage');
    // The QB drifts back and right from tick 4 (a stick held), then the sim plays on.
    const extra: TimedInput[] = [4, 5, 6, 7, 8].map((tick) => ({ tick, input: { type: 'qbMove', x: 0.6, y: -1 } as PlayerInput }));
    let r = it.next([...prep.value.inputs, ...extra]);
    while (!r.done) r = it.next(undefined);
    expect(r.value.rows[0]).toBe(i);
    const wh = run.view().log!, row = wh.plays[i]!;
    expect(row[COL.inputs]).toBe(prep.value.inputs.length + extra.length);
    expect(wh.inputs.filter((x) => x[0] === i).length).toBe(row[COL.inputs]);
    for (const c of SAME) expect(row[COL[c]], c).toBe(base.log!.plays[i]![COL[c]]);
    const re = replayPlay(wh, i);
    expect(re.state.tick).toBe(row[COL.ticks]);
    expect(stateCheck(re.state)).toBe(row[COL.check]);
    // The same inputs given up front (`step`) are the same snap.
    const run2 = startJob(g.ctx, g.job);
    while (run2.view().n + 1 < s.n) stepSnap(run2);
    stepSnap(run2, { team: 0, inputs: [...prep.value.inputs, ...extra] });
    expect(JSON.stringify(run2.view().log!.plays[i])).toBe(JSON.stringify(row));
  });

  it('a fourth-down choice and a try choice are the team\'s own', () => {
    const g = byName('standard full length'), base = played.get(g.name)!, plain = stepAll(g);
    // A punt or field goal by team 0 becomes a go: a scrimmage snap on the last down, same seed counter.
    const k = plain.steps.find((s) => s.rows.length > 0 && ['punt', 'fieldGoal'].includes(PLAY_KINDS[base.log!.plays[s.rows[0]!]![COL.kind]!]!) && base.log!.plays[s.rows[0]!]![COL.offense] === 0)!;
    const go = stepAll(g, (n) => (n === k.n ? { team: 0, fourth: 'go' } : undefined)).result.log!;
    const r = go.plays[k.rows[0]!]!;
    expect(PLAY_KINDS[r[COL.kind]!]).toBe('scrimmage');
    expect(r[COL.down]).toBe(4);
    expect(r[COL.n]).toBe(k.n);
    expect(stateCheck(replayPlay(go, k.rows[0]!).state)).toBe(r[COL.check]);
    // An extra point becomes a two-point try.
    const x = plain.steps.find((s) => s.rows.some((j) => PLAY_KINDS[base.log!.plays[j]![COL.kind]!] === 'extraPoint'))!;
    const scorer = base.log!.plays[x.rows[0]!]![COL.offense] as 0 | 1;
    const two = stepAll(g, (n) => (n === x.n ? { team: scorer, try: 'two' } : undefined)).result.log!;
    const t = x.rows.map((j) => PLAY_KINDS[two.plays[j]![COL.kind]!]);
    expect(t).toContain('twoPoint');
    const j = x.rows.find((q) => PLAY_KINDS[two.plays[q]![COL.kind]!] === 'twoPoint')!;
    expect(isKickRow(two.plays[j]!)).toBe(false);
    expect(stateCheck(replayPlay(two, j).state)).toBe(two.plays[j]![COL.check]);
    expect(() => stepAll(g, (n) => (n === x.n ? { team: scorer, try: 1 } : undefined))).toThrow(/kick tries/);
  });
});
