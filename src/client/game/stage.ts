/**
 * The venue, from the vendored 3d_engine: a pro field from the football kit's preset (end zones painted in the two
 * teams' colours and names, the home logo at midfield), a pro stadium's three-tier stands whose crowd wears both teams' colours,
 * the venue's light and the finished-frame look. Plus the renderer and the camera.
 */
import * as THREE from 'three';
import { buildField, buildStadium, lightVenue, makeComposer, LOOK, PHONE, useKit, type BuiltField, type BuiltStadium, type Device, type VenueLight, type VenueTime } from '3d_engine/index.js';
import { gridiron } from '3d_engine/kits/football/field.js';
import { schema } from '3d_engine/kits/football/schema.js';
import proField from '3d_engine/kits/football/presets/pro_field.json';
import proStadium from '3d_engine/kits/football/presets/pro_bowl.json';
import { mostReadable, type TeamSpec } from '../../teams';
import { fitFieldSpec, type FieldDims } from '../../game/field_spec';

export interface StageConfig {
  time: VenueTime;
  /** Post-processing (bloom, grade, SMAA): always, only on desktops (phones draw the scene straight, for frame rate), or never. */
  post: 'always' | 'desktop' | 'never';
  /** Device pixel ratio cap. */
  maxPixelRatio: number;
  camera: { near: number; far: number };
  /** The midfield logo canvas, px. */
  logoPx: number;
}

export const DEFAULT_STAGE: StageConfig = { time: 'day', post: 'desktop', maxPixelRatio: 2, camera: { near: 0.5, far: 2500 }, logoPx: 256 };

let kitReady = false;
/** Register the football kit's marking style (its presets come in as JSON imports: nothing is fetched). */
function footballKit(): void {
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

export class Stage {
  readonly renderer: any;
  readonly scene: any;
  readonly camera: any;
  readonly field: BuiltField;
  readonly stadium: BuiltStadium;
  private light: VenueLight;
  private composer: any = null;
  private look: Record<string, unknown> = LOOK;
  private size = { w: 0, h: 0 };
  readonly device: Device = PHONE ? 'phone' : 'desktop';
  private readonly post: boolean;

  constructor(readonly canvas: HTMLCanvasElement, home: TeamSpec, away: TeamSpec, private readonly cfg: StageConfig = DEFAULT_STAGE, dims?: FieldDims) {
    footballKit();
    this.post = cfg.post === 'always' || (cfg.post === 'desktop' && this.device === 'desktop');
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: !this.post, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, cfg.maxPixelRatio));
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(50, 0.5, cfg.camera.near, cfg.camera.far);
    this.field = buildField(fieldSpec(home, away, dims), { device: this.device, renderer: this.renderer, logo: logoCanvas(home, cfg.logoPx) });
    this.scene.add(this.field.group);
    const bowl = proStadium as Record<string, any>;
    this.stadium = buildStadium({ ...bowl, crowd: { ...bowl.crowd, home_color: home.palette.primary, away_color: away.palette.primary }, bowl: { ...bowl.bowl, ribbon: home.palette.primary } }, { field: this.field.plan, device: this.device, renderer: this.renderer });
    this.scene.add(this.stadium.group);
    this.light = lightVenue(this.scene, this.renderer, cfg.time, this.stadium.plan, { device: this.device });
    this.look = { ...LOOK, ...this.light.look };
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
    this.renderer.dispose();
  }
}
