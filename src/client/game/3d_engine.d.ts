/**
 * three.js ships no types and @types/three would be a new dependency: the game's 3D layer treats it as untyped.
 */
declare module 'three';
declare module 'three/addons/*';

/**
 * Types for the parts of the vendored 3D engine (vendor/3d_engine, plain JS) the game uses, imported as
 * `3d_engine/...` (an alias in vite.config.ts). Only what the game calls is typed; see the engine's README.
 */
declare module '3d_engine/index.js' {
  // three.js objects (untyped, see above).
  type Group = any; type Mesh = any; type Scene = any; type WebGLRenderer = any; type Camera = any; type CanvasTexture = any; type DirectionalLight = any;
  type EffectComposer = { render(dt?: number): void; setSize(w: number, h: number): void; dispose?(): void };

  export type Device = 'phone' | 'desktop';
  export type Json = Record<string, unknown>;

  /** A field's plan: metres, origin at the centre, long axis on z (goal line A at -z), x across (side A at -x). */
  export interface FieldPlan {
    unit_m: number;
    goals: [number, number];
    turf: { minX: number; maxX: number; minZ: number; maxZ: number };
    play: { minX: number; maxX: number; minZ: number; maxZ: number };
    issues: { path: string; message: string }[];
  }
  export interface BuiltField {
    group: Group;
    plan: FieldPlan;
    turf: Mesh;
    stats: { tris: number; draws: number };
    setLogo(pic: HTMLCanvasElement | null): Mesh | null;
    dispose(): void;
  }
  export interface StadiumBoard { canvas: HTMLCanvasElement; texture: CanvasTexture; w: number; h: number; end: string }
  export interface BuiltStadium {
    group: Group;
    plan: { capacity: number; back: number; [k: string]: unknown };
    stats: { tris: number; draws: number };
    boards: StadiumBoard[];
    update(dt: number): void;
    cheer(level: number, now?: boolean): void;
    dispose(): void;
  }
  export interface VenueLight { look: Json; sun: DirectionalLight | null; lights: DirectionalLight[]; dispose(): void }
  export type VenueTime = 'day' | 'golden' | 'overcast' | 'night' | 'studio';
  /** The lighting presets (studio: `background` a flat color, `key` one white light, no environment map). */
  export const VENUE_LIGHT: Record<VenueTime, Json>;

  export const PHONE: boolean;
  export const LOOK: Json;
  export function useKit(kit: Json): void;
  export function buildField(spec: Json, opts?: { device?: Device; renderer?: WebGLRenderer; logo?: HTMLCanvasElement | null; textures?: boolean; seed?: number }): BuiltField;
  export function planField(spec: Json): FieldPlan;
  export function fieldPoint(plan: FieldPlan, along: number, across?: number): { x: number; y: number; z: number };
  export function buildStadium(spec: Json, opts?: { field?: FieldPlan; device?: Device; renderer?: WebGLRenderer; stands?: boolean }): BuiltStadium;
  export function drawBoardDefault(canvas: HTMLCanvasElement, text?: string): void;
  export function lightVenue(scene: Scene, renderer: WebGLRenderer, preset?: VenueTime | Json, plan?: BuiltStadium['plan'] | null, opts?: { device?: Device }): VenueLight;
  export interface XYZ { x: number; y: number; z: number }
  export interface BroadcastInput { focus: { x: number; z: number }; keep: { x: number; y?: number; z: number }[]; zoom: number; dir: number; aspect: number }
  export interface Broadcast {
    readonly variant: string;
    setVariant(v: 'auto' | 'sideline' | 'endzone' | 'behind'): void;
    snap(): void;
    update(input: BroadcastInput, dt?: number): { pos: XYZ; look: XYZ; fov: number; variant: string };
  }
  export function createBroadcast(opts?: { variant?: 'auto' | 'sideline' | 'endzone' | 'behind'; field?: FieldPlan; stadium?: unknown; cfg?: Json }): Broadcast;
  export const BROADCAST: Json;
  export function makeComposer(renderer: WebGLRenderer, scene: Scene, camera: Camera, w: number, h: number, o?: { ao?: boolean }, look?: Json): EffectComposer;
}

/** The broadcast rig on its own (no three.js): what the pure camera rule (src/game/camera.ts) runs to fit a shot. */
declare module '3d_engine/broadcast.js' {
  export { BROADCAST, createBroadcast } from '3d_engine/index.js';
}

