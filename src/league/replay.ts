/**
 * Play a logged snap again from the warehouse alone (./playlog.ts): no franchise, no staffs, no lineups. The game's
 * engine overrides give the base config; the row's program and mastery, call and familiarity (and any extra layer)
 * give the snap's config the way `playGame` built it; the 22 player keys give every player's ratings and body; the
 * row's seed and situation give the setup; a live play's input rows give its inputs (a simmed play's are its call at
 * tick 0 and the snap at tick 1). Same engine version (`DimGame.engineVersion`), same final state, bit for bit.
 */
import { DEFAULT_GAME_CONFIG, deepMerge, defenseLayer, extraPoint, fieldGoal, kickoff, punt, resolveConfig, runPlay, tryMark, type Body, type Kicker, type KickResult, type SeriesState, type Team, type CoverageType, type DeepPartial, type GameConfig, type LayeredConfig, type PlayerInput, type PlaySetup, type PlayState, type Ratings, type ResolvedConfig, type SimEvent, type StruckPunt, type Tendencies } from '../../engine/src';
import { callInputs, carrierIdOf, compileProgram, motionsOf } from './adapt/program';
import { DEFAULT_FAMILIARITY, familiarityLayerOf } from './adapt/staff';
import { callOfKey, COL, inputOf, isKickRow, PLAY_KINDS, PLAY_LOG, SLOTS, type Warehouse } from './playlog';

export interface ReplayedPlay {
  state: PlayState;
  /** Every step's events, in order (as `playGame` collected them). */
  events: SimEvent[];
}

/**
 * Play row `i` of `wh` again. Throws if the game was recorded under another engine version (it would not match).
 * `each` (with the resolved config) and `observe` see every state of the replay (before each step, then the final one):
 * the snap film and tracking measures (src/league/nfldata/tracking.ts) read positions from them. They only watch: the
 * replay is the same with or without them.
 */
export function replayPlay(wh: Warehouse, i: number, o: { allowOtherEngine?: boolean; each?: (s: PlayState, config: ResolvedConfig) => void; observe?: (s: PlayState) => void } = {}): ReplayedPlay {
  const { config, setup, inputs } = snapOf(wh, i, o);
  const events: SimEvent[] = [];
  const watch = (s: PlayState): void => { o.each?.(s, config); o.observe?.(s); };
  const res = runPlay({ config, setup, inputs, inputsAt: (s) => { events.push(...s.events); watch(s); return []; }, log: false });
  watch(res.state);
  return { state: res.state, events: [...events, ...res.state.events] };
}

/** What row `i` gives the engine: the snap's resolved config, its setup and its inputs by tick (what `replayPlay` runs). */
export interface LoggedSnap { config: ResolvedConfig; setup: PlaySetup; inputs: { tick: number; input: PlayerInput }[] }

/**
 * The snap of row `i` as the engine takes it, without running it: a host that steps the engine itself (a screen
 * playing it back tick by tick) hands these to `runPlay`/`step` and gets the same states `replayPlay` does.
 */
