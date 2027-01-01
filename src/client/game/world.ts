/**
 * One play on the 3D field: the 22 players (from a `PlayerKit`), the ball, and the marks a broadcast and RedZone's
 * controls put on the turf (line of scrimmage, line to gain, route lines, catch dots, the throw's landing shadow,
 * each receiver's tint). Reads the engine's `RenderView`s, blended between ticks; places everything through the
 * view flip (src/game/frame.ts).
 */
import { deadBounce } from '../../game/next/bl_bounce';
import * as THREE from 'three';
import { perfRun } from './debug_perf';
import type { RenderView, Team, Vec } from '../../../engine/src';
import { lineUpBall, toWorld, yawOf, type FieldSize } from '../../game/frame';
import { aimFacing, shownFacing, turnRate, turnToward } from '../../game/passer_facing';
import { ballBounce } from '../../game/ball_bounce';
import type { CatchDot } from '../../game/controls';
import type { MoveShown } from '../../game/moves';
import { DEFAULT_CONTACT_PICK, DEFAULT_CONTACT_TIMING, DEFAULT_MOTION_PICK, ballOut, handOver, heldSpeed, throwLagMs } from '../../game/motion_pick';
import { carrySpot, heightSize, ringSize, shadowSize } from '../../game/next/bz_draw';
import { withNextWhistle } from '../../game/contact_next';
import { DEFAULT_DOT_LOOK, DEFAULT_MARK_SIZING, dotLook, markScale, type DotLook, type MarkSizing } from '../../game/marks';
import { ndcToScreen } from '../../game/pointers';
import type { TeamSpec, UniformSet } from '../../teams';
import { resolveUniform } from '../../teams';
import { jerseyNumber, SKIN_TONES, type PlayerFigure, type PlayerKit, type PlayerOptions, type Root2 } from './players';
import { Contacts, type DeadBall } from './contact';
import { paintSolid } from './toy';
import { drawAsOne } from './one_draw';
import { giveBounds, skinnedDepthMaterial, trimShadows } from './shadow_cost';
import { DEFAULT_FIELD_LOOK, litTint, lookMarks, type FieldLook, type FigurePaint } from '../../game/field_look';
import { HIGHLIGHT, type FigureMark } from '../../game/highlight';
import type { FigureBody } from '../../franchise/bridge';
import { DEFAULT_FIGURE_DETAIL, detailScratch, FIGURE_DETAILS, pickDetails, screenShare, wantedDetail, type DetailAsk, type FigureDetail, type FigureDetailConfig } from '../../game/figure_detail';
import type { FigureLook } from '../../game/figure_look';
import type { CatchAt } from '../../game/motion_pick';
import { isPasser, newMoveDraw, stepMoveDraw, watchOf, type MoveDrawState } from '../../game/next/mo_move';
import { DEFAULT_ACTS, inThrowHand, lookOf, newActs, stepActs, throwWatch, DEFAULT_LOOK_YDS, type ActShown, type ActState } from '../../game/next/mo_acts';
import type { ReadsShown } from '../../game/next/rd';
import { alongOf, ReadMarks } from './next/rd_draw';
import { catchMet } from '../../game/next/ct_place';
import { LEAN_WARM, warmKeyOf, type LeanWarmConfig, type WarmBody } from '../../game/warm';
import { NO_ENERGY, type KeepClear } from '../../game/next/energy_bar';
import { EnergyBars } from './next/energy_draw';
import { MoveEnergyRing } from './next/move_energy_draw';
import type { MoveEnergyShown } from '../../game/next/move_energy';
import type { FieldFx } from './next/field_fx';

export interface MarksConfig {
  /** Height above the turf for painted overlays, metres (above the field's own paint). */
  lift: number;
  lineWidthM: number;
  losColor: string;
  gainColor: string;
  routeWidthM: number;
  routeOpacity: number;
  /** A run's arrowhead, m: how long and how wide. */
  arrowHeadM: { long: number; wide: number };
  /** Route lines fade out over this long after the snap, ms (sim time). */
  routeFadeMs: number;
  /** A player moving against the way he faces by more than this share of his speed is moving backward (a backpedal, a drop). */
  backwardShare: number;
  dotRadiusM: number;
  ringM: [number, number];
  /**
   * Where a throw being aimed comes down (and, fainter, where one in the air will): RedZone's light landing shadow, a
   * soft warm-chalk glow with a thin chalk edge, sized like a catch radius.
   */
  aim: { radiusM: number; color: string; glowOpacity: number; edge: string; edgeOpacity: number; edgeWidthM: number; inFlight: number };
  /** Catch dots, closed → open (src/game/marks.ts), and how marks grow with the camera's distance. */
  dotLook: DotLook;
  sizing: MarkSizing;
  /** How long the snap takes from the centre to the QB, ms (sim time). */
  snapFlightMs: number;
  /** A ball changing hands with no flight (a handoff) is drawn crossing from the giver's hand to the taker's carry over this, ms (sim time; `handOver`). */
  handOverMs: number;
  /** A thrown ball eases from the passer's hand onto its flight over this, ms (sim time; `ballOut`). */
  throwOutMs: number;
  /** The ball: half-length and radius, metres, and its leather colour. */
  ball: { halfLengthM: number; radiusM: number; color: string; lace: string };
  /**
   * Blob shadows under each player, and under the ball in the air (it grows and fades as the ball climbs). A `color`
   * makes the blob a soft pool of light in that color instead (the field look's dark fields, where a shadow can't show).
   */
  shadow: { radiusM: number; opacity: number; color?: string | null };
  ballShadow: { radiusM: number; perM: number; opacity: number; color?: string | null };
  /** The ball carried: forward, to the side and up from the carrier's feet, metres. */
  carry: { fwd: number; side: number; up: number };
  /** A dead ball this near the last man who had it is still in his arm, yd. */
  deadWithYds: number;
  /** A body a contact moves is shown moving no faster than this (m/s): a one-frame jump is not a sprint. */
  maxShownMps: number;
  /** After the whistle, a runner's shown speed winds down with this time constant, s. */
  whistleStopS: number;
  /** An incomplete pass bounces on with its flight's speed if that was drawn this recently, sim ms. */
  bounceFreshMs: number;
}

export const DEFAULT_MARKS: MarksConfig = {
  lift: 0.02,
  lineWidthM: 0.28,
  losColor: '#3f7cff',
  gainColor: '#ffd21f',
  routeWidthM: 0.34,
  routeOpacity: 0.85,
  arrowHeadM: { long: 1.5, wide: 1.5 },
  routeFadeMs: 450,
  backwardShare: 0.5,
  dotRadiusM: 0.6,
  ringM: [0.62, 0.82],
  aim: { radiusM: 1.7, color: '#e6decc', glowOpacity: 0.55, edge: '#f4efe4', edgeOpacity: 0.9, edgeWidthM: 0.16, inFlight: 0.6 },
  dotLook: DEFAULT_DOT_LOOK,
  sizing: DEFAULT_MARK_SIZING,
  snapFlightMs: 300,
  handOverMs: 220,
  throwOutMs: 160,
  ball: { halfLengthM: 0.15, radiusM: 0.088, color: '#6b3a1e', lace: '#f2f2ee' },
  shadow: { radiusM: 0.55, opacity: 0.35 },
  ballShadow: { radiusM: 0.32, perM: 0.03, opacity: 0.55 },
  carry: { fwd: 0.22, side: -0.2, up: 1.02 },
  deadWithYds: 3,
  maxShownMps: 11,
  whistleStopS: 0.3,
  bounceFreshMs: 500,
};

/** Whose ball it is and who the men are, by spot (`FieldPlay.setPlay`). */
export interface FieldCast { offense: Team; numbers: Record<string, number>; bodies: Record<string, FigureBody>; looks: Record<string, FigureLook> }

