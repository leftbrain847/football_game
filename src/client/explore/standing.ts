/**
 * The player card's standing figure (#241 item 17b): the man as a 3D figure, built from his own body (height, weight,
 * position through 3d_engine's `bodyOf`, the same build the game puts on the field), his skin (from his face) and his
 * team's home uniform. Built only when a card is shown, one at a time, drawn once (no loop), and everything it made
 * (renderer, figure, textures) is disposed when the card steps to someone else or closes. It is its own chunk (three.js
 * and the figure code load with the first card that asks). If WebGL or the assets fail, the slot is removed and the
 * card is as it was. Not tied to football: a figure is a body spec, a skin and an outfit.
 */
import { AmbientLight, Box3, DirectionalLight, Group, PerspectiveCamera, Scene, WebGLRenderer } from 'three';
import { makeFigure, readFigureAssets, teamCache } from '3d_engine/figures.js';
import { footballOutfit } from '3d_engine/kits/football/outfit.js';
import { bodyOf } from '3d_engine/kits/football/bodies.js';
import type { Player } from '../../franchise';
import { faceJob } from '../faces/plan';
import { faceSource } from '../faces';
import { read, SKINS, NORMAL } from '../faces/assets';

export const STANDING_UI = {
  /** CSS size of the slot (w, h); drawn at the device's pixel ratio up to `maxScale`. */
  size: [150, 240] as const,
  maxScale: 2,
  /** Body detail level the figure is built at (3d_engine's: 0 nearest, 1 mid, 2 far); a card-sized figure reads fine at 1. */
  level: 1,
  device: 'phone' as const,
  /** Camera: vertical field of view (deg), the figure's height as a fraction of the frame, a turn of the figure (deg, from facing the camera). */
  fov: 24,
  fill: 0.9,
  turnDeg: -28,
  /** Smallest height (m) the framing divides by, camera near and far planes (m), and where the key light sits (x, y, z m). */
  minHeightM: 0.5,
  near: 0.1,
  far: 50,
  keyAt: [-2, 4, 3] as const,
  /** The player body's file in the bundled assets. */
  bodyFile: 'players/body.gltf',
  /** Lights: ambient, key (from the front-left above). */
  ambient: 0.9,
  key: 2.2,
  background: 0x1a2030,
  /** The game's positions in 3d_engine's POSITION_BODY names where they differ (as `ENGINE_KIT_UI.positionAlias`). */
  positionAlias: { OT: 'T', OG: 'G' } as Record<string, string>,
  /** Same stand-in tones as the game (`toneOf`): by the skin colour's lightness. */
  toneLight: { light: 170, medium: 110 },
};

/** The kit's skin tone for a #rrggbb skin. */
export function toneFor(hex: string | undefined): 'light' | 'medium' | 'dark' {
  if (!hex || !/^#[0-9a-f]{6}$/i.test(hex)) return 'medium';
  const n = parseInt(hex.slice(1), 16);
  const lum = 0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255);
  return lum > STANDING_UI.toneLight.light ? 'light' : lum > STANDING_UI.toneLight.medium ? 'medium' : 'dark';
}

/** What `bodyOf` reads for a player: his position's build moved by his height and weight. */
export function bodyInput(p: Pick<Player, 'position' | 'heightIn' | 'weightLb'>): { heightIn: number; weightLb: number; position: string } {
  return { heightIn: p.heightIn, weightLb: p.weightLb, position: STANDING_UI.positionAlias[p.position] ?? p.position };
}

let assetsP: Promise<any> | null = null;
/** Cache entries the engine keeps per body and outfit on the shared assets: one per card figure, dropped with it. */
const PER_FIGURE = /^(body|gear)\|/;
let live = 0;

/** What a card holds for its figure: a canvas, and the way to give everything back. */
export interface Standing { canvas: HTMLCanvasElement; dispose: () => void }

/**
 * Build the figure for `p` and draw it once. Resolves null when it can't (no franchise, no WebGL, assets failed) or
 * when `cancelled()` turned true while it was loading (nothing is left built).
 */
