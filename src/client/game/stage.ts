/**
 * The venue, from the vendored 3d_engine: a pro field from the football kit's preset (end zones painted in the two
 * teams' colours and names, the home logo at midfield), a pro stadium's three-tier stands whose crowd wears both teams' colours,
 * the venue's light and the finished-frame look. Plus the renderer and the camera.
 */
import * as THREE from 'three';
import { buildField, buildStadium, lightVenue, makeComposer, LOOK, PHONE, useKit, VENUE_LIGHT, type BuiltField, type BuiltStadium, type Device, type VenueLight, type VenueTime } from '3d_engine/index.js';
import { gridiron } from '3d_engine/kits/football/field.js';
import { schema } from '3d_engine/kits/football/schema.js';
import proField from '3d_engine/kits/football/presets/pro_field.json';
import proStadium from '3d_engine/kits/football/presets/pro_bowl.json';
import { mostReadable, type TeamSpec } from '../../teams';
import { fitFieldSpec, type FieldDims } from '../../game/field_spec';
import { DEFAULT_FIELD_LOOK, lookFieldSpec, lookHasLogo, type FieldLook } from '../../game/field_look';

export interface StageConfig {
  time: VenueTime;
  /** Post-processing (bloom, grade, SMAA): always, only on desktops (phones draw the scene straight, for frame rate), or never. */
  post: 'always' | 'desktop' | 'never';
  /** Device pixel ratio cap. */
  maxPixelRatio: number;
  camera: { near: number; far: number };
  /** The midfield logo canvas, px. */
  logoPx: number;
  /**
   * The stadium's ground (the plane under the field and stands, 3 cm under the turf) cut into this many squares a side.
   * As built it is one quad, two triangles reaching 170 m each way; the broadcast camera stands over it, so a triangle
   * runs behind the camera and is clipped at the near plane, and its depth, interpolated across that much, comes out
   * centimetres short: the ground drew over the far turf in a dark wedge along the quad's diagonal (upright Wide,
   * 2026-12-11). Small triangles keep the depth right.
   */
  groundGrid: number;
  /**
   * The sun's shadow map is fitted to the play each frame (`Stage.focusShadows`), not spread over the whole stadium:
   * as built it covers about 400 m, so a texel was 10 cm on a desktop and 40 cm on a phone and a player's shadow was a
   * smudge. Fitted, it covers the 22 and a margin (a circle of `minM` to `maxM` radius, in `stepM` steps so the
   * sharpness doesn't breathe), and moves a whole texel at a time so edges don't crawl. `liftM`: how far up its line
   * the light stands from the play (it must clear the stands' roof). Absent: the stadium-wide map, as built.
   */
  shadows?: { minM: number; maxM: number; marginM: number; stepM: number; liftM: number };
  /**
   * The day light as the game sets it, over 3d_engine's `VENUE_LIGHT.day` (J, 2026-12-24, the graphics pass): a
   * stronger sun and less fill from the sky, at a lower exposure, so white cloth keeps its folds instead of burning out
   * (as built: sun 2.6, hemi 0.45, env 0.55, exposure 0.62, contrast 1.06) and a body's shadow side reads. Used when
   * `time` is 'day'; absent: the engine's preset.
   */
  day?: { sun: number; hemi: number; env: number; exposure: number; contrast: number };
  /**
   * The studio light (the toy looks) as the game sets it, over 3d_engine's `VENUE_LIGHT.studio`: as built the fill is
   * the same white from above and below, so a figure has no underside and reads flat. `ground` is the fill from below
   * (#rrggbb), `hemi` its strength, `key` the key light's. Absent: the engine's preset.
   */
  studio?: { ground: string; hemi: number; key: number };
  /** No goal posts (Oklahoma Run's endless field, docs/decisions/oklahoma_run.md); absent or false: the preset's. */
  noGoals?: boolean;
}

