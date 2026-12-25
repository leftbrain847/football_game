/**
 * Disguised shells and simulated pressure (lane AD). `adLook` returns a config layer built only from existing knobs
 * (`formation.defenseSpots`, `defense.duties`, `defense.areas`, `defense.rush.blitzers`, `defense.realign`): a man
 * starts where he is shown and runs to his job. Pure and seeded; plain JSON, so a logged snap replays with it.
 * It never reads the offense's play: only the call, the formation on the field, the situation and `passShare`.
 */
import type { AdLookConfig } from '../../config/next/ad_look';
import { techniquesOf } from '../../config/defense';
import type { LayeredConfig, ResolvedConfig } from '../../config/game';
import * as det from '../../math/det';
import { deepMerge, type DeepPartial } from '../../math/merge';
import { pickWeighted } from '../../math/pickWeighted';
import { drawer } from '../../math/rng';
import { yardageBand } from '../../series/callers';
import { createPlay, presnapSpots, type PlaySetup } from '../createPlay';
import { depthScale } from '../defenseRoles';
import { compareIds, type PlayState, type Stone } from '../state';
import { rushersOf } from '../trenches';

export interface AdLookInput {
  /** The snap's config with the defense's call already applied. */
  config: ResolvedConfig;
  setup: PlaySetup;
  seed: number;
  /** 0..1, how sure the defense is you'll pass. */
  passShare: number;
}

export interface AdLook {
  id: string;
  label: string;
  layer: DeepPartial<LayeredConfig>;
}

type LookId = keyof AdLookConfig['weights'];
type Spot = { x: number; y: number };
type Duties = Record<string, { kind: 'pressure' } | { kind: 'cover'; area: string }>;
/** What a look changes: who stands elsewhere, and (with jobs) who has one. */
interface Plan {
  spots: Record<string, Spot>;
  duties?: Duties;
  areas?: Record<string, { x: number; y: number; deep: boolean }>;
}
interface Ctx {
  config: ResolvedConfig;
  cfg: AdLookConfig;
  state: PlayState;
  defense: Stone[];
  rushers: string[];
  /** Seeded rolls for the look's own choices, drawn once so every look reads the same ones. */
  side: -1 | 1;
  variant: number;
  other: number;
}

const LABELS: Record<LookId, string> = {
  mug: 'Mug the A gaps, then bail',
  creeper: 'Simulated pressure',
  twoHigh: 'Two-high look, one-high play',
  oneHigh: 'One-high look, two-deep play',
};


/** The men of a role, the nearest the ball first. */
const nearestBall = (c: Ctx, role: Stone['role']): Stone[] =>
  c.defense
    .filter((d) => d.role === role)
    .sort((a, b) => Math.abs(a.home.x - c.state.spotX) - Math.abs(b.home.x - c.state.spotX) || compareIds(a.id, b.id));

const leftToRight = (a: Stone, b: Stone): number => a.home.x - b.home.x || compareIds(a.id, b.id);

/** The call's rushers who only rush because of their linebacker blitz or a job: the linemen rush anyway. */
const blitzing = (c: Ctx): Stone[] => c.defense.filter((d) => c.rushers.includes(d.id) && !c.config.defense.rush.roles.includes(d.role as never));

/** The called blitz, named man by man: a plan with jobs turns the count off (`layerOf`), so it has to say who comes. */
const pressures = (c: Ctx): Duties => Object.fromEntries(blitzing(c).map((d) => [d.id, { kind: 'pressure' as const }]));

function mug(c: Ctx): Plan | null {
  // With a blitz called, a mugged man would be the blitzer and rush from the line: not a disguise, a free upgrade.
  if (blitzing(c).length > 0) return null;
  const lbs = nearestBall(c, 'LB').slice(0, 2).sort(leftToRight);
  if (lbs.length < 2) return null;
  const { gapXYds, depthYds } = c.cfg.mug;
  return { spots: { [lbs[0]!.id]: { x: -gapXYds, y: depthYds }, [lbs[1]!.id]: { x: gapXYds, y: depthYds } } };
}

