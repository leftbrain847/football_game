/**
 * The quick replay on the live field (src/game/presentation/quick_replay.ts has the rules): after a big play's ending
 * has been seen, a wipe covers the screen, the figures the field already has play the snap's own drawn frames again
 * from a low camera, and another wipe hands back to the game. No second canvas, no loading, no engine step.
 */
import type { PlayState, RenderView, ResolvedConfig, Team } from '../../../../engine/src';
import { renderView } from '../../../../engine/src';
import { el } from '../../ui';
import { toWorld, moveShown, type FieldSize } from '../../../game';
import { DEFAULT_QUICK_REPLAY, framesAt, glideTo, losCrossedAt, planReplay, replayAt, replayKey, replayShot, replaySide, replayWorthy, roomyAngle, type QuickReplayConfig, type ReplayCamera, type ReplayFacts, type ReplayPlan, type ReplayWhy } from '../../../game/presentation/quick_replay';
import type { ReplayCaption } from '../../../game/presentation/replay_caption';
import { barOpacity, energyAlong, NO_ENERGY, sinceSnapS, type EnergyShown, type KeepClear } from '../../../game/next/energy_bar';
import { applyLosShift } from '../los_shift';
import type { FieldCast, Overlay } from '../world';
import './quick_replay.css';

export const QUICK_REPLAY_WORDS = { tag: 'Replay', skip: 'Skip replay ▸', top: 'Top play', topButton: 'Top play ▸' };

/** What it needs of the field and the stage (./world.ts `FieldPlay`, ./stage.ts `Stage`). */
export interface ReplayField {
  replayFrom(view: RenderView, cast?: FieldCast | null): Team | null;
  cast(): FieldCast | null;
  frame(prev: RenderView, curr: RenderView, alpha: number, dtS: number, o: Overlay): void;
  drawEnergy(camera: any, energy: EnergyShown, w: number, h: number, controls?: readonly KeepClear[], opacity?: number): void;
}
export interface ReplayStage { camera: any; device: 'phone' | 'desktop'; render(dtS: number): void }

export interface QuickReplayHost {
  field: ReplayField;
  stage: ReplayStage;
  /** Over the field, under the controls: the wipe and the tag go in here. */
  layer: HTMLElement;
  size: FieldSize;
  yardM: number;
  /** The replay is on the screen (its controls go up), or gone (the camera is the game's again). */
  onStart: () => void;
  onStop: () => void;
}

/** A snap kept to be shown again: its frames, what to show of them, and who played. */
export interface SavedReplay { plan: ReplayPlan; states: readonly PlayState[]; config: ResolvedConfig; caption: ((id: string) => ReplayCaption) | null; cast: FieldCast | null }

type Phase = 'idle' | 'armed' | 'in' | 'play' | 'out';

export class QuickReplay {
  private phase: Phase = 'idle';
  private at = 0;
  private lastNow: number | null = null;
  private plan: ReplayPlan | null = null;
  private states: readonly PlayState[] = [];
  /** The tired men's bars at each state. */
  private energy: readonly EnergyShown[] = [];
  private config: ResolvedConfig | null = null;
  private views = new Map<number, RenderView>();
  private cast: FieldCast | null = null;
  private done: (() => void) | null = null;
  private offense: Team = 0;
  private side: 1 | -1 = 1;
  private cam: ReplayCamera | null = null;
  private shownMs = 0;
  private shownTick = 0;
  /** Snaps since the last one shown. */
  private since = Infinity;
  private caption: ((id: string) => ReplayCaption) | null = null;
  private readonly tag: HTMLElement;
  private readonly words: HTMLElement;
  private readonly wipe: HTMLElement;

  constructor(private readonly host: QuickReplayHost, readonly cfg: QuickReplayConfig = DEFAULT_QUICK_REPLAY) {
    this.wipe = el('div', { className: 'qrp-wipe' });
    this.tag = el('div', { className: 'qrp-tag', text: QUICK_REPLAY_WORDS.tag });
    this.words = el('div', { className: 'qrp-words' });
    host.layer.appendChild(this.words);
    host.layer.appendChild(this.wipe);
    host.layer.appendChild(this.tag);
  }

