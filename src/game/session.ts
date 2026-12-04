/**
 * A game: you (team 0) against the AI (team 1), a fixed number of possessions each. Wraps the engine's series
 * (`startSeries`, `playSetupOf`, `applyPlay`) and coordinators (`callDefense`, `callOffense`). Pure and seeded: same
 * seed and same inputs, same game.
 */
import {
  applyPlay,
  callDefense,
  callOffense,
  defenseLayer,
  resolveConfig,
  runPlay,
  startSeries,
  playSetupOf,
  type DeepPartial,
  type DefenseCall,
  type GameConfig,
  type LayeredConfig,
  type PlayResult,
  type PlaySetup,
  type PlayState,
  type ResolvedConfig,
  type SeriesOutcome,
  type SeriesState,
  type SimEvent,
  type Team,
} from '../../engine/src';
import { emptyBox, lineupFor, shortName, tallyPlay, withPersonnel, type GameBox, type LineupPlayer, type TeamLineup } from '../franchise';
import type { FlowConfig } from './config';
import type { LiveLog } from './live_log';

/** One play in the game log. */
export interface PlayRecord {
  offense: Team;
  playId: string;
  outcome: SeriesOutcome;
  yards: number;
  headline: string;
  detail: string;
}

export interface GameState {
  seed: number;
  series: SeriesState;
  /** Possessions started by each team. */
  drives: [number, number];
  over: boolean;
  log: PlayRecord[];
  /** Franchise box score (careers): stat lines of the players on the field, from the engine's events. Empty in quick play. */
  box: GameBox;
}

/** On your snaps you throw the passes and steer the ball carrier (with no input he follows his blocks on a run, or runs straight upfield after a catch). */
export const YOU_PLAY: DeepPartial<LayeredConfig> = { qb: { policy: 'player' }, yac: { carrier: { control: 'player' } } };

export function newGame(seed: number, base: GameConfig): GameState {
  return { seed, series: startSeries(resolveConfig(base)), drives: [1, 0], over: false, log: [], box: emptyBox() };
}

/** A per-play seed from the game's: same game, same plays. */
export const playSeed = (g: Pick<GameState, 'seed' | 'series'>): number => (Math.imul(g.seed ^ 0x9e3779b9, 31) + Math.imul(g.series.plays + 1, 2654435761)) >>> 0;

export interface NextPlay {
  offense: Team;
  setup: PlaySetup;
  config: ResolvedConfig;
  /** With franchise lineups: who plays each spot (`o0`, `d3`…). Empty in quick play. */
  onField: Record<string, LineupPlayer>;
  /** The defense's call, and the layers after its layer (you as the passer, then `extra`): what the play log keeps. */
  call?: DefenseCall;
  layers?: DeepPartial<LayeredConfig>[];
}

/** Franchise lineups for team 0 and team 1, or null for quick play (every player neutral, as before). */
export type Lineups = readonly [TeamLineup, TeamLineup] | null;

/**
 * The next snap: its setup, and its config with the defense's call (and, on your snaps, you as the passer). On their
 * snaps `yourCall` is your defensive call (none = the AI coordinator calls it, as on a simmed drive). `extra`: layers
 * the caller adds last; the game screen passes its difficulty layer here (src/game/difficulty.ts), and nothing else
 * does, so simmed drives and AI-vs-AI games never carry one.
 */
export function nextPlay(g: GameState, base: GameConfig, yourCall: DefenseCall | null = null, lineups: Lineups = null, extra: readonly DeepPartial<LayeredConfig>[] = [], watch = false): NextPlay {
  const seed = playSeed(g);
  const setup = playSetupOf(g.series, seed);
  const offense = g.series.drive.offense;
  const call = offense === 1 && yourCall ? yourCall : callDefense(setup, base, seed);
  // Watching (AI v AI on the game screen): your side is the AI's too, so no player control of the QB or carrier.
  const after = [...(offense === 0 && !watch ? [YOU_PLAY] : []), ...extra];
  const config = resolveConfig(base, defenseLayer(call), ...after);
  // The log keeps the layers that change something (Pro's empty difficulty layer doesn't).
  const kept = after.filter((l) => Object.keys(l).length > 0);
  if (!lineups) return { offense, setup, config, onField: {}, call, layers: kept };
  // Each side sends the personnel package the situation calls for (goal line, short yardage, nickel …).
  const pkg = config.formation.defensePackageId;
  const p = withPersonnel(config, setup, lineupFor(lineups[offense], 'offense', setup, pkg), lineupFor(lineups[offense === 0 ? 1 : 0], 'defense', setup, pkg));
  return { offense, setup: p.setup, config, onField: p.onField, call, layers: kept };
}

