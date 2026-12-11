// The broadcast camera (J, 2026-12-11: "Fix cameras to match their height and angle"): the TV's all-22 camera, high and
// far behind the offense with a long lens. Wide is that shot in both orientations, Tight the same angle and lens from
// closer, Auto the framing rule from the same camera. The camera runs as the screen runs it (framing, mode, aim, the rig
// with its springs, the ball-centering loop), from the formation through the play, on a 932 x 430 phone held sideways
// and a 390 x 844 one upright.
import { BROADCAST, createBroadcast } from '3d_engine/index.js';
import { describe, expect, it } from 'vitest';
import { createPlay, DEFAULT_GAME_CONFIG, renderView, resolveConfig, step, type RenderView } from '../../engine/src';
import { routeLines } from '../../src/client/game/diagram';
import { aimShot, ballTrimStep, broadcastGeometry, cameraInput, catchDots, DEFAULT_CONTROLS, DEFAULT_SCREEN, focalPoint, presetView, NO_OFFSET, rigConfig, shotVariant, standsClearM, standsDepthM, standsHeightM, toWorld, viewCamera, withCameraMode, type CameraMode, type CameraShot, type FramingInput, type GroundOffset } from '../../src/game';
import { planStadium } from '3d_engine/stadium_plan.js';
import proBowl from '3d_engine/kits/football/presets/pro_bowl.json';
import { projector } from './screen_camera_harness';

const size = { widthYds: 53.33, totalYds: 120 };
const yardM = DEFAULT_SCREEN.yardM;
const cam = DEFAULT_SCREEN.camera;
const SIDEWAYS = { w: 932, h: 430 };
const UPRIGHT = { w: 390, h: 844 };
type P3 = { x: number; y: number; z: number };

interface Snap {
  phase: RenderView['phase'];
  shot: CameraShot;
  /** Screen height (0 top - 1 bottom) of the line of scrimmage under the ball. */
  los: number;
  /** Yards of ground seen behind the line (bottom edge) and past it (top edge), down the ball's line. */
  behind: number;
  ahead: number;
  /** The sidelines across the screen at the line (0 left - 1 right). */
  sides: [number, number];
  /** Median player height (share of the screen's). */
  playerH: number;
  /** Each player's feet on the screen (0..1 both ways), with his side and role. */
  players: { x: number; y: number; side: string; role: string; dy: number; dx: number }[];
  trim: GroundOffset;
  /** The camera as drawn. */
  cam: { pos: P3; look: P3; fov: number };
  /** How far the camera looks down (degrees below level) and the frame's top edge below level (> 0: the top is ground, not sky). */
  pitch: number;
  topDown: number;
  /** Mild perspective: the field's width on the screen 30 yd past the line over 10 yd behind it, and a 5 yd strip's height 10 yd behind over 30 past. */
  widthRatio: number;
  spacingRatio: number;
  /** The ball on the screen (0..1 both ways). */
  ball: { x: number; y: number };
}

