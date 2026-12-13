/**
 * Coaches flip plays (J, 2026-12-11: "teams must not only be able to flip sides but do so intentionally and learn
 * when/why it's good"): an adaptive offense picks the side of its call, as drawn or flipped left for right (engine
 * `formation.mirror`, the same layer the player's Flip uses), through the one chooser (`choose.ts`).
 *
 * The decision (`FLIP_DECISION`): options keep and flip; the prior is `FlipConfig.prior` of flips (a staff with no film
 * has no reason to favour a side); the film is the snap's EPA, keyed by the situation: the kind of play (run, pass)
 * and where the drawn play's strength points (`strengthSide`): to the field (the wide side of the ball), to the
 * boundary, or neither (the ball in the middle). So a league whose plays work better to the wide side learns to flip
 * the ones drawn to the boundary, and a staff's trust and exploration set how hard it leans. A flipped snap's program
 * is unchanged: its film and the defense's familiarity count it as the same play.
 *
 * Always on (J, 2026-12-11: every player and every AI can always flip): every league game's caller picks a side, a
 * staff by this decision, the engine's own caller in a standard league at the prior (`callFlipPrior`). Pure and seeded.
 */
import { generateFormation, losYFromYardsToGoal, resolveConfig, spotBetweenHashes, ballX, strongSideOf, type DeepPartial, type GameConfig, type LayeredConfig, type PlayState } from '../../../engine/src';
import { chooseWeights, decide, decisionKey, decisionValues } from './choose';
import { chooserOf, DEFAULT_CALLER_CONFIG, unit, type CallerConfig, type TeamStaff } from './staff';
import { DEFAULT_SIDE_CONFIG, leanSide, leanStrength, SIDE_OPTIONS, type SideConfig, type SideFilm } from './side';

export const FLIP_DECISION = 'flip';
export const FLIP_OPTIONS = SIDE_OPTIONS;

/** The layer a flipped snap carries: the same JSON as the game screen's Flip (`src/game/flip.ts`), so rows read alike. */
export const AI_FLIP: DeepPartial<LayeredConfig> = { formation: { mirror: true } };

export interface FlipConfig {
  /** Share of calls flipped before the film says anything (the chooser's prior). */
  prior: number;
  /** A ball spotted within this many yards of the field's middle is in the middle: neither side is the wide one. */
  middleYds: number;
  /** The draw's salt on the snap seed (one per decision, so no other draw moves). */
  salt: number;
}

export const DEFAULT_FLIP_CONFIG: FlipConfig = { prior: 0.5, middleYds: 1, salt: 8 };

/** Where a play's strength points, from where the ball is: `field` (the wide side), `bound` (the boundary), `mid`. */
export type StrengthSide = 'field' | 'bound' | 'mid';

/**
 * Where the play's strength points as drawn (unflipped), at a ball spotted at `spotX` with `yardsToGoal` to go: the
 * engine's own strong side (`strongSideOf`: the tight end's side, else the side with more receivers) of the
 * formation the call lines up in, against the wide side of the field. `strong` is that side on the field's x axis
 * (+1 toward the offense's right); flipped, the strength is on the other side (−strong).
 */
export function drawnStrength(base: GameConfig, offenseLayer: DeepPartial<LayeredConfig>, spotX: number, yardsToGoal: number, cfg: FlipConfig = DEFAULT_FLIP_CONFIG): { side: StrengthSide; strong: 1 | -1 } {
  const c = resolveConfig(base, offenseLayer, { formation: { mirror: false } });
  const x = spotBetweenHashes(c.sport, spotX), mid = ballX(c.sport);
  const spots = generateFormation(c, losYFromYardsToGoal(c.sport, yardsToGoal), x);
  // `strongSideOf` reads only the spots' side, role, id, position and eligibility, which a formation spot has.
  const strong = strongSideOf({ disks: spots as unknown as PlayState['disks'], spotX: x });
  if (Math.abs(x - mid) <= cfg.middleYds) return { side: 'mid', strong };
  const wide = x < mid ? 1 : -1;
  return { side: strong === wide ? 'field' : 'bound', strong };
}

/** Where the play's strength points as drawn, against the wide side of the field (`drawnStrength`'s side). */
export const strengthSide = (base: GameConfig, offenseLayer: DeepPartial<LayeredConfig>, spotX: number, yardsToGoal: number, cfg: FlipConfig = DEFAULT_FLIP_CONFIG): StrengthSide =>
  drawnStrength(base, offenseLayer, spotX, yardsToGoal, cfg).side;

