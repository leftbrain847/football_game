/**
 * Measuring the carrier's expected-points table (engine `moves.ai.ev.value`, docs/decisions/
 * carrier_by_expected_points.md): paired counterfactuals. League games are played with `moves.ai.ev` on (and any
 * `engine` layer on top); every snap is replayed from the play log, and at every point where an engine-run carrier
 * decides on a closing tackler the snap is forked on the same seed: once with no move, once per kind forced. Each
 * branch runs to the whistle and is scored in EPA (the league's `snapEpa`, the engine table alone). `fitTable` turns
 * the forks into the table the chooser reads. Nothing here is a pin: run it (`LONG=1 REPORT=1`,
 * move_ev_measure.test.ts) whenever the moves' odds or costs change, and write the table it prints into the config.
 */
import { AI_MOVE_KINDS, applyPlay, carrierOf, diskOf, freshNow, moveEstimates, readyBy, roomBehind, startSeries, step, threatOf, type AiMoveKind, type DeepPartial, type GameConfig, type PlayState, type ResolvedConfig } from '../../engine/src';
import { generateFranchise } from '../../src/franchise';
import { weekGames } from '../../src/franchise/season';
import { DEFAULT_LEAGUE_SIM_CONFIG, gameSeed, isKickRow, newSeason, playGame, replayPlay } from '../../src/league';
import { snapEpa } from '../../src/league/adapt/epa';

/** One branch of a fork: the snap's EPA and yards, whether it ended in a lost fumble, whether a tackle was broken after the fork. */
export interface Branch { epa: number; yds: number; fum: number; broke: number }
/** One decision, forked: what the carrier could see, the no-move branch, and each kind forced (`out`: the move's result, null if never sent). */
export interface Fork {
  call: string;
  est: Record<AiMoveKind, number>;
  fresh: Record<AiMoveKind, number>;
  ready: boolean;
  room: number;
  headOn: number;
  closing: number;
  contactMs: number;
  /** Tacklers he had already decided on this carry. */
  prior: number;
  /** The option the chooser took in the game (`DECISIONS.move` index). */
  pick: number;
  none: Branch;
  kinds: Record<AiMoveKind, Branch & { out: string | null }>;
}

/** The old chooser with its try pinned and one kind's lean far above the rest: the fork's first tick (the physics already resolved stay). */
const forced = (cfg: ResolvedConfig, kind: AiMoveKind | null): ResolvedConfig => {
  const ai = cfg.moves.ai;
  const lean = { ...ai.lean };
  for (const k of AI_MOVE_KINDS) lean[k] = { ...lean[k], prior: k === kind ? 0 : -60 };
  const attempt = kind ? { ...ai.attempt, min: 1, max: 1 } : { ...ai.attempt, min: 0, max: 0 };
  return { ...cfg, moves: { ...cfg.moves, ai: { ...ai, attempt, lean, ev: { ...ai.ev, enabled: false }, learn: { ...ai.learn, enabled: false } } } };
};

function scored(s: PlayState, cfg: ResolvedConfig): Pick<Branch, 'epa' | 'yds' | 'fum'> {
  const s0 = startSeries(cfg);
  const series = { ...s0, drive: { ...s0.drive, offense: 0 as const, down: s.situation.down, distance: s.situation.distance, yardsToGoal: s.situation.yardsToGoal, spotX: s.spotX } };
  const after = applyPlay(series, s, cfg, []);
  const nd = after.drive;
  const epa = snapEpa({}, s.situation, after.last?.outcome ?? 'continue', { down: nd.down, distance: nd.distance, yardsToGoal: nd.yardsToGoal, sameOffense: nd.offense === 0 });
  return { epa, yds: after.last?.yards ?? 0, fum: s.result?.kind === 'fumbleLost' ? 1 : 0 };
}

function finish(s0: PlayState, first: ResolvedConfig, cfg: ResolvedConfig, kind: AiMoveKind | null): Branch & { out: string | null } {
  let s = step(s0, [], first);
  let out: string | null = null, broke = 0;
  const look = (x: PlayState): void => {
    for (const e of x.events) {
      if (out === null && e.type === 'move' && e.move === kind) out = e.outcome;
      if (e.type === 'brokenTackle') broke = 1;
    }
  };
  look(s);
  for (let k = 0; k < 600 && s.phase !== 'resolved'; k++) { s = step(s, [], cfg); look(s); }
  return { ...scored(s, cfg), broke, out };
}

