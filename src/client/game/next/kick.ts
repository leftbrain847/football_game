/**
 * Kicks on the game screen (lane KI): the meter for yours, and every kick drawn from the engine's result. While one is up
 * it has the field, the camera and the thumb; the game underneath waits. The rules are elsewhere: the press
 * (src/game/next/ki_meter.ts), what it does (engine/src/sim/next/ki_kick.ts), the flight and the picture
 * (src/game/next/ki_flight.ts, ki_scene.ts). The screen (../screen.ts) says what is kicked and what happens after.
 */
import type { KickPress, RenderView, ResolvedConfig, SeriesState, Team } from '../../../../engine/src';
import { kickDrift, placeKickSeconds } from '../../../../engine/src';
import { toWorld, type FieldSize } from '../../../game/frame';
import { DEFAULT_FLIGHT, kickFlight, kickLine, type KickDone, type KickFlight } from '../../../game/next/ki_flight';
import { DEFAULT_METER, meterDown, meterMove, meterNudge, meterUp, newMeter, powerAt, strikeWord, swayAt, type MeterState } from '../../../game/next/ki_meter';
import { DEFAULT_SCENE, kickLineUp, kickShot, kickView, puntReach, sceneSeconds, type DrawnReturn, type KickCall, type KickLineUp, type SceneTime } from '../../../game/next/ki_scene';
import type { FieldPlay } from '../world';
import type { Hud } from '../hud';
import { el } from '../../ui';
import './kick.css';

interface Pt { x: number; y: number }

export interface KickHost {
  hud: Pick<Hud, 'overlay' | 'controls' | 'setHint'>;
  field: Pick<FieldPlay, 'frame' | 'screenPoint'>;
  venue: { camera: any; device: 'phone' | 'desktop'; render(dtS: number): void; resize(w: number, h: number): void };
  size: FieldSize;
  yardM: number;
  viewport(): { w: number; h: number };
  dpr(): number;
  /** The foot meets the ball; and it is good (or not). */
  thump(): void;
  cheer(good: boolean): void;
}

/** One kick to show. */
export interface KickAsk {
  call: KickCall;
  offense: Team;
  from: SeriesState;
  /** The line-up on the field now. */
  base: RenderView;
  /** The rules it is kicked under, before a press. */
  config: ResolvedConfig;
  /** Yours: the meter comes up. Theirs (or watched): it is kicked at once. */
  yours: boolean;
  /** "42-yard field goal", and the kicker's name when he has one. */
  title: string;
  /** The kicker: his accuracy (-1 to 1) steadies the line; a punter's usual distance. */
  accuracy: number;
  grossYds: number;
  /** Kick it: the engine's kick under this press, and the config it was kicked under. Called once. Null: there was no kick after all (`onDone` comes next). */
  decide(press: KickPress | null): { done: KickDone; config: ResolvedConfig; ret?: DrawnReturn } | null;
  /** The picture is over (or skipped): the game goes on. */
  onDone(): void;
  /** Back to the call, before it is kicked (yours). */
  onBack?(): void;
}

export const KICK_LOOK = {
  words: {
    hold: 'Hold to swing · slide to aim · let go in the gold', keys: 'Hold Space · ← → aim · let go in the gold',
    wind: 'Wind', yds: 'yd',
  },
  colors: { line: '#ffffff', edge: 'rgba(0, 0, 0, 0.55)', band: '#ffd21f', fill: '#ffffff', glass: 'rgba(8, 12, 18, 0.62)' },
  /** The meter: its width, height and gap from the right edge and the bottom, px. */
  bar: { w: 22, h: 210, right: 26, bottom: 150 },
  /** Theirs: the ball is snapped after this long, and struck this long after that, s. */
  auto: { snapS: 0.7, strikeS: 0.75 },
  /** A tap skips the rest of the picture once it has been in the air this long, s. */
  skipAfterS: 0.5,
  /** The posts' mark: a ring this big, and a punt's landing ring, in yards. */
  ringYds: { place: 0.9, punt: 3.5 },
};