function frames(playId: string, mode: CameraMode, screen = SIDEWAYS, seed = 3, yardsToGoal = 50): Snap[] {
  const config = resolveConfig(DEFAULT_GAME_CONFIG);
  let s = step(createPlay(config, { seed, down: 1, distance: 10, yardsToGoal }), [{ type: 'callPlay', playId }], config);
  const routes = s.call.type === 'pass' ? routeLines(s, config, 3).flatMap((r) => r.points) : [];
  const rigCfg = rigConfig(BROADCAST, { ease: {}, ...cam.rig }) as { behind: Record<string, number>; frame: Record<string, number> };
  const rigTight = rigCfg.frame['tight']!, rigMargin = rigCfg.frame['margin']!;
  const aspect = screen.w / screen.h;
  const rig = createBroadcast({ variant: shotVariant(cam, aspect), cfg: rigCfg });
  const dtS = config.sim.tickMs / 1000 / 3;
  let prev: RenderView | null = null, trim: GroundOffset = NO_OFFSET;
  const out: Snap[] = [];
  const PRE = 60;
  for (let k = 0; k < 400; k++) {
    if (k === PRE) s = step(s, [{ type: 'snap' }], config);
    if (k > PRE && s.phase !== 'live') break;
    const view = renderView(s, config);
    const dots = s.call.type === 'pass' && s.phase === 'live' ? catchDots(s, config, DEFAULT_CONTROLS.dots).map((d) => d.at) : [];
    const framing: FramingInput = { view, prev, offense: 0, routePoints: routes, ballTarget: s.ball.status === 'inFlight' ? s.ball.to : null, size, yardM, tickMs: config.sim.tickMs, ...(dots.length ? { catchPoints: dots } : {}) };
    const moded = withCameraMode(cameraInput(framing, cam, aspect), mode, framing, cam);
    let shot = null as unknown as { pos: { x: number; y: number; z: number }; look: { x: number; y: number; z: number }; fov: number };
    for (let f = 0; f < 3; f++) {
      const fit = aimShot(moded, framing, cam, trim, !!s.yac);
      rigCfg.behind['ahead'] = fit.ahead;
      rigCfg.frame['tight'] = fit.frameTight ?? rigTight;
      rigCfg.frame['margin'] = fit.margin ?? rigMargin;
      if (fit.behind) { rigCfg.behind['back'] = fit.behind.back; rigCfg.behind['height'] = fit.behind.height; }
      shot = rig.update(fit, dtS);
      trim = ballTrimStep(trim, framing, shot, dtS, cam);
    }
    if (k >= PRE - 1) {
      const at = projector(shot, screen.w, screen.h);
      const W = (p: { x: number; y: number }, h = 0) => toWorld(p, h, 0, size, yardM);
      const bx = view.ball.pos.x, los = view.losY;
      const yAt = (dy: number) => at(W({ x: bx, y: los + dy })).y / screen.h;
      let lo = -80, hi = 0;
      for (let j = 0; j < 30; j++) { const m = (lo + hi) / 2; if (yAt(m) > 1) lo = m; else hi = m; }
      let lo2 = 0, hi2 = 150;
      for (let j = 0; j < 30; j++) { const m = (lo2 + hi2) / 2, y = yAt(m); if (y >= 0 && y < 1.5) lo2 = m; else hi2 = m; }
      const players = view.players.map((p) => {
        const a = at(W(p.pos)), head = at({ ...W(p.pos), y: 1.9 });
        return { x: a.x / screen.w, y: a.y / screen.h, side: p.side, role: p.role, dy: p.pos.y - los, dx: p.pos.x - bx, h: (a.y - head.y) / screen.h };
      });
      const pitch = (Math.atan2(shot.pos.y - shot.look.y, Math.hypot(shot.look.x - shot.pos.x, shot.look.z - shot.pos.z)) * 180) / Math.PI;
      const wide = (dy: number) => at(W({ x: size.widthYds, y: los + dy })).x - at(W({ x: 0, y: los + dy })).x;
      const strip = (dy: number) => at(W({ x: bx, y: los + dy })).y - at(W({ x: bx, y: los + dy + 5 })).y;
      const b = at(W(view.ball.pos, view.ball.height));
      out.push({
        phase: view.phase, shot: moded, los: yAt(0), behind: -(lo + hi) / 2, ahead: (lo2 + hi2) / 2,
        sides: [at(W({ x: 0, y: los })).x / screen.w, at(W({ x: size.widthYds, y: los })).x / screen.w],
        playerH: players.map((p) => p.h).sort((a, b) => a - b)[11]!, players, trim,
        cam: shot, pitch, topDown: pitch - shot.fov / 2, widthRatio: wide(30) / wide(-10), spacingRatio: strip(-10) / strip(30), ball: { x: b.x / screen.w, y: b.y / screen.h },
      });
    }
    prev = view;
    if (s.phase === 'live') s = step(s, [], config);
  }
  return out;
}

