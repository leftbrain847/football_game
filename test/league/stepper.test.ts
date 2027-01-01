/**
 * One game loop (docs/decisions/one_game_loop.md): `playGame` is `startGame`, a step per snap, `finishGame`. Its
 * results and play logs are pinned to fingerprints recorded on main before the split (28e22fd), stepping equals
 * playing, and an override changes only its own snap's call and inputs, which replay bit for bit from the log.
 */
import { describe, expect, it } from 'vitest';
import type { DefenseCall, PlayerInput } from '../../engine/src';
import { COL, startGame, finishGame, isKickRow, PLAY_KINDS, playJob, replayPlay, startJob, stateCheck, stepSnap, type GameResult, type GameRun, type SnapOverride, type StepResult, type TimedInput } from '../../src/league';
import { fingerprint, parityGames, returnsGame, type ParityGame } from './stepper_fixtures';

/**
 * `[result without log, log]` fingerprints of each parity game, recorded on main at 28e22fd before the stepper; moved
 * once since, by every caller picking the side of its call (J, 2026-12-11, docs/decisions/ai_flip.md: flipped snaps and,
 * with staffs, flip film); the log hashes once more for play log schema 7 (the throw speed input, #274; results
 * unchanged; J approved re-pinning, 2026-12-13); the adaptive ones once more for the side tendency (#284, J approved:
 * the tape carries `sides`, and the fixture world is simmed with defenses leaning; docs/decisions/side_tendency.md),
 * and every log hash for the new PLAY_LOG.engineVersion stamp (standard results and logs otherwise unchanged); and once more
 * for AI audibles (A7 of #241, pre-approved re-pin of 2026-12-13, docs/decisions/ai_audibles.md): the results of adaptive 0
 * and 1 moved (an audible changed their snaps), the rest of the results did not, and every log hash moved with the stamp.
 * And once more for the beaten move's brokenTackle (A1 of the overnight run, J approved 2026-12-17): every result and every log hash moved (the injury roll reads the new contact); the old pairs are in git history at 91b6d4f.
 * And once more for spot = real forward progress (J approved 2026-12-18, docs/decisions/spot_forward_progress.md, `yac.tackle.forwardProgressOnly` on): a driven-back carrier is spotted at the contact y, so every result but standard 1's moved and every log hash moved; standard 1's log moved by one real spot change (a field position 64 -> 65 and the next snap ~0.015 yd further on, log 31540 -> 31539 characters) with its result unchanged, besides the stamp (review of #377); the old pairs are in git history at 20aefe3.
 * And once more for jumping as a rating (J, 2026-12-25, docs/decisions/jumping.md): every result hash stands (no game changed); every log hash moved, because each player's ratings in the log have one more entry and the log carries the new `PLAY_LOG.engineVersion`.
 * And once more for Rules reach everyone switched on (J approved 2026-12-25, docs/decisions/rules_reach_everyone.md): the hurdle reads jumping, house-rule points count in a snap's value, the shared record and rating value are on. Results moved for standard 3, the xfl + house rule game and the five adaptive games; every log hash moved (the new `PLAY_LOG.engineVersion`).
 * And once more for the Next gameplay features in every league game (J, 2026-12-25, docs/decisions/next_gameplay.md): the one fixture on the league's default config (`standard full length`) plays a different game; every other result hash stands; every log hash moved with the engine version stamp.
 * And once more for kicks on the line of the man who kicked them (J, 2026-12-30, docs/decisions/kicking_stats.md): every result hash moved by the kicking entries in the box alone, every log hash by the new `PLAY_LOG.engineVersion` stamp alone. With those entries taken out and the old stamp put back, all 24 are the values before.
 */