/** The flip decision's situation: the kind of play and where its strength points as drawn. */
export const flipSituation = (kind: 'run' | 'pass', side: StrengthSide): string => `${kind}-${side}`;

/** The film key of one flip decision (`Tape.decisions`, `TeamStaff.decisions`). */
export const flipKey = (sit: string, option: string): string => decisionKey(FLIP_DECISION, sit, option);

/**
 * The staff's side for its call: keep it as drawn or flip it, through the chooser from its film in the situation.
 * `layer` is the flip's engine layer (null when kept: the snap carries nothing new); `strong` the drawn strength's side.
 */
export function callFlip(staff: TeamStaff, kind: 'run' | 'pass', base: GameConfig, offenseLayer: DeepPartial<LayeredConfig>, spotX: number, yardsToGoal: number, seed: number, cfg: CallerConfig = DEFAULT_CALLER_CONFIG, fcfg: FlipConfig = DEFAULT_FLIP_CONFIG): { option: string; sit: string; strong: 1 | -1; layer: DeepPartial<LayeredConfig> | null } {
  const d = drawnStrength(base, offenseLayer, spotX, yardsToGoal, fcfg), sit = flipSituation(kind, d.side);
  const p = Math.max(0, Math.min(1, fcfg.prior));
  const option = decide(staff.decisions, FLIP_DECISION, sit, FLIP_OPTIONS, [1 - p, p], chooserOf(staff.style), unit(seed, fcfg.salt), cfg.adaptive);
  return { option, sit, strong: d.strong, layer: option === 'flip' ? AI_FLIP : null };
}

/** A caller with no staff and no film (a standard league's engine caller): flips at the prior. The flip layer, or null. */
export const callFlipPrior = (seed: number, fcfg: FlipConfig = DEFAULT_FLIP_CONFIG): DeepPartial<LayeredConfig> | null =>
  unit(seed, fcfg.salt) < Math.max(0, Math.min(1, fcfg.prior)) ? AI_FLIP : null;

/** The share of a staff's calls it would flip in a situation (what `callFlip` draws from). */
export function flipShare(staff: TeamStaff, sit: string, cfg: CallerConfig = DEFAULT_CALLER_CONFIG, fcfg: FlipConfig = DEFAULT_FLIP_CONFIG): number {
  const p = Math.max(0, Math.min(1, fcfg.prior));
  return chooseWeights([1 - p, p], decisionValues(staff.decisions, FLIP_DECISION, sit, FLIP_OPTIONS, cfg.adaptive), chooserOf(staff.style), cfg.adaptive)[1]!;
}

/**
 * The defense's lean on the offense's side (docs/decisions/side_tendency.md): the offense's side record this season
 * (`SideFilm`, ./side.ts) says how often it mirrors its calls in the situation, so the defense guesses where the
 * strength will be (the drawn side `strong`, or the mirror's) and leans there, in the field's frame (+1 = the offense's
 * right, as `strong` and the engine's run blitz). Two things lean, both logged as one layer:
 * - The whole defense, on every call: `defense.shade.yds`, signed toward the guess, up to `SideConfig.shadeYds` at the
 *   strongest lean (`leanStrength`: how committed the record is). Separate from the run blitz's sign logic: shade is
 *   signed directly.
 * - A run blitz's box safety, which the engine rolls to the offense's right (`defense.runBlitz.boxOffsetYds`): a lean to
 *   the left mirrors it (`-boxOffsetYds`), on top of the shade (so he stays about the offset off the defense's centre).
 * A thin record gives `null` (no layer: the snap is exactly as before); so does a lean that adds nothing (no run blitz
 * to roll and a zero shade). `u` is the snap's unit draw (`SideConfig.salt`).
 */
export function sideLeanLayer(resolved: { defense: { runBlitz: { boxOffsetYds: number } } }, runBlitz: boolean, film: Readonly<SideFilm> | undefined, sit: string, strong: 1 | -1, u: number, scfg: SideConfig = DEFAULT_SIDE_CONFIG): DeepPartial<LayeredConfig> | null {
  const dir = leanSide(film, sit, strong, u, scfg);
  if (dir === null) return null;
  const off = resolved.defense.runBlitz.boxOffsetYds, yds = dir * Math.max(0, scfg.shadeYds) * leanStrength(film, sit, scfg);
  const roll = runBlitz && off !== 0 && Math.sign(off) !== dir;
  if (!roll && yds === 0) return null;
  return { defense: { ...(roll ? { runBlitz: { boxOffsetYds: -off } } : {}), ...(yds !== 0 ? { shade: { yds } } : {}) } };
}