function creeper(c: Ctx): Plan | null {
  // Zone calls only: a lineman dropping in man coverage would be left on a receiver.
  if (!c.cfg.creeper.coverages.includes(c.config.defense.coverage)) return null;
  const front = c.defense.filter((d) => d.role === 'DL' && c.rushers.includes(d.id)).sort(leftToRight);
  if (front.length < 3) return null;
  const end = c.side < 0 ? front[0]! : front[front.length - 1]!;
  const free = (d: Stone) => !c.rushers.includes(d.id);
  const lbs = nearestBall(c, 'LB').filter(free);
  // Slot corners: any corner who isn't the widest on his side.
  const cbs = c.defense.filter((d) => d.role === 'CB').sort(leftToRight);
  const slots = cbs.filter((d) => {
    const mine = cbs.filter((o) => o.home.x < c.state.spotX === d.home.x < c.state.spotX);
    return free(d) && mine.length > 1 && d !== (d.home.x < c.state.spotX ? mine[0] : mine[mine.length - 1]);
  });
  const pool = lbs.length > 0 ? lbs : slots;
  if (pool.length === 0) return null;
  const want = c.other < c.cfg.creeper.sameSideChance ? c.side : -c.side;
  const rusher = pool.find((d) => (d.home.x - c.state.spotX) * want >= 0) ?? pool[0]!;
  const at = c.variant < c.cfg.creeper.flatChance ? c.cfg.creeper.flat : c.cfg.creeper.hook;
  const duties: Duties = { [end.id]: { kind: 'cover', area: 'adDrop' }, [rusher.id]: { kind: 'pressure' }, ...pressures(c) };
  const walk = c.cfg.creeper.walkUp;
  const spots: Record<string, Spot> = {};
  if (walk) {
    const toward = rusher.home.x < c.state.spotX ? -1 : 1;
    const edge = toward < 0 ? front[0]! : front[front.length - 1]!;
    spots[rusher.id] = { x: edge.home.x - c.state.spotX + toward * walk.outsideYds, y: walk.depthYds };
  }
  return { spots, duties, areas: { adDrop: { x: c.side * at.x, y: at.y, deep: false } } };
}

/** The two safeties, left to right; null unless the package has exactly two, neither rushing. */
function safeties(c: Ctx): [Stone, Stone] | null {
  const s = c.defense.filter((d) => d.role === 'S').sort(leftToRight);
  return s.length === 2 && !s.some((d) => c.rushers.includes(d.id)) ? [s[0]!, s[1]!] : null;
}

function twoHigh(c: Ctx): Plan | null {
  const shell = techniquesOf(c.config, c.config.defense.coverage).shell;
  if (shell !== 'cover3' && shell !== 'cover1') return null;
  const pair = safeties(c);
  if (!pair) return null;
  const { depthYds, splitYds, tieYds } = c.cfg.twoHigh;
  const k = depthScale(c.state.losY, c.config);
  const middle = c.side < 0 ? 0 : 1;
  const spots: Record<string, Spot> = {};
  pair.forEach((d, i) => (spots[d.id] = { x: (i === 0 ? -1 : 1) * splitYds, y: k * depthYds + (i === middle ? tieYds : 0) }));
  return { spots };
}

function oneHigh(c: Ctx): Plan | null {
  const t = techniquesOf(c.config, c.config.defense.coverage);
  if (t.shell !== 'zone' && t.shell !== 'hybrid') return null;
  const pair = safeties(c);
  if (!pair) return null;
  const O = c.cfg.oneHigh;
  const k = depthScale(c.state.losY, c.config);
  const down = c.side < 0 ? pair[0] : pair[1];
  const high = c.side < 0 ? pair[1] : pair[0];
  // The call's own half landmarks (measured from the sidelines): named, so a man who starts shallow still plays deep.
  const z = c.config.defense.zone;
  const width = c.config.sport.field.widthYds;
  const half = (side: number) => ({ x: (side < 0 ? z.deepSidelineMarginYds : width - z.deepSidelineMarginYds) - c.state.spotX, y: z.deepDepthYds, deep: true });
  return {
    spots: { [high.id]: { x: 0, y: k * O.middleDepthYds }, [down.id]: { x: c.side * O.downXYds, y: k * O.downDepthYds } },
    duties: { [down.id]: { kind: 'cover', area: 'adDownHalf' }, [high.id]: { kind: 'cover', area: 'adHighHalf' }, ...pressures(c) },
    areas: { adDownHalf: half(c.side), adHighHalf: half(-c.side) },
  };
}