const EXPECTED: Record<string, [string, string]> = {
  // Switch everything on, second pass (J, 2026-12-26 and 2026-12-27; docs/decisions/switch_on_2.md): the end of a half, checks at
  // the line, weather and stamina in league games, and one worth in every roster decision (the engine-run defenders' ball
  // play and the kick returns stay off). One result moved: `standard full length`, the one fixture on the league's default
  // config (the weather and the clock are in it; before: 3a129769c67be0c3:17146 and log 4c4a20b4dbca0bb7:61436).
  // Every other result stands (those fixtures run the plain engine, where none of the four is read), and every log hash
  // moved with the `PLAY_LOG.engineVersion` stamp alone (byte counts unchanged). Ablation = the four defaults off under
  // the previous stamp returns the previous pins.
  // Switch on, third pass (J, 2026-12-26; docs/decisions/switch_on_3.md): the one expected-points table
  // (`DEFAULT_ONE_EP.enabled`). The five adaptive results moved (their staffs' games are played on their league's table;
  // before: 113950820645a354:13149, 63822180e4d6a5d6:14394, cad71fac0e22ce90:13400, 3dd1ab1ee8878231:11718,
  // f4eb0e7e684e9c17:21544) and their logs with them. The six standard results stand (no staffs, no model: the engine's
  // table), and their logs moved with the `PLAY_LOG.engineVersion` stamp alone (byte counts unchanged). The pairs before
  // are in git history at 597245d0. Ablation = the default off under the previous stamp returns every previous pin.
  // Switch on, fourth pass (J, 2026-12-28; docs/decisions/switch_on_4.md): contact physics, carriers moving by expected
  // points, real bodies, the person's tackle bonus off. All eleven results and logs moved. The pairs
  // before are in git history at 700e2ead. Ablation = the four defaults back under the previous stamp returns every one.
  // Kick returns in simmed games, no block in the back (held for J by PR number, docs/decisions/kick_returns.md): two results
  // moved, `standard full length` (the one fixture on the league's default config) and `standard kicks run back` (its
  // returns are blocked by the rule now, and a return no longer rests everyone twice); every other result stands, its log moved with the stamp alone.
  // Carriers learn from their own moves, and a move used again in a carry works as well as the first (J, 2026-12-29;
  // docs/decisions/carrier_own_moves.md). Five standard results moved by the new record in `learned` alone; `standard full
  // length` and `standard kicks run back` play the Next features, so repeats count too; the five adaptive ones are played
  // with records. Ablation = both defaults back under the previous stamp returns every previous pin.
  // The kneel and the spike for computer teams (J approved #673, 2026-12-30, docs/decisions/kneel_and_spike.md): two results moved, the two
  // fixtures on the league's default config (`standard full length`, `standard kicks run back`); every other result stands,
  // its log moved with the stamp alone (byte counts unchanged). Ablation = `clockPlays` left out of the default under the previous stamp
  // returns every previous pin (with `enabled: false` the results return too; the log's header then says the switch is off, so that one log differs).
  // The end-of-game fixes (J approved #666, 2026-12-30, docs/decisions/end_of_game.md). The five adaptive games moved, results
  // and logs: the league they are played in is simmed for a year first, and a team there was behind in overtime and punted
  // (`fourthDown.overtimeLastBall`). The other two fixes move none. The seven standard ones stand, logs too. Ablation = that
  // default off returns every one.
  // Hot routes and motion go by the look, never the call (J, 2027-01-01, docs/decisions/ai_audibles.md): one result moved (`adaptive 3`),
  // and the logs of `adaptive 1`, `2` and `3`, whose snaps changed; every other log moved with the stamp alone (byte counts unchanged). Ablation = `reads: 'call'`
  // under the previous stamp returns every previous pin.
  'standard 1': ['a5c5c13bff98e328:8757', '26c17188f22137b2:32229'],
  'standard 2': ['88ed5e4eae65e617:9060', '1990feb252d634a0:32067'],
  'standard 3': ['0ab13ac8a9fce9ae:9336', '0112f24c1b911f94:31948'],
  'standard full length': ['fc672bb5a7bfb4c8:17364', 'd4b771bb3e727311:104650'],
  'standard overtime': ['d1d0b6eb6d892731:12691', 'fd40b29ca53f71ec:39481'],
  // New with the `return` kind of play (2026-12-29): kicks run back, stated on.
  'standard kicks run back': ['b8050a2f1531cd77:13225', 'c41303fc5f3695b1:55313'],
  'standard xfl + house rule': ['9066f4473a5f7b81:12560', 'ab18a940824cf8b1:41030'],
  'adaptive 0': ['1c4f76d63ab6db75:13723', '08ac5a2c6334f311:41811'],
  'adaptive 1': ['450b2d631941a342:14310', '50629dc46f18c456:42806'],
  'adaptive 2': ['16d7f2e9d8d17fde:17154', '93b94158fb9fc064:49580'],
  'adaptive 3': ['1a3901c90fa22d03:13069', 'a1b943889a932de4:41033'],
  'adaptive injuries + rotation': ['eb69245d18e3f084:22975', '8d258b54dbc6d6be:57689'],
};

const games = [...parityGames(), returnsGame()];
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
    expect(played.get('standard overtime')!.overtime).toBe(true);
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

/** Steps of a plain run whose rows include a row of `kind`. */
const stepsWith = (res: GameResult, steps: StepResult[], kind: string): StepResult[] => steps.filter((s) => s.rows.some((j) => PLAY_KINDS[res.log!.plays[j]![COL.kind]!] === kind));
const replays = (res: GameResult, j: number): void => {
  const wh = res.log!, re = replayPlay(wh, j);
  expect(re.state.tick).toBe(wh.plays[j]![COL.ticks]);
  expect(stateCheck(re.state)).toBe(wh.plays[j]![COL.check]);
};

