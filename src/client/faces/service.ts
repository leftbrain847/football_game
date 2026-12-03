/**
 * Player faces on screen: `facePortrait(playerId, size)` returns a canvas at once and fills it when it scrolls into
 * view: from the device cache if the picture is there, else rendered by 3d_engine's portrait studio (one WebGL
 * context, made on first need) and cached. Rendering is queued (visible slots first, one at a time) so a long table
 * never blocks the page. `setFaceSource(state)` says which franchise the ids belong to.
 *
 *   setFaceSource(state);                                   // when a franchise is opened
 *   row.append(facePortrait(p.id, 'row'));                  // a table row, the depth chart
 *   card.append(facePortrait(p.id, 'card'));                // a player card
 *   inset.append(facePortrait(p.id, 'thumb', { helmet: true }));   // in game: the face under the helmet
 */
import type { FranchiseState, PlayerId } from '../../franchise';
import { FACE_UI, faceJob, faceCacheKey, type FaceJob, type FaceSize } from './plan';
import { openFaceStore, type FaceStore } from './store';
import type { PortraitStudio } from '3d_engine/portrait.js';

export interface FaceOptions { helmet?: boolean }

let source: FranchiseState | null = null;
/** The franchise whose players facePortrait draws (null: blank slots). */
export function setFaceSource(state: FranchiseState | null): void { source = state; }
export const faceSource = (): FranchiseState | null => source;

interface Slot { canvas: HTMLCanvasElement; job: FaceJob; size: FaceSize; helmet: boolean; scale: number; key: string }
const queue: Slot[] = [];
let running = false, store: Promise<FaceStore> | null = null, studio: Promise<PortraitStudio> | null = null;

/**
 * The studio loader. The Play build (offline, no network code allowed) has none: three's glTF loader carries a
 * network path, so the Play bundle check would refuse it; its face slots stay empty until that check allows it.
 */
const loadStudio: (() => Promise<PortraitStudio>) | null = import.meta.env.VITE_TARGET === 'play' ? null : () => import('./studio').then((m) => m.makeStudio());

async function draw(canvas: HTMLCanvasElement, blob: Blob): Promise<void> {
  const pic = await createImageBitmap(blob);
  canvas.width = pic.width; canvas.height = pic.height;
  canvas.getContext('2d')?.drawImage(pic, 0, 0); pic.close();
  canvas.classList.add('face-ready');
}

async function run(): Promise<void> {
  if (running) return; running = true;
  try {
    while (queue.length) {
      const s = queue.shift()!;
      if (!s.canvas.isConnected) continue;
      try { await fill(s); } catch (e) { console.warn('face portrait failed', s.job.playerId, e); }
      // yield so input and frames go first
      await new Promise((r) => setTimeout(r, 0));
    }
  } finally { running = false; }
}

/** One slot: the cached picture, else a new render (then cached). */
async function fill(s: Slot): Promise<void> {
  store ??= openFaceStore();
  const st = await store, hit = await st.get(s.key);
  if (hit) { await draw(s.canvas, hit); return; }
  if (!loadStudio) return;
  studio ??= loadStudio();
  const out = (await studio).render(s.job.face, { size: FACE_UI.sizes[s.size], scale: s.scale, helmet: s.helmet, team: s.job.team, uniform: s.job.uniform ?? undefined, uniformKey: s.job.uniformKey, number: s.job.number, body: s.job.body });
  const blob = 'convertToBlob' in out ? await (out as OffscreenCanvas).convertToBlob({ type: 'image/webp', quality: 0.9 }) : await new Promise<Blob>((ok) => (out as HTMLCanvasElement).toBlob((b) => ok(b!), 'image/webp', 0.9));
  await st.put(s.key, blob); await draw(s.canvas, blob);
}

let seen: IntersectionObserver | null = null;
const pending = new WeakMap<Element, Slot>();
function watch(s: Slot): void {
  if (typeof IntersectionObserver === 'undefined') { queue.push(s); void run(); return; }
  seen ??= new IntersectionObserver((es) => {
    for (const e of es) {
      if (!e.isIntersecting) continue;
      const slot = pending.get(e.target); if (!slot) continue;
      pending.delete(e.target); seen!.unobserve(e.target); queue.push(slot);
    }
    void run();
  }, { rootMargin: '200px' });
  pending.set(s.canvas, s); seen.observe(s.canvas);
}

/**
 * A face slot for a player: a canvas sized for `size` (CSS: .face.face-row / .face-thumb / .face-card), filled
 * when it is on screen. Unknown players (or no franchise) give an empty slot.
 */
export function facePortrait(playerId: PlayerId, size: FaceSize = 'thumb', o: FaceOptions = {}): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.className = `face face-${size}`;
  const [w, h] = FACE_UI.sizes[size], scale = Math.min(FACE_UI.maxScale, Math.max(1, Math.round(globalThis.devicePixelRatio || 1)));
  canvas.width = w * scale; canvas.height = h * scale;
  const job = source ? faceJob(source, playerId) : null;
  if (!job) return canvas;
  canvas.dataset['player'] = playerId;
  watch({ canvas, job, size, helmet: !!o.helmet, scale, key: faceCacheKey(job, size, !!o.helmet, scale) });
  return canvas;
}
