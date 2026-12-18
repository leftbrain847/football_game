/**
 * B1-a (J, 2026-12-18 01:00): "the presnap/post-whistle jitter is gone (UAT). What remains: after a play ends, the ball
 * carrier and tackler shift about a yard." One drawn position per man, anchored to the sim position: a tackled carrier
 * and his tacklers come to rest on THEIR OWN sim positions (hips on the sim; not the dead-ball spot), a beaten man lies
 * where the sim had him and gets up from there, and everything else that eases (release, pile push, lock end) moves at
 * a capped speed relative to the sim (`ContactTimingConfig.settleMps`, src/client/game/contact.ts).
 *
 * The probe (./post_whistle_probe.ts) replays every non-kick snap of the first logged league game (`loggedGames(1)`, 133
 * plays) and draws each at 60 fps the way `World.frame` does: sim roots (`toWorld`), `Contacts` with the real kit's clips
 * (`kitContact`), each man's last shown root. From the whistle on, for ALL men and every frame, pair clips included:
 *  1. STEP: no man moves more than `settleMps` in one frame relative to the sim's own motion;
 *  2. PILE: a tackled carrier and his tacklers end with their hips within `PILE_TOL_M` of their sim positions;
 *  3. ANCHOR: a man lying or getting up closes on where the sim had him at no more than `settleMps`, to `ANCHOR_TOL_M`
 *     (no slack), and starts no farther than `ANCHOR_START_M` from it;
 *  4. NET: from his first frame after the whistle, a man travels no more than what gets him from where he is drawn to
 *     his sim position, plus `NET_M` (carrier, tackler, beaten man) or `clearM` (anyone else: the pile's push-clear).
 * The probe reads `Contacts.stages()` if it exists (so the file runs, and fails by assertion, on a Contacts without it).
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_CONTACT_TIMING } from '../../../src/game/motion_pick';
import { loggedGames } from '../../game/run_precision_measure';
import { probePlay, snapRows, type ProbeFrame } from './post_whistle_probe';

const FPS = 60;
/** The most a man's drawn place may move in one frame relative to the sim's own motion: the config's cap. */
const STEP_M = DEFAULT_CONTACT_TIMING.settleMps / FPS;
/** Float slack on any bound. */
const EPS_M = 1e-3;
/** A pile man's hips are this close (m) to his sim position at the end (sim and slide settle together). */
const PILE_TOL_M = 0.05;
/** A lying or rising man is this close (m) to where the sim had him when he went down, once eased there. */
const ANCHOR_TOL_M = 0.02;
/** The farthest (m) a clip leaves a man from the sim spot when he goes down: the leash cuts him at `leashM`, and the sim moves a frame or two on. */
const ANCHOR_START_M = DEFAULT_CONTACT_TIMING.leashM + 0.5;
/** A carrier, tackler or beaten man's net drawn travel beyond his sim's own, from the whistle on (m). */
const NET_M = 0.15;

const place = (f: ProbeFrame, id: string) => f.at.get(id) ?? f.drawn.get(id)!;
interface Hit { play: number; man: string; sinceWhistleS: number; m: number; what: string }

