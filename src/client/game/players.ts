/**
 * Players on the field, behind one interface (`PlayerKit`) so 3d_engine's football gear and motion drop in later.
 * Until then, `STAND_IN_KIT`: low-poly athletes built from primitives in the team's uniform (helmet shell, facemask and
 * stripe, jersey body and sleeves with numbers front and back, pants, socks, cleats, gloves), posed from the pure
 * `bodyPose` (src/game/pose.ts). Geometries are shared by every player; materials by every player of a team.
 */
import * as THREE from 'three';
import type { DiskRole, SimEvent } from '../../../engine/src';
import type { TeamSpec, Uniform } from '../../teams';
import { DEFAULT_POSE, easePose, moveFlair, nextPhase, bodyPose, STAND, type Pose, type PoseInput } from '../../game/pose';
import type { CatchAt, Contact } from '../../game/motion_pick';
import type { FigureBody } from '../../franchise/bridge';
import type { FigureDetail } from '../../game/figure_detail';
import { isOrdinary, standInSize } from '../../game/next/bz_draw';
import type { FigureLook } from '../../game/figure_look';
import type { Way } from '../../game/next/mo_move';
import type { ActShown } from '../../game/next/mo_acts';

/** What a kit needs from a team: its resolved uniform (every colour #hex). */
export interface TeamLook {
  uniform: Uniform;
  /** The team itself (its letters and palette dress the real gear's helmet decal). */
  team?: { abbreviation: string; palette: TeamSpec['palette'] };
}

/** What a figure is told each frame: the pose input, plus what a motion-driven kit reads (who, the play, this tick's events, the camera). */
export type FigureInput = Omit<PoseInput, 'phase'> & {
  id?: string;
  side?: 'offense' | 'defense';
  playType?: 'run' | 'pass';
  timeMs?: number;
  tick?: number;
  backward?: boolean;
  /** The whistle has gone. */
  dead?: boolean;
  /** Before the snap (`MotionInput.shifting`). */
  shifting?: boolean;
  events?: readonly SimEvent[];
  /** Where the ball meets him, for a catch or an interception (`CatchAt`, src/game/motion_pick.ts). */
  catchAt?: CatchAt;
  /** When this passer's next throw leaves his hand (sim ms), where it is known ahead (the replay). */
  throwDueMs?: number | null;
  /** He has the ball this frame (running, down with it, or stopped with it): its size, m. Absent: he hasn't. */
  ball?: { radiusM: number; halfLengthM: number };
  /** The nearest man against him while he has it, in his own frame, m: the ball goes in the arm away from him. */
  nearMan?: { left: number; ahead: number } | null;
  eye?: { x: number; y: number; z: number };
  /** Next gameplay's Movement (src/game/next/mo_move.ts): the way he moves against the way he faces, and the heading his lean reads. Absent: off. */
  move3d?: { way: Way; leanTo: number; acts?: ActShown; look?: { x: number; y: number; z: number } | null };
  /** A contact's action for him this frame (his half of a pair, lying, getting up), over what his own picker would play. */
  force?: { action: string; rate?: number; from?: number } | null;
  /** Lane AN: the cross-fade into what he plays this frame, s (his root moves under his hips over the same time). */
  fade?: number;
};

/** Lane AN: an extra man's clip on a pair (3d_engine's `joinContact` / `pileContact`), on the pair's clock. */
export interface ContactExtra {
  /** The kit's pair: two men never take the same place. */
  pair?: string;
  action: string;
  duration: number;
  delay: number;
  /** He starts his clip this far in, s (he came late to it: in step with the carrier's fall). */
  from?: number;
  contactAt: number;
  place(t: number, from: Root2): Root2;
  rest(): { x: number; z: number } | null;
}

