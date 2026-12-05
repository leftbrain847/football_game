/**
 * Measuring what a carrier's move is worth (engine `moves.ai.value`): real league snaps, replayed from the play log;
 * at every point where the AI carrier decides on a closing tackler the snap is forked: once with no move, once per
 * kind forced. Each branch runs to the whistle and is scored in EPA (the league's own `snapEpa`, the engine table).
 * Per kind: how often it beat the man against the chance the chooser estimated for it (`hit`), and its EPA against
 * the no-move branch when it beat him (`gain`) and when it didn't (`cost`).
 */
import { AI_MOVE_KINDS, applyPlay, moveEstimates, startSeries, step, threatOf, diskOf, carrierOf, type AiMoveKind, type PlayState, type ResolvedConfig } from '../../engine/src';
import { generateFranchise } from '../../src/franchise';
import { weekGames } from '../../src/franchise/season';
import { DEFAULT_LEAGUE_SIM_CONFIG, gameSeed, isKickRow, newSeason, playGame, replayPlay } from '../../src/league';
import { snapEpa } from '../../src/league/adapt/epa';

export interface KindValue { n: number; beats: number; estSum: number; dBeat: number; dHeld: number; yBeat: number; yHeld: number }
export interface MoveValueReport { decisions: number; kinds: Record<AiMoveKind, KindValue>; /** The same split by the play's call (run, pass). */ byCall: Record<string, Record<AiMoveKind, KindValue>>; /** Mean EPA and yards of the no-move branch. */ none: { epa: number; yds: number } }

const forced = (cfg: ResolvedConfig, kind: AiMoveKind | null): ResolvedConfig => {
  const ai = cfg.moves.ai;
  const lean = { ...ai.lean };
  for (const k of AI_MOVE_KINDS) lean[k] = { ...lean[k], prior: k === kind ? 0 : -60 };
  // The try pinned at 1 (or 0), whatever the move is worth; every other kind's lean far below.
  const attempt = kind ? { ...ai.attempt, min: 1, max: 1 } : { ...ai.attempt, min: 0, max: 0 };
  return { ...cfg, moves: { ...cfg.moves, ai: { ...ai, attempt, lean } } };
};

/** EPA and yards of a finished snap from its situation (the league's scoring, the engine table alone). */
function scored(s: PlayState, cfg: ResolvedConfig): { epa: number; yds: number } {
  const s0 = startSeries(cfg);
  const series = { ...s0, drive: { ...s0.drive, offense: 0 as const, down: s.situation.down, distance: s.situation.distance, yardsToGoal: s.situation.yardsToGoal, spotX: s.spotX } };
  const after = applyPlay(series, s, cfg, []);
  const nd = after.drive;
  const epa = snapEpa({}, s.situation, after.last?.outcome ?? 'continue', { down: nd.down, distance: nd.distance, yardsToGoal: nd.yardsToGoal, sameOffense: nd.offense === 0 });
  return { epa, yds: after.last?.yards ?? 0 };
}

function finish(s0: PlayState, first: ResolvedConfig, cfg: ResolvedConfig): { s: PlayState; moveOutcome: string | null } {
  let s = step(s0, [], first);
  let outcome: string | null = null;
  const look = (x: PlayState): void => { for (const e of x.events) if (outcome === null && e.type === 'move' && e.outcome) outcome = e.outcome; };
  look(s);
  for (let k = 0; k < 600 && s.phase !== 'resolved'; k++) { s = step(s, [], cfg); look(s); }
  return { s, moveOutcome: outcome };
}

/** `games` league games (the first of a season, standard play), every AI move decision forked. */
export function measureMoveValues(games: number, seed = 2027): MoveValueReport {
  const f = generateFranchise(seed);
  const season = newSeason(f, DEFAULT_LEAGUE_SIM_CONFIG);
  const list = [];
  for (let w = 1; w <= season.schedule.weeks && list.length < games; w++) list.push(...weekGames(season.schedule, w));
  list.length = Math.min(list.length, games);
  const blank = (): Record<AiMoveKind, KindValue> => Object.fromEntries(AI_MOVE_KINDS.map((k) => [k, { n: 0, beats: 0, estSum: 0, dBeat: 0, dHeld: 0, yBeat: 0, yHeld: 0 }])) as Record<AiMoveKind, KindValue>;
  const kinds = blank(), byCall: Record<string, Record<AiMoveKind, KindValue>> = {};
  let decisions = 0, noneEpa = 0, noneYds = 0;
  for (const g of list) {
    const r = playGame(f, g.home, g.away, gameSeed(f, season.year, g.id), { config: DEFAULT_LEAGUE_SIM_CONFIG.game, log: true });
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
        // A carrier's move decision this tick (other decisions, a tackler's style among them, are written down too).
        if (!(b.decisions ?? []).slice(a.decisions?.length ?? 0).some((d) => d[1] === 'move') || a.phase !== 'live') continue;
        const carrier = carrierOf(a), threat = threatOf(a, c);
        const tackler = threat ? diskOf(a.disks, threat.defenderId) : undefined;
        if (!carrier || !threat || !tackler) continue;
        decisions++;
        const est = moveEstimates(carrier, tackler, threat, c);
        const none = scored(finish(a, forced(c, null), c).s, c);
        noneEpa += none.epa;
        noneYds += none.yds;
        for (const k of AI_MOVE_KINDS) {
          const br = finish(a, forced(c, k), c);
          const v = scored(br.s, c);
          for (const kv of [kinds[k], (byCall[a.call.type] ??= blank())[k]]) {
            kv.n++;
            kv.estSum += est[k];
            if (br.moveOutcome === 'beat') { kv.beats++; kv.dBeat += v.epa - none.epa; kv.yBeat += v.yds - none.yds; }
            else { kv.dHeld += v.epa - none.epa; kv.yHeld += v.yds - none.yds; }
          }
        }
      }
    }
  }
  return { decisions, kinds, byCall, none: { epa: noneEpa / Math.max(1, decisions), yds: noneYds / Math.max(1, decisions) } };
}

/** Per kind: the hit share (beats / estimated), gain on a win and cost on a loss (EPA and yards, against no move). */
export function summarize(r: Pick<MoveValueReport, 'kinds'>): Record<AiMoveKind, { n: number; est: number; win: number; hit: number; gain: number; cost: number; gainYds: number; costYds: number; net: number }> {
  const out = {} as ReturnType<typeof summarize>;
  for (const k of AI_MOVE_KINDS) {
    const v = r.kinds[k], held = v.n - v.beats;
    const gain = v.dBeat / Math.max(1, v.beats), cost = -v.dHeld / Math.max(1, held);
    out[k] = { n: v.n, est: v.estSum / Math.max(1, v.n), win: v.beats / Math.max(1, v.n), hit: v.beats / Math.max(1e-9, v.estSum), gain, cost, gainYds: v.yBeat / Math.max(1, v.beats), costYds: -v.yHeld / Math.max(1, held), net: (v.dBeat + v.dHeld) / Math.max(1, v.n) };
  }
  return out;
}