export const DEFAULT_STAGE: StageConfig = { time: 'day', post: 'desktop', maxPixelRatio: 2, camera: { near: 0.5, far: 2500 }, logoPx: 256, groundGrid: 16, day: { sun: 3.1, hemi: 0.28, env: 0.38, exposure: 0.52, contrast: 1.08 }, studio: { ground: '#4a4f5c', hemi: 1.25, key: 2.7 }, shadows: { minM: 16, maxM: 52, marginM: 5, stepM: 6, liftM: 220 } };

/**
 * A four-cornered plane (as three.js's PlaneGeometry lays them out: 0 1 / 2 3) cut into `n` x `n` squares, its positions,
 * normals and uvs spread evenly between the corners. Anything else is returned as it is.
 */
export function gridQuad(g: any, n: number): any {
  const P = g?.attributes?.position;
  if (!P || P.count !== 4 || !(n > 1)) return g;
  const out = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(g.attributes as Record<string, { itemSize: number; getComponent(i: number, c: number): number }>)) {
    const k = a.itemSize, arr = new Float32Array((n + 1) * (n + 1) * k);
    const at = (v: number, c: number) => a.getComponent(v, c);
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) for (let c = 0; c < k; c++) {
      const s = i / n, t = j / n, top = at(0, c) + (at(1, c) - at(0, c)) * s, bottom = at(2, c) + (at(3, c) - at(2, c)) * s;
      arr[(j * (n + 1) + i) * k + c] = top + (bottom - top) * t;
    }
    out.setAttribute(name, new THREE.BufferAttribute(arr, k));
  }
  const idx: number[] = [];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const a = j * (n + 1) + i, b = a + 1, c = a + n + 1, d = c + 1;
    idx.push(a, c, b, c, d, b);
  }
  out.setIndex(idx);
  out.computeBoundingBox();
  out.computeBoundingSphere();
  return out;
}

let kitReady = false;
/** Register the football kit's marking style (its presets come in as JSON imports: nothing is fetched). */
export function footballKit(): void {
  if (kitReady) return;
  useKit({ name: 'football', fields: { styles: { gridiron } }, schema });
  kitReady = true;
}

/** A round logo: the team's primary with its abbreviation, for the midfield and the boards. */
export function logoCanvas(t: TeamSpec, px: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = px;
  const x = c.getContext('2d');
  if (!x) return c;
  const p = t.palette;
  const ink = p[mostReadable(p, p.primary)];
  x.fillStyle = ink;
  x.beginPath();
  x.arc(px / 2, px / 2, px * 0.49, 0, Math.PI * 2);
  x.fill();
  x.fillStyle = p.primary;
  x.beginPath();
  x.arc(px / 2, px / 2, px * 0.44, 0, Math.PI * 2);
  x.fill();
  x.fillStyle = ink;
  x.font = `900 ${Math.round(px * (t.abbreviation.length > 3 ? 0.24 : 0.3))}px system-ui, -apple-system, 'Segoe UI', sans-serif`;
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.fillText(t.abbreviation, px / 2, px / 2 + px * 0.02);
  return c;
}

/**
 * The field spec: the pro preset at the engine's field size (`dims`, src/game/field_spec.ts: the sim and the picture
 * are one field), end zone A in the home team's colours and B in the visitors'. No dims: the preset's own size.
 */
export function fieldSpec(home: TeamSpec, away: TeamSpec, dims?: FieldDims): Record<string, unknown> {
  const base = dims ? fitFieldSpec(proField as Record<string, any>, dims) : (proField as Record<string, any>);
  const text = (t: TeamSpec) => t.palette[mostReadable(t.palette, t.palette.primary)];
  return {
    ...base,
    end_zone: { ...base.end_zone, color_a: home.palette.primary, color_b: away.palette.primary, text_a: home.nickname.toUpperCase(), text_b: away.nickname.toUpperCase(), text_color: text(home) },
  };
}

/**
 * A 1x1 target that links the shaders real frames use. With post effects (desktop) the scene is drawn into an ordinary
 * target: linear color, no tone mapping. Without them (phones) it is drawn to the screen, whose color space and tone
 * mapping three gives only to a target with its headset flag; an ordinary one linked a second set no frame used, and
 * the screen's own still linked on their first frame.
 */