/** The AI's call when it has the ball. */
export const theirCall = (g: GameState, base: GameConfig): string => callOffense(playSetupOf(g.series, playSeed(g)), base, playSeed(g) ^ 0x5bd1e995);

/** Who to name in a play's words: the players on the field (franchise rosters; empty in quick play) and the defender you play. */
export interface PlayNames {
  onField?: Readonly<Record<string, Pick<LineupPlayer, 'firstName' | 'lastName' | 'jersey'>>>;
  /** The spot you played on defense: your tackle, sack or pick is credited to you. */
  you?: string | null;
}

/**
 * A play in words: the headline the screen shows and a line of detail. Runs read as runs and passes as passes. With
 * `names`, the detail credits the players (the ball carrier or receiver, the tackler, the pass rusher, the defender who
 * picked it off); without, it stays generic (the game log, quick play). An empty detail means nothing more to say.
 */
export function describePlay(result: PlayResult, outcome: SeriesOutcome, yards: number, names: PlayNames = {}): { headline: string; detail: string } {
  const y = Math.round(yards);
  const gain = y > 0 ? `Gain of ${y}` : y < 0 ? `Loss of ${-y}` : 'No gain';
  const name = (id: string | null): string | null => {
    const p = id ? names.onField?.[id] : undefined;
    return p ? shortName(p) : null;
  };
  const yours = (id: string | null): boolean => !!names.you && id === names.you;
  const run = result.kind === 'run';
  // The ball carrier at the whistle (a run's back or QB, a catch's receiver). On a fumble the winner is the defender.
  const carrier = name(result.kind === 'fumbleLost' ? result.targetId : (result.winnerId ?? result.targetId));
  const tackler = name(result.tacklerId);
  if (result.outcome === 'sack' && outcome !== 'safety') {
    const by = yours(result.tacklerId) ? 'your sack' : tackler;
    return { headline: outcome === 'turnoverOnDowns' ? 'Turnover on downs' : 'Sacked', detail: by ? `${gain} · ${by}` : gain };
  }
  // What the play was and who made it: "Run by #22 J. Doe", "Caught by #84 R. Wexler" (quick play: "Run", "Complete").
  const play = result.reason === 'lateralDropped' ? 'Lateral dropped' : run ? (carrier ? `Run by ${carrier}` : 'Run') : carrier ? `Caught by ${carrier}` : 'Complete';
  const tackle = yours(result.tacklerId) ? ' · your tackle' : tackler ? `, tackled by ${tackler}` : '';
  switch (outcome) {
    case 'touchdown': {
      const what = `${y}-yard ${run ? 'run' : 'pass'}`;
      return { headline: 'Touchdown!', detail: carrier ? `${what} ${run ? 'by' : 'to'} ${carrier}` : what };
    }
    case 'interception': {
      const by = name(result.winnerId);
      return { headline: 'Intercepted', detail: yours(result.winnerId) ? 'You picked it off!' : by ? `Picked off by ${by}` : '' };
    }
    case 'fumbleLost':
      return { headline: 'Fumble lost', detail: yours(result.tacklerId) ? 'You forced it!' : tackler ? `Stripped by ${tackler}` : '' };
    case 'safety':
      return { headline: 'Safety', detail: 'Two points the other way' };
    case 'turnoverOnDowns':
      if (result.outcome === 'incomplete') return { headline: 'Turnover on downs', detail: 'Incomplete' };
      return { headline: 'Turnover on downs', detail: carrier ? `${gain} · ${play}` : gain };
    case 'firstDown':
      return { headline: 'First down', detail: carrier ? `${gain} · ${play}` : gain };
    case 'continue': {
      if (result.outcome === 'incomplete') {
        const target = name(result.targetId);
        if (result.reason === 'throwaway') return { headline: 'Thrown away', detail: '' };
        if (result.reason === 'pocketExpired') return { headline: 'Held it too long', detail: '' };
        return { headline: 'Incomplete', detail: result.kind === 'tipped' ? 'Broken up' : target ? `Intended for ${target}` : '' };
      }
      return { headline: gain, detail: `${play}${tackle}` };
    }
  }
}