/** Extras drawn this frame, in the offense's frame (yards). */
export interface Overlay {
  /** The next throw, where it is known ahead (the replay): when it leaves the passer's hand (sim ms) and where it is going. He winds up for it. */
  throwDue?: { atMs: number; target: Vec } | null;
  /** `head`: ends in an arrowhead (a run's line). */
  routes: { id: string; points: Vec[]; head?: boolean }[];
  /** Sim time of the snap (route lines fade after it), or null before. */
  snapMs: number | null;
  dots: CatchDot[];
  snappedId: string | null;
  aim: Vec | null;
  /** Where the ball in the air comes down, or null. */
  landing: Vec | null;
  tints: Record<string, string>;
  /** Receiver picked pre-snap (to change his route). */
  selectedId: string | null;
  showTints: boolean;
  /** The man you steer (a soft ring at his feet). */
  carrierId: string | null;
  /** The camera's position (world metres): marks grow with distance to stay readable. */
  camera: { x: number; y: number; z: number };
  /** The camera's vertical field of view (degrees) and the device class: each figure's detail comes from how big he is drawn. */
  lens: { fovDeg: number; device: 'phone' | 'desktop' };
  /** The carrier's move under way (lean, spin, hurdle on his figure). */
  move?: MoveShown | null;
  /** The tackler a move would land on now: a warm ring at his feet, brighter the better the timing (`share` 0–1). */
  cue?: { defenderId: string; share: number; color: string; opacity: number } | null;
  /** Highlights on the toy look (src/game/highlight.ts): a ring at his feet and a glow in his paint, by player id. */
  marks?: ReadonlyMap<string, FigureMark>;
  /** The guide's opacity for the pass target discs, 0-1 (`guideOpacity`); omitted = 1 (full). */
  guide?: number;
  /** The run guide's hole dots (`runHoleDots`, src/game/run_guide.ts); omitted or empty = none. */
  holes?: readonly { at: Vec; opacity: number }[];
  /** A pump fake under way: how far the ball has gone up into his throwing hand (0 at his chest, 1 in the hand). */
  pump?: { playerId: string; share: number } | null;
  /** Reading the play (next gameplay, ./next/rd_draw.ts): omitted or null = none. */
  reads?: ReadsShown | null;
  /** Your runner's energy for moves (./next/move_energy_draw.ts): omitted or null = none. */
  moveEnergy?: MoveEnergyShown | null;
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** Where the ball is against a player this frame, for the catch clip (`CatchAt`): its height, and how far back of him along his facing (yds). */
const catchPlace = (curr: RenderView, p: RenderView['players'][number]): CatchAt => {
  const dx = curr.ball.pos.x - p.pos.x, dy = curr.ball.pos.y - p.pos.y;
  return { height: curr.ball.height, behind: -(Math.cos(p.facing) * dx + Math.sin(p.facing) * dy) };
};
const lerpAngle = (a: number, b: number, t: number) => {
  let d = (b - a) % (2 * Math.PI);
  if (d > Math.PI) d -= 2 * Math.PI;
  if (d < -Math.PI) d += 2 * Math.PI;
  return a + d * t;
};

/** A round soft texture: dark for shadows, white (tinted by the material) for glows. */
function softDisc(px = 64, rgb = '0,0,0', stops: [number, number][] = [[0, 1], [0.55, 0.6], [1, 0]]): any {
  const c = document.createElement('canvas');
  c.width = c.height = px;
  const x = c.getContext('2d');
  if (x) {
    const g = x.createRadialGradient(px / 2, px / 2, 0, px / 2, px / 2, px / 2);
    for (const [at, a] of stops) g.addColorStop(at, `rgba(${rgb},${a})`);
    x.fillStyle = g;
    x.fillRect(0, 0, px, px);
  }
  return new THREE.CanvasTexture(c);
}

/** A flat strip along `pts` (world x, z) of width `w`, at height y; with `head`, an arrowhead past its end. */
function ribbon(pts: { x: number; z: number }[], w: number, y: number, head?: { long: number; wide: number }): any {
  const pos: number[] = [];
  const idx: number[] = [];
  pts.forEach((p, i) => {
    const a = pts[Math.max(0, i - 1)]!;
    const b = pts[Math.min(pts.length - 1, i + 1)]!;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const n = Math.hypot(dx, dz) || 1;
    const nx = (-dz / n) * (w / 2);
    const nz = (dx / n) * (w / 2);
    pos.push(p.x + nx, y, p.z + nz, p.x - nx, y, p.z - nz);
    if (i > 0) {
      const k = i * 2;
      idx.push(k - 2, k - 1, k, k - 1, k + 1, k);
    }
  });
  const tip = pts[pts.length - 1], back = pts[pts.length - 2];
  if (head && tip && back) {
    const dx = tip.x - back.x, dz = tip.z - back.z, n = Math.hypot(dx, dz) || 1, k = pos.length / 3, half = head.wide / 2;
    pos.push(tip.x - (dz / n) * half, y, tip.z + (dx / n) * half, tip.x + (dz / n) * half, y, tip.z - (dx / n) * half, tip.x + (dx / n) * head.long, y, tip.z + (dz / n) * head.long);
    idx.push(k, k + 1, k + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}

const overlayMat = (color: string, opacity = 1) =>
  new THREE.MeshBasicMaterial({ color: new THREE.Color(color), transparent: true, opacity, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });

interface Figure {
  /** The level the camera wants him at, which he may still be waiting for (`levelRest`). */
  want: FigureDetail | null;
  /** Whether his gear at a level is sewn already (a kit that can say). */
  sewn: ((d: FigureDetail) => boolean) | null;
  fig: PlayerFigure;
  shadow: any;
  last: { x: number; z: number } | null;
  /** The speed he was last shown at, m/s. */
  speed: number;
  /** The toy look's material on him, if painted (disposed with him): its emissive is his highlight glow. */
  toy?: { dispose(): void; color?: any; emissive?: any } | null;
  /** The detail he was drawn at last frame (null: not picked yet). */
  detail: FigureDetail | null;
  /** His entry for `pickDetails`, reused every frame (null: one level only). */
  ask: DetailAsk | null;
}

/** `PlayerFigure.detail.set`'s option while a snap is live: switch only to a level already built. */
const NO_BUILD = { build: false } as const;

/** A painted man's last step: built, painted and merged once (one_draw.ts), so his line-up finds his helmet and his one shape made. */
function warmPainted(kit: PlayerKit, team: unknown, opts: PlayerOptions): void {
  const f = kit.player(team, opts), paint = paintSolid(f.root, '#ffffff');
  if (f.detail?.sets) drawAsOne(f.detail.sets, paint);
  f.dispose();
  paint.dispose();
}

/** One man's warm-up as jobs for `runSlice`: with `split`, his body, his gear and his helmet each on its own, where the kit can. Read when each runs. */
const warmSteps = (kit: PlayerKit, team: () => unknown, opts: () => PlayerOptions, split: boolean, painted: boolean): (() => void)[] =>
  [...(split && kit.warmBody ? [() => kit.warmBody!(team(), opts())] : []), () => kit.warm!(team(), opts()), ...(split && kit.warmPieces ? [() => (painted ? warmPainted(kit, team(), opts()) : kit.warmPieces!(team(), opts()))] : [])];

export class FieldPlay {
  private readonly group = new THREE.Group();
  /** How figure detail is picked (src/game/figure_detail.ts). */
  detailCfg: FigureDetailConfig = DEFAULT_FIGURE_DETAIL;
  /** Draws the scene once off screen (the host's renderer): `prewarmLevels` runs it after each new set of figures. None: no prewarm. */
  warmDraw: (() => void) | null = null;
  /** Next gameplay's field effects (./next/field_fx.ts), while the screen has them on. */
  fx: FieldFx | null = null;
  /** The bars over tired men (`drawEnergy`). */
  private bars: EnergyBars | null = null;
  /** How long the last prewarm took, ms (0: none needed). */
  lastPrewarmMs = 0;
  /**
   * Lean warm-up and lazy detail levels (src/game/warm.ts): the level a man is built at and when a level may be built.
   * The game screen sets its own (`holdLevelPhases`: none mid-snap); this default holds nowhere (the replay viewer).
   */
  lean: LeanWarmConfig = { ...LEAN_WARM, holdLevelPhases: [] };
  /** A man's warm-up as three jobs (`SPREAD_WARM.split`); the replay viewer leaves it off. */
  splitWarm = false;
  /** Frames between two men whose finer level is built (`SPREAD_WARM.levelRestFrames`); 0: all at once, as the replay viewer does. */
  levelRest = 0;
  /** With `levelRest`: men a frame who take a level already sewn (`SPREAD_WARM.sewnAtOnce`). */
  sewnAtOnce = 4;
  /** New bodies one line-up builds (`SPREAD_WARM.buildAtLineUp`); the rest are lent one that is built. Infinity: everyone his own, always. */
  buildAtLineUp = Infinity;
  private builtNow = 0;
  private readonly borrowed: WarmBody[] = [];
  /** Who wears a borrowed body in this line-up, and which. */
  private readonly lent = new Map<string, FigureBody>();
  private redrawing = false;
  /** The level most men were drawn at as this line-up came on: where bodies are borrowed, and built for those who borrowed. */
  lineUpLevel: FigureDetail = 'far';
  private levelWait = 0;
  /** The bodies `incomingJobs` has built for these teams' caches (team, body, detail). */
  private preBuilt: { teams: unknown; keys: Set<string> } = { teams: null, keys: new Set() };
  /** Each man's detail at the last line-up (by player id): a man still on the field is built at it again. */
  private readonly lastDetail = new Map<string, FigureDetail>();
  /** The camera and lens of the last frame drawn (`pickDetail`), to tell the detail a man is drawn at before his figure exists. */
  private readonly lastLens = { x: 0, y: 0, z: 0, fovDeg: 0, seen: false };
  /** What has been drawn once (`warmKeyOf` of each mesh's geometry), so a rebuilt figure over the same body costs no draw. */
  private readonly warmed = new WeakSet<object>();
  private readonly detailFigs: Figure[] = [];
  private readonly detailAsks: DetailAsk[] = [];
  private readonly detailBuf = detailScratch();
  private figures = new Map<string, Figure>();
  /** Every body size (src/game/next/bz_draw.ts): bodies past the ordinary limits at their true size. The host sets it from the snap's config before `setPlay`. */
  everySize = false;
  /** Next gameplay's Movement (src/game/next/mo_move.ts): how each man is drawn moving; off, the sim's own facing. */
  private movement = false;
  private readonly moveDraw = new Map<string, MoveDrawState>();
  private readonly acts = new Map<string, ActState>();
  private teams: [unknown, unknown] | null = null;
  private offense: Team = 0;
  private contacts: Contacts;
  /** Lane AN's switch is in here (`setNextContacts`). */
  private contactPick = DEFAULT_CONTACT_PICK;
  private readonly ball: any;
  private readonly ballShadow: any;
  private readonly los: any;
  private readonly gain: any;
  private routes: any[] = [];
  /** The toy-soldier look (Play rep): each side's solid colour, or null for the uniforms. */
  private solid: FigurePaint = null;
  /** Players drawn in their uniform under a painted look (the Uniform highlight's followed players). */
  private unpainted: ReadonlySet<string> = new Set();
  /** Highlight rings by player id (followed or in the play). */
  private readonly markRings = new Map<string, any>();
  /** The field look's marks: the base marks it starts from, and the look (its lit color for open dots). */
  private readonly baseMarks: MarksConfig;
  private fieldLook: FieldLook = DEFAULT_FIELD_LOOK;
  /** Each receiver's lit share this frame (0-1: how far his dot has turned to the lit color), for his ring. */
  private readonly litShare = new Map<string, number>();
  private routeKey = '';
  private readonly dots = new Map<string, { disc: any; ring: any; glow: any }>();
  /** Run guide hole dots, one mesh each, grown as needed (`drawHoles`). */
  private readonly holeMeshes: any[] = [];
  /** Made the first time a read shows. */
  private reads: ReadMarks | null = null;
  private moveRing: MoveEnergyRing | null = null;
  private readonly tintRings = new Map<string, any>();
  private readonly aim: any;
  private readonly aimEdge: any;
  private readonly snapRing: any;
  private readonly carrierRing: any;
  private readonly cueRing: any;
  private readonly shadowTex = softDisc();
  private readonly glowTex = softDisc(64, '255,255,255', [[0, 1], [0.35, 0.55], [1, 0]]);
  private readonly shadowGeo: any;
  /** The depth material every skinned mesh casts its shadow through (shadow_cost.ts). */
  private readonly skinnedDepth = skinnedDepthMaterial();
  private readonly dotGeo: any;
  private readonly ringGeo: any;

  constructor(
    scene: any,
    private kit: PlayerKit,
    private readonly sides: [TeamSpec, TeamSpec],
    private readonly sets: [UniformSet, UniformSet],
    private readonly size: FieldSize,
    private readonly yardM: number,
    private readonly endZoneYds: number,
    private m: MarksConfig = DEFAULT_MARKS,
  ) {
    scene.add(this.group);
    this.baseMarks = m;
    this.teams = this.makeTeams();
    this.contacts = this.newContacts(kit);
    const b = m.ball;
    const ballGeo = new THREE.SphereGeometry(1, 16, 10).scale(b.radiusM, b.radiusM, b.halfLengthM);
    this.ball = new THREE.Group();
    this.ball.add(new THREE.Mesh(ballGeo, new THREE.MeshStandardMaterial({ color: new THREE.Color(b.color), roughness: 0.55 })));
    const lace = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.012, b.halfLengthM * 0.8), new THREE.MeshStandardMaterial({ color: new THREE.Color(b.lace), roughness: 0.6 }));
    lace.position.y = b.radiusM * 0.98;
    this.ball.add(lace);
    this.group.add(this.ball);
    this.shadowGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.ballShadow = new THREE.Mesh(this.shadowGeo, this.blobMat(m.ballShadow));
    this.ballShadow.renderOrder = 3;
    this.group.add(this.ballShadow);
    const widthM = size.widthYds * yardM;
    const across = (c: string) => {
      const x = new THREE.Mesh(new THREE.PlaneGeometry(widthM, m.lineWidthM).rotateX(-Math.PI / 2), overlayMat(c, 0.85));
      x.renderOrder = 2;
      this.group.add(x);
      return x;
    };
    this.los = across(m.losColor);
    this.gain = across(m.gainColor);
    this.dotGeo = new THREE.CircleGeometry(m.dotRadiusM, 24).rotateX(-Math.PI / 2);
    this.ringGeo = new THREE.RingGeometry(m.ringM[0], m.ringM[1], 32).rotateX(-Math.PI / 2);
    const A = m.aim;
    this.aim = new THREE.Mesh(this.shadowGeo, new THREE.MeshBasicMaterial({ map: this.glowTex, transparent: true, opacity: A.glowOpacity, depthWrite: false, toneMapped: false, color: new THREE.Color(A.color) }));
    this.aim.renderOrder = 3;
    this.aimEdge = new THREE.Mesh(new THREE.RingGeometry(A.radiusM - A.edgeWidthM, A.radiusM, 48).rotateX(-Math.PI / 2), overlayMat(A.edge, A.edgeOpacity));
    this.aimEdge.renderOrder = 3;
    this.group.add(this.aim, this.aimEdge);
    this.snapRing = new THREE.Mesh(this.ringGeo, overlayMat('#ffffff', 0.95));
    this.snapRing.scale.setScalar(1.35);
    this.snapRing.renderOrder = 4;
    this.group.add(this.snapRing);
    this.carrierRing = new THREE.Mesh(this.ringGeo, overlayMat('#ffffff', 0.8));
    this.carrierRing.scale.setScalar(1.25);
    this.carrierRing.renderOrder = 4;
    this.group.add(this.carrierRing);
    this.cueRing = new THREE.Mesh(this.ringGeo, overlayMat('#ffffff', 0));
    this.cueRing.renderOrder = 4;
    this.cueRing.visible = false;
    this.group.add(this.cueRing);
  }

  /** Big hits, drags and gang tackles on or off (the Next gameplay master switch), from the next line-up. */
  setNextContacts(on: boolean): void {
    this.contactPick = withNextWhistle(on);
    this.contacts.usePick(this.contactPick);
  }

  /** A dead ball for `Contacts`: the engine's spot and each side's goal line (the offense attacks the far one), world m. */
  private deadBall(pos: { x: number; y: number }): DeadBall {
    const spot = this.w(pos), far = this.w({ x: 0, y: this.size.totalYds - this.endZoneYds }).z, near = this.w({ x: 0, y: this.endZoneYds }).z;
    const dir: 1 | -1 = far >= near ? 1 : -1;
    return { spot: { x: spot.x, z: spot.z }, goal: { offense: { z: far, dir }, defense: { z: near, dir: dir === 1 ? -1 : 1 } } };
  }

  private newContacts(kit: PlayerKit): Contacts {
    const c = new Contacts(kit, this.contactPick);
    c.scaleOf = (id) => this.figures.get(id)?.fig.scale ?? 1;
    return c;
  }

  private makeTeams(kit: PlayerKit = this.kit): [unknown, unknown] {
    const look = (i: 0 | 1) => ({ uniform: resolveUniform(this.sides[i], this.sets[i]), team: this.sides[i] });
    return [kit.team(look(0)), kit.team(look(1))];
  }

  /**
   * The detail `p` is built at when he lines up: his detail at the last line-up if he was on the field, else the one
   * the last frame's camera would draw him at where the view stands him, else `lean.fallbackDetail`.
   */
  lineUpDetail(p: RenderView['players'][number], offense: Team = this.last?.offense ?? this.offense): FigureDetail {
    const was = this.lastDetail.get(p.id);
    if (was) return was;
    const L = this.lastLens;
    if (!L.seen) return this.lean.fallbackDetail;
    const cfg = this.detailCfg, q = toWorld(p.pos, 0, offense, this.size, this.yardM);
    const dist = Math.hypot(q.x - L.x, cfg.heightM / 2 - L.y, q.z - L.z);
    return wantedDetail(screenShare(cfg.heightM, dist, L.fovDeg), null, cfg);
  }

  /** The detail most men on the field are drawn at now, or wait to be (ties: the coarser); null: none picked yet. */
  commonDetail(): FigureDetail | null {
    let best: FigureDetail | null = null, most = 0;
    for (const d of FIGURE_DETAILS) {
      let n = 0;
      for (const f of this.figures.values()) if ((this.levelRest > 0 ? f.want ?? f.detail : f.detail) === d) n++;
      if (n > 0 && n >= most) {
        best = d;
        most = n;
      }
    }
    return best;
  }

  private last: { view: RenderView; offense: Team; numbers: Record<string, number>; bodies: Record<string, FigureBody>; looks: Record<string, FigureLook> } | null = null;

  /**
   * Swap the players' kit (the real gear once it has loaded). `rebuild`: the current play's players are rebuilt in it
   * now; false leaves them as they are until the next `setPlay` (the screen swaps between plays). `teams`: the kit's
   * teams from `warmJobs`, so their caches carry over.
   */
  useKit(kit: PlayerKit, rebuild = true, teams?: [unknown, unknown]): void {
    for (const f of this.figures.values()) {
      f.fig.dispose();
      f.toy?.dispose();
      f.shadow.removeFromParent();
    }
    this.figures.clear();
    if (this.teams) for (const t of this.teams) this.kit.disposeTeam(t);
    this.kit = kit;
    this.contacts = this.newContacts(kit);
    this.teams = teams ?? this.makeTeams();
    if (rebuild && this.last) this.setPlay(this.last.view, this.last.offense, this.last.numbers, this.last.bodies, this.last.looks);
  }

  /**
   * The slow part of building the current play's players in `kit`, one job per player (src/game/warm.ts runs them in
   * slices between frames), and the kit's teams to hand `useKit` after. A kit with nothing to warm gives no jobs.
   */
  warmJobs(kit: PlayerKit): { jobs: (() => void)[]; teams: [unknown, unknown] } {
    const teams = this.makeTeams(kit);
    const last = this.last;
    if (!kit.warm || !last) return { jobs: [], teams };
    // Each at the detail he will be drawn at when the kit comes in (read when the job runs: the camera has settled by then).
    const opts = (p: RenderView['players'][number], i: number): PlayerOptions => ({ ...this.optionsOf(p, i, last.offense, last.numbers, last.bodies, last.looks), detail: this.lineUpDetail(p, last.offense) });
    return { jobs: last.view.players.flatMap((p, i) => warmSteps(kit, () => teams[this.teamOf(p, last.offense)], () => opts(p, i), this.splitWarm, !!this.solid)), teams };
  }

  /**
   * A change of possession's pre-build (src/game/warm.ts `LEAN_WARM.incoming`): one job per body in `list`, each
   * sewing that body's gear at `detail` (default: the detail most men are drawn at now) into the current kit's cache
   * for its team's uniform, so the turnover line-up reads it instead of building it. The list's bodies always carry a
   * position, which `figureBody` reads before the role, and the gear doesn't depend on the jersey's number, skin or
   * bulk: the options below give the very cache key `player` will use. A kit with nothing to warm gives no jobs.
   */
  incomingJobs(list: readonly WarmBody[], detail: FigureDetail | null = null): (() => void)[] {
    const kit = this.kit, teams = this.teams;
    if (!kit.warm || !teams) return [];
    const d = detail ?? this.commonDetail() ?? this.lean.fallbackDetail;
    if (this.preBuilt.teams !== teams) this.preBuilt = { teams, keys: new Set() };
    const done = this.preBuilt.keys;
    return list.flatMap((w) => {
      // Built in an earlier pause: nothing left to do for him.
      const key = `${w.team}|${w.body.heightIn}|${w.body.weightLb}|${w.body.position}|${d}|${this.everySize}|${!!this.solid}`;
      if (done.has(key)) return [];
      const steps = warmSteps(kit, () => teams[w.team], () => ({ role: 'OL', number: w.number, skin: SKIN_TONES[0]!, bulk: 0, body: w.body, detail: d, ...(this.everySize ? { everySize: true } : {}) }), this.splitWarm, !!this.solid);
      const last = steps.pop()!;
      return [...steps, () => { last(); done.add(key); }];
    });
  }

  /** The team on the ball in the play on the field (0 before any). */
  offenseNow(): Team {
    return this.last?.offense ?? 0;
  }

  /**
   * Compile the kit's shaders before its players are shown: one figure of each side's (its gear already warm) built off
   * the field and handed to `compile` (the renderer's `compileAsync` with the scene's lights, which links the programs
   * in parallel where the browser can), then disposed. Without it the first frame after the swap linked them all at once.
   */
  async precompile(kit: PlayerKit, teams: [unknown, unknown], compile: (o: unknown) => Promise<unknown>): Promise<void> {
    const last = this.last;
    if (!last) return;
    const g = new THREE.Group();
    const figs: PlayerFigure[] = [];
    const own: { mesh: any; material: any }[] = [];
    for (const team of [0, 1] as const) {
      const i = last.view.players.findIndex((p) => this.teamOf(p, last.offense) === team);
      const p = last.view.players[i];
      if (!p) continue;
      const fig = kit.player(teams[team], { ...this.optionsOf(p, i, last.offense, last.numbers, last.bodies, last.looks), detail: this.lineUpDetail(p, last.offense) });
      figs.push(fig);
      // In the paint he will wear: the toy look's plastic needs shaders of its own.
      const paint = this.paintOf(p);
      if (paint) {
        fig.root.traverse((mesh: any) => { if (mesh.isMesh) own.push({ mesh, material: mesh.material }); });
        this.heldPaint.push(paintSolid(fig.root, paint));
      }
      g.add(fig.root);
      // Every built level shown, so their shaders link now, not on first use (lazy levels: the one he is drawn at).
      for (const p of fig.detail?.parts ?? []) p.visible = true;
    }
    try {
      await compile(g);
    } finally {
      // Their own materials back first: a figure disposes what its meshes wear, and the paint must outlive it.
      for (const o of own) o.mesh.material = o.material;
      for (const f of figs) f.dispose();
    }
  }

  private teamOf(p: RenderView['players'][number], offense: Team): Team {
    return p.side === 'offense' ? offense : offense === 0 ? 1 : 0;
  }

  /** How player `p` (the `i`th in the view) is built: his role, jersey, skin tone (his own when known), bulk, body and look. */
  private optionsOf(p: RenderView['players'][number], i: number, offense: Team, numbers: Record<string, number>, bodies: Record<string, FigureBody>, looks: Record<string, FigureLook>): PlayerOptions {
    const team = this.teamOf(p, offense);
    const look = looks[p.id];
    return {
      role: p.role,
      number: numbers[p.id] ?? jerseyNumber(p.role, i + team * 11),
      skin: look?.skin ?? SKIN_TONES[(i * 5 + team * 3 + this.sides[team].seed) % SKIN_TONES.length]!,
      bulk: p.role === 'OL' || p.role === 'DL' ? 1 : p.role === 'TE' || p.role === 'LB' ? 0.45 : 0,
      ...(bodies[p.id] ? { body: bodies[p.id], ...(this.everySize ? { everySize: true } : {}) } : {}),
      ...(look ? { look } : {}),
      ...(p.id === this.closeId ? { closeFace: true } : {}),
      ...(this.movement ? { movement: true } : {}),
    };
  }

  /**
   * One man on the field: his figure, shadow and (toy look) paint, built for the play in `last` and added to the scene,
   * at `detail` (default: `lineUpDetail`, the detail he is drawn at).
   */
  private buildFigure(p: RenderView['players'][number], i: number, detail?: FigureDetail): Figure {
    const { offense, numbers, bodies, looks } = this.last!;
    const team: Team = this.teamOf(p, offense);
    const opts = this.dressable(p, team, this.optionsOf(p, i, offense, numbers, bodies, looks));
    const d = this.readyDetail(detail ?? this.lineUpDetail(p, offense), team, opts);
    const fig = this.kit.player(this.teams![team], { ...opts, detail: d });
    const paint = this.paintOf(p, offense);
    const toy = paint ? paintSolid(fig.root, paint) : null;
    if (toy && fig.detail?.sets) drawAsOne(fig.detail.sets, toy);
    trimShadows(fig.root, this.skinnedDepth);
    giveBounds(fig.root);
    this.group.add(fig.root);
    const shadow = new THREE.Mesh(this.shadowGeo, this.blobMat(this.m.shadow));
    shadow.scale.setScalar(this.m.shadow.radiusM * 2 * shadowSize(fig));
    this.group.add(shadow);
    return { fig, shadow, last: null, speed: 0, toy, detail: fig.detail ? d : null, ask: fig.detail ? { share: 0, prev: null, tris: fig.detail.tris } : null, want: null, sewn: this.kit.ready && !opts.closeFace ? (x) => this.kit.ready!(this.teams![team], opts, x) : null };
  }

  /**
   * His options as he can be built now. A line-up builds `buildAtLineUp` new bodies; past that, a man whose own isn't
   * built wears the closest of his kind that is, until his own is, and his own goes on the list (`takeBorrowed`): a
   * turnover in the first plays brought on 22 men nobody had built, 1.3 s in one frame headless.
   */
  private dressable(p: RenderView['players'][number], team: Team, opts: PlayerOptions): PlayerOptions {
    const kit = this.kit, t = this.teams![team];
    if (!opts.body || opts.closeFace || !kit.ready || !kit.closestBuilt || this.buildAtLineUp === Infinity) return opts;
    if (!(this.redrawing && this.lent.has(p.id)) && FIGURE_DETAILS.some((x) => kit.ready!(t, opts, x))) return opts;
    // Drawn again as he stands (a highlight, a new paint): the body he has.
    const has = this.lent.get(p.id);
    if (has) return { ...opts, body: has };
    if (this.redrawing) return opts;
    if (this.builtNow < this.buildAtLineUp) {
      this.builtNow++;
      return opts;
    }
    // Where most men are drawn there are the most bodies to choose from.
    for (const x of [this.lineUpLevel, ...FIGURE_DETAILS]) {
      const body = kit.closestBuilt(t, opts, x);
      if (!body || !kit.ready(t, { ...opts, body }, x)) continue;
      this.borrowed.push({ team, id: p.id, number: opts.number, body: opts.body });
      this.lent.set(p.id, body);
      return { ...opts, body };
    }
    return opts;
  }

  /** The men lined up in a borrowed body since the last call: their own are to be built (`incomingJobs`) for the next line-up. */
  takeBorrowed(): WarmBody[] {
    return this.borrowed.splice(0);
  }

  /** `d`, or while levels are built one at a time the finest coarser one whose gear is already sewn (none: `far`): `pickDetail` brings him up. */
  private readyDetail(d: FigureDetail, team: Team, opts: PlayerOptions): FigureDetail {
    const kit = this.kit;
    if (!(this.levelRest > 0) || !kit.ready || opts.closeFace) return d;
    return FIGURE_DETAILS.slice(FIGURE_DETAILS.indexOf(d)).find((x) => kit.ready!(this.teams![team], opts, x)) ?? 'far';
  }

  /** The solid colour `p` is painted under the look in force; null: his uniform. */
  private paintOf(p: RenderView['players'][number], offense: Team = this.last?.offense ?? this.offense): string | null {
    const s = this.solid;
    return !s || this.unpainted.has(p.id) ? null : 'team' in s ? s.team[this.teamOf(p, offense)] : s[p.side];
  }

  /** Paint `precompile` linked shaders with: kept, because three drops a shader with the last material that uses it. */
  private readonly heldPaint: { dispose(): void }[] = [];

  /** The man built with his face (a replay's close look), by player id; null: nobody. */
  private closeId: string | null = null;

  /** Build `id`'s face (null: nobody's); the play on the field is redrawn when it changes. */
  setCloseFace(id: string | null): void {
    if (id === this.closeId) return;
    const was = this.closeId;
    this.closeId = id;
    // Only the man whose build changes is rebuilt (the others' figures, gear and faces are untouched).
    // A build that throws leaves the figures as they were and the choice as it was, and the error goes on up.
    try {
      for (const who of [was, id]) if (who) this.rebuildFigure(who);
    } catch (e) {
      this.closeId = was;
      throw e;
    }
  }

  /** `id`'s figure built again (his options changed), in place; his shadow and paint with it. Not on the field: nothing. */
  rebuildFigure(id: string): void {
    const old = this.figures.get(id), last = this.last;
    if (!old || !last || !this.teams) return;
    const i = last.view.players.findIndex((p) => p.id === id);
    // The new man first: if his build throws, the old one (root, shadow, map entry) is still there, untouched.
    const built = this.buildFigure(last.view.players[i]!, i, old.detail ?? undefined);
    old.fig.dispose();
    old.toy?.dispose();
    old.shadow.removeFromParent();
    this.figures.set(id, built);
    this.prewarmLevels();
  }

  /** Where the ball is drawn now, scene metres. */
  ballAt(): { x: number; y: number; z: number } { return this.ball.position; }

  private readonly spreadOut = { x: 0, z: 0, r: 0 };
  /** The middle of the men on the field and how far the farthest stands from it, scene metres (the shadow map's fit, `Stage.focusShadows`). One object, reused. */
  spread(): { x: number; z: number; r: number } {
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const f of this.figures.values()) {
      const p = f.fig.root.position;
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.z < minZ) minZ = p.z;
      if (p.z > maxZ) maxZ = p.z;
    }
    const o = this.spreadOut;
    if (minX > maxX) { o.x = o.z = o.r = 0; return o; }
    o.x = (minX + maxX) / 2;
    o.z = (minZ + maxZ) / 2;
    o.r = Math.hypot(maxX - minX, maxZ - minZ) / 2;
    return o;
  }

  /** Where `id` stands now (scene metres) and the way he faces (his root's yaw); null when he isn't on the field. */
  /** The action a figure is playing now, as its kit names it (dev: looking at the graphics). */
  playingOf(id: string): string | null {
    return this.figures.get(id)?.fig.playing?.() ?? null;
  }

  standOf(id: string): { x: number; z: number; heading: number } | null {
    const f = this.figures.get(id);
    return f ? { x: f.fig.root.position.x, z: f.fig.root.position.z, heading: f.fig.root.rotation.y } : null;
  }

  /** Turn Next gameplay's Movement on or off (from the next frame). */
  setMovement(on: boolean): void {
    if (on === this.movement) return;
    this.movement = on;
    if (on) this.kit.movement?.(); // while the settings sheet is up, not at the next line-up
    this.moveDraw.clear();
    this.acts.clear();
  }

  /** `p`'s way of moving this frame (Movement on): his facing and lean, from the velocity he is drawn moving at this tick and what he watches. */
  private drawnMove(a: RenderView['players'][number], p: RenderView['players'][number], prev: RenderView, curr: RenderView, alpha: number, dtS: number): MoveDrawState {
    const ahead = lerpAngle(shownFacing(a, prev), shownFacing(p, curr), alpha), was = this.moveDraw.get(p.id), acts = this.acts.get(p.id), thrown = acts && throwWatch(acts);
    // Lined up, or after the whistle: as he is.
    const next = curr.phase === 'presnap' || !was ? newMoveDraw(ahead) : curr.phase === 'resolved' ? was
      : stepMoveDraw(was, { pos: p.pos, vel: { x: p.vel.x * this.yardM, y: p.vel.y * this.yardM }, ahead, watch: thrown ?? watchOf(p, curr) }, dtS);
    this.moveDraw.set(p.id, next);
    return next;
  }

  /** `p`'s moments this frame (Movement on): a plant, a brake, a throw or a catch's finish, and whether he drives out or chops his feet. */
  private stepActs(p: RenderView['players'][number], curr: RenderView, mv: MoveDrawState, loose: boolean, timeMs: number, dtS: number): ActShown {
    const y = this.yardM, live = curr.phase === 'live';
    const st = stepActs(this.acts.get(p.id) ?? newActs(), {
      id: p.id, action: p.action, vel: { x: p.vel.x * y, y: p.vel.y * y }, facing: mv.facing, pos: p.pos, widthYds: this.size.widthYds, tick: curr.tick, timeMs, events: curr.events, way: mv.way,
      ball: curr.ball.status === 'inFlight' ? curr.ball.pos : null,
      free: live && loose && p.action !== 'engaged' && p.action !== 'block' && !isPasser(p, curr),
    }, dtS);
    this.acts.set(p.id, st);
    const c = DEFAULT_ACTS.chop, has = live && p.side === 'defense' && st.speed < c.mps ? curr.players.find((x) => x.id === curr.ball.carrierId) : undefined;
    return { act: st.act, fresh: st.fresh, driving: st.driving && live, settled: st.stillS >= DEFAULT_ACTS.pivot.afterS, pivoting: st.pivoting && live, passer: live && isPasser(p, curr), waiting: curr.phase === 'presnap' && p.side === 'defense' && p.role !== 'DL', chopping: !!has && curr.carry && Math.hypot(has.pos.x - p.pos.x, has.pos.y - p.pos.y) < c.yds };
  }

  /** Where `p` looks (world m): the ball in the air, the man who has it, or the rusher he sets for (`lookOf`); null: where his clip does. */
  private lookAt(p: RenderView['players'][number], prev: RenderView, curr: RenderView, alpha: number): { x: number; y: number; z: number } | null {
    const at = lookOf(p, curr);
    if (!at) return null;
    const b = curr.ball, air = at === 'ball';
    const q = air ? this.w({ x: lerp(prev.ball.pos.x, b.pos.x, alpha), y: lerp(prev.ball.pos.y, b.pos.y, alpha) }, lerp(prev.ball.height, b.height, alpha)) : this.w(at, DEFAULT_LOOK_YDS);
    return { x: q.x, y: q.y, z: q.z };
  }

  /** Paint each side (or each team) one solid color (the toy-soldier look), or put the uniforms back (null); the play on the field is redrawn. */
  setSolid(colours: FigurePaint): void {
    this.solid = colours && ('team' in colours || colours.offense || colours.defense) ? colours : null;
    if (this.last) this.redraw();
  }

  /** The play on the field built again as it stands: the same men in the same bodies. */
  private redraw(): void {
    const l = this.last!;
    this.redrawing = true;
    try {
      this.setPlay(l.view, l.offense, l.numbers, l.bodies, l.looks);
    } finally {
      this.redrawing = false;
    }
  }

  /** Who keeps his uniform under a painted look (by player id); the play on the field is redrawn when it changes. */
  setUnpainted(ids: ReadonlySet<string>, redraw = true): void {
    const same = ids.size === this.unpainted.size && [...ids].every((i) => this.unpainted.has(i));
    if (same) return;
    this.unpainted = new Set(ids);
    if (redraw && this.last && this.solid) this.redraw();
  }

  /** A blob under a player or the ball: a dark shadow, or a soft pool of light when the look gives it a color. */
  private blobMat(b: { opacity: number; color?: string | null }): any {
    return b.color
      ? new THREE.MeshBasicMaterial({ map: this.glowTex, transparent: true, opacity: b.opacity, depthWrite: false, toneMapped: false, color: new THREE.Color(b.color) })
      : new THREE.MeshBasicMaterial({ map: this.shadowTex, transparent: true, opacity: b.opacity, depthWrite: false, color: 0x000000 });
  }

  /**
   * The field look's marks (src/game/field_look.ts): the ball, the lines, the blobs and the lit receiver, at once. The
   * figures' paint is `setSolid`'s.
   */
  setLook(look: FieldLook): void {
    this.fieldLook = look;
    this.fx?.setLook(look);
    this.m = lookMarks(this.baseMarks, look);
    const [leather, lace] = this.ball.children;
    leather?.material.color.set(this.m.ball.color);
    lace?.material.color.set(this.m.ball.lace);
    this.los.material.color.set(this.m.losColor);
    this.gain.material.color.set(this.m.gainColor);
    this.ballShadow.material.dispose();
    this.ballShadow.material = this.blobMat(this.m.ballShadow);
    for (const f of this.figures.values()) {
      f.shadow.material.dispose();
      f.shadow.material = this.blobMat(this.m.shadow);
    }
  }

  private w(p: Vec, hYds = 0) {
    return toWorld(p, hYds, this.offense, this.size, this.yardM);
  }

  /**
   * A new play: the players for its two sides (offense = `offense`'s uniform). `numbers`: jersey per player id (franchise
   * rosters); others get a made-up one. `bodies`: each player's body (`figureBodiesOf`: what the engine plays this snap
   * with); others keep their role's neutral build. `looks`: who each is and his own skin (`figureLooksOf`); others keep
   * a seeded stand-in tone.
   */
  setPlay(view: RenderView, offense: Team, numbers: Record<string, number> = {}, bodies: Record<string, FigureBody> = {}, looks: Record<string, FigureLook> = {}): void {
    this.offense = offense;
    this.last = { view, offense, numbers, bodies, looks };
    if (!this.redrawing) {
      this.builtNow = 0;
      this.borrowed.length = 0;
      this.lent.clear();
      this.lineUpLevel = this.commonDetail() ?? this.lean.fallbackDetail;
    }
    // Who was on the field keeps the detail he was drawn at (a level he has, so nothing new is built for him).
    if (this.figures.size) {
      this.lastDetail.clear();
      for (const [id, f] of this.figures) if (f.detail) this.lastDetail.set(id, this.levelRest > 0 ? f.want ?? f.detail : f.detail);
    }
    for (const f of this.figures.values()) {
      f.fig.dispose();
      f.toy?.dispose();
      f.shadow.removeFromParent();
    }
    this.figures.clear();
    this.moveDraw.clear();
    this.acts.clear();
    this.contacts.reset();
    this.fx?.newPlay();
    if (!this.teams) return;
    view.players.forEach((p, i) => this.figures.set(p.id, this.buildFigure(p, i)));
    this.routeKey = '';
    this.prewarmLevels();
  }

  /** Who is on the field, as `setPlay` was told: kept with a snap to show it again later. */
  cast(): FieldCast | null {
    const l = this.last;
    return l && { offense: l.offense, numbers: l.numbers, bodies: l.bodies, looks: l.looks };
  }

  /**
   * The snap on the field again from `view` (./presentation/quick_replay.ts): the same men in the same bodies and
   * numbers, on their feet, with no contact under way; or an earlier snap's (`cast`). Whose ball it is, or null when no
   * play has been set.
   */
  replayFrom(view: RenderView, l: FieldCast | null = this.last): Team | null {
    if (!l) return null;
    this.setPlay(view, l.offense, l.numbers, l.bodies, l.looks);
    return l.offense;
  }

  /**
   * Every player drawn `dyYds` back down the field at once (Oklahoma Run moving its drawing on during a long run,
   * src/game/oklahoma.ts `carryShift`): where each was last shown moves with him, so the jump reads as no motion.
   */
  shiftDrawn(dyYds: number): void {
    const a = this.w({ x: 0, y: 0 }), b = this.w({ x: 0, y: dyYds });
    const dx = b.x - a.x, dz = b.z - a.z;
    for (const f of this.figures.values()) {
      f.fig.root.position.x -= dx;
      f.fig.root.position.z -= dz;
      if (f.last) f.last = { x: f.last.x - dx, z: f.last.z - dz };
    }
    this.contacts.shift(dx, dz);
    this.fx?.shift(-dx, -dz);
  }

  /** Field effects on (made for this look) or off (null: gone, marks and all). */
  setFx(make: ((look: FieldLook) => FieldFx) | null): void {
    this.fx?.dispose();
    this.fx = make ? make(this.fieldLook) : null;
  }

  /** The men as drawn, for the field effects: where each is shown, and the sim's velocity for him, world m/s. */
  private drawFx(curr: RenderView, dtS: number): void {
    if (!this.fx) return;
    const o = this.w({ x: 0, y: 0 }), bodies = this.last?.bodies;
    const men = curr.players.flatMap((p) => {
      const f = this.figures.get(p.id);
      if (!f) return [];
      const v = this.w(p.vel), weightLb = bodies?.[p.id]?.weightLb;
      return [{ id: p.id, x: f.fig.root.position.x, z: f.fig.root.position.z, vx: v.x - o.x, vz: v.z - o.z, ...(weightLb === undefined ? {} : { weightLb }) }];
    });
    this.fx.frame({ view: curr, men, dtS });
  }

  /** Seconds of animation until the whistle's tackle or pile has played out (`Contacts.endingLeftS`): 0 when none plays. */
  endingLeftS(): number {
    return this.contacts.endingLeftS();
  }

  /** Where each player is on screen (CSS px), for taps. */
  screenOf(camera: any, view: RenderView, ids: readonly string[], w: number, h: number): { id: string; at: Vec }[] {
    const v = new THREE.Vector3();
    return view.players
      .filter((p) => ids.includes(p.id))
      .map((p) => {
        const q = this.w(p.pos, this.heightOf(p.id));
        v.set(q.x, q.y, q.z).project(camera);
        return { id: p.id, at: { x: ((v.x + 1) / 2) * w, y: ((1 - v.y) / 2) * h } };
      });
  }

  /** How tall `id` is drawn against an ordinary man (1 unless he is drawn at his true size, `everySize`). */
  heightOf(id: string): number {
    const f = this.figures.get(id);
    return f ? heightSize(f.fig) : 1;
  }

  /** A field point (the offense's frame, yards; `heightYds` up) on screen, CSS px, and whether it's behind the camera (edge pointers). */
  screenPoint(camera: any, pos: Vec, heightYds: number, w: number, h: number): { at: Vec; behind: boolean } {
    const q = this.w(pos, heightYds);
    const v = new THREE.Vector3(q.x, q.y, q.z).project(camera);
    return ndcToScreen(v, w, h);
  }

  /**
   * The energy bars (src/game/next/energy_bar.ts) over the men in `energy` (0 to 1 by player id), `w` x `h` the field's
   * box in CSS px, `controls` what you can tap there (no bar goes on them). Call each frame once the camera stands where it will be drawn from: the bars face it.
   * `opacity`: how solid (`barOpacity`).
   */
  drawEnergy(camera: any, energy: Readonly<Record<string, number>>, w: number, h: number, controls: readonly KeepClear[] = [], opacity?: number): void {
    if (energy === NO_ENERGY && !this.bars) return;
    this.bars ??= new EnergyBars(this.group, this.yardM);
    this.bars.draw(camera, energy, (id) => {
      const f = this.figures.get(id);
      return f ? { x: f.fig.root.position.x, z: f.fig.root.position.z, tall: heightSize(f.fig) } : null;
    }, this.ball.visible ? this.ball.position : null, w, h, controls, opacity);
  }

  /** A field spot (yards, the offense's frame as the view has it) on screen, CSS px (the ghost finger's glowing dot). */
  screenAt(camera: any, at: Vec, w: number, h: number): Vec {
    const q = this.w(at, 1);
    const v = new THREE.Vector3(q.x, q.y, q.z).project(camera);
    return { x: ((v.x + 1) / 2) * w, y: ((1 - v.y) / 2) * h };
  }

  private setRoutes(o: Overlay): void {
    const key = o.routes.map((r) => `${r.id}:${r.points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(';')}`).join('|') + `|${o.selectedId}`;
    if (key === this.routeKey) return;
    this.routeKey = key;
    for (const r of this.routes) {
      r.geometry.dispose();
      r.material.dispose();
      r.removeFromParent();
    }
    this.routes = o.routes.map((r) => {
      const pts = r.points.map((p) => this.w(p));
      const width = this.m.routeWidthM * (o.selectedId === r.id ? 1.6 : 1);
      const mesh = new THREE.Mesh(ribbon(pts, width, this.m.lift * 2, r.head ? this.m.arrowHeadM : undefined), overlayMat(o.tints[r.id] ?? '#ffffff', this.m.routeOpacity));
      mesh.renderOrder = 2;
      this.group.add(mesh);
      return mesh;
    });
  }

  /** Draw a frame: players and ball blended between two ticks, and the overlays. */
  frame(prev: RenderView, curr: RenderView, alpha: number, dtS: number, o: Overlay): void {
    // Bars are up only in a frame that asks for them (`drawEnergy`, after this): a kick never keeps the last snap's.
    this.bars?.clear();
    this.whoHad(curr);
    const byId = new Map(prev.players.map((p) => [p.id, p]));
    const live = curr.phase !== 'presnap';
    // Where the sim has each body this frame, and where each was shown last frame (a contact starts from what you saw).
    const sim = new Map<string, Root2>();
    const shown = new Map<string, Root2>();
    for (const p of curr.players) {
      const f = this.figures.get(p.id);
      if (!f) continue;
      const was = byId.get(p.id) ?? p;
      // Lined up somewhere new this tick (a drill tackler): he is there, not on his way.
      const a = Math.hypot(p.pos.x - was.pos.x, p.pos.y - was.pos.y) * this.yardM > DEFAULT_CONTACT_TIMING.teleportM ? p : was;
      const q = this.w({ x: lerp(a.pos.x, p.pos.x, alpha), y: lerp(a.pos.y, p.pos.y, alpha) });
      // Movement on: his own drawn facing (it keeps its state every frame); a throw the picture knows is coming still turns him to it.
      const lead = DEFAULT_MOTION_PICK.throwReadyS, aimA = aimFacing(a, prev, o.throwDue, lead), aimP = aimFacing(p, curr, o.throwDue, lead);
      const own = this.movement ? this.drawnMove(a, p, prev, curr, alpha, dtS).facing : null;
      const facing = own !== null && aimP === null ? own : lerpAngle(aimA ?? shownFacing(a, prev), aimP ?? shownFacing(p, curr), alpha);
      sim.set(p.id, { x: q.x, z: q.z, heading: yawOf(facing, this.offense) });
      shown.set(p.id, f.last ? { x: f.fig.root.position.x, z: f.fig.root.position.z, heading: f.fig.root.rotation.y } : sim.get(p.id)!);
    }
    // A whistle-ending pile lands where its clip puts it (the ball shows the spot at the next line-up, `lineUpBall`), kept
    // on the right side of the goal line near it (`ContactTimingConfig.goalLine`).
    const held = live ? this.contacts.update(curr, dtS, shown, sim, curr.ball.status === 'dead' ? this.deadBall(curr.ball.pos) : null) : new Map();
    for (const p of curr.players) {
      const f = this.figures.get(p.id);
      const s = sim.get(p.id);
      if (!f || !s) continue;
      const h = held.get(p.id);
      const r = h ? h.root : s;
      f.fig.root.position.set(r.x, 0, r.z);
      // Nobody snaps round in a tick: a man on his own feet turns through it (a pair's clip places its own two).
      f.fig.root.rotation.y = h || !f.last ? r.heading : turnToward(f.fig.root.rotation.y, r.heading, turnRate(p, curr) * dtS);
      const moved = f.last ? Math.hypot(r.x - f.last.x, r.z - f.last.z) : 0;
      f.last = { x: r.x, z: r.z };
      // A held body moves as the pair moves him (the planted-feet layer needs his real speed); else the sim's speed.
      const mv = this.movement ? this.moveDraw.get(p.id) : undefined;
      let speed = h ? (h.speed ?? heldSpeed(moved, dtS, f.speed, this.m.maxShownMps)) : Math.hypot(p.vel.x, p.vel.y) * this.yardM;
      // After the whistle the view stops: a runner winds down to a stand instead of running on in place.
      const dead = curr.phase === 'resolved';
      if (dead && !h) speed = f.speed * Math.exp(-dtS / this.m.whistleStopS);
      f.speed = speed;
      const move = o.move && o.move.carrierId === p.id ? o.move : null;
      const acts = mv && this.stepActs(p, curr, mv, !h?.force, lerp(prev.timeMs, curr.timeMs, alpha), dtS);
      const facing = shownFacing(p, curr);
      const along = Math.cos(facing) * p.vel.x + Math.sin(facing) * p.vel.y;
      f.fig.animate(
        {
          action: p.action, role: p.role, speedMps: speed, carrying: curr.ball.carrierId === p.id && live, move,
          id: p.id, side: p.side, playType: curr.playType, timeMs: curr.timeMs, tick: curr.tick, events: curr.events,
          dead, shifting: !live,
          backward: !h && along < -this.m.backwardShare * Math.hypot(p.vel.x, p.vel.y), eye: o.camera, force: h?.force ?? null, ...(h?.fade !== undefined ? { fade: h.fade } : {}),
          catchAt: catchMet(curr.events, p, f.fig.scale ?? 1) ?? catchPlace(curr, p),
          throwDueMs: o.throwDue?.atMs ?? null,
          ...(this.hasBall(p.id, curr) ? { ball: this.m.ball, nearMan: this.nearMan(p, curr, sim) } : {}),
          ...(mv ? { move3d: { way: mv.way, leanTo: mv.leanTo, acts: acts!, look: this.lookAt(p, prev, curr, alpha) } } : {}),
        },
        moved,
        dtS,
      );
      const cast = shadowSize(f.fig);
      f.shadow.position.set(r.x + 0.15 * cast, this.m.lift, r.z + 0.1 * cast);
    }
    this.drawFx(curr, dtS);
    this.pickDetail(o, curr.phase);
    if (o.throwDue) this.dueMs = o.throwDue.atMs;
    this.placeBall(prev, curr, alpha, o.snapMs, dtS);
    // A pump fake: the ball goes up in his throwing hand and comes back.
    const up = o.pump ? this.figures.get(o.pump.playerId)?.fig.hand?.('right') : null;
    if (up && o.pump) this.ball.position.lerp(up, o.pump.share);
    // Lines across the field.
    this.los.position.copy(this.w({ x: this.size.widthYds / 2, y: curr.losY }, this.m.lift / this.yardM));
    // No line to gain when it's goal to go: the goal line is the line.
    this.gain.visible = curr.firstDownY < this.size.totalYds - this.endZoneYds - 0.01;
    this.gain.position.copy(this.w({ x: this.size.widthYds / 2, y: curr.firstDownY }, this.m.lift / this.yardM));
    // Route lines, dissolving after the snap.
    this.setRoutes(o);
    const fade = o.snapMs === null ? 1 : Math.max(0, 1 - (curr.timeMs - o.snapMs) / this.m.routeFadeMs);
    for (const r of this.routes) {
      r.material.opacity = this.m.routeOpacity * fade;
      r.visible = fade > 0;
    }
    this.drawDots(o, curr);
    this.drawHoles(o);
    this.drawReads(o);
  }

  /**
   * Each figure's detail from how big he is drawn now (src/game/figure_detail.ts), all under one triangle budget. Reuses
   * its arrays: nothing allocated per frame. In `lean.holdLevelPhases` (a live snap) no level is built: a man whose
   * new detail isn't built keeps his (`set` refuses), and gets it after the whistle.
   */
  private pickDetail(o: Overlay, phase: string): void {
    const figs = this.detailFigs, asks = this.detailAsks;
    figs.length = 0;
    asks.length = 0;
    const c = o.camera, cfg = this.detailCfg, L = this.lastLens;
    L.x = c.x;
    L.y = c.y;
    L.z = c.z;
    L.fovDeg = o.lens.fovDeg;
    L.seen = true;
    const hold = this.lean.holdLevelPhases.includes(phase) ? NO_BUILD : undefined;
    for (const f of this.figures.values()) {
      if (!f.fig.detail || !f.ask) continue;
      const k = f.fig.scale ?? 1, at = f.fig.root.position;
      const dist = Math.hypot(at.x - c.x, (cfg.heightM * k) / 2 - c.y, at.z - c.z);
      f.ask.share = screenShare(cfg.heightM * k, dist, o.lens.fovDeg);
      f.ask.prev = f.detail;
      figs.push(f);
      asks.push(f.ask);
    }
    if (figs.length === 0) return;
    const picked = pickDetails(asks, o.lens.device, cfg, this.detailBuf);
    // One at a time (`levelRest`): men whose level is built take it now; of the rest, the biggest on screen has his built.
    const oneByOne = this.levelRest > 0;
    let quick = this.sewnAtOnce;
    let next = -1;
    this.levelWait--;
    for (let k = 0; k <= figs.length; k++) {
      const last = k === figs.length;
      if (last && (next < 0 || hold || this.levelWait > 0)) break;
      const i = last ? next : k;
      const f = figs[i]!, d = picked[i]!;
      f.want = d;
      if (d === f.detail) continue;
      // Waiting is for gear not sewn yet: a new figure of a body whose gear is there takes it now.
      const wait = oneByOne && !last && !(!hold && quick > 0 && f.sewn?.(d) && quick--);
      let to = d;
      if (perfRun('level', () => f.fig.detail!.set(d, wait ? NO_BUILD : hold)) === false) {
        if (next < 0 || f.ask!.share > figs[next]!.ask!.share) next = i;
        // Meanwhile the finest level in between that is there.
        const between = oneByOne ? FIGURE_DETAILS.slice(FIGURE_DETAILS.indexOf(d) + 1, FIGURE_DETAILS.indexOf(f.detail ?? 'far')).find((x) => f.fig.detail!.set(x, !hold && f.sewn?.(x) ? undefined : NO_BUILD) !== false) : undefined;
        if (!between) continue;
        to = between;
      }
      if (last) this.levelWait = this.levelRest;
      f.detail = to;
      trimShadows(f.fig.root, this.skinnedDepth);
      giveBounds(f.fig.root);
      // A level built since he was painted comes in his uniform: the toy look's paint goes on it too.
      if (f.toy) {
        const mat = f.toy;
        f.fig.root.traverse((o: any) => { if (o.isMesh && o.material !== mat) o.material = mat; });
        if (f.fig.detail?.sets) drawAsOne(f.fig.detail.sets, mat);
      }
    }
  }

  /**
   * Upload every level of the figures on the field to the GPU now (`warmDraw` draws the scene off screen with every
   * level shown), so a man switching level later (11 at once when a Tight carry shot zooms in) doesn't stall on first
   * draw. Only figures with a level mesh never drawn here are shown; none: nothing is drawn. Returns the ms it took.
   */
  prewarmLevels(): number {
    const draw = this.warmDraw;
    if (!draw) return 0;
    const fresh: { obj: any; was: boolean }[] = [];
    for (const f of this.figures.values()) {
      const parts = f.fig.detail?.parts;
      if (!parts) continue;
      let isNew = false;
      for (const p of parts) p.traverse?.((m: any) => { if (m.geometry && !this.warmed.has(warmKeyOf(m.geometry))) isNew = true; });
      if (isNew) for (const p of parts) fresh.push({ obj: p, was: p.visible });
    }
    if (fresh.length === 0) return 0;
    const t0 = performance.now();
    for (const x of fresh) x.obj.visible = true;
    try {
      draw();
    } finally {
      for (const x of fresh) {
        x.obj.visible = x.was;
        x.obj.traverse?.((m: any) => { if (m.geometry) this.warmed.add(warmKeyOf(m.geometry)); });
      }
    }
    this.lastPrewarmMs = performance.now() - t0;
    return this.lastPrewarmMs;
  }

  /** How many figures are drawn at each detail now, and their triangles (play-testing and the perf check). */
  detailCounts(): { counts: Record<FigureDetail, number>; tris: number } {
    const counts: Record<FigureDetail, number> = { close: 0, near: 0, mid: 0, far: 0 };
    let tris = 0;
    for (const f of this.figures.values()) {
      if (!f.detail) continue;
      counts[f.detail]++;
      tris += f.fig.detail?.tris[f.detail] ?? f.fig.detail?.tris.near ?? 0;
    }
    return { counts, tris };
  }

  /** How much a mark at `q` grows, seen from the camera. */
  private grow(q: { x: number; z: number }, o: Overlay): number {
    return markScale(Math.hypot(q.x - o.camera.x, o.camera.y, q.z - o.camera.z), this.m.sizing);
  }

  /** An incomplete pass still hopping (`src/game/next/bl_bounce.ts`), and for how long. */
  private bounce: { at: ReturnType<typeof deadBounce>; s: number } | null = null;

  /** The last flight drawn: how fast it was going, and when (sim ms). */
  private flew: { vel: Vec; timeMs: number } | null = null;

  /** The ball's shadow under it at `q` (world m): wider and fainter the higher it is. */
  private shadowUnder(q: { x: number; y: number; z: number }): void {
    const S = this.m.ballShadow, up = q.y;
    this.ballShadow.position.set(q.x, this.m.lift * 2, q.z);
    this.ballShadow.scale.setScalar(2 * (S.radiusM + S.perM * up));
    this.ballShadow.material.opacity = S.opacity / (1 + up * S.perM * 2);
  }

  /** Who held the ball last frame (null: nobody, it was loose or in the air), and the handoff being drawn: who gave it, and when (sim ms). */
  private heldBy: string | null = null;
  private given: { from: string; atMs: number } | null = null;
  /** A pass just thrown: who threw it, when, and how long his hand still has it (`ballOut`). */
  private thrown: { by: string; atMs: number; lagMs: number } | null = null;
  /** The last throw the screen said was coming (`Overlay.throwDue`): when. His wind-up was timed to it. */
  private dueMs: number | null = null;

  /** The pass in the air: its ground velocity (world m/s), and once it has hit the turf uncaught, how long ago (s). */
  private flight: { vx: number; vz: number } | null = null;
  private landedS: number | null = null;

  /** The last man who had it, while nothing has happened to it since (thrown, loose): a dead ball's view names nobody. */
  private had: { id: string; atMs: number } | null = null;

  /** Keep `had` for this frame's view. */
  private whoHad(v: RenderView): void {
    const b = v.ball;
    if (b.status === 'held' && b.carrierId && v.phase !== 'presnap') this.had = { id: b.carrierId, atMs: v.timeMs };
    else if (b.status !== 'dead' || b.loose || v.phase === 'presnap' || (this.had && v.timeMs < this.had.atMs)) this.had = null;
    if (b.status !== 'dead' || b.loose) return;
    // The play ended this tick, straight from his hands to dead: thrown away, spiked, lost, or caught and over at once.
    for (const e of v.events) {
      if (e.type === 'incomplete' || e.type === 'spike') this.had = null;
      else if (e.type === 'fumble') this.had = { id: e.recoveredById, atMs: v.timeMs };
      else if (e.type === 'interception') this.had = { id: e.defenderId, atMs: v.timeMs };
      else if (e.type === 'touchdown') this.had = { id: e.scorerId, atMs: v.timeMs };
      else if (e.type === 'catch') this.had = { id: e.receiverId, atMs: v.timeMs };
    }
    // A man down in a tackle with it is the surest word, unless the ball changed hands as he fell.
    const down = this.contacts.downedCarrier();
    if (this.had && down && !v.events.some((e) => e.type === 'fumble' || e.type === 'interception')) this.had.id = down;
    // A replay moved on past a throw or a fumble: the ball lies away from him.
    const him = this.had && v.players.find((p) => p.id === this.had!.id);
    if (him && Math.hypot(him.pos.x - b.pos.x, him.pos.y - b.pos.y) > this.m.deadWithYds) this.had = null;
  }

  /** Whether he has the ball in his arms this frame: carrying it, or it is dead with him (down, slid, over the line). */
  private hasBall(id: string, v: RenderView): boolean {
    const b = v.ball;
    if (v.phase === 'presnap' || b.loose) return false;
    return b.status === 'held' ? b.carrierId === id : b.status === 'dead' && this.had?.id === id;
  }

  /** The nearest man against the carrier, in the carrier's own frame (m): the ball goes in the arm away from him. */
  private nearMan(p: RenderView['players'][number], v: RenderView, at: Map<string, Root2>): { left: number; ahead: number } | null {
    const me = at.get(p.id)!;
    let best: { left: number; ahead: number } | null = null, near = Infinity;
    for (const q of v.players) {
      const r = q.side === p.side ? undefined : at.get(q.id);
      if (!r) continue;
      const dx = r.x - me.x, dz = r.z - me.z, d = Math.hypot(dx, dz);
      if (d < near) { near = d; best = { left: dx * Math.cos(me.heading) - dz * Math.sin(me.heading), ahead: dx * Math.sin(me.heading) + dz * Math.cos(me.heading) }; }
    }
    return best;
  }

  private placeBall(prev: RenderView, curr: RenderView, alpha: number, snapMs: number | null, dtS = 0): void {
    const b = curr.ball;
    if (!b.lively) this.bounce = null;
    const a = prev.ball;
    const nowMs = lerp(prev.timeMs, curr.timeMs, alpha);
    const holder = b.status === 'held' && curr.phase !== 'presnap' ? b.carrierId : null;
    if (holder && this.heldBy && holder !== this.heldBy) this.given = { from: this.heldBy, atMs: prev.timeMs };
    if (!holder || (this.given && nowMs < this.given.atMs)) this.given = null;
    // Thrown this tick: the frames from here ease the ball out of his hand (below).
    if (a.status === 'held' && a.carrierId && b.status === 'inFlight' && curr.events.some((e) => e.type === 'throw')) {
      const timed = this.dueMs !== null && Math.abs(this.dueMs - curr.timeMs) <= curr.timeMs - prev.timeMs;
      if (this.thrown?.atMs !== curr.timeMs) this.thrown = { by: a.carrierId, atMs: curr.timeMs, lagMs: timed ? 0 : throwLagMs() };
    } else if (b.status !== 'inFlight' || (this.thrown && nowMs < this.thrown.atMs - (curr.timeMs - prev.timeMs))) this.thrown = null;
    this.heldBy = holder;
    const carrier = b.status === 'held' ? curr.players.find((p) => p.id === b.carrierId) : undefined;
    // Dead with him (taken down, slid, over the line): it stays in his arm, where the kit holds it.
    const lying = b.status === 'dead' ? curr.players.find((p) => this.hasBall(p.id, curr)) : undefined;
    const still = lying ? this.figures.get(lying.id) : undefined;
    const keeps = still?.fig.held?.() || (still?.fig.held && still.fig.caught?.()) ? still : undefined;
    const fig = carrier ? this.figures.get(carrier.id) : keeps;
    this.ballShadow.visible = b.status === 'inFlight';
    // A carrier taken down in a pair: the ball goes down in his hand.
    const downed = this.contacts.downedCarrier();
    const hand = !keeps && downed && !b.loose && (b.status === 'dead' || b.carrierId === downed) ? this.figures.get(downed)?.fig.hand?.() : null;
    if (hand && curr.phase !== 'presnap') {
      this.ballShadow.visible = false;
      this.ball.position.set(hand.x, Math.max(this.m.ball.radiusM, hand.y), hand.z);
      return;
    }
    if (curr.phase === 'presnap') {
      this.flight = null;
      this.landedS = null;
      // On the ball, at the line, until the snap: the engine's spot (where the last play's dead ball was spotted).
      const q = this.w(lineUpBall(curr), this.m.ball.radiusM / this.yardM);
      this.ball.position.set(q.x, q.y, q.z);
      this.ball.rotation.set(0, this.offense === 0 ? 0 : Math.PI, 0);
      return;
    }
    if (fig && (b.status === 'held' || keeps)) {
      const snapT = snapMs === null ? Infinity : lerp(prev.timeMs, curr.timeMs, alpha) - snapMs;
      const root = fig.fig.root;
      const yaw = root.rotation.y;
      // The carry spot is the neutral body's: a bigger or smaller body carries it higher or lower, further out or in.
      // A figure that knows which arm has it (+1 his left: a body's +x) carries it on that side.
      const own = this.m.carry, side0 = fig.fig.ballSide ? Math.abs(own.side) * fig.fig.ballSide() : own.side;
      const { fwd, side, k, up } = carrySpot({ ...own, side: side0 }, fig.fig, this.m.ball.radiusM);
      // Held in his arm where the kit does that; else at the carry's spot.
      const arm = fig.fig.held?.();
      const hx = arm ? arm.at.x : root.position.x + (Math.sin(yaw) * fwd + Math.cos(yaw) * side) * k;
      const hz = arm ? arm.at.z : root.position.z + (Math.cos(yaw) * fwd - Math.sin(yaw) * side) * k;
      const hy = arm ? Math.max(this.m.ball.radiusM, arm.at.y) : up;
      if (snapT < 0) {
        // Between the last lined-up tick and the snap's the frames blend toward a state that already has it in his hands:
        // it is still on the line (it used to jump to his hip for those frames, then back for the snap's flight).
        const q = this.w(lineUpBall(prev), this.m.ball.radiusM / this.yardM);
        this.ball.position.set(q.x, q.y, q.z);
        this.ball.rotation.set(0, this.offense === 0 ? 0 : Math.PI, 0);
        return;
      }
      // Out in his hands (just caught, or the passer in the pocket), then into the tuck as his arm takes it there.
      const caught = fig.fig.caught?.();
      const tx = caught ? lerp(caught.at.x, hx, caught.tucked) : hx, ty = caught ? lerp(caught.at.y, hy, caught.tucked) : hy, tz = caught ? lerp(caught.at.z, hz, caught.tucked) : hz;
      if (snapT >= 0 && snapT < this.m.snapFlightMs) {
        const s = this.w({ x: curr.spotX, y: curr.losY });
        const t = snapT / this.m.snapFlightMs;
        this.ball.position.set(lerp(s.x, tx, t), lerp(0.3, ty, t) + Math.sin(t * Math.PI) * 0.3, lerp(s.z, tz, t));
      } else this.ball.position.set(tx, ty, tz);
      // Handed over: it crosses from the giver's hand to him, not in one frame.
      const share = this.given ? handOver(nowMs, this.given.atMs, this.m.handOverMs) : null;
      const giver = share === null ? undefined : this.figures.get(this.given!.from)?.fig, hand0 = giver?.hand?.(), arm0 = giver?.held?.();
      let from = hand0 && arm0 ? { x: lerp(hand0.x, arm0.at.x, arm0.grip), y: lerp(hand0.y, arm0.at.y, arm0.grip), z: lerp(hand0.z, arm0.at.z, arm0.grip) } : hand0;
      // Handed on as the snap is still coming back: from where the snap has got to, not already in the giver's hand.
      if (from && snapT >= 0 && snapT < this.m.snapFlightMs) {
        const s = this.w({ x: curr.spotX, y: curr.losY }), t = snapT / this.m.snapFlightMs;
        from = { x: lerp(s.x, from.x, t), y: lerp(0.3, from.y, t) + Math.sin(t * Math.PI) * 0.3, z: lerp(s.z, from.z, t) };
      }
      if (from && share !== null) this.ball.position.set(lerp(from.x, tx, share), lerp(from.y, ty, share), lerp(from.z, tz, share));
      this.ball.rotation.set(-0.5, yaw, 0);
      if (arm) this.ball.quaternion.slerp(arm.quat, arm.share * arm.grip);
      return;
    }
    const pos = { x: lerp(a.pos.x, b.pos.x, alpha), y: lerp(a.pos.y, b.pos.y, alpha) };
    const h = lerp(a.height, b.height, alpha);
    // An incomplete pass hops and rolls on from where it fell (`next.bl`), once its last tick of flight is drawn: the spot
    // and the play are the engine's, dead.
    if (a.status === 'inFlight' && curr.timeMs > prev.timeMs) {
      const s = (curr.timeMs - prev.timeMs) / 1000;
      this.flew = { vel: { x: (b.pos.x - a.pos.x) / s, y: (b.pos.y - a.pos.y) / s }, timeMs: curr.timeMs };
    }
    if (b.lively && !(a.status === 'inFlight' && alpha < 1)) {
      const fresh = this.flew && Math.abs(curr.timeMs - this.flew.timeMs) <= this.m.bounceFreshMs;
      this.bounce ??= { at: deadBounce(fresh ? this.flew!.vel : { x: 0, y: 0 }, curr.timeMs), s: 0 };
      const p = this.bounce.at(this.bounce.s);
      this.bounce.s += dtS;
      const q = this.w({ x: b.pos.x + p.dx, y: b.pos.y + p.dy }, p.height);
      this.ball.position.set(q.x, Math.max(this.m.ball.radiusM, q.y), q.z);
      if (p.moving) this.ball.rotation.set(this.bounce.s * 11, this.bounce.s * 7, 0);
      this.ballShadow.visible = p.height > 0;
      this.shadowUnder(q);
      return;
    }
    const q = this.w(pos, h);
    const from = this.ball.position.clone();
    this.ball.position.set(q.x, Math.max(this.m.ball.radiusM, q.y), q.z);
    // Out of his hand: it stays in the throwing hand until the arm lets go, then eases onto the flight the game gave it.
    const out = this.thrown ? ballOut(Math.max(0, nowMs - this.thrown.atMs), this.thrown.lagMs, this.m.throwOutMs) : null;
    const thrower = out === null ? undefined : this.figures.get(this.thrown!.by)?.fig;
    const arm = thrower?.playing?.() === 'throw' ? thrower.caught?.()?.at : undefined;
    if (arm && out !== null) this.ball.position.set(lerp(arm.x, q.x, out), lerp(arm.y, Math.max(this.m.ball.radiusM, q.y), out), lerp(arm.z, q.z, out));
    // A pass that hit the turf hops on along its flight and comes to rest (`ballBounce`); anything else: no bounce.
    if (b.status === 'inFlight' && a.status === 'inFlight' && curr.timeMs > prev.timeMs) {
      const p0 = this.w(a.pos), p1 = this.w(b.pos), s = (curr.timeMs - prev.timeMs) / 1000;
      this.flight = { vx: (p1.x - p0.x) / s, vz: (p1.z - p0.z) / s };
    }
    if (b.status === 'dead' && b.carrierId === null && this.flight) {
      // The tick it comes down in, it is still coming down (the frames blend to its landing).
      if (a.status === 'inFlight') this.landedS = 0;
      else {
        this.landedS = (this.landedS ?? 0) + dtS;
        const mps = Math.hypot(this.flight.vx, this.flight.vz);
        const hop = ballBounce(this.landedS, mps);
        if (mps > 1e-6) this.ball.position.set(q.x + (this.flight.vx / mps) * hop.along, this.m.ball.radiusM + hop.up, q.z + (this.flight.vz / mps) * hop.along);
        this.ball.rotation.set(hop.spin, Math.atan2(this.flight.vx, this.flight.vz), 0);
        return;
      }
    } else if (b.status !== 'inFlight') { this.flight = null; this.landedS = null; }
    if (b.status === 'inFlight' && this.movement) this.leaveHand();
    if (b.status === 'inFlight') {
      const d = this.ball.position.clone().sub(from);
      // A loose ball tumbles; a pass flies nose first.
      if (b.loose) this.ball.rotation.set(curr.timeMs / 90, curr.timeMs / 140, 0);
      else if (d.lengthSq() > 1e-6) this.ball.lookAt(this.ball.position.clone().add(d));
      this.shadowUnder(q);
    } else this.ball.rotation.set(0, this.ball.rotation.y, Math.PI / 2);
  }

  /** The ball just thrown leaves with the thrower's hand (Movement on): the sim has it away the moment the throw starts. */
  private leaveHand(): void {
    for (const [id, a] of this.acts) {
      const w = a.act?.name.startsWith('throw_') ? inThrowHand(a.act.t) : 0;
      const at = w > 0 ? this.figures.get(id)?.fig.throwHand?.() : null;
      if (at) this.ball.position.lerp(at, w);
    }
  }

  /** The run guide: a dot per hole point, faded by its opacity (the run level's guide), none when there are none. */
  private drawHoles(o: Overlay): void {
    const holes = o.holes ?? [];
    while (this.holeMeshes.length < holes.length) {
      const m = new THREE.Mesh(this.dotGeo, overlayMat('#ffffff', 0.5));
      m.renderOrder = 3;
      this.group.add(m);
      this.holeMeshes.push(m);
    }
    holes.forEach((h, i) => {
      const m = this.holeMeshes[i];
      const q = this.w(h.at, (this.m.lift * 3) / this.yardM);
      m.position.set(q.x, q.y, q.z);
      m.scale.setScalar(this.grow(q, o));
      m.material.opacity = this.m.dotLook.disc[1] * h.opacity;
      m.visible = true;
    });
    for (let i = holes.length; i < this.holeMeshes.length; i++) this.holeMeshes[i].visible = false;
  }

  private drawReads(o: Overlay): void {
    if (o.reads) this.reads ??= new ReadMarks(this.group, this.m.dotRadiusM, this.m.lift);
    if (!this.reads) return;
    this.reads.draw(o.reads ?? null, {
      feet: (id) => this.figures.get(id)?.fig.root.position ?? null,
      dot: (id) => { const d = o.dots.find((x) => x.receiverId === id); return d ? this.w(d.at) : null; },
      along: (v) => alongOf((p) => this.w(p), v),
      grow: (q) => this.grow(q, o),
    }, this.yardM);
  }

  private drawDots(o: Overlay, curr: RenderView): void {
    const seen = new Set<string>();
    this.litShare.clear();
    for (const d of o.dots) {
      seen.add(d.receiverId);
      let g = this.dots.get(d.receiverId);
      const look = dotLook(d.open, this.m.dotLook, o.guide ?? 1);
      // A look with a lit color turns the dot toward it as it opens (its glow's share of full).
      const share = this.m.dotLook.glow > 0 ? look.glow / this.m.dotLook.glow : 0;
      this.litShare.set(d.receiverId, share);
      const tint = litTint(o.tints[d.receiverId] ?? '#ffffff', this.fieldLook, share);
      if (!g) {
        const glow = new THREE.Mesh(this.shadowGeo, new THREE.MeshBasicMaterial({ map: this.glowTex, transparent: true, opacity: 0, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending, color: new THREE.Color(tint) }));
        g = { disc: new THREE.Mesh(this.dotGeo, overlayMat(tint, 0.5)), ring: new THREE.Mesh(this.ringGeo, overlayMat(tint, 0.5)), glow };
        g.glow.renderOrder = 3;
        g.disc.renderOrder = 3;
        g.ring.renderOrder = 3;
        this.group.add(g.glow, g.disc, g.ring);
        this.dots.set(d.receiverId, g);
      }
      for (const part of [g.disc, g.ring, g.glow]) part.material.color.set(tint);
      const q = this.w(d.at, (this.m.lift * 3) / this.yardM);
      const k = this.grow(q, o);
      g.disc.position.set(q.x, q.y, q.z);
      g.ring.position.set(q.x, q.y, q.z);
      g.glow.position.set(q.x, q.y - this.m.lift, q.z);
      g.disc.material.opacity = look.disc;
      g.ring.material.opacity = look.ring;
      g.glow.material.opacity = look.glow;
      g.disc.scale.setScalar(k);
      g.ring.scale.setScalar(k);
      g.glow.scale.setScalar(k * this.m.dotRadiusM * 2 * look.glowScale);
      g.disc.visible = g.ring.visible = true;
      g.glow.visible = look.glow > 0.01;
    }
    for (const [id, g] of this.dots) if (!seen.has(id)) g.disc.visible = g.ring.visible = g.glow.visible = false;
    const snapped = o.snappedId ? o.dots.find((d) => d.receiverId === o.snappedId) : null;
    this.snapRing.visible = !!snapped;
    if (snapped) {
      const q = this.w(snapped.at, (this.m.lift * 4) / this.yardM);
      this.snapRing.position.set(q.x, q.y, q.z);
      this.snapRing.scale.setScalar(1.35 * this.grow(q, o));
    }
    // The landing shadow: where the throw you're pulling comes down (on the dot it snaps to), then, fainter, where it will.
    const land = o.aim ? (snapped?.at ?? o.aim) : o.landing;
    this.aim.visible = this.aimEdge.visible = !!land;
    if (land) {
      const q = this.w(land, (this.m.lift * 3.5) / this.yardM);
      const k = Math.min(this.grow(q, o), this.m.sizing.maxScale * 0.6);
      const A = this.m.aim;
      const fade = o.aim ? 1 : A.inFlight;
      this.aim.position.set(q.x, q.y, q.z);
      this.aim.scale.setScalar(A.radiusM * 2 * k);
      this.aim.material.opacity = A.glowOpacity * fade;
      this.aimEdge.position.set(q.x, q.y, q.z);
      this.aimEdge.scale.setScalar(k);
      this.aimEdge.material.opacity = A.edgeOpacity * fade;
    }
    // Each receiver's tint, a ring at his feet (pre-snap and while the QB has it).
    const tinted = new Set<string>();
    if (o.showTints)
      for (const p of curr.players) {
        const own = o.tints[p.id];
        if (!own) continue;
        const tint = litTint(own, this.fieldLook, this.litShare.get(p.id) ?? 0);
        tinted.add(p.id);
        let r = this.tintRings.get(p.id);
        if (!r) {
          r = new THREE.Mesh(this.ringGeo, overlayMat(tint, 0.9));
          r.renderOrder = 3;
          this.group.add(r);
          this.tintRings.set(p.id, r);
        }
        r.material.color.set(tint);
        const f = this.figures.get(p.id);
        if (f) r.position.set(f.fig.root.position.x, this.m.lift * 3, f.fig.root.position.z);
        r.scale.setScalar((f ? ringSize(f.fig) : 1) * (o.selectedId === p.id ? 1.5 : 1) * Math.min(this.grow(r.position, o), 1.4));
        r.visible = true;
      }
    for (const [id, r] of this.tintRings) if (!tinted.has(id)) r.visible = false;
    const carrier = o.carrierId ? this.figures.get(o.carrierId) : null;
    this.carrierRing.visible = !!carrier;
    if (carrier) {
      this.carrierRing.position.set(carrier.fig.root.position.x, this.m.lift * 3, carrier.fig.root.position.z);
      this.carrierRing.scale.setScalar(ringSize(carrier.fig) * 1.25 * Math.min(this.grow(carrier.fig.root.position, o), 1.6));
    }
    if (o.moveEnergy) this.moveRing ??= new MoveEnergyRing(this.group, this.m.lift);
    if (this.moveRing) {
      const man = o.moveEnergy ? this.figures.get(o.moveEnergy.carrierId) : null, p = man?.fig.root.position;
      this.moveRing.draw(o.moveEnergy ?? null, man && p ? { x: p.x, z: p.z, size: ringSize(man.fig) * Math.min(this.grow(p, o), 1.6) } : null, alongOf((v) => this.w(v), { x: 0, y: -1 }));
    }
    this.drawMarks(o);
    const cue = o.cue ? this.figures.get(o.cue.defenderId) : null;
    this.cueRing.visible = !!cue && !!o.cue;
    if (cue && o.cue) {
      this.cueRing.material.color.set(o.cue.color);
      this.cueRing.material.opacity = o.cue.opacity * o.cue.share;
      this.cueRing.position.set(cue.fig.root.position.x, this.m.lift * 3, cue.fig.root.position.z);
      this.cueRing.scale.setScalar(ringSize(cue.fig) * 1.15 * Math.min(this.grow(cue.fig.root.position, o), 1.6));
    }
  }

  /** Highlight rings and glows (src/game/highlight.ts): a ring per marked player, his paint's emissive set to his glow. */
  private drawMarks(o: Overlay): void {
    const marks = o.marks;
    for (const [id, f] of this.figures) {
      const toy = f.toy;
      if (!toy?.emissive || !toy.color) continue;
      const g = marks?.get(id)?.glow ?? 0;
      toy.emissive.copy(toy.color).multiplyScalar(g);
    }
    const shown = new Set<string>();
    if (marks)
      for (const [id, m] of marks) {
        const f = this.figures.get(id);
        // the man you steer already has the carrier ring: no second ring under him
        if (!m.ring || !f || (m.ring === 'involved' && id === o.carrierId)) continue;
        const R = m.ring === 'followed' ? HIGHLIGHT.followedRing : HIGHLIGHT.involvedRing;
        let r = this.markRings.get(id);
        if (!r) {
          r = new THREE.Mesh(this.ringGeo, overlayMat(R.color, R.opacity));
          r.renderOrder = 4;
          this.group.add(r);
          this.markRings.set(id, r);
        }
        r.material.color.set(R.color);
        r.material.opacity = R.opacity;
        r.position.set(f.fig.root.position.x, this.m.lift * 3, f.fig.root.position.z);
        r.scale.setScalar(ringSize(f.fig) * R.scale * Math.min(this.grow(r.position, o), 1.6));
        r.visible = true;
        shown.add(id);
      }
    for (const [id, r] of this.markRings) if (!shown.has(id)) r.visible = false;
  }

  /** Where a player's figure stands (world metres), if he's on the field. */
  rootOf(id: string): { x: number; z: number } | null {
    const f = this.figures.get(id);
    return f ? { x: f.fig.root.position.x, z: f.fig.root.position.z } : null;
  }

  /** The ball's world position (for the camera, sounds). */
  ballWorld(): { x: number; y: number; z: number } {
    return this.ball.position;
  }

  dispose(): void {
    this.setFx(null);
    for (const f of this.figures.values()) { f.fig.dispose(); f.toy?.dispose(); }
    this.figures.clear();
    if (this.teams) for (const t of this.teams) this.kit.disposeTeam(t);
    this.teams = null;
    this.group.traverse((x: any) => {
      if (x.isMesh) {
        x.geometry?.dispose?.();
        x.material?.dispose?.();
      }
    });
    this.shadowTex.dispose();
    this.glowTex.dispose();
    this.skinnedDepth.dispose();
    for (const p of this.heldPaint) p.dispose();
    this.group.removeFromParent();
  }
}