export function warmTarget(post: boolean, screenColorSpace: string): any {
  if (post) return new THREE.WebGLRenderTarget(1, 1);
  const t: any = new THREE.WebGLRenderTarget(1, 1, { colorSpace: screenColorSpace });
  t.isXRRenderTarget = true;
  return t;
}

/** The venue light for `cfg.time`: the engine's preset, with the game's day numbers over its 'day' (`StageConfig.day`). */
export function dayLight(cfg: Pick<StageConfig, 'time' | 'day'>): VenueTime {
  const D = cfg.day, base = (VENUE_LIGHT as Record<string, any>)['day'];
  if (cfg.time !== 'day' || !D || !base) return cfg.time;
  return {
    ...base, sun: { ...base.sun, intensity: D.sun }, hemi: { ...base.hemi, intensity: D.hemi }, env: D.env, exposure: D.exposure,
    look: { ...base.look, grade: { ...base.look?.grade, contrast: D.contrast } },
  } as VenueTime;
}

/** The studio light on a `background` (#rrggbb): the engine's preset with the game's fill from below (`StageConfig.studio`). */
export function studioLight(cfg: Pick<StageConfig, 'studio'>, background: string): VenueTime {
  const base = (VENUE_LIGHT as Record<string, any>)['studio'], G = cfg.studio, bg = parseInt(background.slice(1), 16);
  if (!G) return { ...base, background: bg } as VenueTime;
  return { ...base, background: bg, key: { ...base.key, intensity: G.key }, hemi: { ...base.hemi, ground: parseInt(G.ground.slice(1), 16), intensity: G.hemi } } as VenueTime;
}

/**
 * The shadow map's radius for a play spread `spreadM` from its middle: the spread and a margin, up to the next step,
 * inside the limits. It grows at once and shrinks only when a whole step is spare, so it doesn't flip at a boundary.
 */
export function shadowRadius(now: number, spreadM: number, S: NonNullable<StageConfig['shadows']>): number {
  const want = Math.min(S.maxM, Math.max(S.minM, Math.ceil((spreadM + S.marginM) / S.stepM) * S.stepM));
  return want < now && now - (spreadM + S.marginM) < 2 * S.stepM && now <= S.maxM ? now : want;
}

/**
 * Where the shadow map is centred for a play at `c`: `c` moved onto the map's texel grid (`texelM` a texel), measured
 * across the light's line `dir` (unit, light toward... from the play up to the light), so the map slides whole texels.
 */
export function shadowCentre(c: { x: number; z: number }, dir: { x: number; y: number; z: number }, texelM: number): { x: number; z: number } {
  // The map's own axes: right = up × dir (flat on the ground), over = dir × right.
  const rl = Math.hypot(dir.z, dir.x) || 1, rx = dir.z / rl, rz = -dir.x / rl;
  const ox = dir.y * rz, oy = dir.z * rx - dir.x * rz, oz = -dir.y * rx;
  const u = c.x * rx + c.z * rz, v = c.x * ox + c.z * oz;
  const du = Math.round(u / texelM) * texelM - u, dv = Math.round(v / texelM) * texelM - v;
  // Back onto the ground along the light's line: the same texels, the point at height 0.
  const px = c.x + rx * du + ox * dv, py = oy * dv, pz = c.z + rz * du + oz * dv;
  const t = dir.y !== 0 ? py / dir.y : 0;
  return { x: px - dir.x * t, z: pz - dir.z * t };
}

export class Stage {
  readonly renderer: any;
  readonly scene: any;
  readonly camera: any;
  private built: { field: BuiltField; stadium: BuiltStadium };
  private light: VenueLight;
  private composer: any = null;
  private look: Record<string, unknown> = LOOK;
  private size = { w: 0, h: 0 };
  readonly device: Device = PHONE ? 'phone' : 'desktop';
  private readonly post: boolean;