const onScreen = (p: { x: number; y: number }) => p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1;

const R = Math.PI / 180;
const dist = (a: P3, b: P3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/**
 * The frame's top edge, from the camera: its height (m) where it passes the back of the stands behind the far end line
 * (the offense attacks +z). Under the stands' top: it lands on the field or in the stands, not over them into the dark.
 */
/** The score bug's bottom edge (share of the screen's height): the old Tight band's top (`modes.tight.landscape.band.top`, 0.14). */
const SCORE_BUG_BOTTOM = 0.14;
const LAST = cam.stands.tiers[cam.stands.tiers.length - 1]!;
function topOverStands(s: Snap): number {
  const S = cam.stands;
  const end = (size.totalYds / 2) * yardM, back = end + S.fromEndLineM + LAST.backM;
  return s.cam.pos.y - Math.tan(s.topDown * R) * (back - s.cam.pos.z);
}

for (const [name, screen] of [['sideways (932 x 430)', SIDEWAYS], ['upright (390 x 844)', UPRIGHT]] as const) {
  const G = broadcastGeometry(cam, screen.w / screen.h);
  describe(`Wide ${name}: the TV all-22 camera, high and far behind the offense with a long lens`, () => {
    for (const play of ['fourVerticals', 'outsideZone']) {
      const f = frames(play, 'wide', screen);
      const snap = f[0]!;
      it(`${play}: at the snap the line sits a little below the middle, the camera looks down at the broadcast angle, perspective mild`, () => {
        expect(snap.phase).toBe('presnap');
        expect(snap.los).toBeGreaterThan(0.58);
        expect(snap.los).toBeLessThan(0.62);
        expect(Math.abs(snap.pitch - G.elevDeg)).toBeLessThan(5);
        // More ground past the line than behind it, and the defense and beyond in view.
        expect(snap.ahead).toBeGreaterThan(snap.behind * 1.5);
        expect(snap.ahead).toBeGreaterThan(50);
        // Mild perspective (before: the field at +30 was 0.46 as wide as at -10, a 5 yd strip 4.5x taller near than far).
        expect(snap.widthRatio).toBeGreaterThan(0.7);
        expect(snap.spacingRatio).toBeLessThan(2);
        if (screen === SIDEWAYS) {
          // Both sidelines at the line, players small but clear (before: 3.7% from a low 61 deg lens 29 m away).
          expect(snap.sides[0]).toBeGreaterThan(0.02);
          expect(snap.sides[1]).toBeLessThan(0.98);
          expect(snap.behind).toBeGreaterThan(18);
          expect(snap.playerH).toBeGreaterThan(0.06);
          expect(snap.playerH).toBeLessThan(0.08);
          expect(snap.cam.fov).toBeLessThan(20);
        } else {
          // The field fills the screen: the frame's top is well under the horizon (before: 5 deg, the dark band over the field).
          expect(snap.topDown).toBeGreaterThan(12);
          expect(snap.playerH).toBeGreaterThan(0.013);
        }
      });
      it(`${play}: every player on the screen at every frame of the play`, () => {
        for (const fr of f) expect(fr.players.filter((p) => !onScreen(p))).toEqual([]);
      });
    }
    it('is held (not re-aimed at the ball) and the ball-centering loop stays at rest under it', () => {
      const f = frames('fourVerticals', 'wide', screen);
      expect(f.every((fr) => fr.shot.held)).toBe(true);
      expect(f.every((fr) => fr.trim.x === 0 && fr.trim.z === 0)).toBe(true);
    });
  });

  describe(`Tight ${name}: Wide from closer (the same angle and lens)`, () => {
    for (const play of ['fourVerticals', 'outsideZone']) {
      const w = frames(play, 'wide', screen), t = frames(play, 'tight', screen);
      it(`${play}: at the snap the same pitch and lens, distK of the distance, players bigger, the line where Wide has it`, () => {
        const a = w[0]!, b = t[0]!;
        expect(Math.abs(a.pitch - b.pitch)).toBeLessThan(0.2);
        expect(Math.abs(a.cam.fov - b.cam.fov) / a.cam.fov).toBeLessThan(0.02);
        expect(dist(b.cam.pos, b.cam.look) / dist(a.cam.pos, a.cam.look)).toBeCloseTo(cam.modes.tight.distK, 1);
        expect(b.playerH).toBeGreaterThan(a.playerH * 1.3);
        expect(b.los).toBeGreaterThan(0.58);
        expect(b.los).toBeLessThan(0.62);
      });
      it(`${play}: at the snap the box (the line, the backs, the box defenders) is on the screen clear of the HUD: under the score bug, out of the bottom thumb corners`, () => {
        const b = t[0]!;
        const C = screen === SIDEWAYS ? cam.view.thumbCorners.landscape : cam.view.thumbCorners.portrait;
        const box = b.players.filter((p) => Math.abs(p.dx) <= cam.modes.tight.boxYds && p.dy >= -cam.modes.tight.boxDeepYds && p.dy <= cam.modes.tight.boxDeepYds);
        expect(box.length).toBeGreaterThanOrEqual(12);
        for (const p of box) {
          expect(onScreen(p), `${p.side} ${p.role}`).toBe(true);
          expect(p.y, `${p.side} ${p.role}`).toBeGreaterThan(SCORE_BUG_BOTTOM);
          expect(p.y > 1 - C.up && (p.x < C.across || p.x > 1 - C.across), `${p.side} ${p.role} at ${p.x.toFixed(2)}, ${p.y.toFixed(2)}`).toBe(false);
        }
      });
      it(`${play}: the ball on the screen at every frame`, () => {
        for (const fr of t) expect(onScreen(fr.ball)).toBe(true);
        expect(t.every((fr) => fr.shot.held)).toBe(true);
      });
    }
  });

  describe(`Auto ${name}: J's framing rule from the broadcast camera`, () => {
    for (const play of ['fourVerticals', 'outsideZone']) {
      it(`${play}: the camera looks down at the broadcast angle all play (the lens does the zooming), the ball on the screen`, () => {
        const f = frames(play, 'auto', screen);
        for (const fr of f) {
          expect(Math.abs(fr.pitch - G.elevDeg)).toBeLessThan(2.5);
          expect(onScreen(fr.ball)).toBe(true);
        }
        if (screen === UPRIGHT) expect(f[0]!.topDown).toBeGreaterThan(12);
      });
    }
  });

  describe(`no empty band ${name}: every frame's top lands on the field or in the far stands, deep routes included`, () => {
    for (const play of ['fourVerticals', 'smash']) {
      for (const ytg of [50, 18, 1]) {
        for (const mode of ['wide', 'tight'] as const) {
          it(`${play} from the opponent's ${ytg}, ${mode}: every frame, snap to whistle`, () => {
            const f = frames(play, mode, screen, 3, ytg);
            expect(f.length).toBeGreaterThan(20);
            const bad = f.map((fr, k) => ({ k, top: topOverStands(fr), down: fr.topDown })).filter((x) => !(x.down > 0) && !(x.top <= LAST.topM + 0.5));
            expect(bad).toEqual([]);
          });
        }
      }
    }
    it('auto, at the snap from the 18', () => {
      const s = frames('fourVerticals', 'auto', screen, 3, 18)[0]!;
      expect(s.topDown > 0 || topOverStands(s) <= LAST.topM).toBe(true);
    });
  });
}

describe('the stands round the field', () => {
  it('the config is the venue bowl (pro_bowl.json through planStadium)', () => {
    const p = planStadium(proBowl);
    expect(cam.stands.tiers.length).toBe(p.tiers.length);
    p.tiers.forEach((t, k) => {
      const c = cam.stands.tiers[k]!;
      expect(c.frontM).toBeCloseTo(t.front, 0);
      expect(c.backM).toBeCloseTo(t.back, 0);
      expect(c.baseM).toBeCloseTo(t.base, 0);
      expect(c.topM).toBeCloseTo(k === p.tiers.length - 1 ? p.height : t.top, 0);
    });
  });
  // The camera as drawn (the rig's springs and all), every frame: on the field side of the stands, or over the seats
  // with the crowd's heads under it (never between the decks, under a tier's front edge), its line of sight to the
  // line clear of the seats, and no further out than the clamp (the rig's own dolly-back doesn't override it).
  const clear = (fr: Snap, spot: P3) => {
    const S = cam.stands, out: string[] = [];
    const sCam = standsDepthM(cam, fr.cam.pos.x, fr.cam.pos.z, size, yardM);
    if (sCam >= 0 && fr.cam.pos.y < standsHeightM(cam, sCam) + S.clearM - 0.3) out.push(`camera at ${sCam.toFixed(1)} m into the stands, ${fr.cam.pos.y.toFixed(1)} m up`);
    for (let t = 0; t <= 1; t += 0.01) {
      const x = fr.cam.pos.x + (spot.x - fr.cam.pos.x) * t, y = fr.cam.pos.y + (spot.y - fr.cam.pos.y) * t, z = fr.cam.pos.z + (spot.z - fr.cam.pos.z) * t;
      const sd = standsDepthM(cam, x, z, size, yardM);
      if (sd >= 0 && y < standsHeightM(cam, sd) + 0.5) { out.push(`sight line into the seats ${sd.toFixed(1)} m in`); break; }
    }
    return out;
  };
  // Where the middle of the frame meets the ground.
  const ground = (fr: Snap): P3 => {
    const { pos, look } = fr.cam, t = pos.y / Math.max(1e-6, pos.y - look.y);
    return { x: pos.x + (look.x - pos.x) * t, y: 0, z: pos.z + (look.z - pos.z) * t };
  };
  for (const [name, screen] of [['sideways', SIDEWAYS], ['upright', UPRIGHT]] as const) {
    for (const own of [1, 5, 25, 30]) {
      for (const mode of ['wide', 'tight', 'auto'] as const) {
        it(`${name}, from your own ${own}, ${mode}: the camera stays in front of the stands and sees over them, every frame`, () => {
          const f = frames('fourVerticals', mode, screen, 3, 100 - own);
          const bad = f.flatMap((fr, k) => clear(fr, ground(fr)).map((m) => `${k}: ${m}`));
          expect(bad).toEqual([]);
        });
      }
      it(`${name}, from your own ${own}: Wide's camera no further from the line than the clamp (no dolly-back past it)`, () => {
        const s = frames('fourVerticals', 'wide', screen, 3, 100 - own)[0]!;
        const G = broadcastGeometry(cam, screen.w / screen.h);
        const spot = toWorld({ x: size.widthYds / 2, y: own + 10 }, 0, 0, size, yardM);
        const want = standsClearM(cam, { x: 0, z: spot.z, size, yardM }, { x: 0, z: -1 }, G.elevDeg, G.distM);
        const back = spot.z - s.cam.pos.z;
        expect(back).toBeLessThanOrEqual(want * Math.cos(G.elevDeg * R) + 1);
        // Sideways (25 deg) the stands behind your own 5 are in the way; upright (42 deg) the camera clears them.
        if (own <= 5 && screen === SIDEWAYS) expect(want).toBeLessThan(G.distM);
      });
    }
  }
  it('the stands model: in front of them nothing; a tier from its front edge up its seats; its back solid behind it', () => {
    expect(standsHeightM(cam, -1)).toBe(0);
    expect(standsHeightM(cam, 0)).toBeCloseTo(1.4, 5);
    // Between the decks (over tier 1's seats, under tier 2's front edge) the stands are tier 2's: no camera there.
    expect(standsHeightM(cam, 15)).toBeGreaterThan(16);
    expect(standsHeightM(cam, 60)).toBeCloseTo(44.9, 5);
    // A box round the field: past the end line, past the sideline, the further of the two.
    const end = (size.totalYds / 2) * yardM, side = (size.widthYds / 2) * yardM;
    expect(standsDepthM(cam, 0, end + 12.1 + 5, size, yardM)).toBeCloseTo(5, 5);
    expect(standsDepthM(cam, -(side + 17.6 + 3), 0, size, yardM)).toBeCloseTo(3, 5);
    expect(standsDepthM(cam, 0, 0, size, yardM)).toBeLessThan(0);
  });
  it('the old edge check stood the camera between the decks from your own 1; now it stops in front of the second tier', () => {
    const G = cam.broadcast.landscape, e = G.elevDeg * R;
    const spot = toWorld({ x: size.widthYds / 2, y: 11 }, 0, 0, size, yardM);
    const d = standsClearM(cam, { x: 0, z: spot.z, size, yardM }, { x: 0, z: -1 }, G.elevDeg, G.distM);
    const camS = standsDepthM(cam, 0, spot.z - d * Math.cos(e), size, yardM), camY = d * Math.sin(e);
    expect(camS).toBeLessThan(cam.stands.tiers[1]!.frontM - cam.stands.frontGapM + 0.6);
    expect(camY).toBeGreaterThan(standsHeightM(cam, camS) + cam.stands.clearM);
  });
});

describe('the user view (src/game/user_view.ts): the Wide preset is the Wide shot', () => {
  for (const [name, screen] of [['sideways', SIDEWAYS], ['upright', UPRIGHT]] as const) {
    it(`${name}: the Wide preset's camera matches Wide's at the snap (same line of sight, the line as far down, about the same lens)`, () => {
      const config = resolveConfig(DEFAULT_GAME_CONFIG);
      const s = step(createPlay(config, { seed: 3, down: 1, distance: 10, yardsToGoal: 50 }), [{ type: 'callPlay', playId: 'fourVerticals' }], config);
      const view = renderView(s, config);
      const v = presetView('wide', cam);
      const c = viewCamera(v, focalPoint(view, v, cam), cam, screen.w / screen.h, 0, size, yardM);
      const wide = frames('fourVerticals', 'wide', screen)[0]!;
      const pitch = (Math.atan2(c.pos.y - c.look.y, Math.hypot(c.look.x - c.pos.x, c.look.z - c.pos.z)) * 180) / Math.PI;
      // The camera on the same line of sight to the line under the ball (the broadcast elevation).
      const spot = toWorld({ x: view.ball.pos.x, y: view.losY }, 0, 0, size, yardM);
      const elev = (p: P3) => (Math.atan2(p.y - spot.y, Math.hypot(p.x - spot.x, p.z - spot.z)) * 180) / Math.PI;
      expect(Math.abs(elev(c.pos) - elev(wide.cam.pos))).toBeLessThan(0.5);
      if (screen === SIDEWAYS) expect(Math.abs(pitch - wide.pitch)).toBeLessThan(0.5);
      // The focal point (the line under the ball) sits losAt down.
      const at = projector(c, screen.w, screen.h);
      const los = at(toWorld({ x: view.ball.pos.x, y: view.losY }, 0, 0, size, yardM)).y / screen.h;
      expect(los).toBeCloseTo(broadcastGeometry(cam, screen.w / screen.h).losAt, 2);
      // Sideways the lens is the same; upright Wide's widens for the split ends (the view's lens holds acrossYds).
      if (screen === SIDEWAYS) {
        expect(Math.abs(c.fov - wide.cam.fov) / wide.cam.fov).toBeLessThan(0.05);
        expect(dist(c.pos, wide.cam.pos)).toBeLessThan(5);
      } else expect(c.fov).toBeLessThanOrEqual(wide.cam.fov * 1.01);
    });
  }
});
