import { describe, expect, it } from 'vitest';
import { pocketMoveOf } from '../../src/game/pocket_stick';
import { DEFAULT_CAMERA_DIAL as D, DEFAULT_CONTROLS, DEFAULT_SCREEN, defenseDial, dialedPos, dialSteer, dialTapped, dialTurnRad, orbitAbout, screenSampleToField, screenToField, standsClear, stickHeading, turnYaw, withCameraStyle } from '../../src/game';

// The camera dial (src/game/camera_dial.ts; J, 2026-12-12).
const CAM = DEFAULT_SCREEN.camera;
const size = { widthYds: 53.3, totalYds: 120 };
const yardM = DEFAULT_SCREEN.yardM;
const deg = (r: number) => (r * 180) / Math.PI;

describe('the camera dial: the thumb going round it', () => {
  it('a quarter turn clockwise on the screen (y down) is +90°; anticlockwise is negative', () => {
    const c = { x: 100, y: 100 };
    expect(deg(dialTurnRad({ x: 140, y: 100 }, { x: 100, y: 140 }, c))).toBeCloseTo(90, 9);
    expect(deg(dialTurnRad({ x: 100, y: 140 }, { x: 140, y: 100 }, c))).toBeCloseTo(-90, 9);
  });

  it('crossing the left (±180°) is the short way round, not a jump', () => {
    const c = { x: 0, y: 0 };
    const a = { x: -50, y: -1 }, b = { x: -50, y: 1 };
    expect(Math.abs(deg(dialTurnRad(a, b, c)))).toBeLessThan(3);
  });

  it('near the centre the angle jumps, so it turns nothing', () => {
    const c = { x: 0, y: 0 };
    expect(dialTurnRad({ x: D.deadPx - 1, y: 0 }, { x: 0, y: 40 }, c)).toBe(0);
    expect(dialTurnRad({ x: 40, y: 0 }, { x: 0, y: D.deadPx - 1 }, c)).toBe(0);
  });

  it('the yaw follows the thumb times the gain, held within ±maxYawDeg', () => {
    expect(turnYaw(0, Math.PI / 6)).toBeCloseTo(30 * D.gain, 9);
    expect(turnYaw(50, Math.PI / 2)).toBe(D.maxYawDeg);
    expect(turnYaw(-50, -Math.PI / 2)).toBe(-D.maxYawDeg);
    expect(turnYaw(0, Math.PI / 6, { ...D, gain: 2 })).toBeCloseTo(60, 9);
  });

  it('a quick press that barely moves is a tap (square again); a turn or a long hold is not', () => {
    expect(dialTapped(100, 2)).toBe(true);
    expect(dialTapped(100, D.tapMovePx + 1)).toBe(false);
    expect(dialTapped(D.tapMs + 1, 0)).toBe(false);
  });
});

describe('the camera dial: where the camera goes', () => {
  const look = { x: 0, y: 1, z: 0 };
  const pos = { x: 0, y: 40, z: -90 };

  it('it goes round the vertical through the point it looks at: height and ground distance kept', () => {
    const p = orbitAbout(pos, look, 30);
    expect(p.y).toBe(pos.y);
    expect(Math.hypot(p.x - look.x, p.z - look.z)).toBeCloseTo(90, 9);
    expect(deg(Math.atan2(p.x, -p.z))).toBeCloseTo(-30, 9);
    expect(orbitAbout(p, look, -30).x).toBeCloseTo(pos.x, 9);
    expect(orbitAbout(p, look, -30).z).toBeCloseTo(pos.z, 9);
  });

  it('square (yaw 0) leaves the rig\'s place untouched (the same object)', () => {
    const shot = { pos, look };
    expect(dialedPos(shot, 0, CAM, { size, yardM })).toBe(pos);
  });

  it('turned at midfield the camera keeps its distance and angle, and looks at the same point', () => {
    const shot = { pos, look };
    const p = dialedPos(shot, 25, CAM, { size, yardM });
    const d0 = Math.hypot(pos.x - look.x, pos.y - look.y, pos.z - look.z), d1 = Math.hypot(p.x - look.x, p.y - look.y, p.z - look.z);
    expect(d1).toBeLessThanOrEqual(d0 + 1e-9);
    const elev = (q: typeof pos) => Math.atan2(q.y - look.y, Math.hypot(q.x - look.x, q.z - look.z));
    expect(elev(p)).toBeCloseTo(elev(pos), 9);
  });

  it('turned toward a sideline the camera is brought in in front of the stands, never pushed further out', () => {
    // The broadcast camera far behind, turned the whole way: its ground line runs toward a sideline.
    const far = { x: 0, y: 42, z: -91 };
    const p = dialedPos({ pos: far, look }, D.maxYawDeg, CAM, { size, yardM });
    const d0 = Math.hypot(far.x - look.x, far.y - look.y, far.z - look.z), d1 = Math.hypot(p.x - look.x, p.y - look.y, p.z - look.z);
    expect(d1).toBeLessThan(d0 - 1);
    // Under Classic (no stands model) the distance is kept as it is.
    const classic = dialedPos({ pos: far, look }, D.maxYawDeg, withCameraStyle(CAM, 'classic'), { size, yardM });
    expect(Math.hypot(classic.x - look.x, classic.y - look.y, classic.z - look.z)).toBeCloseTo(d0, 9);
  });
});