export function snapOf(wh: Warehouse, i: number, o: { allowOtherEngine?: boolean } = {}): LoggedSnap {
  const r = wh.plays[i];
  if (!r) throw new Error(`no play ${i}`);
  if (isKickRow(r)) throw new Error(`play ${i} is a kick (${PLAY_KINDS[r[COL.kind]!]}): recomputeKick plays it again`);
  const at = (c: keyof typeof COL): number => r[COL[c]]!;
  const g = wh.games[at('game')]!;
  const base = gameBase(wh, i, o);
  const prog = wh.programs[at('program')]!;
  const call = callOfKey(wh.calls[at('call')]!);
  const dl = defenseLayer({ ...call, coverage: call.coverage as CoverageType });
  const [mastery, fam] = wh.contexts[at('ctx')]!;
  const layers: DeepPartial<LayeredConfig>[] = [];
  if (prog.kind === 'program') layers.push(compileProgram(prog.program, mastery, at('layerSeed')));
  layers.push(dl);
  if (fam === -2) layers.push({});
  else if (fam >= 0) layers.push(familiarityLayerOf(fam, base, g.familiarity ?? DEFAULT_FAMILIARITY) as DeepPartial<LayeredConfig>);
  if (at('layer') >= 0) layers.push(...(JSON.parse(wh.layers[at('layer')]!) as DeepPartial<LayeredConfig>[]));
  const config = resolveConfig(base, ...layers);
  const ratings: Record<string, Ratings> = {}, bodies: Record<string, Body> = {};
  let tendencies: Record<string, Tendencies> | null = null;
  const slots = [...wh.units[at('unitO')]!, ...wh.units[at('unitD')]!];
  SLOTS.forEach((slot, k) => {
    const key = slots[k]!;
    if (key < 0) return;
    const p = wh.players[key]!;
    ratings[slot] = p.ratings;
    if (p.body) bodies[slot] = p.body;
    if (p.tendencies) (tendencies ??= {})[slot] = p.tendencies;
  });
  const spotX = at('spotX');
  const setup: PlaySetup = { seed: at('seed'), down: at('down'), distance: at('distance'), yardsToGoal: at('yardsToGoal'), ...(spotX === -1 ? {} : { spotX }), ...(PLAY_KINDS[at('kind')] === 'twoPoint' ? tryMark(config, at('yardsToGoal')) : {}), ratings, bodies, ...(tendencies ? { tendencies } : {}) };
  const playId = prog.kind === 'program' ? prog.program.id : prog.id;
  const inputs: { tick: number; input: PlayerInput }[] = at('inputs') > 0
    ? wh.inputs.filter((x) => x[0] === i).map((x) => inputOf(wh, x))
    : callInputs(playId, prog.kind === 'program' ? carrierIdOf(prog.program) : undefined, prog.kind === 'program' ? motionsOf(prog.program) : undefined);
  return { config, setup, inputs };
}

/** The game's base config for row `i` (the engine version checked). */
function gameBase(wh: Warehouse, i: number, o: { allowOtherEngine?: boolean }): GameConfig {
  const g = wh.games[wh.plays[i]![COL.game]!]!;
  if (g.schema > PLAY_LOG.schema) throw new Error(`play ${i} was logged in play log schema ${g.schema}, newer than this game reads (${PLAY_LOG.schema}): update the game to replay it`);
  if (g.engineVersion !== PLAY_LOG.engineVersion && !o.allowOtherEngine) throw new Error(`play ${i} was recorded under engine ${g.engineVersion}, this is ${PLAY_LOG.engineVersion}`);
  return deepMerge(DEFAULT_GAME_CONFIG, ...g.engine) as GameConfig;
}

/**
 * Kick row `i` again: a kick isn't a snap, it is one seeded draw from the series as it found it (`series/specialTeams`),
 * so the row's situation, seed and kicker give it back. Returns the kick and the series it left; `kickCheck` of the
 * two is the row's `check`. (The series' play counter isn't logged: `after.plays` counts from 0.)
 */
export function recomputeKick(wh: Warehouse, i: number, o: { allowOtherEngine?: boolean } = {}): { kick: KickResult; after: SeriesState; struck?: StruckPunt } {
  const r = wh.plays[i];
  if (!r) throw new Error(`no play ${i}`);
  if (!isKickRow(r)) throw new Error(`play ${i} is a snap: replayPlay plays it again`);
  const at = (c: keyof typeof COL): number => r[COL[c]]!;
  // A kick you struck on the game screen carries its press as a layer (`next.ki`); a league game's kicks have none.
  const layers = at('layer') >= 0 ? (JSON.parse(wh.layers[at('layer')]!) as DeepPartial<LayeredConfig>[]) : [];
  const config = resolveConfig(gameBase(wh, i, o), ...layers);
  const offense = at('offense') as Team, defense: Team = offense === 0 ? 1 : 0;
  const score: [number, number] = [0, 0];
  score[offense] = at('scoreOff'); score[defense] = at('scoreDef');
  const series: SeriesState = { score, drive: { offense, down: at('down'), distance: at('distance'), yardsToGoal: at('yardsToGoal'), spotX: at('spotX'), plays: 0 }, plays: 0, last: null };
  const kicker: Kicker = at('kicker') >= 0 ? { ratings: wh.players[at('kicker')]!.ratings } : {};
  const seed = at('seed');
  const res = ((): { kick: KickResult; series: SeriesState; struck?: StruckPunt } => {
    switch (PLAY_KINDS[at('kind')]) {
      case 'kickoff': return kickoff(series, config, seed);
      case 'punt': return punt(series, config, seed, kicker);
      case 'fieldGoal': return fieldGoal(series, config, seed, kicker);
      default: return extraPoint(series, config, seed, kicker);
    }
  })();
  return { kick: res.kick, after: res.series, ...(res.struck ? { struck: res.struck } : {}) };
}
