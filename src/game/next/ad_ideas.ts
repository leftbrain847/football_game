/**
 * Their defense draws up answers to you, between drives (docs/decisions/defenses_learn.md): the league's own ideas and
 * practice (src/league/adapt/defense_ideas.ts) on the film of this game. Each snap of yours is kept as their scout team
 * would run it back: your play, and your throw to the same man at the same moment. In a break they aim a few ideas at
 * where your throws have hurt, run your last snaps back with each and without it, and keep what clearly gives up fewer
 * points. The league's one chooser decides how often a kept one is played, against playing their call as it is.
 *
 * Nothing here is told your next play. Pure and seeded but for the memory: same film, same card.
 */
import { DEFAULT_GAME_CONFIG, createPlay, deepMerge, landingOf, resolveConfig, type DeepPartial, type LayeredConfig, type PlayState, type ResolvedConfig, type SimEvent } from '../../../engine/src';
import { chooseWeights, pickIndex, rulePriors, shrink, DEFAULT_ADAPTIVE_CONFIG, type AdaptiveConfig } from '../../league/adapt/choose';
import { DEFAULT_DEFENSE_IDEAS, blankFor, clearBy, defenseIdea, placedLayer, practiceDefenses, seatsOf, type DefenseIdeasConfig, type Practiced, type Seat } from '../../league/adapt/defense_ideas';
import type { DefenseDesign } from '../../league/adapt/defense_design';
import type { EpModel } from '../../league/adapt/epa';
import { DEFAULT_LANDING_CONFIG, hitSpots, landKey } from '../../league/adapt/landing';
import { worthOf, type Rep } from '../../league/adapt/practice_rep';
import { seeded } from '../../teams';
import type { TimedInput } from '../../league/match';
import type { NextPlay } from '../session';
import { deriveSeed } from '../../franchise/seeds';

export interface AdIdeasConfig {
  /** On since docs/decisions/defenses_learn.md's switch-on (only your own snaps, and only with Smarter defense on; no simmed game reads it). */
  enabled: boolean;
  /** Your last snaps they run back, and how many it takes for one to be run back half as often. */
  window: number;
  halfLifeSnaps: number;
  /** The most of your wait at the line, after your last change there, that is run back. */
  settleMs: number;
  /** Throws on film before they draw anything up. */
  minThrows: number;
  /** New ideas a break. */
  ideas: number;
  /** Designs on the card at most for one package (kept, or still being looked at), and how much of what one showed last break still counts. */
  card: number;
  keep: number;
  practice: DefenseIdeasConfig;
  chooser: AdaptiveConfig;
}
export const DEFAULT_AD_IDEAS: AdIdeasConfig = {
  enabled: true, window: 16, halfLifeSnaps: 8, settleMs: 4000, minThrows: 4, ideas: 8, card: 2, keep: 0.5,
  practice: DEFAULT_DEFENSE_IDEAS, chooser: DEFAULT_ADAPTIVE_CONFIG,
};

/** One of your snaps, as their scout team runs it back. */
interface Seen { rep: Rep; packageId: string; hit: { key: string; epa: number; yards: number } | null }

/**
 * What you did on a snap, as it is run back: your call and everything at the line (a hot route, a man in motion, a
 * protection) with its own timing up to the snap, then your moves in the pocket and your throw. The wait at the line
 * before the first of them is cut, the wait after the last of them is held to `settleTicks` (a man in motion has got
 * where he was going; every tick waited is a tick to run each time), and nothing after the throw is kept (`throwTick`; null: no throw, so only what came
 * before the snap: the scout team plays it out). Null when no snap was pressed.
 */
export function asRun(pressed: readonly TimedInput[], throwTick: number | null, settleTicks = Infinity): Rep['inputs'] | null {
  const hike = pressed.find((p) => p.input.type === 'snap');
  if (!hike) return null;
  const kept = pressed.filter((p) => p.tick <= (throwTick ?? hike.tick)), line = kept.filter((p) => p.tick < hike.tick && p.input.type !== 'callPlay');
  const from = line.length ? line[0]!.tick : hike.tick;
  const idle = line.length ? Math.max(0, hike.tick - line[line.length - 1]!.tick - settleTicks) : 0;
  return kept.map((p) => ({ tick: Math.max(0, p.tick - from - (p.tick >= hike.tick ? idle : 0)), input: p.input }));
}

export class AdIdeas {
  private snaps: Seen[] = [];
  private card: Practiced[] = [];
  private breaks = 0;
  constructor(readonly cfg: AdIdeasConfig = DEFAULT_AD_IDEAS, private readonly ep: EpModel = {}) {}

  clear(): void { this.snaps = []; this.card = []; this.breaks = 0; }
  get kept(): readonly Practiced[] { return this.card.filter((p) => clearBy(p) >= this.cfg.practice.practice.minZ); }

  /** Your snaps as they run them back, oldest first. */
  get film(): readonly Rep[] { return this.snaps.map((s) => s.rep); }

