/**
 * How much detail each figure on the field is drawn with, from how big it is drawn (J, 2026-12-11, item Q0: "detail by
 * camera distance"). Not by metres from the camera: the broadcast camera sits 100-120 m back on a long lens, so every
 * figure is "far" in metres while a Tight shot draws the nearest men a fifth of the screen tall. A figure's share of
 * the view's height (`screenShare`) picks its level, finest first, under one triangle budget for all figures
 * (`pickDetails`): the biggest on screen get the finest level the budget still allows.
 *
 * Any sport, any body: a figure is a height and a camera. The kit says what each level costs (triangles) and how it
 * draws it (3d_engine's body LODs in src/client/game/engine_kit.ts).
 *
 * `close` is the seam for the close zoom (faces, pores; a later PR): it is never picked while `close.on` is false, and
 * a kit draws it as `near` until it has a close build. Pure: no DOM, no clock.
 */

/** Detail levels, finest first. */
export type FigureDetail = 'close' | 'near' | 'mid' | 'far';
export const FIGURE_DETAILS: readonly FigureDetail[] = ['close', 'near', 'mid', 'far'];

export interface FigureDetailConfig {
  /** The neutral figure's height, m (3d_engine's base body is ~1.86 m); a figure's own scale multiplies it. */
  heightM: number;
  /**
   * Share of the view's height a figure must fill to be drawn at `near`. 0.33 is 3d_engine's own phone rule (near under
   * 6 m) seen through a 50° lens: the same sizes it was tuned for, whatever the lens (~280 px of an 844 px tall screen).
   */
  near: number;
  /** ... at `mid`: 0.10, 3d_engine's 20 m through a 50° lens (~39 px of a 390 px tall screen held sideways); smaller: `far`. */
  mid: number;
  /** A figure keeps a finer level until its share falls this fraction under that level's threshold (no flicker at the edge). */
  hold: number;
  /** Triangles for all the figures together, per device. The phone's is under 3d_engine's whole-figure budget (`GEAR.budget.phone.tris` 360k) to leave room for the ball, marks and shadows. */
  trisBudget: Record<'phone' | 'desktop', number>;
  /** The close zoom (later PR): off until faces can be built on the field. `share`: its threshold; `max`: figures at once. */
  close: { on: boolean; share: number; max: number };
}

export const DEFAULT_FIGURE_DETAIL: FigureDetailConfig = {
  heightM: 1.86,
  near: 0.33,
  mid: 0.1,
  hold: 0.15,
  trisBudget: { phone: 300_000, desktop: 800_000 },
  close: { on: false, share: 0.45, max: 1 },
};

/** A figure `heightM` tall, `distM` from the camera, through a vertical field of view of `fovDeg`: its share of the view's height (≥ 0). */
export function screenShare(heightM: number, distM: number, fovDeg: number): number {
  const span = 2 * distM * Math.tan((fovDeg * Math.PI) / 360);
  if (!(span > 0)) return Infinity;
  return Math.max(0, heightM / span);
}

const rank = (d: FigureDetail): number => FIGURE_DETAILS.indexOf(d);

/** The level a share asks for (the budget aside): `prev`, if finer, holds until the share falls `hold` under its threshold. */
export function wantedDetail(share: number, prev: FigureDetail | null, cfg: FigureDetailConfig = DEFAULT_FIGURE_DETAIL): FigureDetail {
  const floor = (d: FigureDetail): number => (d === 'close' ? (cfg.close.on ? cfg.close.share : Infinity) : d === 'near' ? cfg.near : d === 'mid' ? cfg.mid : 0);
  const raw: FigureDetail = share >= floor('close') ? 'close' : share >= cfg.near ? 'near' : share >= cfg.mid ? 'mid' : 'far';
  if (prev && rank(prev) < rank(raw) && (prev !== 'close' || cfg.close.on) && share >= floor(prev) * (1 - cfg.hold)) return prev;
  return raw;
}

/** One figure as `pickDetails` sees it: its share, its level last frame, and what each level costs (missing: free). */
export interface DetailAsk {
  share: number;
  prev: FigureDetail | null;
  tris: Partial<Record<FigureDetail, number>>;
}

/** Scratch arrays `pickDetails` may reuse frame to frame (no garbage per frame); a fresh one is made when absent. */
export interface DetailScratch {
  out: FigureDetail[];
  order: number[];
  key: number[];
}
export const detailScratch = (): DetailScratch => ({ out: [], order: [], key: [] });

/**
 * Every figure's level: each starts at `far`; then, biggest on screen first (ties by order), each takes the finest level
 * it wants that still fits the budget (else the next coarser). At most `close.max` close at once (the rest drop to near).
 * `close` costs what `near` does when the kit gives no close cost.
 *
 * The budget goes to incumbents first: a figure already drawn finer than `far` queues as if `hold` bigger, so two men
 * of nearly the same size can't trade a level back and forth every frame when the budget is full; a newcomer takes it
 * only once he is drawn `hold` bigger than the man who has it.
 *
 * `scratch`: arrays to reuse (the result is `scratch.out`, overwritten on the next call).
 */
export function pickDetails(figs: readonly DetailAsk[], device: 'phone' | 'desktop' = 'phone', cfg: FigureDetailConfig = DEFAULT_FIGURE_DETAIL, scratch: DetailScratch = detailScratch()): FigureDetail[] {
  const cost = (f: DetailAsk, d: FigureDetail): number => f.tris[d] ?? (d === 'close' ? f.tris.near : undefined) ?? 0;
  const n = figs.length, out = scratch.out, order = scratch.order, key = scratch.key;
  out.length = n;
  order.length = n;
  key.length = n;
  let spent = 0;
  for (let i = 0; i < n; i++) {
    const f = figs[i]!;
    out[i] = 'far';
    spent += cost(f, 'far');
    order[i] = i;
    key[i] = f.prev && f.prev !== 'far' ? f.share * (1 + cfg.hold) : f.share;
  }
  const budget = cfg.trisBudget[device];
  let closeLeft = cfg.close.max;
  order.sort((a, b) => key[b]! - key[a]! || a - b);
  for (const i of order) {
    const f = figs[i]!;
    let want = wantedDetail(f.share, f.prev, cfg);
    if (want === 'close' && closeLeft <= 0) want = 'near';
    for (let r = rank(want); r < rank('far'); r++) {
      const d = FIGURE_DETAILS[r]!;
      const extra = cost(f, d) - cost(f, 'far');
      if (spent + extra <= budget) {
        out[i] = d;
        spent += extra;
        if (d === 'close') closeLeft--;
        break;
      }
    }
  }
  return out;
}