  /** Waiting to start or under way: the result stays up for it. */
  get busy(): boolean { return this.phase !== 'idle'; }
  /** A kept snap is being shown (`show`), not the one just whistled. */
  get showing(): boolean { return this.done !== null; }
  /** The field is the replay's now. */
  get drawing(): boolean { return this.phase === 'play' || this.phase === 'out'; }

  /** A snap is over: does it earn one? `states`: its frames as drawn; `caption`: the words for the man followed. Returns why, or null. */
  offer(f: Omit<ReplayFacts, 'since'>, states: readonly PlayState[] | null, config: ResolvedConfig, caption: ((id: string) => ReplayCaption) | null = null): ReplayWhy | null {
    this.stop();
    const why = replayWorthy({ ...f, since: this.since }, this.cfg);
    this.since++;
    const saved = why && this.keep(f, states, config, caption);
    if (!saved) return null;
    this.load({ ...saved, cast: null });
    this.phase = 'armed';
    return why;
  }

  /** The snap just whistled as one to show again later, or null when there is no moment in it to show. */
  keep(f: Pick<ReplayFacts, 'events' | 'yards'>, states: readonly PlayState[] | null, config: ResolvedConfig, caption: ((id: string) => ReplayCaption) | null = null): SavedReplay | null {
    if (!states || states.length < 2) return null;
    const snap = states.find((s) => s.phase !== 'presnap');
    const key = replayKey(f.events, f.yards, losCrossedAt(states));
    if (!snap || !key || !states[0]!.disks.some((d) => d.id === key.id)) return null;
    key.angle = roomyAngle(key, states, { size: this.host.size, yardM: this.host.yardM }, this.cfg);
    return { plan: planReplay(key, snap.timeMs, states[states.length - 1]!.timeMs, this.cfg), states, config, caption, cast: this.host.field.cast() };
  }

  /** Show a kept snap now, over whatever stands on the field; `done` once, when it ends or is skipped (`finish`). */
  show(r: SavedReplay, done: () => void): void {
    this.stop();
    this.load(r);
    this.done = done;
    this.sweep('in');
  }

  /** Skip a kept snap being shown. */
  finish(): void {
    const done = this.done;
    this.stop();
    done?.();
  }

  private load(r: SavedReplay): void {
    this.plan = r.plan;
    this.states = r.states;
    this.energy = energyAlong(r.states, r.config);
    this.config = r.config;
    this.caption = r.caption;
    this.cast = r.cast;
    this.at = 0;
    this.lastNow = null;
  }

  /**
   * Its clock, called each frame the game isn't held. `sinceMs`: real ms since the whistle; `seen`: the ending has been
   * seen; `free`: no finger or count is waiting on the d-pad. True once, when it is over and the game may go on.
   */
  tick(now: number, sinceMs: number, seen: boolean, free: boolean): boolean {
    if (this.phase === 'idle') return false;
    const dt = this.lastNow === null ? 0 : Math.min(100, Math.max(0, now - this.lastNow));
    this.lastNow = now;
    this.at += dt;
    if (this.phase === 'armed') {
      if (seen && free && sinceMs >= this.cfg.afterWhistleMs) this.sweep('in');
    } else if (this.phase === 'in') {
      if (this.at >= this.cfg.coverMs) this.begin();
    } else if (this.phase === 'play') {
      if (free && replayAt(this.plan!, this.at).done) this.sweep('out');
    } else if (free && this.at >= this.cfg.coverMs) {
      if (this.done) {
        this.finish();
        return false;
      }
      this.stop();
      return true;
    }
    return false;
  }

  private sweep(to: 'in' | 'out'): void {
    this.phase = to;
    this.at = 0;
    this.wipe.className = 'qrp-wipe';
    void this.wipe.offsetWidth; // Restart the animation when the way out follows a short way in.
    this.wipe.className = 'qrp-wipe go';
  }

  private begin(): void {
    const first = framesAt(this.states, this.plan!.startMs);
    const team = this.host.field.replayFrom(this.view(first.prev), this.cast ?? undefined);
    if (team === null) return this.showing ? this.finish() : this.stop();
    this.phase = 'play';
    this.at = 0;
    this.offense = team;
    this.cam = null;
    this.shownMs = this.plan!.startMs;
    this.shownTick = first.prev;
    this.side = replaySide(this.place(this.plan!.startMs)?.x ?? 0);
    if (!this.showing) this.since = 0;
    this.tag.textContent = this.showing ? QUICK_REPLAY_WORDS.top : QUICK_REPLAY_WORDS.tag;
    this.tag.className = 'qrp-tag show';
    this.say();
    this.host.onStart();
  }