/** What happened on the field, for the box score: every event of the play (all its steps) and who played each spot. */
export interface PlayTape { events: readonly SimEvent[]; onField: Readonly<Record<string, LineupPlayer>> }

/** Move the game on after a finished play: chains, score, possessions, the end (and the box score, given a tape). */
export function finishPlay(g: GameState, play: PlayState, playId: string, cfg: ResolvedConfig, flow: Pick<FlowConfig, 'drivesPerTeam' | 'theirDrives' | 'snapLimit'>, tape?: PlayTape): { game: GameState; record: PlayRecord } {
  const offense = g.series.drive.offense;
  const series = applyPlay(g.series, play, cfg);
  const last = series.last ?? { outcome: 'continue' as const, yards: 0 };
  const result = play.result;
  if (!result) throw new Error('finishPlay needs a finished play');
  const words = describePlay(result, last.outcome, last.yards);
  const record: PlayRecord = { offense, playId, outcome: last.outcome, yards: last.yards, ...words };
  const changed = series.drive.offense !== offense;
  const next = series.drive.offense;
  const drives: [number, number] = [...g.drives];
  let over = false;
  if (changed) {
    const limit = next === 1 && flow.theirDrives !== undefined ? flow.theirDrives : flow.drivesPerTeam;
    if (drives[next] >= limit) over = true;
    else drives[next] += 1;
  } else if (offense === 0 && flow.snapLimit !== undefined && series.drive.plays >= flow.snapLimit) over = true;
  const box = tape && Object.keys(tape.onField).length ? tallyPlay(g.box, play, tape.events, tape.onField, last.outcome, last.yards) : g.box;
  return { game: { ...g, series, drives, over, log: [...g.log, record], box }, record };
}

/** Run one of the AI's plays headless (Skip): call, snap, step to the whistle. */
export function simTheirPlay(g: GameState, base: GameConfig, flow: Pick<FlowConfig, 'drivesPerTeam' | 'theirDrives' | 'snapLimit'>, lineups: Lineups = null, log?: LiveLog): { game: GameState; record: PlayRecord } {
  const n = nextPlay(g, base, null, lineups);
  const playId = theirCall(g, base);
  // inputsAt sees the state after each step: it collects that step's events for the box score (the last step's are on r.state).
  const events: SimEvent[] = [];
  const r = runPlay({ config: n.config, setup: n.setup, inputs: [{ tick: 0, input: { type: 'callPlay', playId } }, { tick: 1, input: { type: 'snap' } }], inputsAt: (s) => { events.push(...s.events); return []; }, log: false });
  const tape = { events: [...events, ...r.state.events], onField: n.onField }, done = finishPlay(g, r.state, playId, n.config, flow, tape);
  log?.snap(g, n, playId, r.state, tape.events, done.game);
  return done;
}

/** Sim the rest of the AI's possession (Skip): until you have the ball back or the game ends. */
export function simTheirDrive(g: GameState, base: GameConfig, flow: Pick<FlowConfig, 'drivesPerTeam' | 'theirDrives' | 'snapLimit' | 'maxPlaysPerDrive'>, lineups: Lineups = null, log?: LiveLog): { game: GameState; records: PlayRecord[] } {
  let game = g;
  const records: PlayRecord[] = [];
  for (let i = 0; i < flow.maxPlaysPerDrive && !game.over && game.series.drive.offense === 1; i++) {
    const r = simTheirPlay(game, base, flow, lineups, log);
    game = r.game;
    records.push(r.record);
  }
  return { game, records };
}