function measure() {
  const wh = loggedGames(1)[0]!;
  const rows = snapRows(wh);
  const step: Hit[] = [], pile: Hit[] = [], anchor: Hit[] = [], net: Hit[] = [];
  const pileEnd: number[] = [], pileNet: number[] = [];
  let frames = 0, maxStep = 0, maxNet = 0;
  for (const i of rows) {
    const { frames: fr, pile: pl } = probePlay(wh, i);
    const k0 = fr.findIndex((f) => f.phase === 'resolved');
    const last = fr[fr.length - 1]!;
    const inPile = new Set(pl ? [pl.carrierId, ...pl.tacklerIds] : []);
    const lying = (f: ProbeFrame, id: string) => ['down', 'getup'].includes(f.held.get(id) ?? '');
    for (const id of last.drawn.keys()) {
      for (let k = Math.max(1, k0 + 1); k < fr.length; k++) {
        const a = fr[k - 1]!, b = fr[k]!;
        frames++;
        // Both frames' bodies by the same measure: the root under his hips when both have one, else the figure's roots.
        const both = a.at.has(id) && b.at.has(id);
        const p = both ? a.at.get(id)! : a.drawn.get(id)!, r = both ? b.at.get(id)! : b.drawn.get(id)!;
        const s0 = a.sim.get(id)!, s1 = b.sim.get(id)!;
        // Anchored (lying, rising, a pile's hips): his own move is the measure when the sim has moved on; else less the sim's.
        const m = Math.hypot(r.x - p.x - (s1.x - s0.x), r.z - p.z - (s1.z - s0.z));
        maxStep = Math.max(maxStep, m);
        if (m > STEP_M + EPS_M) step.push({ play: i, man: id, sinceWhistleS: +b.sinceWhistleS.toFixed(3), m: +m.toFixed(3), what: `${a.held.get(id) ?? '-'}>${b.held.get(id) ?? '-'}` });
      }
      // Net travel from his first frame after the whistle to the end, beyond his sim's own.
      const f0 = fr[k0]!, beaten = fr.some((f) => lying(f, id));
      const start = lying(f0, id) ? place(f0, id) : f0.drawn.get(id)!, end = place(last, id);
      const s0 = f0.sim.get(id)!, s1 = last.sim.get(id)!;
      const n = Math.hypot(end.x - start.x - (s1.x - s0.x), end.z - start.z - (s1.z - s0.z));
      // He may travel what it takes to get from where he was drawn to his sim position, and no more than the bound beyond.
      const away = Math.hypot(start.x - s0.x, start.z - s0.z);
      const limit = away + (inPile.has(id) || beaten ? NET_M : DEFAULT_CONTACT_TIMING.clearM);
      maxNet = Math.max(maxNet, inPile.has(id) || beaten ? n : 0);
      if (n > limit + EPS_M) net.push({ play: i, man: id, sinceWhistleS: 0, m: +n.toFixed(3), what: inPile.has(id) ? 'pile' : beaten ? 'beaten' : 'other' });
      if (inPile.has(id)) {
        const e = Math.hypot(end.x - s1.x, end.z - s1.z);
        pileEnd.push(e);
        pileNet.push(n);
        if (e > PILE_TOL_M + EPS_M) pile.push({ play: i, man: id, sinceWhistleS: +last.sinceWhistleS.toFixed(2), m: +e.toFixed(3), what: id === pl!.carrierId ? 'carrier' : 'tackler' });
      }
      // Anchored: each run of consecutive down/getup frames, measured from where the sim had him at its first.
      let kk0 = -1, spot = { x: 0, z: 0 }, gap0 = 0;
      for (let k = 0; k < fr.length; k++) {
        const f = fr[k]!;
        if (!lying(f, id)) { kk0 = -1; continue; }
        if (kk0 < 0) { kk0 = k; spot = { x: f.sim.get(id)!.x, z: f.sim.get(id)!.z }; }
        const q = place(f, id), gap = Math.hypot(q.x - spot.x, q.z - spot.z);
        if (k === kk0) {
          gap0 = gap;
          if (gap0 > ANCHOR_START_M + EPS_M) anchor.push({ play: i, man: id, sinceWhistleS: +f.sinceWhistleS.toFixed(3), m: +gap.toFixed(3), what: 'start' });
        }
        const allowed = Math.max(ANCHOR_TOL_M, gap0 - STEP_M * (k - kk0)) + EPS_M;
        if (gap > allowed) anchor.push({ play: i, man: id, sinceWhistleS: +f.sinceWhistleS.toFixed(3), m: +gap.toFixed(3), what: f.held.get(id)! });
      }
    }
  }
  const med = (xs: number[]) => [...xs].sort((x, y) => x - y)[Math.floor(xs.length / 2)] ?? NaN;
  return { plays: rows.length, frames, step, pile, anchor, net, maxStep, maxNet, pileEndMedian: med(pileEnd), pileNetMedian: med(pileNet), pileMen: pileEnd.length };
}

describe('post-whistle shift (B1-a)', () => {
  const r = measure();
  const worst = (xs: Hit[]) => [...xs].sort((x, y) => y.m - x.m).slice(0, 5).map((h) => `play ${h.play} ${h.man} ${h.m} m at ${h.sinceWhistleS} s (${h.what})`).join('; ');

  it('probes all 133 logged plays and their tackle piles', () => {
    expect(r.plays).toBe(133);
    expect(r.frames).toBeGreaterThan(100000);
    expect(r.pileMen).toBeGreaterThan(150);
  });

  it('no man moves more than settleMps relative to the sim in one frame after the whistle, pair clips included', () => {
    expect(r.step.length, `${r.step.length} frames over ${STEP_M.toFixed(3)} m (max ${r.maxStep.toFixed(3)} m): ${worst(r.step)}`).toBe(0);
  });

  it('a tackled carrier and his tacklers end with their hips on their own sim positions', () => {
    expect(r.pile.length, `${r.pile.length} of ${r.pileMen} pile men end over ${PILE_TOL_M} m from the sim (median gap ${r.pileEndMedian.toFixed(2)} m): ${worst(r.pile)}`).toBe(0);
  });

  it('a downed man stays anchored where the sim had him, and gets up from there', () => {
    expect(r.anchor.length, `${r.anchor.length} frames off the anchor: ${worst(r.anchor)}`).toBe(0);
  });

  it('nobody travels more than a small distance beyond his sim after the whistle', () => {
    expect(r.net.length, `${r.net.length} men over their net bound (pile median net ${r.pileNetMedian.toFixed(2)} m, max ${r.maxNet.toFixed(2)} m): ${worst(r.net)}`).toBe(0);
  });
});