  /**
   * One of your snaps, over. `plain`: the snap as it was lined up before any answer went on it; `bare`: before a man was
   * sent with your favourite or a look put on it, which an answer stands in place of (absent: the same). `pressed`:
   * everything you did, by tick.
   */
  saw(end: PlayState, events: readonly SimEvent[], plain: Pick<NextPlay, 'setup' | 'config'>, playId: string, pressed: readonly TimedInput[] = [], bare: Pick<NextPlay, 'config'> = plain): void {
    if (!end.result || end.result.reason === 'throwaway') return;
    const thrown = events.find((e) => e.type === 'throw'), snap = plain.config.sim.tickMs, at = landingOf(end, events);
    // Your throw is run back as you threw it; anything else (a run, a sack) by the scout team's own passer and carrier.
    const layer: DeepPartial<LayeredConfig> = { yac: { carrier: { control: 'auto' } }, ...(thrown ? {} : { qb: { policy: DEFAULT_GAME_CONFIG.qb.policy } }) };
    const scout = (c: ResolvedConfig): ResolvedConfig => deepMerge(c, layer as DeepPartial<ResolvedConfig>);
    let inputs = asRun(pressed, thrown?.type === 'throw' ? Math.round(thrown.timeMs / snap) : null, Math.round(this.cfg.settleMs / snap));
    if (!inputs) {
      inputs = [{ tick: 0, input: { type: 'callPlay', playId } }, { tick: 0, input: { type: 'snap' } }];
      if (thrown?.type === 'throw' && at) inputs.push({ tick: Math.max(1, Math.round(at.atMs / snap)), input: { type: 'throw', receiverId: thrown.receiverId, style: thrown.style } });
    }
    const rep: Rep = { drive: plain.config, config: scout(plain.config), setup: plain.setup, inputs, ...(bare !== plain ? { bare: scout(bare.config) } : {}) };
    this.snaps = [...this.snaps, { rep, packageId: plain.config.formation.defensePackageId ?? '', hit: at ? { key: landKey(at), epa: 0, yards: end.result.yards } : null }].slice(-this.cfg.window);
    const s = this.snaps[this.snaps.length - 1]!;
    if (s.hit) s.hit.epa = worthOf(rep, end, events, this.ep);
  }

  /** A break in the game: they practice, a snap at a time (it yields after each, so the page can spread it out). */
  *practice(seed: number): Generator<void, void> {
    const C = this.cfg, tape: Record<string, [number, number, number, number, number, number]> = {};
    let throws = 0;
    for (const s of this.snaps) if (s.hit) { const l = (tape[s.hit.key] ??= [0, 0, 0, 0, 0, 0]); l[0]++; l[1] += s.hit.yards; l[5] += Math.round(s.hit.epa * 100); throws++; }
    if (throws < C.minThrows) return;
    const at = ++this.breaks, rand = seeded(deriveSeed(seed, 'adIdeas', at));
    // The men on the field most: a design is drawn for one package.
    const count = new Map<string, number>();
    for (const s of this.snaps) count.set(s.packageId, (count.get(s.packageId) ?? 0) + 1);
    const packageId = [...count].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0]![0], film = this.snaps.filter((s) => s.packageId === packageId);
    const base = film[film.length - 1]!.rep.config, ref = seatsOf(createPlay(resolveConfig(DEFAULT_GAME_CONFIG, { formation: { defensePackageId: packageId } }), { seed: 1, down: 1, distance: 10, yardsToGoal: 60 }));
    const hits = hitSpots(tape, DEFAULT_LANDING_CONFIG), ideas: DefenseDesign[] = [], mine = this.card.filter((p) => p.design.packageId === packageId);
    const parents = [blankFor(packageId), ...mine.map((p) => p.design)];
    for (let k = 0; k < C.ideas; k++) {
      const d = defenseIdea(parents[Math.floor(rand() * parents.length)]!, hits, ref, `idea.${at}.${k}`, rand, base, C.practice);
      if (d) ideas.push(d);
    }
    const w = film.map((_, i) => Math.pow(0.5, (film.length - 1 - i) / C.halfLifeSnaps));
    const repOf = (i: number): Rep => {
      const r = seeded(deriveSeed(seed, 'adRep', at, i)), rep = film[pickIndex(w, r())]!.rep;
      return { ...rep, setup: { ...rep.setup, seed: deriveSeed(seed, 'adSnap', at, i) } };
    };
    // What a design showed last break counts for less: you may have moved on.
    const known = mine.map((p): Practiced => ({ design: p.design, snaps: p.snaps * C.keep, diff: p.diff * C.keep, sq: p.sq * C.keep }));
    const seen = yield* practiceDefenses(repOf, ideas, ref, this.ep, C.practice.practice, known);
    this.refs.set(packageId, ref);
    // What they hold for another package wasn't practiced in this break, so it stands.
    this.card = [...this.card.filter((p) => p.design.packageId !== packageId), ...seen.filter((p) => p.diff < 0).sort((a, b) => a.diff / a.snaps - b.diff / b.snaps).slice(0, C.card)];
  }
  private readonly refs = new Map<string, readonly Seat[]>();

  /** The design they play on this snap, as a layer (null: their call as it is). */
  layerFor(np: Pick<NextPlay, 'setup' | 'config'>): DeepPartial<LayeredConfig> | null {
    const packageId = np.config.formation.defensePackageId ?? '', mine = this.kept.filter((p) => p.design.packageId === packageId), ref = this.refs.get(packageId), a = this.cfg.chooser;
    if (!mine.length || !ref) return null;
    const options = ['own', ...mine.map((p) => p.design.id)];
    const w = chooseWeights(rulePriors(options, 'own', a), [0, ...mine.map((p) => -shrink([p.snaps, p.diff], 0, a.sitPriorSnaps))], { trust: 1 }, a);
    const pick = pickIndex(w, seeded(deriveSeed(np.setup.seed, 'adPick'))());
    return pick === 0 ? null : (placedLayer(mine[pick - 1]!.design, ref, createPlay(np.config, np.setup)) as DeepPartial<LayeredConfig> | null);
  }
}
