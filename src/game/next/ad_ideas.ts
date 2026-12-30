/**
 * Their defense draws up answers to you, between drives (docs/decisions/defenses_learn.md): the league's own ideas and
 * practice (src/league/adapt/defense_ideas.ts) on the film of this game. Each snap of yours is kept as their scout team
 * would run it back: your play, and your throw to the same man at the same moment. In a break they aim a few ideas at
 * where your throws have hurt, run your last snaps back with each and without it, and keep what clearly gives up fewer
 * points. The league's one chooser decides how often a kept one is played, against playing their call as it is.
 *
 * Nothing here is told your next play. Pure and seeded but for the memory: same film, same card.
 */
import { DEFAULT_GAME_CONFIG, createPlay, deepMerge, landingOf, resolveConfig, type DeepPartial, type LayeredConfig, type PlayerInput, type PlayState, type ResolvedConfig, type SimEvent } from '../../../engine/src';
import { chooseWeights, pickIndex, rulePriors, shrink, DEFAULT_ADAPTIVE_CONFIG, type AdaptiveConfig } from '../../league/adapt/choose';
import { DEFAULT_DEFENSE_IDEAS, blankFor, clearBy, defenseIdea, placedLayer, practiceDefenses, seatsOf, type DefenseIdeasConfig, type Practiced, type Seat } from '../../league/adapt/defense_ideas';
import type { DefenseDesign } from '../../league/adapt/defense_design';
import type { EpModel } from '../../league/adapt/epa';
import { DEFAULT_LANDING_CONFIG, hitSpots, landKey } from '../../league/adapt/landing';
import { worthOf, type Rep } from '../../league/adapt/practice_rep';
import { seeded } from '../../teams';
import type { NextPlay } from '../session';
import { deriveSeed } from '../../franchise/seeds';

export interface AdIdeasConfig {
  /** On since docs/decisions/defenses_learn.md's switch-on (only your own snaps, and only with Smarter defense on; no simmed game reads it). */
  enabled: boolean;
  /** Your last snaps they run back, and how many it takes for one to be run back half as often. */
  window: number;
  halfLifeSnaps: number;
  /** Throws on film before they draw anything up. */
  minThrows: number;
  /** New ideas a break. */
  ideas: number;
  /** Designs on the card at most for one package (kept, or still being looked at), and how much of what one showed last break still counts. */
  card: number;
  keep: number;
  /** The most time at the line that is run back, once a man is in motion or a line call is made, ms: a man crosses the formation in less. */
  lineMs: number;
  practice: DefenseIdeasConfig;
  chooser: AdaptiveConfig;
}
export const DEFAULT_AD_IDEAS: AdIdeasConfig = {
  enabled: true, window: 16, halfLifeSnaps: 8, minThrows: 4, ideas: 8, card: 2, keep: 0.5, lineMs: 4000,
  practice: DEFAULT_DEFENSE_IDEAS, chooser: DEFAULT_ADAPTIVE_CONFIG,
};

/** What the film shows you do before the ball is gone: the calls at the line, then your feet, your fakes and your throw. */
const AT_LINE: readonly PlayerInput['type'][] = ['callPlay', 'setRoute', 'setMotion', 'setQbSlide', 'setRun', 'lineCall'];
const PASSER: readonly PlayerInput['type'][] = ['qbMove', 'pumpFake', 'throw', 'throwAt'];

/**
 * Your snap to run back, from the inputs the engine took (`taken`): what you called and changed at the line, and, if you threw it
 * (`threwMs` after the snap), your feet, fakes and throw at the same moments. The time you spent choosing at the line is cut; from
 * the first man in motion or line call it stands (up to `lineMs`), or he'd still be on his way. Null: no snap among them.
 */
export function runBack(taken: readonly Rep['inputs'][number][], threwMs: number | null, tickMs: number, lineMs: number): Rep['inputs'] | null {
  const snap = taken.find((x) => x.input.type === 'snap');
  if (!snap) return null;
  const called = taken.filter((x) => x.tick <= snap.tick && AT_LINE.includes(x.input.type)), moved = called.find((x) => x.input.type === 'setMotion' || x.input.type === 'lineCall');
  const from = moved ? Math.max(moved.tick, snap.tick - Math.round(lineMs / tickMs)) : snap.tick, shift = <T extends { tick: number }>(x: T): T => ({ ...x, tick: Math.max(0, x.tick - from) });
  const out = [...called, snap].map(shift);
  if (threwMs === null) return out;
  // The clock after the snap starts with the tick after it.
  const gone = snap.tick + 1 + Math.round(threwMs / tickMs);
  return [...out, ...taken.filter((x) => x.tick > snap.tick && x.tick <= gone && PASSER.includes(x.input.type)).map(shift)];
}

/** One of your snaps, as their scout team runs it back. */
interface Seen { rep: Rep; packageId: string; hit: { key: string; epa: number; yards: number } | null }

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
   * One of your snaps, over. `plain`: the snap as it was lined up before any design went on it. `taken`: what the engine took from you, tick by
   * tick (absent: the play as called and the throw). `bare`: the snap before a man was sent with your favourite or a look put on it, which a
   * design stands in place of (absent: the same as `plain`).
   */
  saw(end: PlayState, events: readonly SimEvent[], plain: Pick<NextPlay, 'setup' | 'config'>, playId: string, taken?: readonly Rep['inputs'][number][], bare: Pick<NextPlay, 'config'> = plain): void {
    if (!end.result || end.result.reason === 'throwaway') return;
    const thrown = events.find((e) => e.type === 'throw'), snap = plain.config.sim.tickMs, at = landingOf(end, events);
    // Your throw is run back as you threw it; anything else (a run, a sack) by the scout team's own passer and carrier.
    const layer: DeepPartial<LayeredConfig> = { yac: { carrier: { control: 'auto' } }, ...(thrown ? {} : { qb: { policy: DEFAULT_GAME_CONFIG.qb.policy } }) };
    const scout = (c: ResolvedConfig): ResolvedConfig => deepMerge(c, layer as DeepPartial<ResolvedConfig>);
    const film = taken && runBack(taken, at ? at.atMs : null, snap, this.cfg.lineMs), inputs: Rep['inputs'] = film ?? [{ tick: 0, input: { type: 'callPlay', playId } }, { tick: 0, input: { type: 'snap' } }];
    if (!film && thrown?.type === 'throw' && at) inputs.push({ tick: Math.max(1, Math.round(at.atMs / snap)), input: { type: 'throw', receiverId: thrown.receiverId, style: thrown.style } });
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