export class KickPlay {
  private ask: KickAsk | null = null;
  private lined: KickLineUp | null = null;
  private meter: MeterState = newMeter('place');
  private done: { flight: KickFlight; ret: DrawnReturn; seconds: number; good: boolean; press: KickPress | null; config: ResolvedConfig } | null = null;
  private t: SceneTime = { held: null, struck: null };
  /** Seconds since the kick came up. */
  private up = 0;
  private prev: RenderView | null = null;
  private pointer: number | null = null;
  private nudge = 0;
  private thumb: Pt | null = null;
  private thumped = false;
  private cheered = false;

  constructor(private readonly host: KickHost, private readonly look = KICK_LOOK) {}

  get active(): boolean { return this.ask !== null; }
  /** Struck: the picture is on its way to an ending the player hasn't seen. */
  get inAir(): boolean { return this.ask !== null && this.done !== null; }
  /** Yours, still on the meter, and the call can be changed (your staff's in a league game can't). */
  get waiting(): boolean { return !!this.ask?.onBack && this.done === null; }

  /** Yours and not struck yet: where the clean band is on a `w` by `h` screen (its top, px), and whether you are swinging. */
  gold(w: number, h: number): { at: Pt; swinging: boolean } | null {
    if (!this.ask?.yours || this.done) return null;
    const B = this.look.bar;
    return { at: { x: w - B.right - B.w / 2, y: h - B.bottom - ((1 + this.ask.config.next.ki.meter.evenPower) / DEFAULT_METER.maxPower) * Math.min(B.h, h * 0.34) }, swinging: this.pointer !== null };
  }

  start(ask: KickAsk, keys = false): void {
    this.ask = ask;
    const side = (s: 'offense' | 'defense') => ask.base.players.filter((p) => p.side === s);
    this.lined = kickLineUp(ask.call, ask.from, ask.config, { offense: side('offense'), defense: side('defense') });
    this.meter = newMeter(this.lined.kind);
    this.done = null;
    this.t = { held: null, struck: null };
    this.up = 0;
    this.prev = null;
    this.pointer = this.thumb = null;
    this.nudge = 0;
    this.thumped = this.cheered = false;
    const W = this.look.words;
    // No button here (J, 2026-12-21: every button but the camera's is in the pause menu): Change play is in it, or Escape.
    this.host.hud.controls(el('div', { className: 'their-row' }, [el('span', { className: 'their-label', text: ask.title })]));
    this.host.hud.setHint(ask.yours ? (keys ? W.keys : W.hold) : '');
    if (!ask.yours) this.decide(null);
  }

  /** Something else is taking the screen: a kick already struck counts (`onDone`), one still on the meter is off. */
  settle(): void {
    if (!this.ask) return;
    if (this.done) this.finish();
    else this.back();
  }

  /** The game went somewhere else: this kick never was. */
  drop(): void { this.ask = null; }

  private back(): void {
    const a = this.ask;
    if (!a?.onBack || this.done) return;
    this.ask = null;
    this.host.hud.setHint('');
    a.onBack();
  }

  private finish(): void {
    const a = this.ask;
    this.ask = null;
    this.host.hud.setHint('');
    a?.onDone();
  }

  private decide(press: KickPress | null): void {
    const a = this.ask!, l = this.lined!;
    const r = a.decide(press), S = DEFAULT_SCENE;
    if (!r) return this.finish();
    const flight = kickFlight(r.done, r.config, { x: l.strike.x, backYds: l.losY - l.strike.y });
    const ret = r.ret ?? { yds: 0 };
    this.done = { flight, ret, seconds: sceneSeconds(l, flight, ret), good: r.done.kick.good, press, config: r.config };
  }