declare module '3d_engine/stadium_plan.js' {
  /** A stand's plan (metres): its tiers past the stands' front, and how high the bowl rises. Used by the camera's stands test. */
  export function planStadium(spec?: unknown, fieldPlan?: unknown, opts?: { device?: string }): {
    tiers: { tier: number; front: number; back: number; base: number; top: number }[];
    height: number;
    back: number;
  };
}
declare module '3d_engine/kits/football/field.js' {
  export const gridiron: Record<string, unknown>;
}
declare module '3d_engine/kits/football/camera.js' {
  type P = { x: number; z: number; vx?: number; vz?: number; y?: number };
  export interface PlayForFraming {
    phase: 'presnap' | 'live' | 'dead';
    kind: 'run' | 'pass';
    thrown?: boolean;
    caught?: boolean;
    ball: P;
    carrier?: P | null;
    qb?: P | null;
    receivers?: P[];
    route_ends?: P[];
    target?: P | null;
    players?: P[];
  }
  export const FOOTBALL_CAMERA: Record<string, number>;
  export function playFraming(play: PlayForFraming, cfg?: Record<string, number>): { focus: P; keep: P[]; zoom: number };
}
declare module '3d_engine/kits/football/schema.js' {
  export const schema: Record<string, unknown>;
}
/** The front office behind the title screen: a room, the city outside it and a television, lit by the hour (kits/office/). */
declare module '3d_engine/kits/office/index.js' {
  import type { Device } from '3d_engine/index.js';
  export const OFFICE: { dpr: Record<Device, number>; tv: { bright: number; fps: number } & Record<string, unknown> } & Record<string, unknown>;
  export interface Office {
    readonly scene: any; readonly camera: any;
    /** The city outside: `ready` is false while its picture is drawn again (the start, a new screen shape). */
    readonly view: { readonly ready: boolean };
    /** False until the first full picture is up. */
    readonly ready: boolean;
    resize(w: number, h: number): void;
    setTime(when: Date | number | string, force?: boolean): boolean;
    update(dt: number): void;
    still(on: boolean): void;
    lean(x: number, y: number): void;
    hangTv(on?: boolean): void;
    readonly tv: boolean;
    tvPicture(source: HTMLCanvasElement | null): void;
    tvFrame(now?: boolean): boolean;
    dispose(): void;
  }
  export function createOffice(o: { engine: { buildStadium: unknown; buildField: unknown }; renderer: unknown; device?: Device; fieldSpec?: unknown }): Office;
  /** One still picture for the television: a field from the stands. */
  export function drawTvStill(canvas: HTMLCanvasElement, t?: number): HTMLCanvasElement;
}
declare module '3d_engine/kits/football/presets/*.json' {
  const spec: Record<string, unknown>;
  export default spec;
}
declare module '3d_engine/check_vendor.mjs' {
  export function checkVendor(dir: string | URL): { ok: boolean; problems: string[]; version?: string; commit?: string };
}

/** Faces (pure): a face per seed as a character spec. */
declare module '3d_engine/faces.js' {
  export interface FaceSpec {
    kind: 'character'; id: string; version: number; seed: number; age: number; ancestry: Record<string, number>;
    values: Record<string, number>; colors: Record<string, string>; choices: Record<string, string>;
  }
  export const FACES: { version: number; [k: string]: unknown };
  export function faceSpec(seed: number | string, o?: { age?: number; build?: string; profile?: string }): FaceSpec;
  export function faceKey(spec: FaceSpec): string;
  export function faceDistance(a: FaceSpec, b: FaceSpec): number;
}

/** Portraits: a studio that renders a face to a canvas (one WebGL context). */
declare module '3d_engine/portrait.js' {
  import type { FaceSpec } from '3d_engine/faces.js';
  export type PortraitSize = 'row' | 'thumb' | 'card';
  export interface PortraitOptions {
    size?: PortraitSize | [number, number]; scale?: number; helmet?: boolean; team?: { primary: string; secondary: string };
    uniform?: Record<string, unknown>; number?: number | string; name?: string; body?: string; uniformKey?: string;
  }
  export interface PortraitStudio {
    render(face: FaceSpec, o?: PortraitOptions): HTMLCanvasElement | OffscreenCanvas;
    stats: { renders: number; ms: number; last: number; build: number; draw: number; copy: number };
    dispose(): void;
  }
  export const PORTRAIT: { version: number; sizes: Record<PortraitSize, [number, number]>; maxScale: number };
  export function createPortraitStudio(assets: unknown, o: { outfit?: (u: unknown, player: unknown, helmet: boolean) => unknown; bodySpec?: (type: string) => unknown; canvas?: unknown; antialias?: boolean }): PortraitStudio;
  export function portraitKey(face: FaceSpec, o?: PortraitOptions): string;
}