  constructor(readonly canvas: HTMLCanvasElement, private readonly home: TeamSpec, private readonly away: TeamSpec, private readonly cfg: StageConfig = DEFAULT_STAGE, private readonly dims?: FieldDims, look: FieldLook = DEFAULT_FIELD_LOOK) {
    footballKit();
    this.post = cfg.post === 'always' || (cfg.post === 'desktop' && this.device === 'desktop');
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: !this.post, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, cfg.maxPixelRatio));
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(50, 0.5, cfg.camera.near, cfg.camera.far);
    this.built = this.buildVenue(look);
    this.light = this.lightFor(look);
    this.look = { ...LOOK, ...this.light.look };
  }

  get field(): BuiltField { return this.built.field; }
  get stadium(): BuiltStadium { return this.built.stadium; }

  /** The field and stadium under a look (src/game/field_look.ts): its field spec, flat colors, and stands or none. */
  private buildVenue(look: FieldLook): { field: BuiltField; stadium: BuiltStadium } {
    const { home, away } = this;
    const field = buildField(lookFieldSpec(fieldSpec(home, away, this.dims), look), {
      device: this.device, renderer: this.renderer, logo: lookHasLogo(look) ? logoCanvas(home, this.cfg.logoPx) : null, ...(look.flat ? { textures: false } : {}),
    });
    this.scene.add(field.group);
    const preset = proStadium as Record<string, any>;
    const bowl = this.cfg.noGoals ? { ...preset, goals: { ...preset['goals'], kind: 'none' } } : preset;
    const stadium = buildStadium({ ...bowl, crowd: { ...bowl.crowd, home_color: home.palette.primary, away_color: away.palette.primary }, bowl: { ...bowl.bowl, ribbon: home.palette.primary } }, { field: field.plan, device: this.device, renderer: this.renderer, stands: look.venue.stands });
    const ground = stadium.group.getObjectByName('stadium_ground') as { geometry: any } | undefined;
    if (ground) {
      const old = ground.geometry;
      ground.geometry = gridQuad(old, this.cfg.groundGrid);
      if (ground.geometry !== old) old.dispose();
    }
    this.scene.add(stadium.group);
    return { field, stadium };
  }

  /** The venue's own light (`cfg.time`), or the studio with the look's flat background. */
  private lightFor(look: FieldLook): VenueLight {
    const preset = look.venue.light === 'studio' ? studioLight(this.cfg, look.venue.background) : dayLight(this.cfg);
    return lightVenue(this.scene, this.renderer, preset, this.stadium.plan, { device: this.device });
  }

  /**
   * Change the look at once: the field, the stands and the light are built again (the field's plan is the same, so the
   * camera rig needs nothing). The players and marks are FieldPlay's (`setLook` there).
   */
  setLook(look: FieldLook): void {
    this.light.dispose();
    for (const part of [this.built.field, this.built.stadium]) {
      this.scene.remove(part.group);
      part.dispose();
    }
    this.built = this.buildVenue(look);
    this.light = this.lightFor(look);
    this.shadowR = 0;
    this.look = { ...LOOK, ...this.light.look };
    if (this.post && this.size.w > 0) {
      const { w, h } = this.size;
      this.size = { w: 0, h: 0 };
      this.resize(w, h);
    }
  }

  private shadowR = 0;
  private readonly shadowDirs = new WeakMap<object, { x: number; y: number; z: number }>();

  /**
   * Fit the shadow map to the play: `c` is the middle of the men on the field and `r` how far the farthest stands from
   * it (scene metres; `FieldPlay.spread`). Only what the shadow map covers changes: every light keeps its direction.
   */
  focusShadows(c: { x: number; z: number; r: number }): void {
    const S = this.cfg.shadows;
    if (!S) return;
    const r = shadowRadius(this.shadowR, c.r, S);
    this.shadowR = r;
    for (const l of this.light.lights as any[]) {
      if (!l.castShadow) continue;
      let d = this.shadowDirs.get(l);
      if (!d) {
        const v = new THREE.Vector3().subVectors(l.position, l.target.position).normalize();
        this.shadowDirs.set(l, (d = { x: v.x, y: v.y, z: v.z }));
      }
      const at = shadowCentre(c, d, (2 * r) / l.shadow.mapSize.x);
      l.target.position.set(at.x, 0, at.z);
      l.position.set(at.x + d.x * S.liftM, d.y * S.liftM, at.z + d.z * S.liftM);
      l.target.updateMatrixWorld();
      const cam = l.shadow.camera;
      if (cam.right !== r) {
        cam.left = -r; cam.right = r; cam.top = r; cam.bottom = -r;
        cam.near = 1; cam.far = S.liftM + r + 40;
        cam.updateProjectionMatrix();
      }
    }
  }

  /** Size the drawing buffer to the canvas's box (CSS px). No inline styles: CSS sizes the canvas. */
  resize(w: number, h: number): void {
    if (w === this.size.w && h === this.size.h) return;
    this.size = { w, h };
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
    if (this.post) {
      const pr = this.renderer.getPixelRatio();
      this.composer?.dispose?.();
      this.composer = makeComposer(this.renderer, this.scene, this.camera, w * pr, h * pr, { ao: false }, this.look);
    }
  }

  /** The scoreboards: both teams and the score. */
  drawBoards(lines: { left: string; right: string; mid: string }): void {
    for (const b of this.stadium.boards) {
      const x = b.canvas.getContext('2d');
      if (!x) continue;
      const w = b.canvas.width;
      const h = b.canvas.height;
      x.fillStyle = '#0b0f14';
      x.fillRect(0, 0, w, h);
      x.fillStyle = '#f4f4ef';
      x.textAlign = 'center';
      x.textBaseline = 'middle';
      x.font = `800 ${Math.round(h * 0.3)}px system-ui, sans-serif`;
      x.fillText(lines.left, w * 0.25, h * 0.42);
      x.fillText(lines.right, w * 0.75, h * 0.42);
      x.font = `600 ${Math.round(h * 0.16)}px system-ui, sans-serif`;
      x.fillText(lines.mid, w * 0.5, h * 0.8);
      b.texture.needsUpdate = true;
    }
  }

  private warmTarget: any = null;

  /**
   * Draw the scene once into a 1x1 target: uploads what it holds to the GPU and links its shaders, showing nothing.
   * The target is the kind the frames are drawn to (`warmTarget`), because three links a shader per kind.
   */
  drawOffscreen(): void {
    this.warmTarget ??= warmTarget(this.post, this.renderer.outputColorSpace);
    const prev = this.renderer.getRenderTarget();
    this.renderer.setRenderTarget(this.warmTarget);
    try {
      this.renderer.render(this.scene, this.camera);
    } finally {
      this.renderer.setRenderTarget(prev);
    }
  }

  /** Shaders still linking (`compileAhead`): the renderer is kept until they are done. */
  private readonly linking = new Set<Promise<unknown>>();

  /** Link the shaders under `o` ahead, without blocking, for where this stage draws: the canvas, or the finished frame's own target. */
  compileAhead(o: unknown): Promise<unknown> {
    const link = this.link(o), done: Promise<unknown> = link.catch(() => undefined).then(() => this.linking.delete(done));
    this.linking.add(done);
    return link;
  }

  private link(o: unknown): Promise<unknown> {
    if (!this.post) return this.renderer.compileAsync(o, this.camera, this.scene);
    this.warmTarget ??= new THREE.WebGLRenderTarget(1, 1);
    const prev = this.renderer.getRenderTarget();
    this.renderer.setRenderTarget(this.warmTarget);
    try {
      return this.renderer.compileAsync(o, this.camera, this.scene);
    } finally {
      this.renderer.setRenderTarget(prev);
    }
  }

  render(dtS: number): void {
    this.stadium.update(dtS);
    if (this.composer) this.composer.render(dtS);
    else this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.light.dispose();
    this.field.dispose();
    this.stadium.dispose();
    this.composer?.dispose?.();
    this.warmTarget?.dispose();
    // three.js polls a shader it is linking through the renderer's own records, and throws if they are gone.
    if (this.linking.size) void Promise.all(this.linking).then(() => this.renderer.dispose());
    else this.renderer.dispose();
  }
}