describe('the camera dial: a turned camera, stick up is still up on the screen', () => {
  const T = DEFAULT_CONTROLS.touch;
  const centre = { x: 300, y: 700 };
  const up = { x: 300, y: 700 - T.dial.radiusPx };

  it('square: the very same heading and sample, nothing recomputed', () => {
    const st = dialSteer({ x: 330, y: 650 }, centre, T);
    expect(stickHeading(st, T.dial.deadZonePx, 0)).toBe(st.heading);
    const v = { x: 0.3, y: 0.7 };
    expect(screenToField(v, 0)).toBe(v);
    const s = { x: 0.2, y: -0.9, at: 5 };
    expect(screenSampleToField(s, 0)).toBe(s);
  });

  it('turned 40°: the field shows turned clockwise, so stick up steers the field direction 40° anticlockwise of downfield', () => {
    const h = stickHeading(dialSteer(up, centre, T), T.dial.deadZonePx, 40);
    const a = (40 * Math.PI) / 180;
    expect(h.x).toBeCloseTo(-Math.sin(a), 9);
    expect(h.y).toBeCloseTo(Math.cos(a), 9);
    // That field direction, shown by the turned camera (the field turned 40° clockwise on the screen), is straight up.
    const shownX = h.x * Math.cos(a) + h.y * Math.sin(a), shownY = -h.x * Math.sin(a) + h.y * Math.cos(a);
    expect(shownX).toBeCloseTo(0, 9);
    expect(shownY).toBeCloseTo(1, 9);
    // Unit length kept.
    expect(Math.hypot(h.x, h.y)).toBeCloseTo(1, 9);
  });

  it('the defense stick turns the same way; a resting run stick still runs straight downfield', () => {
    const d = stickHeading(defenseDial(up, centre, T), T.dial.deadZonePx, 40);
    expect(d.x).toBeLessThan(0);
    const rest = dialSteer(centre, centre, T);
    expect(stickHeading(rest, T.dial.deadZonePx, 40)).toEqual({ x: 0, y: 1 });
    expect(stickHeading(defenseDial(centre, centre, T), T.dial.deadZonePx, 40)).toEqual({ x: 0, y: 0 });
  });

  it('the pocket stick: up on the screen moves the QB the same turned way; its reach (the tuck) is unchanged', () => {
    const s = { x: 0, y: -1, at: 0 };
    const t = screenSampleToField(s, 40);
    expect(Math.hypot(t.x, t.y)).toBeCloseTo(1, 9);
    expect(t.at).toBe(0);
    const m = pocketMoveOf(t);
    expect(m.x).toBeLessThan(0);
    expect(m.y).toBeGreaterThan(0);
    expect(Math.atan2(-m.x, m.y) * 180 / Math.PI).toBeCloseTo(40, 0);
  });
});

describe('the camera dial: a turn just off square never jumps', () => {
  it('near your own goal line (the look point\'s check would pull the rig\'s own place in), 0.02° keeps the distance to the look point', () => {
    // The camera far behind the offense at its own 3: from the look point the end stands are in the way square behind.
    const look = { x: 0, y: 0, z: (-60 + 3) * yardM };
    const pos = { x: 0, y: 42, z: look.z - 91 };
    const d0 = Math.hypot(pos.x - look.x, pos.y - look.y, pos.z - look.z);
    const elev = (Math.atan2(42, 91) * 180) / Math.PI;
    // The case is real: measured from the look point alone, the rig's own place would be pulled in by metres.
    expect(standsClear(CAM, { x: look.x, z: look.z, size, yardM }, { x: 0, z: -1 }, elev, d0)).toBeLessThan(d0 - 1);
    const p = dialedPos({ pos, look }, 0.02, CAM, { size, yardM });
    expect(Math.abs(Math.hypot(p.x - look.x, p.y - look.y, p.z - look.z) - d0)).toBeLessThan(0.01);
  });
});