/** Two players' halves of one collision (3d_engine's paired contact), placed in world metres (heading = rotation.y). */
export interface ContactPair {
  /** The ground speed (m/s) a loop's steps are drawn at (a drag): it plays at his speed over this. */
  loopMps?: number;
  /** Lane AN: a drive block's pair travels along a's facing at this (m/s) at rate 1. */
  driveMps?: number;
  /** Lane AN: a third body in the same run, or a man landing on the pile; null when the kit has no such clip. */
  join?(c: Root2, angle: number, scale: number): ContactExtra | null;
  pile?(c: Root2, scale: number): ContactExtra | null;
  /** Seconds the pair plays (its longer half). */
  duration: number;
  /** A loop (two blockers locked up): it lasts while the engagement does. */
  loop: boolean;
  /** a's root in b's body space. */
  align: { x: number; z: number; yaw: number };
  action: { a: string; b: string };
  /** b starts his half this long after the pair begins (the shoestring: the dive lands first; a's lunge), s. */
  delayB: number;
  /** a starts his half this long after the pair begins (his lunge: until then he runs to his place), s; absent 0. */
  delayA?: number;
  /** When the two meet in the pair (s since it began, a's lunge included): the clips' hands land. Absent: a solo clip. */
  contactS?: number;
  /** a plays his half on his sim spot (a stiff-armed man ripping through the arm): the pair sets his action, not his root. */
  follow?: boolean;
  /** Where each root goes `t` s in, eased in from `from` (where each was shown when it began). */
  place(t: number, from: { a: Root2; b: Root2 }): { a: Root2; b: Root2 };
  /** Where a body ends up and how he lies ('down' face down, 'down_back'; null on his feet), and his get-up. */
  rest(who: 'a' | 'b'): Root2 & { action: string | null; getUp: string | null; getUpS: number };
}

/** A root on the turf, world metres. */
export interface Root2 {
  x: number;
  z: number;
  heading: number;
}

export interface PlayerOptions {
  role: DiskRole;
  number: number;
  /** Skin tone, #hex. */
  skin: string;
  /** Build: 0 lean - 1 big (linemen). */
  bulk: number;
  /** His own body (franchise rosters: the engine's body for this snap, and his position). None: his role's neutral build. */
  body?: FigureBody;
  /** Every body size (src/game/next/bz_draw.ts): his body drawn at its true size, past the ordinary limits. */
  everySize?: boolean;
  /** Who he is and his own skin (from his face, `figureLooksOf`), when the host knows him; `skin` above is then his. */
  look?: FigureLook;
  /** Build his face too (close-up bake, a few seconds and ~60 MB: one man at a time, a replay's close look only). Needs `look.personId` and a face from the host. */
  closeFace?: boolean;
  /** Next gameplay's Movement is on: a kit with the clips for it (3d_engine's football work set) gives him them, and eyes that follow the ball. */
  movement?: boolean;
  /**
   * The detail he is drawn at first (kits with lazy levels build only that one now: `LEAN_WARM.lazyLevels`); `warm`
   * with it builds only that level ahead. None: the kit's own default.
   */
  detail?: FigureDetail;
}

/** One player on the field: its root is placed by the game (feet at y = 0, facing +z); `animate` poses it. */
export interface PlayerFigure {
  root: any;
  animate(input: FigureInput, movedM: number, dtS: number): void;
  /**
   * The ball in his arm (`FigureInput.ball`): where it is, how it is turned, and how much of the way there he has it
   * (0 still in his hands … 1 held to his ribs). `grip`: how far his arm has come to it, or still has its shape after he
   * let go (0 … 1). Null: his arm is his own, or this kit doesn't hold it (the carry's spot).
   */
  held?(): { at: { x: number; y: number; z: number }; quat: any; share: number; grip: number } | null;
  /** Where his ball hand is (world metres), when the kit knows its bones. */
  hand?(side?: 'left' | 'right'): { x: number; y: number; z: number } | null;
  /**
   * The side he carries the ball on, in his own frame: +1 his left, −1 his right, eased between while it changes hands
   * (3d_engine's mirrored moves tuck it in the right arm). Absent: the carry's own side (`WorldMetrics.carry.side`).
   */
  ballSide?(): number;
  /** Where his throwing hand is now (world m), for a ball leaving it. Absent: the kit has no hands. */
  throwHand?(): { x: number; y: number; z: number } | null;
  /** The action he is playing now, as the kit names it (looking at the graphics: `tools/clip`). */
  playing?(): string;
  /**
   * The ball out in his hands after a catch or an interception, until he tucks it: where it is between his hands (world
   * metres) and how tucked it is (0 in his hands … 1 in the carry, eased; `tuckStep`). Absent or null: tucked.
   */
  caught?(): { at: { x: number; y: number; z: number }; tucked: number } | null;
  /** His overall size against the kit's neutral body (1 when the kit doesn't size bodies): contact pairs and the carried ball scale by it. */
  scale?: number;
  /** Width and depth over that size (every body size only; absent: 1). */
  girth?: number;
  /**
   * Detail levels (kits that draw more than one): what each costs in triangles and how to switch. The field picks them
   * from how big he is drawn (src/game/figure_detail.ts). Absent: one level, always.
   */
  detail?: {
    tris: Partial<Record<FigureDetail, number>>;
    /**
     * Show detail `d`. A kit with lazy levels builds it the first time; `{ build: false }`: if it isn't built, keep the
     * current one and return false (the field never builds mid-snap).
     */
    set(d: FigureDetail, o?: { build?: boolean }): boolean | void;
    /** Every built level's visibility roots (body meshes and rigid pieces), to show all at once when warming them up. Read it fresh: a lazy kit's list grows as levels are built. */
    readonly parts: readonly any[];
    /** What each built level draws, for a kit whose painted men can be one draw (one_draw.ts). Read it fresh too. */
    readonly sets?: readonly { skinned: any[]; pieces: any[] }[];
  };
  dispose(): void;
}