/** `games` league games (the first of a season) with the chooser on and `engine` on top, every move decision forked. */
export function forkDecisions(games: number, engine: DeepPartial<GameConfig> = {}, seed = 2027): Fork[] {
  const f = generateFranchise(seed);
  const season = newSeason(f, DEFAULT_LEAGUE_SIM_CONFIG);
  const list = [];
  for (let w = 1; w <= season.schedule.weeks && list.length < games; w++) list.push(...weekGames(season.schedule, w));
  list.length = Math.min(list.length, games);
  const base = DEFAULT_LEAGUE_SIM_CONFIG.game;
  const layer = engine as { moves?: { ai?: { ev?: object } } };
  const config = { ...base, engine: { ...base.engine, ...engine, moves: { ...layer.moves, ai: { ...layer.moves?.ai, ev: { ...layer.moves?.ai?.ev, enabled: true } } } } as typeof base.engine };
  const rows: Fork[] = [];
  for (const g of list) {
    const r = playGame(f, g.home, g.away, gameSeed(f, season.year, g.id), { config, log: true });
    const wh = r.log!;
    for (let i = 0; i < wh.plays.length; i++) {
      if (isKickRow(wh.plays[i]!)) continue;
      const states: PlayState[] = [];
      let cfg: ResolvedConfig | null = null;
      replayPlay(wh, i, { each: (s, c) => { states.push(s); cfg = c; } });
      if (!cfg) continue;
      const c: ResolvedConfig = cfg;
      for (let j = 0; j + 1 < states.length; j++) {
        const a = states[j]!, b = states[j + 1]!;
        const made = (b.decisions ?? []).slice(a.decisions?.length ?? 0).find((d) => d[1] === 'move');
        if (!made || a.phase !== 'live') continue;
        const carrier = carrierOf(a), threat = threatOf(a, c);
        const tackler = threat ? diskOf(a.disks, threat.defenderId) : undefined;
        if (!carrier || !threat || !tackler) continue;
        const kinds = {} as Fork['kinds'];
        const none = finish(a, forced(c, null), c, null);
        for (const k of AI_MOVE_KINDS) kinds[k] = finish(a, forced(c, k), c, k);
        rows.push({
          call: a.call.type, est: moveEstimates(carrier, tackler, threat, c), fresh: freshNow(a, carrier, c), ready: readyBy(a, carrier, threat.contactMs), room: roomBehind(a, carrier, tackler, c.moves.ai.ev.behindYds),
          headOn: threat.headOn, closing: threat.closingYdsPerS, contactMs: threat.contactMs, prior: a.aiMove?.seen.length ?? 0, pick: made[2], none: { epa: none.epa, yds: none.yds, fum: none.fum, broke: none.broke }, kinds,
        });
      }
    }
  }
  return rows;
}

const mean = (xs: number[]): number => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const seOf = (xs: number[]): number => { const m = mean(xs); return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / Math.max(1, xs.length - 1) / Math.max(1, xs.length)); };

export interface KindFit { sent: number; hit: number; gain: number; gainOpen: number; held: number; /** The kind's whole value over no move with the carrier recovered, and its standard error. */ net: number; se: number; beat: number; /** The same when he had not recovered. */ netBusy: number; seBusy: number }
export interface TableFit { decisions: number; ready: number; brokeAnyway: number; /** The share of branches where a move was sent and held that had a tackle broken before the whistle (every kind pooled). */ brokeHeld: number; kinds: Record<AiMoveKind, KindFit> }

/**
 * The table from the forks, over decisions with the carrier recovered: `sent` the share of planned moves sent, `hit`
 * the men beaten over the model's odds summed, `gain`/`gainOpen` the EPA over the no-move branch when he beat the man
 * (another defender inside `openYds` / nobody), and `held` what is left of the kind's whole value once its wins are
 * taken out, per move sent and held: so the table gives back each kind's measured value exactly at the average.
 */
export function fitTable(rows: readonly Fork[], openYds: number): TableFit {
  const ready = rows.filter((r) => r.ready), busy = rows.filter((r) => !r.ready);
  const kinds = {} as Record<AiMoveKind, KindFit>;
  for (const k of AI_MOVE_KINDS) {
    const d = (r: Fork): number => r.kinds[k].epa - r.none.epa;
    const beats = ready.filter((r) => r.kinds[k].out === 'beat');
    const sent = mean(ready.map((r) => (r.kinds[k].out ? 1 : 0)));
    const beat = beats.length / Math.max(1, ready.length);
    const net = mean(ready.map(d));
    const near = beats.filter((r) => r.room < openYds), open = beats.filter((r) => r.room >= openYds);
    const gain = mean(near.map(d)), gainOpen = open.length ? mean(open.map(d)) : gain;
    const won = (near.length * gain + open.length * gainOpen) / Math.max(1, ready.length);
    kinds[k] = { sent, hit: beats.length / Math.max(1e-9, ready.reduce((a, r) => a + r.est[k] * r.fresh[k], 0)), gain, gainOpen, held: sent - beat > 0 ? (won - net) / (sent - beat) : 0, net, se: seOf(ready.map(d)), beat, netBusy: mean(busy.map(d)), seBusy: seOf(busy.map(d)) };
  }
  const held: number[] = [];
  for (const r of ready) for (const k of AI_MOVE_KINDS) if (r.kinds[k].out && r.kinds[k].out !== 'beat') held.push(r.kinds[k].broke);
  return { decisions: rows.length, ready: ready.length, brokeAnyway: mean(ready.map((r) => r.none.broke)), brokeHeld: mean(held), kinds };
}

/** What the table says a kind is worth at one decision (the chooser's `base`, config/moves.ts). */
export function predicted(r: Fork, k: AiMoveKind, table: Record<AiMoveKind, Pick<KindFit, 'sent' | 'hit' | 'gain' | 'gainOpen' | 'held'>>, openYds: number): number {
  if (!r.ready) return 0;
  const V = table[k];
  const beat = Math.min(V.sent, Math.max(0, r.est[k] * V.hit * r.fresh[k]));
  return beat * (r.room >= openYds ? V.gainOpen : V.gain) - (V.sent - beat) * V.held;
}

/** The table against forks it was not fitted on: what it predicted the chooser's picks were worth a decision, and what the forks measured. */
export function calibration(rows: readonly Fork[], table: Record<AiMoveKind, Pick<KindFit, 'sent' | 'hit' | 'gain' | 'gainOpen' | 'held'>>, openYds: number): { predicted: number; measured: number; se: number; none: number } {
  const exp: number[] = [], got: number[] = [];
  let none = 0;
  for (const r of rows) {
    let best: AiMoveKind | null = null, v = 0;
    for (const k of AI_MOVE_KINDS) { const p = predicted(r, k, table, openYds); if (p > v) { v = p; best = k; } }
    if (!best) none++;
    exp.push(v);
    got.push(best ? r.kinds[best].epa - r.none.epa : 0);
  }
  return { predicted: mean(exp), measured: mean(got), se: seOf(got), none: none / Math.max(1, rows.length) };
}