  // --- the thumb and the keys ----------------------------------------------------------------------------------------
  down(id: number, p: Pt, now: number): void {
    if (!this.ask) return;
    if (this.done) {
      if (this.t.struck !== null && this.t.struck > DEFAULT_SCENE.strideS[this.lined!.kind] + this.look.skipAfterS) this.finish();
      return;
    }
    if (this.pointer !== null || !this.ask.yours) return;
    this.pointer = id;
    this.thumb = p;
    this.meter = meterDown(this.meter, now, p.x);
  }
  move(id: number, p: Pt): void {
    if (this.pointer !== id || !this.ask || this.done) return;
    this.thumb = p;
    this.meter = meterMove(this.meter, p.x, this.ask.config);
  }
  upAt(id: number, now: number): void {
    if (this.pointer !== id) return;
    this.pointer = null;
    this.letGo(now);
  }
  /** The touch was taken away (a call coming in, a pause): the swing is off, nothing is kicked. */
  cancel(id: number | null = this.pointer): void {
    if (id !== this.pointer) return;
    this.pointer = this.thumb = null;
    this.nudge = 0;
    if (!this.done) {
      this.meter = { ...this.meter, down: null };
      this.t = { held: null, struck: null };
    }
  }
  /** Space swings, the arrows aim, Escape goes back. True: the key was taken. */
  key(key: string, pressed: boolean, now: number, repeat = false): boolean {
    if (!this.ask) return false;
    if (key === ' ' || key === 'Enter') {
      const id = key === ' ' ? -1 : -2;
      if (pressed && !repeat) this.down(id, { x: 0, y: 0 }, now);
      else if (!pressed) this.upAt(id, now);
    } else if (key === 'ArrowLeft' || key === 'ArrowRight') this.nudge = pressed ? (key === 'ArrowLeft' ? -1 : 1) : 0;
    else if (key === 'Escape' && pressed) this.back();
    else return false;
    return true;
  }

  private letGo(now: number): void {
    const a = this.ask;
    if (!a || this.done) return;
    this.meter = meterUp(this.meter, now, a.accuracy, a.config);
    if (!this.meter.press) {
      this.t = { held: null, struck: null };
      return;
    }
    this.host.hud.controls();
    this.host.hud.setHint(strikeWord(this.meter.press, a.config));
    this.decide(this.meter.press);
  }

  // --- a frame ---------------------------------------------------------------------------------------------------------
  frame(now: number, dtS: number): void {
    const a = this.ask, l = this.lined;
    if (!a || !l) return;
    this.up += dtS;
    const S = DEFAULT_SCENE, A = this.look.auto;
    if (this.nudge && !this.done) this.meter = meterNudge(this.meter, this.nudge * DEFAULT_METER.keyYdsPerS * (l.kind === 'punt' ? 3 : 1) * dtS, a.config);
    if (!a.yours) {
      const held = this.up - A.snapS;
      this.t = { held: held > 0 ? held : null, struck: held > A.strikeS ? held - A.strikeS : null };
    } else if (this.done) {
      // Let go before the snap got back: the stride waits for it.
      const held = (this.t.held ?? 0) + dtS;
      this.t = { held, struck: this.t.struck !== null ? this.t.struck + dtS : held >= S.snapS[l.kind] ? 0 : null };
    } else this.t = { held: this.meter.down ? Math.max(0, now - this.meter.down.at) / 1000 : null, struck: null };
    const f = this.done?.flight ?? null, air = this.t.struck === null ? -1 : this.t.struck - S.strideS[l.kind];
    if (air >= 0 && !this.thumped) {
      this.thumped = true;
      this.host.thump();
    }
    if (this.done && l.kind === 'place' && !this.cheered && air >= (f?.atPosts ?? f?.seconds ?? 0)) {
      this.cheered = true;
      this.host.cheer(this.done.good);
    }
    if (this.done && this.t.struck !== null && this.t.struck >= this.done.seconds) return this.finish();
    this.draw(now, dtS, f);
  }