export interface PlayerKit {
  name: string;
  /** Per-team resources (materials, number textures), shared by its players. */
  team(look: TeamLook): unknown;
  player(team: unknown, opts: PlayerOptions): PlayerFigure;
  /** Free a team's resources. */
  disposeTeam(team: unknown): void;
  /** Do the slow part of building this player ahead (the kit's caches: a body's sewn gear), so `player` is quick later. Kits without caches leave it out. */
  warm?(team: unknown, opts: PlayerOptions): void;
  /** Get ready what `PlayerOptions.movement` figures need (a kit with movement clips bakes them once), so the next line-up doesn't wait for it. */
  movement?(): void;
  /** The first half of `warm` (his body's shape), so the two halves can run in different frames. `warm` alone does both. */
  warmBody?(team: unknown, opts: PlayerOptions): void;
  /** After `warm`: the rest a first `player` of this body would build (his helmet), so the line-up builds nothing. */
  warmPieces?(team: unknown, opts: PlayerOptions): void;
  /** Whether this man's gear at `detail` is built already (by `warm`, `player` or a level switch), so a figure of him is quick. Cheap when asked again with the same `opts` object. */
  ready?(team: unknown, opts: PlayerOptions, detail: FigureDetail): boolean;
  /** The body already built at `detail` of his own kind of build that is closest to his, at his own height; null: there is none. */
  closestBuilt?(team: unknown, opts: PlayerOptions, detail: FigureDetail): FigureBody | null;
  /** The paired clips for a collision (kits with contact animation): a and b where each is shown now; `scale`: each body's size (default 1). */
  contact?(c: Contact, a: Root2, b: Root2, scale?: { a: number; b: number }, o?: { lungeMps?: number; lungeMaxS?: number }): ContactPair | null;
}

/** Body measurements of the stand-in, metres. */
export const STAND_IN = {
  hipY: 0.96,
  thigh: 0.44,
  shin: 0.45,
  torso: 0.52,
  upperArm: 0.29,
  forearm: 0.27,
  shoulderX: 0.25,
  hipX: 0.11,
  head: 0.135,
  /** Number texture size, px. */
  numberPx: 64,
  roughness: { jersey: 0.75, pants: 0.6, skin: 0.65, glove: 0.5 },
  finish: { matte: { roughness: 0.65, metalness: 0.05 }, gloss: { roughness: 0.22, metalness: 0.1 }, metallic: { roughness: 0.3, metalness: 0.55 } },
};

let shared: Record<string, any> | null = null;
function geometries(): Record<string, any> {
  if (shared) return shared;
  const S = STAND_IN;
  const cap = (r: number, len: number) => new THREE.CapsuleGeometry(r, len, 3, 8).translate(0, -len / 2 - r * 0.5, 0);
  shared = {
    thigh: cap(0.085, S.thigh - 0.12),
    shin: cap(0.062, S.shin - 0.1),
    cleat: new THREE.BoxGeometry(0.1, 0.07, 0.27).translate(0, -0.035, 0.05),
    pelvis: new THREE.CapsuleGeometry(0.13, 0.16, 3, 8).rotateZ(Math.PI / 2).scale(1, 1, 0.85),
    torso: new THREE.CapsuleGeometry(0.17, 0.3, 4, 10).translate(0, 0.3, 0).scale(1.2, 1, 0.78),
    pads: new THREE.CapsuleGeometry(0.15, 0.3, 4, 10).rotateZ(Math.PI / 2).scale(1, 0.85, 1.15).translate(0, S.torso, 0),
    neck: new THREE.CylinderGeometry(0.06, 0.07, 0.12, 8).translate(0, S.torso + 0.11, 0),
    helmet: new THREE.SphereGeometry(S.head, 14, 10).scale(1, 1.02, 1.12),
    stripe: new THREE.BoxGeometry(0.035, 0.02, 0.3),
    mask: new THREE.TorusGeometry(0.115, 0.009, 4, 12, Math.PI).rotateZ(Math.PI).rotateX(Math.PI / 2),
    upperArm: cap(0.06, S.upperArm - 0.1),
    forearm: cap(0.05, S.forearm - 0.08),
    glove: new THREE.SphereGeometry(0.055, 8, 6),
    number: new THREE.PlaneGeometry(0.24, 0.24),
  };
  return shared;
}