declare module '3d_engine/figures.js' {
  export function loadFigureAssets(o: { body: string; read?: (url: string) => Promise<ArrayBuffer>; skins?: Record<string, string>; normal?: string; textures?: boolean }): Promise<unknown>;
  /** The same assets from bytes the caller supplies (no request code): skins and normal as data: URLs, bytes or paths read through `read`. */
  export function readFigureAssets(o: { body: string; read: (path: string) => Promise<ArrayBuffer>; skins?: Record<string, string>; normal?: string; textures?: boolean }): Promise<unknown>;
  export function teamCache(): unknown;
  /** A body spec's gear for an outfit (sewn once, cached on the assets): what `makeFigure` spends most of its time on. */
  export function gearFor(assets: unknown, spec: unknown, outfit: unknown): unknown;
  /** One detail level's gear (`level` a body mesh name such as 'body_lod2'), cached on its own: what a lazy figure builds for that level (0.47.0). */
  export function gearLevel(assets: unknown, spec: unknown, outfit: unknown, level: string): unknown;
  /** The head box a body spec's rigid pieces (the helmet) are fitted to, cached per spec (0.47.0). */
  export function fitFor(assets: unknown, spec: unknown): unknown;
  /** Figure settings; `levels[device]`: the body mesh name of each detail level. */
  export const FIGURES: { levels: Record<string, string[]> } & Record<string, unknown>;
  export function makeFigure(assets: unknown, o: Record<string, unknown>): any;
}
declare module '3d_engine/joint_skin.js' {
  export const JOINT_SKIN: { on: boolean } & Record<string, unknown>;
}
declare module '3d_engine/motion.js' {
  export function loadMotionLibrary(gltf: unknown, table: unknown, o?: Record<string, unknown>): Promise<any>;
  /** The motion library from a glTF file the caller reads (no request code). */
  export function readMotionLibrary(path: string, table: unknown, o: { read: (path: string) => Promise<ArrayBuffer>; restHipsY?: number }): Promise<any>;
  export function createMotion(figure: unknown, lib: unknown, o?: { facing?: boolean; hipsY?: number; plant?: boolean; lean?: boolean }): any;
  export const twoBoneIK: unknown;
}
/** The motion state machine on its own (pure: what `createMotion` plays, without bones). */
declare module '3d_engine/motion_state.js' {
  /** The motion settings (only what the game sets). */
  export const MOTION: { plant: { minKnee: number } & Record<string, unknown> } & Record<string, unknown>;
  export interface MotionSample { clip: string; time: number; weight: number; mask: 'all' | 'upper' | 'lower' }
  export function createMotionState(table: unknown, o?: { facing?: number }): any;
  export function requestAction(st: unknown, name: string, params?: Record<string, unknown>): unknown;
  export function stepMotion(st: unknown, dt: number): { samples: MotionSample[]; events: { action: string; event: string }[] };
  export function currentAction(st: unknown): string | null;
}
declare module '3d_engine/kits/football/motions.js' {
  export const FOOTBALL_ACTIONS: Record<string, Record<string, unknown>>;
  /** The hand each carrying action holds the ball in ('right' for the mirrored moves). */
  export const FOOTBALL_BALL_HAND: Record<string, 'left' | 'right'>;
  export function footballMotionTable(meta: unknown): { clips: Record<string, { duration: number; speed: number; loop: boolean }>; actions: Record<string, unknown> };
}

/** Movement clips baked at load over the football library, eyes that follow a point, and feet that step instead of dragging (kits/football/motion/work.js, gaze.js, steps.js). */
declare module '3d_engine/kits/football/motion/work.js' {
  export const WORK_CLIP_NAMES: string[];
  export const FOOTBALL_WORK: { actions: Record<string, Record<string, unknown>> };
  export function withFootballWork<T>(lib: T, skeleton: unknown, engine: { bakeInto: unknown; keyedClip: unknown; mirrorKeyed: unknown }): T;
}
declare module '3d_engine/kits/football/gaze.js' {
  export function createGaze(skeleton: unknown): { weight: number; release(): void; look(point: { x: number; y: number; z: number } | null, dt: number): void };
}
declare module '3d_engine/kits/football/steps.js' {
  export function createQuickSteps(skeleton: unknown, engine: { twoBoneIK: unknown }): { release(): void; step(feet: unknown, dt: number): void };
}
declare module '3d_engine/motion_bake.js' {
  export const bakeInto: unknown;
}
declare module '3d_engine/motion_author.js' {
  export const keyedClip: unknown;
  export const mirrorKeyed: unknown;
}