describe('overrides, more cases', () => {
  it('an XFL try by its option number, and the try snap\'s play and call', () => {
    const g = byName('standard xfl + house rule'), base = played.get(g.name)!, plain = stepAll(g);
    const x = stepsWith(base, plain.steps, 'twoPoint')[0]!;
    const j = x.rows.find((q) => PLAY_KINDS[base.log!.plays[q]![COL.kind]!] === 'twoPoint')!;
    const scorer = base.log!.plays[j]![COL.offense] as 0 | 1, other = (1 - scorer) as 0 | 1;
    const yards = base.log!.plays[j]![COL.yardsToGoal]!;
    // Each option's spot: the forced option's try is run from its own spot.
    const spots = new Set<number>();
    for (const opt of [0, 1, 2]) {
      const res = stepAll(g, (n) => (n === x.n ? { team: scorer, try: opt } : undefined));
      expect(res.steps.find((q) => q.n === x.n)!.override).toEqual({ applied: ['try'], ignored: [] });
      spots.add(res.result.log!.plays[j]![COL.yardsToGoal]!);
      replays(res.result, j);
    }
    expect(spots.size).toBe(3);
    expect(spots.has(yards)).toBe(true);
    const ids = base.log!.programs.map((p) => (p.kind === 'engine' ? p.id : p.program.id));
    const aiPlay = ids[base.log!.plays[j]![COL.program]!]!;
    const tp = startJob(g.ctx, g.job).view().base.plays.entries.map((p) => p.id).find((p) => p !== aiPlay)!;
    const a = stepAll(g, (n) => (n === x.n ? { team: scorer, tryPlay: tp } : undefined));
    expect(a.steps.find((q) => q.n === x.n)!.override).toEqual({ applied: ['tryPlay'], ignored: [] });
    const ra = a.result.log!;
    expect(ra.programs[ra.plays[j]![COL.program]!]).toEqual({ kind: 'engine', id: tp });
    replays(a.result, j);
    const b = stepAll(g, (n) => (n === x.n ? { team: other, tryDefense: { packageId: 'dime', coverage: 'quarters', blitzers: 0 } } : undefined));
    const rb = b.result.log!;
    expect(rb.calls[rb.plays[j]![COL.call]!]).toBe('dime|quarters|0');
    replays(b.result, j);
  });

  it('a fourth-down choice in an adaptive game is the team\'s own, filmed as its decision', () => {
    const g = byName('adaptive injuries + rotation'), base = played.get(g.name)!, plain = stepAll(g);
    const k = plain.steps.find((s) => s.rows.length > 0 && ['punt', 'fieldGoal'].includes(PLAY_KINDS[base.log!.plays[s.rows[0]!]![COL.kind]!]!))!;
    const team = base.log!.plays[k.rows[0]!]![COL.offense] as 0 | 1;
    const res = stepAll(g, (n) => (n === k.n ? { team, fourth: 'go' } : undefined));
    const r = res.result.log!.plays[k.rows[0]!]!;
    expect(PLAY_KINDS[r[COL.kind]!]).toBe('scrimmage');
    expect(r[COL.n]).toBe(k.n);
    replays(res.result, k.rows[0]!);
    expect(Object.keys(res.result.tape.decisions ?? {}).some((d) => d.endsWith('|go'))).toBe(true);
  });

  it('an override on the step that ends the game, and the steps after the end', () => {
    for (const name of ['standard overtime', 'adaptive injuries + rotation']) {
      const g = byName(name), plain = stepAll(g);
      const last = [...plain.steps].reverse().find((s) => s.rows.length > 0)!;
      const row = played.get(name)!.log!.plays[last.rows[0]!]!;
      const def = (1 - row[COL.offense]!) as 0 | 1;
      const run = startJob(g.ctx, g.job);
      let r: StepResult;
      do r = stepSnap(run, run.view().n + 1 === last.n ? { team: def, defense: { packageId: 'nickel', coverage: 'cover3', blitzers: 2 } } : undefined); while (!r.done);
      const res = finishGame(run);
      expect(res.log!.plays.length).toBeGreaterThan(0);
      if (PLAY_KINDS[row[COL.kind]!] === 'scrimmage') replays(res, last.rows[0]!);
      expect(stepSnap(run, { team: 0, defense: { packageId: 'nickel', coverage: 'cover3', blitzers: 0 } })).toEqual({ done: true, n: 0, rows: [], override: { applied: [], ignored: ['defense'] } });
      expect(stepSnap(run)).toEqual({ done: true, n: 0, rows: [] });
      expect(finishGame(run)).toBe(res);
    }
  });

  it('fields an override could not use are reported as ignored', () => {
    const g = byName('standard full length'), base = played.get(g.name)!, plain = stepAll(g);
    const k = plain.steps.find((s) => s.rows.length > 0 && PLAY_KINDS[base.log!.plays[s.rows[0]!]![COL.kind]!] === 'punt')!;
    const team = base.log!.plays[k.rows[0]!]![COL.offense] as 0 | 1;
    const res = stepAll(g, (n) => (n === k.n ? { team, play: base.log!.programs.map((p) => (p.kind === 'engine' ? p.id : p.program.id))[0]!, try: 'two', defense: { packageId: 'nickel', coverage: 'cover3', blitzers: 1 } } : undefined));
    expect(res.steps.find((s) => s.n === k.n)!.override).toEqual({ applied: [], ignored: ['play', 'try', 'defense'] });
    expect(JSON.stringify(res.result)).toBe(JSON.stringify(base));
  });
});