interface StandInTeam {
  mats: Record<string, any>;
  numbers: Map<number, any>;
  uniform: Uniform;
}

const std = (color: string, o: { roughness?: number; metalness?: number } = {}) => new THREE.MeshStandardMaterial({ color: new THREE.Color(color), roughness: o.roughness ?? 0.7, metalness: o.metalness ?? 0 });

function numberTexture(n: number, fill: string, outline: string): any {
  const px = STAND_IN.numberPx;
  const c = document.createElement('canvas');
  c.width = c.height = px;
  const x = c.getContext('2d');
  if (x) {
    x.font = `900 ${Math.round(px * 0.62)}px system-ui, -apple-system, 'Segoe UI', sans-serif`;
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.lineJoin = 'round';
    x.lineWidth = px * 0.08;
    x.strokeStyle = outline;
    x.strokeText(String(n), px / 2, px / 2 + 2);
    x.fillStyle = fill;
    x.fillText(String(n), px / 2, px / 2 + 2);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function team(look: TeamLook): StandInTeam {
  const u = look.uniform;
  const S = STAND_IN;
  const fin = S.finish[u.helmet.finish] ?? S.finish.matte;
  const stripe = u.helmet.stripe.style !== 'none' ? (u.helmet.stripe.colors[0] ?? null) : null;
  const pantsStripe = u.pants.stripe.style !== 'none' ? (u.pants.stripe.colors[0] ?? null) : null;
  return {
    uniform: u,
    numbers: new Map(),
    mats: {
      shell: std(u.helmet.shell, fin),
      mask: std(u.helmet.facemask, { roughness: 0.4, metalness: 0.3 }),
      stripe: stripe ? std(stripe, fin) : null,
      jersey: std(u.jersey.body, { roughness: S.roughness.jersey }),
      sleeve: std(u.jersey.sleeve, { roughness: S.roughness.jersey }),
      pants: std(u.pants.color, { roughness: S.roughness.pants }),
      pantsStripe: pantsStripe ? std(pantsStripe, { roughness: S.roughness.pants }) : null,
      socks: std(u.socks.color, { roughness: S.roughness.jersey }),
      cleats: std(u.cleats, { roughness: 0.5 }),
      gloves: std(u.gloves, { roughness: S.roughness.glove }),
      under: std(u.undershirt, { roughness: S.roughness.jersey }),
    },
  };
}

function numberMat(t: StandInTeam, n: number): any {
  let m = t.numbers.get(n);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ map: numberTexture(n, t.uniform.jersey.number.fill, t.uniform.jersey.number.outline), transparent: true, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2 });
    t.numbers.set(n, m);
  }
  return m;
}

const skinMats = new Map<string, any>();
const skinMat = (hex: string) => {
  let m = skinMats.get(hex);
  if (!m) skinMats.set(hex, (m = std(hex, { roughness: STAND_IN.roughness.skin })));
  return m;
};