/** What a field gives up when it is played on: bits off a cut, a stride and a landing, and the marks that stay (kits/football/turf_fx.js). */
declare module '3d_engine/kits/football/turf_fx.js' {
  export interface TurfThrow { dx?: number; dz?: number; power?: number; dent?: number }
  /** A ring of instances: one interleaved array of vec4 `fields`; upload `range` when `version` moves, then `sent()`. */
  export interface TurfPool {
    readonly array: Float32Array; readonly stride: number; readonly fields: readonly string[]; readonly range: { start: number; count: number };
    readonly count: number; readonly version: number; readonly visible: boolean; sent(): void;
  }
  export interface TurfFx {
    readonly bits: TurfPool; readonly marks: TurfPool; readonly uniforms: Record<'bits' | 'marks', Record<string, { value: number | number[] }>>;
    readonly offset: { x: number; z: number }; readonly surface: string; readonly quality: number;
    update(dt: number): void;
    cut(x: number, z: number, p?: TurfThrow): void; stride(x: number, z: number, p?: TurfThrow): void; land(x: number, z: number, p?: TurfThrow): void;
    setSurface(name: string, colors?: { bit?: string; dirt?: string; puff?: string; mark?: string } | null): void;
    setQuality(q: number): void; setLight(v: number): void; shift(dx: number, dz: number): void; clear(): void;
  }
  export function createTurfFx(o?: { surface?: string; colors?: Record<string, string>; cap?: { bits?: number; marks?: number }; seed?: number; light?: number; size?: number }): TurfFx;
  export const TURF_SHADERS: Record<'bits' | 'marks', { vertex: string; fragment: string }>;
  export const TURF_QUAD: { position: readonly number[]; index: readonly number[] };
}
/** Paired contact (pure): which clips two colliding players play and where each stands (kits/football/contact.js). */
declare module '3d_engine/kits/football/contact.js' {
  export interface ContactRoot { x: number; z: number; heading: number }
  export interface PairedContact {
    /** A block that travels (the drive): its pace (m/s, at rate 1) along a's facing. */
    drive?: { mps: number; heading: number };
    pair: string; kind: string; side: string; angle: number; swapped: boolean; loop: boolean;
    align: { x: number; z: number; yaw: number }; contactAt: number; duration: number; carry: string; speed: number;
    a: ContactRoot & { action: string; delay: number }; b: ContactRoot & { action: string; delay: number };
    /** The tackler's lunge lead-in (CONTACT.lunge): he runs `s` seconds at `mps` to cover `gap` m before his clip. */
    lead: { s: number; mps: number; gap: number };
    start: { a: ContactRoot; b: ContactRoot };
  }
  export const CONTACT: { front: number; behind: number; warp: number; [k: string]: unknown };
  export function pairedContact(kind: 'tackle' | 'truck' | 'broken' | 'block', a: Partial<ContactRoot> & { x: number; z: number }, b: Partial<ContactRoot> & { x: number; z: number }, o?: { angle?: number; speed?: number; dive?: boolean; winner?: 'a' | 'b'; drive?: boolean; shed?: 'l' | 'r'; pancake?: boolean; meta?: unknown; scale?: { a: number; b: number }; lungeMps?: number; cfg?: Record<string, unknown> }): PairedContact;
  export function placeAt(pc: PairedContact, t: number, from?: { a?: ContactRoot; b?: ContactRoot }): { a: ContactRoot; b: ContactRoot };
  export function restAt(pc: PairedContact, who: 'a' | 'b', meta?: unknown, t?: number): ContactRoot & { action: 'down' | 'down_back' | null };
  export function hitAngle(from: { x: number; z: number }, on: ContactRoot): number;
  export function hitSide(angle: number, cfg?: Record<string, unknown>): 'front' | 'left' | 'right' | 'behind';
  export function fallAction(angle: number): string;
  export const CONTACT_PAIRS: Record<string, { a: string; b: string; align: { x: number; z: number; yaw: number }; contact: number; delay?: number; loop?: boolean }>;
}

declare module '3d_engine/kits/football/outfit.js' {
  export function footballPortraitOutfit(uniform: unknown, player: unknown, helmet: boolean): unknown;
  export function footballOutfit(uniform: unknown, player?: { number?: number; name?: string }): unknown;
}
declare module '3d_engine/kits/football/bodies.js' {
  export function bodySpec(type: string, values?: Record<string, number>): unknown;
  export const POSITION_BODY: Record<string, string>;
  export const BODY_TYPES: Record<string, { label: string; values: Record<string, number> }>;
  export const BODY_MEASURES: { typical: Record<string, { heightIn: number; weightLb: number }>; scale: [number, number] } & Record<string, unknown>;
  export function bmiOf(heightIn: number, weightLb: number): number;
  export function bodyScale(type: string, heightIn: number): number;
  export function bodyOf(o?: { heightIn?: number; weightLb?: number; position?: string; type?: string }, M?: typeof BODY_MEASURES): { type: string; spec: { kind: 'character'; values: Record<string, number> }; scale: number; bmi: number };
}
declare module '*?url' { const url: string; export default url; }
declare module '*?raw' { const text: string; export default text; }
declare module '*?inline' { const dataUrl: string; export default dataUrl; }
/** tools/gz_inline.mjs: the file gzipped, as base64. */
declare module '*?gz' { const packed: string; export default packed; }