  /** The caption up: his name, the result, the facts. Text goes in as text. */
  private say(): void {
    const c = this.caption?.(this.plan!.key.id);
    if (!c) return;
    this.words.replaceChildren(
      ...(c.name ? [el('div', { className: 'qrp-name', text: c.name })] : []),
      el('div', { className: 'qrp-head', text: c.headline }),
      ...(c.facts.length ? [el('div', { className: 'qrp-facts', text: c.facts.join(' · ') })] : []),
    );
    this.words.className = 'qrp-words show';
  }

  /** Frame `i` as the field reads it. */
  private view(i: number): RenderView {
    let v = this.views.get(i);
    if (!v) this.views.set(i, (v = renderView(this.states[i]!, this.config!)));
    return v;
  }

  /** Where the man followed is at `simMs` (world m). */
  private place(simMs: number): { x: number; z: number } | null {
    const f = framesAt(this.states, simMs), id = this.plan!.key.id;
    const a = this.states[f.prev]!.disks.find((d) => d.id === id)?.pos, b = this.states[f.curr]!.disks.find((d) => d.id === id)?.pos;
    if (!a || !b) return null;
    return toWorld({ x: a.x + (b.x - a.x) * f.alpha, y: a.y + (b.y - a.y) * f.alpha }, 0, this.offense, this.host.size, this.host.yardM);
  }

  /** Draw the replay's frame in place of the game's. False: nothing to draw, the game draws itself. */
  draw(dtS: number, w: number, h: number): boolean {
    if (!this.drawing || !this.plan) return false;
    const simMs = this.phase === 'out' ? this.plan.endMs : replayAt(this.plan, this.at).simMs;
    const f = framesAt(this.states, simMs);
    const prev = this.view(f.prev);
    let curr = this.view(f.curr);
    // A slow frame can pass over whole ticks: what happened on them still reaches the figures.
    if (f.curr - this.shownTick > 1) {
      const events = [];
      for (let i = this.shownTick + 1; i <= f.curr; i++) events.push(...this.view(i).events);
      curr = { ...curr, events };
    }
    this.shownTick = f.curr;
    const simS = this.phase === 'out' ? dtS : Math.max(0, simMs - this.shownMs) / 1000;
    this.shownMs = simMs;
    const { camera, device } = this.host.stage, s = this.states[f.curr]!;
    const at = this.place(simMs);
    if (at) this.cam = glideTo(this.cam, replayShot(at, this.plan.key.angle, this.offense, this.side, w >= h, { size: this.host.size, yardM: this.host.yardM }, this.cfg), dtS, this.cfg);
    const c = this.cam;
    if (c) {
      camera.position.set(c.pos.x, c.pos.y, c.pos.z);
      camera.fov = c.fovDeg;
      camera.updateProjectionMatrix();
      applyLosShift(camera, this.cfg.losPct);
      camera.lookAt(c.look.x, c.look.y, c.look.z);
    }
    this.host.field.frame(prev, curr, f.alpha, simS, {
      routes: [], snapMs: 0, dots: [], snappedId: null, aim: null, landing: null, tints: {}, selectedId: null, carrierId: this.plan.key.id, showTints: false,
      camera: camera.position, lens: { fovDeg: camera.fov, device },
      move: moveShown(s, prev.timeMs + (curr.timeMs - prev.timeMs) * f.alpha), cue: null,
    });
    this.host.field.drawEnergy(camera, this.energy[f.curr] ?? NO_ENERGY, w, h, [], barOpacity(sinceSnapS(s)));
    this.host.stage.render(dtS);
    return true;
  }

  /** Off at once (a tap, the hurry-up, a new line-up): the game's camera and field from the next frame. */
  stop(): void {
    const was = this.drawing;
    this.phase = 'idle';
    this.plan = null;
    this.states = [];
    this.energy = [];
    this.config = null;
    this.views.clear();
    this.cam = null;
    this.tag.className = 'qrp-tag';
    this.words.className = 'qrp-words';
    this.caption = null;
    this.cast = null;
    this.done = null;
    if (was) this.host.onStop();
  }
}