export async function buildStanding(p: Player, cancelled: () => boolean): Promise<Standing | null> {
  const src = faceSource();
  const job = src ? faceJob(src, p.id) : null;
  if (!job || !job.uniform) return null;
  const canvas = document.createElement('canvas');
  const scale = Math.min(STANDING_UI.maxScale, Math.max(1, Math.round(globalThis.devicePixelRatio || 1)));
  const [w, h] = STANDING_UI.size;
  canvas.width = w * scale; canvas.height = h * scale;
  let renderer: any = null, fig: any = null, scene: any = null, assets: any = null, team: any = null, before = new Set<string>();
  let freed = false;
  const free = (): void => {
    if (freed) return;
    freed = true;
    if (assets) {
      const sources = new Set(Object.values(assets.meshes as Record<string, any>).map((m) => m.geometry));
      const geos = new Set<any>();
      fig?.root?.traverse((o: any) => { if (o.geometry && !sources.has(o.geometry)) geos.add(o.geometry); });
      for (const k of [...assets.cache.keys() as Iterable<string>]) {
        if (before.has(k) || !PER_FIGURE.test(k)) continue;
        const v = assets.cache.get(k);
        // These read the engine's cache entry shapes (figures.js bodyFor: { geos }, gearFor: { [mesh]: { gear, bodyIndex } }); if they change, update here.
        for (const g of Object.values(v?.geos ?? {}) as any[]) if (!sources.has(g)) geos.add(g);
        for (const e of Object.values(v ?? {}) as any[]) { e?.gear?.dispose && geos.add(e.gear); if (e?.bodyIndex?.dispose) geos.add(e.bodyIndex); }
        assets.cache.delete(k);
      }
      for (const g of geos) g.dispose?.();
    }
    fig?.dispose?.();
    team?.atlas?.dispose?.(); team?.material?.dispose?.();
    for (const m of (team?.pieces?.values?.() ?? []) as Iterable<any>) m?.dispose?.();
    renderer?.dispose?.();
    renderer?.forceContextLoss?.();
    renderer = fig = scene = assets = team = null;
    live -= 1;
  };
  live += 1;
  try {
    assetsP ??= readFigureAssets({ body: STANDING_UI.bodyFile, read, skins: SKINS, normal: NORMAL });
    assets = await assetsP;
    before = new Set(assets.cache.keys());
    if (cancelled()) { free(); return null; }
    const body = bodyOf(bodyInput(p));
    team = teamCache();
    fig = makeFigure(assets, {
      spec: body.spec, skin: toneFor((job.face as { colors?: Record<string, string> }).colors?.['skin']), device: STANDING_UI.device, level: STANDING_UI.level,
      outfit: footballOutfit(job.uniform, { number: job.number }), team,
    });
    renderer = new WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'low-power' });
    renderer.setPixelRatio(1);
    renderer.setSize(canvas.width, canvas.height, false);
    renderer.setClearColor(STANDING_UI.background, 1);
    scene = new Scene();
    const size = new Group();
    size.scale.setScalar(body.scale);
    fig.root.position.y = fig.ground;
    size.add(fig.root);
    size.rotation.y = (STANDING_UI.turnDeg * Math.PI) / 180;
    scene.add(size);
    scene.add(new AmbientLight(0xffffff, STANDING_UI.ambient));
    const key = new DirectionalLight(0xffffff, STANDING_UI.key);
    key.position.set(...STANDING_UI.keyAt);
    scene.add(key);
    // Frame the figure's real height (his scale included): the camera looks at his middle from far enough that he fills `fill` of the frame.
    const box = new Box3().setFromObject(size), height = Math.max(STANDING_UI.minHeightM, box.max.y - box.min.y), mid = (box.max.y + box.min.y) / 2;
    const cam = new PerspectiveCamera(STANDING_UI.fov, w / h, STANDING_UI.near, STANDING_UI.far);
    const dist = height / STANDING_UI.fill / (2 * Math.tan((STANDING_UI.fov * Math.PI) / 360));
    cam.position.set(0, mid, dist);
    cam.lookAt(0, mid, 0);
    renderer.render(scene, cam);
    return { canvas, dispose: free };
  } catch (e) {
    console.warn('standing figure failed', p.id, e);
    free();
    return null;
  }
}

/** Figures built and not yet disposed (a test holds it at 0 or 1). */
export const standingLive = (): number => live;