describe('a bad override or an open live step never leaves a half-played game', () => {
  const g = byName('adaptive injuries + rotation');
  const bad: [string, SnapOverride][] = [
    ['team', { team: 2 as 0 }],
    ['play', { team: 0, play: 'no.such.play' }],
    ['tryPlay', { team: 1, tryPlay: 'no.such.play' }],
    ['try under XFL tries', { team: 0, try: 'two' }],
    ['try option', { team: 0, try: 7 }],
    ['fourth', { team: 0, fourth: 'kneel' as 'go' }],
    ['defense package', { team: 0, defense: { packageId: 'base', coverage: 'cover3', blitzers: 0 } }],
    ['coverage', { team: 0, defense: { packageId: 'nickel', coverage: 'cover9' as 'cover3', blitzers: 0 } }],
    ['inputs with no snap', { team: 0, inputs: [{ tick: 0, input: { type: 'callPlay', playId: 'x' } }] }],
    ['inputs with no call', { team: 0, inputs: [{ tick: 1, input: { type: 'snap' } }] }],
    ['layers not a list', { team: 0, layers: { yac: {} } as never }],
    ['layers with a non-object', { team: 0, layers: [null as never] }],
    ['timeout not a boolean', { team: 0, timeout: 'yes' as never }],
    ['hurry not a boolean', { team: 1, hurry: 1 as never }],
  ];
  it('is refused before the step changes anything: the run then plays out as playGame', () => {
    const run = startJob(g.ctx, g.job);
    let i = 0, r: StepResult;
    do {
      const b = bad[i++ % bad.length]!;
      expect(() => stepSnap(run, b[1]), b[0]).toThrow();
      r = stepSnap(run);
    } while (!r.done);
    expect(JSON.stringify(finishGame(run))).toBe(JSON.stringify(played.get(g.name)));
  });

  it('inputs that call another play than the snap\'s break the run (found only at the snap)', () => {
    const run = startJob(g.ctx, g.job);
    expect(() => stepSnap(run, { team: 0, inputs: [{ tick: 0, input: { type: 'callPlay', playId: 'not.the.play' } }, { tick: 1, input: { type: 'snap' } }] })).toThrow(/calls not.the.play/);
    expect(() => stepSnap(run)).toThrow(/broken/);
    expect(() => run.view()).not.toThrow();
  });

  it('a live step left open blocks the run; one ended early breaks it', () => {
    const a = startJob(g.ctx, g.job), it1 = a.live();
    expect(it1.next().done).toBe(false);
    expect(() => stepSnap(a)).toThrow(/still open/);
    expect(() => a.live().next()).toThrow(/still open/);
    it1.return({ done: false, n: 0, rows: [] });
    expect(() => stepSnap(a)).toThrow(/broken/);
    // A live step that is never started changes nothing.
    const b = startJob(g.ctx, g.job);
    b.live();
    let r: StepResult;
    do r = stepSnap(b); while (!r.done);
    expect(JSON.stringify(finishGame(b))).toBe(JSON.stringify(played.get(g.name)));
  });

  it('the sim\'s own inputs, in any key order, are a simmed snap', () => {
    const s = startGame(g.ctx.franchise, g.job.home, g.job.away, 1, { log: true });
    const it1 = s.live();
    const p = it1.next();
    if (p.done) return;
    const r = it1.next([{ input: { playId: p.value.playId, type: 'callPlay' }, tick: 0 } as TimedInput, { input: { type: 'snap' }, tick: 1 } as TimedInput]);
    expect(r.done).toBe(true);
    expect(s.view().log!.inputs.length).toBe(0);
    expect(Object.isFrozen(s.view())).toBe(true);
  });
});
