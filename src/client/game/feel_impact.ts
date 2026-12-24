/**
 * Big hits and vibration on the live screen (../../game/feel/impact.ts): holds what is under way and reads the device
 * (`navigator.vibrate`, `prefers-reduced-motion`). The screen feeds it ticks, asks it each frame whether the picture
 * holds, and lets it move the camera. It never touches the game: nothing fed, it does nothing at all.
 */
import type { PlayState, SimEvent, Team } from '../../../engine/src';
import { attackSign } from '../../game/frame';
import { hitsOf } from '../../game/feel/hits';
import { DEFAULT_IMPACT, NO_KICK, buzzFor, impactOf, kickOf, kickStep, type ImpactConfig, type KickState } from '../../game/feel/impact';

export interface FeelTick {
  /** Which parts are switched on. */
  impact: boolean;
  haptics: boolean;
  /** The man you control (null: watching). */
  youId: string | null;
}

interface Camera {
  position: { x: number; y: number; z: number };
  fov: number;
  rotateZ: (rad: number) => unknown;
}

function reducedMotion(): boolean {
  try { return !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
}

function vibrate(pattern: number[]): void {
  try {
    if (globalThis.document?.visibilityState === 'hidden') return;
    globalThis.navigator?.vibrate?.(pattern);
  } catch { /* no vibration here */ }
}

export class FeelImpact {
  private holdMs = 0;
  private frozen = false;
  private kick: KickState | null = null;
  private offset = NO_KICK;
  /** This snap has had its hold before the finishing hit, and the finishing hit's. */
  private heldEarly = false;
  private heldEnd = false;

  constructor(private readonly cfg: ImpactConfig = DEFAULT_IMPACT) {}

  /** The picture stands still this frame. */
  get holding(): boolean { return this.frozen; }

  /** A new snap is lined up. */
  reset(): void {
    this.still();
    this.heldEarly = this.heldEnd = false;
  }

  /** A tick the engine has taken: `before` is the state it started from. */
  tick(before: PlayState, events: readonly SimEvent[], on: FeelTick): void {
    if ((!on.impact && !on.haptics) || events.length === 0) return;
    const hits = hitsOf(before, events);
    if (on.haptics) {
      const buzz = buzzFor(hits, events, this.cfg, on.youId);
      if (buzz) vibrate(buzz);
    }
    if (!on.impact) return;
    const hit = impactOf(hits, events, this.cfg, reducedMotion());
    if (!hit) return;
    this.kick = kickOf(hit, this.cfg) ?? this.kick;
    if (hit.holdMs > 0 && !(hit.finishing ? this.heldEnd : this.heldEarly)) {
      if (hit.finishing) this.heldEnd = true;
      else this.heldEarly = true;
      this.holdMs = hit.holdMs;
    }
  }

  /** A frame `dtMs` long: true while the picture holds (the screen then gives the engine no time). */
  frame(dtMs: number): boolean {
    const step = kickStep(this.kick, dtMs, this.cfg);
    this.kick = step.state;
    this.offset = step.offset;
    this.frozen = this.holdMs > 0;
    this.holdMs -= dtMs;
    return this.frozen;
  }

  /** You pressed something: the hold ends at once, so nothing waits on it. */
  release(): void {
    this.holdMs = 0;
    this.frozen = false;
  }

  /** Paused, or the field isn't running: no hold and no kick. */
  still(): void {
    this.release();
    this.kick = null;
    this.offset = NO_KICK;
  }

  /**
   * The kick on a camera already placed and aimed at `look`: it moves without turning (as if the look point moved with
   * it), so a tap still lands where it shows. No kick: the camera is not touched.
   */
  moveCamera(camera: Camera, look: { x: number; y: number; z: number }, offense: Team): void {
    const o = this.offset;
    if (o === NO_KICK) return;
    const p = camera.position;
    const dist = Math.hypot(p.x - look.x, p.y - look.y, p.z - look.z);
    const viewM = 2 * dist * Math.tan((camera.fov * Math.PI) / 360);
    const k = Math.min(1, (this.cfg.kick.maxScreenShare * viewM) / this.cfg.kick.peakM);
    const s = attackSign(offense);
    p.x += -s * o.x * k;
    p.z += s * o.y * k;
    camera.rotateZ(o.roll * k);
  }
}