const BUILD: Record<LookId, (c: Ctx) => Plan | null> = { mug, creeper, twoHigh, oneHigh };
const LOOKS = Object.keys(BUILD) as LookId[];

/** The plan as a layer, or null if a moved man would be off the field, over the line or on top of a teammate. */
function layerOf(c: Ctx, setup: PlaySetup, plan: Plan): DeepPartial<LayeredConfig> | null {
  const layer: DeepPartial<LayeredConfig> = {};
  const moved = Object.keys(plan.spots);
  if (moved.length > 0) {
    const spots: (Spot | null)[] = c.defense.map(() => null);
    for (const id of moved) spots[Number(id.slice(1))] = plan.spots[id]!;
    layer.formation = { defenseSpots: Array.from(spots, (s) => s ?? null) };
  }
  const defense: NonNullable<DeepPartial<LayeredConfig>['defense']> = {};
  if (plan.duties) {
    // Every plan with jobs names the blitzers (`pressures`), so the count rule must pick nobody else.
    defense.duties = plan.duties;
    defense.areas = plan.areas ?? {};
    defense.rush = { blitzers: 0 };
  }
  if (c.cfg.holdLook) defense.realign = { enabled: false };
  layer.defense = defense;
  if (moved.length === 0) return layer;
  const { losY, spots } = presnapSpots(deepMerge<ResolvedConfig>(c.config, layer as DeepPartial<ResolvedConfig>), setup);
  const all = spots.filter((s) => s.side === 'defense');
  const width = c.config.sport.field.widthYds;
  const ok = all
    .filter((s) => moved.includes(s.id))
    .every(
      (m) =>
        m.pos.x > 0 && m.pos.x < width && m.pos.y > losY &&
        all.every((o) => o.id === m.id || det.hypot(o.pos.x - m.pos.x, o.pos.y - m.pos.y) >= c.cfg.minSpacingYds),
    );
  return ok ? layer : null;
}

/** The look the defense shows on this snap, or null to line up as the call does. */
export function adLook({ config, setup, seed, passShare }: AdLookInput): AdLook | null {
  const cfg = config.next.ad.look;
  if (!config.next.ad.enabled || !cfg.enabled) return null;
  // A designed defense is the coach's: leave it alone.
  if (config.formation.defenseSpots !== null || Object.keys(config.defense.duties).length > 0) return null;
  if (setup.yardsToGoal < cfg.minYardsToGoal) return null;
  const t = techniquesOf(config, config.defense.coverage);
  // Zone shells only: `holdLook` stops the men following motion, which a man call can't afford.
  if (t.runBlitz || !cfg.shells.includes(t.shell)) return null;

  const rand = drawer((seed ^ cfg.salt) >>> 0);
  const share = Number.isFinite(passShare) ? Math.max(0, Math.min(1, passShare)) : 0;
  const chance = Math.min(cfg.maxChance, cfg.chance[yardageBand(setup.distance, config)] * (cfg.passFloor + cfg.passScale * share));
  if (rand() >= chance) return null;
  const pick = rand();
  const side = rand() < 0.5 ? -1 : 1;
  const variant = rand();
  const other = rand();

  const state = createPlay(config, setup);
  const ctx: Ctx = {
    config, cfg, state, side, variant, other,
    defense: state.disks.filter((d) => d.side === 'defense'),
    rushers: rushersOf(state, config),
  };
  const open: { id: LookId; layer: DeepPartial<LayeredConfig> }[] = [];
  for (const id of LOOKS) {
    if (!(cfg.weights[id] > 0)) continue;
    const plan = BUILD[id](ctx);
    const layer = plan && layerOf(ctx, setup, plan);
    if (layer) open.push({ id, layer });
  }
  const chosen = pickWeighted(open, (o) => cfg.weights[o.id], pick);
  return chosen ? { id: chosen.id, label: LABELS[chosen.id], layer: chosen.layer } : null;
}
