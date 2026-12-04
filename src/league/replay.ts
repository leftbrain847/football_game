/**
 * Play a logged snap again from the warehouse alone (./playlog.ts): no franchise, no staffs, no lineups. The game's
 * engine overrides give the base config; the row's program and mastery, call and familiarity (and any extra layer)
 * give the snap's config the way `playGame` built it; the 22 player keys give every player's ratings and body; the
 * row's seed and situation give the setup; a live play's input rows give its inputs (a simmed play's are its call at
 * tick 0 and the snap at tick 1). Same engine version (`DimGame.engineVersion`), same final state, bit for bit.
 */
import { DEFAULT_GAME_CONFIG, deepMerge, defenseLayer, resolveConfig, runPlay, type Body, type CoverageType, type DeepPartial, type GameConfig, type LayeredConfig, type PlayerInput, type PlaySetup, type PlayState, type Ratings, type SimEvent } from '../../engine/src';
import { compileProgram } from './adapt/program';
import { DEFAULT_FAMILIARITY, familiarityLayerOf } from './adapt/staff';
import { callOfKey, COL, inputOf, PLAY_LOG, SLOTS, type Warehouse } from './playlog';

export interface ReplayedPlay {
  state: PlayState;
  /** Every step's events, in order (as `playGame` collected them). */
  events: SimEvent[];
}

/** Play row `i` of `wh` again. Throws if the game was recorded under another engine version (it would not match). */
export function replayPlay(wh: Warehouse, i: number, o: { allowOtherEngine?: boolean } = {}): ReplayedPlay {
  const r = wh.plays[i];
  if (!r) throw new Error(`no play ${i}`);
  const at = (c: keyof typeof COL): number => r[COL[c]]!;
  const g = wh.games[at('game')]!;
  if (g.engineVersion !== PLAY_LOG.engineVersion && !o.allowOtherEngine) throw new Error(`play ${i} was recorded under engine ${g.engineVersion}, this is ${PLAY_LOG.engineVersion}`);
  const base = deepMerge(DEFAULT_GAME_CONFIG, ...g.engine) as GameConfig;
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
  const slots = [...wh.units[at('unitO')]!, ...wh.units[at('unitD')]!];
  SLOTS.forEach((slot, k) => {
    const key = slots[k]!;
    if (key < 0) return;
    const p = wh.players[key]!;
    ratings[slot] = p.ratings;
    if (p.body) bodies[slot] = p.body;
  });
  const spotX = at('spotX');
  const setup: PlaySetup = { seed: at('seed'), down: at('down'), distance: at('distance'), yardsToGoal: at('yardsToGoal'), ...(spotX === -1 ? {} : { spotX }), ratings, bodies };
  const playId = prog.kind === 'program' ? prog.program.id : prog.id;
  const inputs: { tick: number; input: PlayerInput }[] = at('inputs') > 0
    ? wh.inputs.filter((x) => x[0] === i).map((x) => inputOf(wh, x))
    : [{ tick: 0, input: { type: 'callPlay', playId } }, { tick: 1, input: { type: 'snap' } }];
  const events: SimEvent[] = [];
  const res = runPlay({ config, setup, inputs, inputsAt: (s) => { events.push(...s.events); return []; }, log: false });
  return { state: res.state, events: [...events, ...res.state.events] };
}