  private draw(now: number, dtS: number, f: KickFlight | null): void {
    const a = this.ask!, l = this.lined!, H = this.host, { w, h } = H.viewport();
    H.venue.resize(w, h);
    const view = kickView(l, a.base, this.t, f, this.done?.ret ?? { yds: 0 });
    const shot = kickShot(l, this.t, f, a.config, w / Math.max(1, h));
    const cam = H.venue.camera, at = (p: { x: number; y: number; up: number }) => toWorld(p, p.up, a.offense, H.size, H.yardM);
    const pos = at(shot.pos), look = at(shot.look);
    cam.position.set(pos.x, pos.y, pos.z);
    cam.fov = shot.fovDeg;
    cam.updateProjectionMatrix();
    cam.lookAt(look.x, look.y, look.z);
    H.field.frame(this.prev ?? view, view, 1, dtS, {
      routes: [], snapMs: null, dots: [], snappedId: null, aim: null, landing: l.kind === 'punt' && f && this.t.struck !== null ? f.to : null, tints: {}, selectedId: null,
      showTints: false, carrierId: null, camera: cam.position, lens: { fovDeg: cam.fov, device: H.venue.device },
    });
    this.prev = view;
    H.venue.render(dtS);
    this.drawMeter(now, w, h);
  }

  private drawMeter(now: number, w: number, h: number): void {
    const c = clearOverlay(this.host.hud.overlay, w, h, this.host.dpr());
    if (!c) return;
    const a = this.ask!, l = this.lined!, L = this.look, C = L.colors, m = this.meter;
    if (!a.yours || (this.t.struck !== null && this.t.struck > 0.6)) return;
    const cam = this.host.venue.camera;
    cam.updateMatrixWorld?.(true);
    const F = a.config.sport.field, M = a.config.next.ki.meter, power = powerAt(m, now);
    const point = (x: number, y: number, up: number) => this.host.field.screenPoint(cam, { x, y }, up, w, h);
    const stroke = (pts: { at: Pt; behind: boolean }[], width: number, color: string, dash: number[] = []): void => {
      const on = pts.filter((p) => !p.behind);
      if (on.length < 2) return;
      c.beginPath();
      on.forEach((p, i) => (i ? c.lineTo(p.at.x, p.at.y) : c.moveTo(p.at.x, p.at.y)));
      c.lineJoin = c.lineCap = 'round';
      c.setLineDash([]);
      c.lineWidth = width + 3;
      c.strokeStyle = C.edge;
      if (!dash.length) c.stroke();
      c.lineWidth = width;
      c.strokeStyle = color;
      c.setLineDash(dash);
      c.stroke();
      c.setLineDash([]);
    };
    const ring = (at: (k: number) => { at: Pt; behind: boolean }) => Array.from({ length: 33 }, (_, i) => at((i / 32) * Math.PI * 2));
    const aim = m.press ? m.press.aim * (l.kind === 'punt' ? M.punt.aimYds : M.place.aimYds) : m.aimYds + swayAt(m, now, a.accuracy);
    if (l.kind === 'place') {
      // Where it is pointed at the posts, wind not counted: you aim off for that.
      const end = F.lengthYds + 2 * F.endZoneYds, x = F.widthYds / 2 + aim, up = DEFAULT_FLIGHT.barYds + 2.4, r = L.ringYds.place;
      stroke(Array.from({ length: 13 }, (_, i) => { const u = 0.06 + (i / 12) * 0.94; return point(l.strike.x + (x - l.strike.x) * u, l.strike.y + (end - l.strike.y) * u, 0.2 + up * Math.sin((u * Math.PI) / 2)); }), 2, C.line, [7, 7]);
      stroke(ring((k) => point(x + Math.cos(k) * r, end, up + Math.sin(k) * r)), 3, C.band);
    } else {
      const gross = puntReach(m.down || m.press ? Math.max(0.15, power) : 1, a.config, a.grossYds), line = kickLine('punt', a.from, a.config);
      const x = l.spotX + aim * Math.min(1, gross / a.config.specialTeams.punt.grossYds), y = line + gross, r = L.ringYds.punt;
      const X = Math.max(-2, Math.min(F.widthYds + 2, x));
      stroke(Array.from({ length: 13 }, (_, i) => { const u = 0.1 + (i / 12) * 0.9; return point(l.strike.x + (X - l.strike.x) * u, l.strike.y + (y - l.strike.y) * u, 0.1); }), 2, C.line, [7, 7]);
      stroke(ring((k) => point(X + Math.cos(k) * r, y + Math.sin(k) * r, 0.1)), 3, C.band);
    }
    // The leg: a bar that fills, the clean band marked on it, and the punt's yards beside it.
    const B = L.bar, max = DEFAULT_METER.maxPower, bw = B.w, bh = Math.min(B.h, h * 0.34), x0 = w - B.right - bw, y0 = h - B.bottom, yOf = (p: number) => y0 - (p / max) * bh;
    const box = (x: number, y: number, W: number, H: number, r: number): void => {
      c.beginPath();
      c.moveTo(x + r, y);
      c.arcTo(x + W, y, x + W, y + H, r);
      c.arcTo(x + W, y + H, x, y + H, r);
      c.arcTo(x, y + H, x, y, r);
      c.arcTo(x, y, x + W, y, r);
      c.closePath();
    };
    box(x0 - 5, y0 - bh - 5, bw + 10, bh + 10, 10);
    c.fillStyle = C.glass;
    c.fill();
    const top = yOf(1 + M.evenPower), bottom = yOf(1 - M.evenPower);
    c.fillStyle = C.band;
    c.fillRect(x0, top, bw, bottom - top);
    if (power > 0) {
      c.fillStyle = C.fill;
      c.fillRect(x0 + 5, yOf(power), bw - 10, y0 - yOf(power));
      c.fillRect(x0 - 4, yOf(power) - 1.5, bw + 8, 3);
    }
    c.font = '700 13px system-ui, -apple-system, sans-serif';
    c.textAlign = 'right';
    c.textBaseline = 'middle';
    c.lineWidth = 3;
    c.strokeStyle = C.edge;
    const say = (text: string, x: number, y: number): void => {
      c.strokeText(text, x, y);
      c.fillStyle = C.line;
      c.fillText(text, x, y);
    };
    if (l.kind === 'punt' && power > 0) say(`${Math.round(puntReach(power, a.config, a.grossYds))} ${L.words.yds}`, x0 - 12, yOf(power));
    // The wind, when there is one: how far it takes this kick, and which way.
    const d = l.kind === 'place' ? F.lengthYds + 2 * F.endZoneYds - l.strike.y : 0;
    const drift = d ? kickDrift(placeKickSeconds(d), a.config) : kickDrift(4, a.config);
    if (Math.abs(drift) >= 0.2) say(`${L.words.wind} ${drift < 0 ? '←' : '→'} ${Math.abs(drift).toFixed(1)} ${L.words.yds}`, w - B.right, y0 - bh - 22);
    if (this.thumb && this.pointer !== null && this.pointer >= 0) {
      c.beginPath();
      c.arc(this.thumb.x, this.thumb.y, 34, 0, Math.PI * 2);
      c.lineWidth = 3;
      c.strokeStyle = 'rgba(255, 255, 255, 0.55)';
      c.stroke();
    }
  }
}

/** The overlay canvas cleared and sized for this frame. */
export function clearOverlay(canvas: HTMLCanvasElement, w: number, h: number, dpr: number): CanvasRenderingContext2D | null {
  const W = Math.round(w * dpr), H = Math.round(h * dpr);
  if (canvas.width !== W || canvas.height !== H) {
    canvas.width = W;
    canvas.height = H;
  }
  const c = canvas.getContext('2d');
  c?.setTransform(dpr, 0, 0, dpr, 0, 0);
  c?.clearRect(0, 0, w, h);
  return c;
}
