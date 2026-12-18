/**
 * B1-a (J, 2026-12-18 01:00): "the presnap/post-whistle jitter is gone (UAT). What remains: after a play ends, the ball
 * carrier and tackler shift about a yard." One drawn position per man, anchored to the sim position: a beaten man lies
 * where the sim had him and gets up from that same place, and a man going back to the sim (or pushed clear of a pile)
 * is moved there at a capped speed, never snapped (`ContactTimingConfig.settleMps`, src/client/game/contact.ts).
 *
 * The probe (./post_whistle_probe.ts) replays every non-kick snap of the first logged league game (`loggedGames(1)`, 133
 * plays) and draws each at 60 fps the way `World.frame` does: sim roots (`toWorld`), `Contacts` with the real kit's clips
 * (`kitContact`), each man's last shown root. It checks, from the whistle on:
 *  1. a man not inside his pair's clip (lying, getting up, released, pushed, leaning) is drawn moving at most
 *     `settleMps` relative to the sim in one frame;
 *  2. no man at all moves more than `CLIP_TRAVEL_M` relative to the sim in one frame (a clip's own fast travel, the
 *     tackler's lunge and the fall, passes; a snap does not);
 *  3. a man lying or getting up stays anchored where the sim had him when he went down: his body (the root under his
 *     hips) closes on that spot at no more than `settleMps` and is within `ANCHOR_TOL_M` of it once there.
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_CONTACT_TIMING } from '../../../src/game/motion_pick';
import { loggedGames } from '../../game/run_precision_measure';
import { probePlay, snapRows, type ProbeFrame } from './post_whistle_probe';

const FPS = 60;
/** The most a man's drawn place may move in one frame relative to the sim's own motion when no clip is moving him. */
const EASE_FRAME_M = DEFAULT_CONTACT_TIMING.settleMps / FPS;
/** Float slack on that. */
const EPS_M = 1e-3;
/** A paired clip's own fastest travel per frame (the fall, skid, lunge; the loggedGames(1) maximum is 0.325 m): anything above is a teleport. */
const CLIP_TRAVEL_M = 0.35;
/** A lying or rising man is this close (m) to where the sim had him when he went down, once eased there. */
const ANCHOR_TOL_M = 0.02;

const place = (f: ProbeFrame, id: string) => f.at.get(id) ?? f.drawn.get(id)!;

interface Hit { play: number; man: string; sinceWhistleS: number; m: number; stage: string }

function measure() {
  const wh = loggedGames(1)[0]!;
  const rows = snapRows(wh);
  const eased: Hit[] = [], any: Hit[] = [], anchor: (Hit & { gapM: number; allowedM: number })[] = [];
  let frames = 0, maxEased = 0, maxAny = 0;
  for (const i of rows) {
    const fr = probePlay(wh, i);
    for (let k = 1; k < fr.length; k++) {
      const a = fr[k - 1]!, b = fr[k]!;
      if (b.phase !== 'resolved') continue;
      for (const id of b.drawn.keys()) {
        frames++;
        // Both frames' bodies by the same measure: the root under his hips when both have one, else the figure's roots.
        const both = a.at.has(id) && b.at.has(id);
        const p = both ? a.at.get(id)! : a.drawn.get(id)!, r = both ? b.at.get(id)! : b.drawn.get(id)!;
        const s0 = a.sim.get(id)!, s1 = b.sim.get(id)!;
        // Lying or rising, a man is anchored where the sim had him: his own move is the measure. Else it is his move less the sim's.
        const m = both ? Math.hypot(r.x - p.x, r.z - p.z) : Math.hypot(r.x - p.x - (s1.x - s0.x), r.z - p.z - (s1.z - s0.z));
        const stage = `${a.held.get(id) ?? '-'}>${b.held.get(id) ?? '-'}`;
        const hit = { play: i, man: id, sinceWhistleS: +b.sinceWhistleS.toFixed(3), m: +m.toFixed(3), stage };
        maxAny = Math.max(maxAny, m);
        if (m > CLIP_TRAVEL_M) any.push(hit);
        if (a.held.get(id) !== 'pair' && b.held.get(id) !== 'pair') {
          maxEased = Math.max(maxEased, m);
          if (m > EASE_FRAME_M + EPS_M) eased.push(hit);
        }
      }
    }
    // Anchored: each run of consecutive down/getup frames of a man, measured from where the sim had him at its first.
    const lying = (f: ProbeFrame, id: string) => ['down', 'getup'].includes(f.held.get(id) ?? '');
    for (const id of fr[fr.length - 1]!.drawn.keys()) {
      let k0 = -1, spot: { x: number; z: number } | null = null, gap0 = 0;
      for (let k = 0; k < fr.length; k++) {
        const f = fr[k]!;
        if (!lying(f, id)) { k0 = -1; continue; }
        if (k0 < 0) {
          k0 = k;
          spot = { x: f.sim.get(id)!.x, z: f.sim.get(id)!.z };
        }
        const q = place(f, id), gap = Math.hypot(q.x - spot!.x, q.z - spot!.z);
        if (k === k0) gap0 = gap;
        // He starts where the clip left him and closes on the spot at `settleMps`; never farther than that allows.
        const allowed = Math.max(ANCHOR_TOL_M, gap0 - EASE_FRAME_M * (k - k0)) + EPS_M;
        if (gap > allowed + EASE_FRAME_M) anchor.push({ play: i, man: id, sinceWhistleS: +f.sinceWhistleS.toFixed(3), m: +gap.toFixed(3), stage: f.held.get(id)!, gapM: +gap.toFixed(3), allowedM: +allowed.toFixed(3) });
      }
    }
  }
  return { plays: rows.length, frames, eased, any, anchor, maxEased, maxAny };
}

describe('post-whistle shift (B1-a)', () => {
  const r = measure();
  const worst = (xs: Hit[]) => xs.sort((x, y) => y.m - x.m).slice(0, 5).map((h) => `play ${h.play} ${h.man} ${h.m} m at ${h.sinceWhistleS} s (${h.stage})`).join('; ');

  it('probes all 133 logged plays', () => {
    expect(r.plays).toBe(133);
    expect(r.frames).toBeGreaterThan(100000);
  });

  it('no man not in his clip is drawn moving more than settleMps relative to the sim in one frame after the whistle', () => {
    expect(r.eased.length, `${r.eased.length} frames over ${EASE_FRAME_M.toFixed(3)} m (max ${r.maxEased.toFixed(3)} m): ${worst(r.eased)}`).toBe(0);
  });

  it('no man is drawn snapping more than a clip can travel in one frame after the whistle', () => {
    expect(r.any.length, `${r.any.length} frames over ${CLIP_TRAVEL_M} m (max ${r.maxAny.toFixed(3)} m): ${worst(r.any)}`).toBe(0);
  });

  it('a downed man stays anchored where the sim had him, and gets up from there', () => {
    expect(r.anchor.length, `${r.anchor.length} frames off the anchor: ${worst(r.anchor)}`).toBe(0);
  });
});