function player(teamRes: unknown, o: PlayerOptions): PlayerFigure {
  const t = teamRes as StandInTeam;
  const G = geometries();
  const S = STAND_IN;
  const M = t.mats;
  const mesh = (g: any, m: any, parent: any) => {
    const x = new THREE.Mesh(g, m);
    parent.add(x);
    return x;
  };
  const root = new THREE.Group();
  const body = new THREE.Group(); // lifted and laid down for 'down'
  root.add(body);
  const scale = 1 + 0.12 * o.bulk;
  body.scale.set(scale, 1 + 0.03 * o.bulk, scale);
  const pelvis = new THREE.Group();
  pelvis.position.y = S.hipY;
  body.add(pelvis);
  mesh(G.pelvis, M.pants, pelvis);

  const leg = (side: number) => {
    const hip = new THREE.Group();
    hip.position.set(side * S.hipX, 0, 0);
    pelvis.add(hip);
    mesh(G.thigh, M.pants, hip);
    const knee = new THREE.Group();
    knee.position.y = -S.thigh;
    hip.add(knee);
    mesh(G.shin, M.socks, knee);
    const foot = mesh(G.cleat, M.cleats, knee);
    foot.position.y = -S.shin;
    return { hip, knee };
  };
  const L = leg(1);
  const R = leg(-1);

  const torso = new THREE.Group();
  pelvis.add(torso);
  mesh(G.torso, M.jersey, torso);
  mesh(G.pads, M.jersey, torso);
  mesh(G.neck, skinMat(o.skin), torso);
  const num = numberMat(t, o.number);
  const back = mesh(G.number, num, torso);
  back.position.set(0, S.torso - 0.08, -0.17);
  back.rotation.y = Math.PI;
  const front = mesh(G.number, num, torso);
  front.position.set(0, S.torso - 0.12, 0.165);
  front.scale.setScalar(0.75);

  const head = new THREE.Group();
  head.position.y = S.torso + 0.27;
  torso.add(head);
  mesh(G.helmet, M.shell, head);
  if (M.stripe) {
    const st = mesh(G.stripe, M.stripe, head);
    st.position.set(0, S.head * 0.98, -0.01);
  }
  for (const [y, sc] of [[-0.03, 1], [-0.075, 0.92]] as const) {
    const bar = mesh(G.mask, M.mask, head);
    bar.position.set(0, y, 0.045);
    bar.scale.setScalar(sc);
  }

  const arm = (side: number) => {
    const sh = new THREE.Group();
    sh.position.set(side * S.shoulderX, S.torso - 0.02, 0);
    torso.add(sh);
    mesh(G.upperArm, M.sleeve, sh);
    const el = new THREE.Group();
    el.position.y = -S.upperArm;
    sh.add(el);
    mesh(G.forearm, skinMat(o.skin), el);
    const glove = mesh(G.glove, M.gloves, el);
    glove.position.y = -S.forearm;
    return { sh, el };
  };
  const AL = arm(1);
  const AR = arm(-1);

  // Every body size: the stand-in at his true height and width (without it a stand-in is one size, whoever he is).
  const big = o.everySize && o.body && !isOrdinary(o.body) ? standInSize(o.role, o.body) : null;
  if (big) root.scale.set(big.scale * big.girth, big.scale, big.scale * big.girth);
  root.traverse((x: any) => {
    if (x.isMesh) x.castShadow = false;
  });

  let pose: Pose = { ...STAND };
  let phase = (o.number * 0.7) % (2 * Math.PI);
  const apply = (p: Pose) => {
    torso.rotation.x = p.lean;
    L.hip.rotation.x = p.hipL;
    R.hip.rotation.x = p.hipR;
    L.knee.rotation.x = p.kneeL;
    R.knee.rotation.x = p.kneeR;
    AL.sh.rotation.x = p.shL;
    AR.sh.rotation.x = p.shR;
    AL.sh.rotation.z = p.spread;
    AR.sh.rotation.z = -p.spread;
    AL.el.rotation.x = p.elL;
    AR.el.rotation.x = p.elR;
    // Lying down: tip the whole body forward about the feet and lower it onto the turf.
    body.rotation.x = p.down * 1.45;
    body.position.y = -p.drop * (1 - p.down) + p.down * 0.16;
    body.position.z = p.down * 0.1;
  };
  apply(pose);
  return {
    root,
    ...(big ? { scale: big.scale, girth: big.girth } : {}),
    animate(input, movedM, dtS) {
      phase = nextPhase(phase, movedM / (big?.scale ?? 1), DEFAULT_POSE);
      pose = easePose(pose, bodyPose({ ...input, phase }, DEFAULT_POSE), dtS, DEFAULT_POSE);
      apply(pose);
      // A carrier's move: lean into a juke, spin round, leave the turf on a hurdle.
      const f = moveFlair(input.move);
      body.rotation.y = f.twirl;
      body.rotation.z = f.roll;
      body.position.y += f.lift;
    },
    dispose() {
      root.removeFromParent();
    },
  };
}

export const STAND_IN_KIT: PlayerKit = {
  name: 'stand-in',
  team,
  player,
  disposeTeam(teamRes) {
    const t = teamRes as StandInTeam;
    for (const m of Object.values(t.mats)) m?.dispose();
    for (const m of t.numbers.values()) {
      m.map?.dispose();
      m.dispose();
    }
  },
};

/** Skin tones the stand-ins are drawn from (seeded per player). */
export const SKIN_TONES = ['#f1c7a5', '#e0ac84', '#c68863', '#a46a43', '#8a5434', '#6b3f26', '#4f2d1b', '#d9a27b'];

/** A jersey number for a role, seeded by the player's index (realistic ranges). */
export function jerseyNumber(role: DiskRole, i: number): number {
  const ranges: Record<DiskRole, [number, number]> = { QB: [1, 19], WR: [10, 19], RB: [20, 39], TE: [80, 89], OL: [60, 79], DL: [90, 99], LB: [40, 59], CB: [20, 39], S: [20, 49], DEF: [20, 49] };
  const [lo, hi] = ranges[role];
  return lo + ((i * 7 + 3) % (hi - lo + 1));
}
