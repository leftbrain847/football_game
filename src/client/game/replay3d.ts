/**
 * Watch in 3D (J, 2026-12-06): a logged snap played back on the game screen's 3D field: the stadium, 3d_engine's real
 * players in their teams' uniforms, each with his own body, the paired contacts and the broadcast camera framed by the
 * game's rule. It is driven only by the replayed states (src/game/replay_reel.ts: `replayPlay`'s, tick for tick): no
 * inputs, no difficulty layer, nothing saved. Play/pause, restart, ¼×/½×/1×, and ✕ (or Esc) back to where it opened:
 * it lies over the page as its own layer, so the screen underneath is left as it was.
 */
import { applyLosShift } from './los_shift';
import { CAM_ADJUST_DEFAULT } from '../../game/camera_adjust';
import { BROADCAST, createBroadcast } from '3d_engine/index.js';
import type { TeamSpec } from '../../teams';
import { chosenCameraStyle } from '../camera_mode';
import { DEFAULT_MOTION_PICK, cameraInput, rigFor, dimsOf, moveShown, rigConfig, rigVariantFor, replayScreen, type FieldSize, type ScreenConfig } from '../../game';
import { lookFor, lookPaint, parseFieldLook, type FieldLookId } from '../../game/field_look';
import { DEFAULT_REPLAY_3D, throwAhead, reelAt, reelClock, reelLengthMs, reelRestart, reelStep, reelToggle, type Replay3dConfig, type ReplayReel } from '../../game/replay_reel';
import { applyClose, blendStep, closeFocusOf, closeShot, DEFAULT_CLOSE } from '../../game/replay_close';
import { runSlice, DEFAULT_WARM } from '../../game/warm';
import { loadFieldLook } from '../field_look';
import { VIDEO_WORDS } from '../film/video';
import { el } from '../ui';
import { routeLines } from './diagram';
import { STAND_IN_KIT, type PlayerKit } from './players';
import { loadRealPlayers } from './real_players';
import { DEFAULT_STAGE, Stage, type StageConfig } from './stage';
import { FieldPlay } from './world';
import { FREE_CAM_WORDS, freeCamHands } from './free_cam';
import type { CamShot } from '../../game/free_cam';
import { looksOf } from './looks';
import './game.css';
import './replay3d.css';
import { barOpacity, energyAlong, sinceSnapS } from '../../game/next/energy_bar';
import { drawHas } from '../../game/next/drawing';
import { loadNext } from './next/panel';
import { carrierZoom, zoomShot, zoomStep } from '../../game/next/bz_draw';

export interface Replay3dOptions {
  /** The game's Next gameplay master switch: tackles drawn as the field drew them (lane AN). */
  nextContacts?: boolean;
  /** The two teams (home, away), whose uniforms the figures wear. */
  home: TeamSpec;
  away: TeamSpec;
  /** A line over the field (the teams, the situation). */
  title?: string;
  /** After it closes (focus goes back to what opened it). */
  onClose?: () => void;
  config?: Replay3dConfig;
  screen?: ScreenConfig;
  /** The stage's settings (the dev clip page tries lights with it); absent: `DEFAULT_STAGE`. */
  stage?: StageConfig;
  /** Swap in the real players once they load (off: the stand-ins only). */
  realPlayers?: boolean;
  /** A "Save video" button under the field; the host closes the replay and records it (src/client/film/export.ts). */
  onSaveVideo?: () => void;
  /**
   * Recording: the field takes the video's shape, no controls show, `frame` gets the canvas right after each drawn
   * frame once the players are in (the drawing buffer is only readable then), and `end` is called once at the end.
   */
  record?: {
    shape: 'portrait' | 'landscape'; frame: (canvas: HTMLCanvasElement) => void; end: () => void;
    /** The clip factory's own camera (tools/clip_factory/): given the TV rig's shot, the one to draw. With it the picture is plain: no landing ring. */
    shot?: (rig: CamShot) => CamShot;
  };
  /**
   * A small screen inside the page (the title screen's TV, src/client/office_tv.ts): the field fills `host`, with no
   * controls, no dialog, no keys and no hands on the camera; `end` is called once when the snap has played.
   */
  embed?: {
    host: HTMLElement;
    end: () => void;
    /** The field look to draw in, whatever the player has set (a TV shows a broadcast). */
    look?: FieldLookId;
    /** Gets the canvas right after each drawn frame once the players are in (its picture is only readable then). */
    frame?: (canvas: HTMLCanvasElement) => void;
    /** Draw at most this many frames a second (absent: every screen refresh). */
    fps?: number;
    /** Device pixel ratio cap for this small screen (absent: the stage's own). */
    maxPixelRatio?: number;
  };
}

export const REPLAY_3D_WORDS = {
  close: 'Close',
  play: 'Play',
  pause: 'Pause',
  restart: 'Restart',
  closeUp: 'Close-up',
  closing: 'Getting a closer look…',
  closeFailed: 'Could not build the close-up.',
  speed: (s: number): string => (s === 0.25 ? '¼×' : s === 0.5 ? '½×' : s === 0.75 ? '¾×' : `${s}×`),
  loading: 'Bringing the players out…',
  view: FREE_CAM_WORDS,
};

const readStore = (): Storage | null => {
  try { return window.localStorage; } catch { return null; }
};

/** Open the 3D replay of `reel` over the page. Returns a close function. */
export function openReplay3d(reel: ReplayReel, o: Replay3dOptions): () => void {
  const cfg = o.config ?? DEFAULT_REPLAY_3D;
  // The pause menu's replay: the game's screen settings, its camera as it ran (Settings not read again). Watch in 3D:
  // the defaults with the page's camera style (the `?camera=` flag, the config's break glass, the Settings choice).
  const S = replayScreen(o.screen, globalThis.location?.search ?? '', chosenCameraStyle);
  const opener = document.activeElement as HTMLElement | null;
  const field0 = reel.config.sport.field;
  const size: FieldSize = { widthYds: field0.widthYds, totalYds: field0.lengthYds + 2 * field0.endZoneYds };
  const yardM = S.yardM;
  const sides: [TeamSpec, TeamSpec] = [o.home, o.away];

  // The layer: the field's canvas, a title, ✕, and the transport under it.
  const canvas = el('canvas', { className: 'r3d-canvas' });
  const note = el('p', { className: 'r3d-note', text: '' });
  const closeBtn = el('button', { className: 'r3d-btn r3d-close', text: '✕' });
  closeBtn.setAttribute('aria-label', REPLAY_3D_WORDS.close);
  const playBtn = el('button', { className: 'r3d-btn r3d-play', text: '❚❚' });
  const restartBtn = el('button', { className: 'r3d-btn r3d-restart', text: '↺' });
  restartBtn.setAttribute('aria-label', REPLAY_3D_WORDS.restart);
  const speedBtns = cfg.speeds.map((s) => {
    const b = el('button', { className: 'r3d-btn r3d-speed', text: REPLAY_3D_WORDS.speed(s) });
    b.dataset['speed'] = String(s);
    return b;
  });
  // Close-up (J, 2026-12-13, Q0 part 2): the camera comes in on the man who ends with the ball, and his face is built. Replay only.
  const closeUpBtn = el('button', { className: 'r3d-btn r3d-closeup', text: REPLAY_3D_WORDS.closeUp });
  closeUpBtn.setAttribute('aria-pressed', 'false');
  const bar = el('div', { className: 'r3d-bar' }, [restartBtn, playBtn, el('div', { className: 'r3d-speeds' }, speedBtns), closeUpBtn]);
  // The free camera (J, 2026-12-24): drag to look around, pinch or scroll to zoom; these are the same by button.
  const zoomInBtn = el('button', { className: 'r3d-btn r3d-zoom', text: '+' });
  zoomInBtn.setAttribute('aria-label', REPLAY_3D_WORDS.view.zoomIn);
  const zoomOutBtn = el('button', { className: 'r3d-btn r3d-zoom', text: '−' });
  zoomOutBtn.setAttribute('aria-label', REPLAY_3D_WORDS.view.zoomOut);
  const tvBtn = el('button', { className: 'r3d-btn r3d-tv', text: REPLAY_3D_WORDS.view.reset });
  tvBtn.hidden = true;
  const viewBar = el('div', { className: 'r3d-view' }, [zoomInBtn, zoomOutBtn, tvBtn]);
  const hint = el('p', { className: 'r3d-hint', text: REPLAY_3D_WORDS.view.hint });
  const top = el('div', { className: 'r3d-top' }, [el('p', { className: 'r3d-title', text: o.title ?? '' }), closeBtn]);
  if (o.onSaveVideo) {
    const save = o.onSaveVideo;
    bar.appendChild(el('button', { className: 'r3d-btn r3d-video', text: VIDEO_WORDS.button, onClick: () => { close(); save(); } }));
  }
  const bare = !!o.record || !!o.embed;
  const root = el('div', { className: o.embed ? 'r3d r3d-embed' : o.record ? `r3d r3d-rec ${o.record.shape}` : 'r3d' }, bare ? [canvas] : [canvas, top, note, hint, viewBar, bar]);
  let recorded = false, embedEnded = false;
  if (o.embed) {
    root.setAttribute('aria-hidden', 'true');
    o.embed.host.appendChild(root);
  } else {
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-label', o.title || 'Replay');
    document.body.appendChild(root);
    closeBtn.focus();
  }

  const look = lookFor(o.embed?.look ? parseFieldLook(o.embed.look) : loadFieldLook(readStore()), [o.home.palette, o.away.palette]);
  const stage = o.stage ?? DEFAULT_STAGE;
  const venue = new Stage(canvas, o.home, o.away, o.embed?.maxPixelRatio ? { ...stage, maxPixelRatio: o.embed.maxPixelRatio } : stage, dimsOf(field0), look);
  const field = new FieldPlay(venue.scene, STAND_IN_KIT, sides, ['home', 'away'], size, yardM, field0.endZoneYds);
  // Every new figure's detail levels go up to the GPU as he is built, so a level switch later never stalls (FieldPlay.prewarmLevels).
  field.warmDraw = () => venue.drawOffscreen();
  field.setMovement(drawHas(loadNext(readStore()), 'mo'));
  field.setNextContacts(!!o.nextContacts);
  field.setLook(look);
  field.setSolid(lookPaint(look, null, [o.home.palette, o.away.palette]));
  const rigCfg = rigConfig(BROADCAST, { ease: {}, ...rigFor(S.camera) }) as { behind: Record<string, number>; frame: Record<string, number>; ease: Record<string, number> };
  const rigTight = rigCfg.frame['tight']!;
  const rigMargin = rigCfg.frame['margin']!;
  const rig = createBroadcast({ variant: rigVariantFor(S.camera), field: venue.field.plan, stadium: venue.stadium.plan, cfg: rigCfg });

  // The pass's route tree, as the screen draws it at the snap (the wide shot keeps it).
  const lined = reel.states[reel.start]!;
  const routePoints = lined.call.type === 'pass' ? routeLines(lined, reel.config, 3).flatMap((r) => r.points) : [];
  const snapMs = reel.snap < reel.states.length ? reel.views[reel.snap]!.timeMs : null;

  const energy = energyAlong(reel.states, reel.config);
  let clock = reelClock(cfg);
  let followId: string | null = null, stopAt: number | null = null, realIn = false;
  let stopped = false;
  let pendingKit: { kit: PlayerKit; teams: [unknown, unknown] } | null = null;
  // Until the real players are in (or `kitWaitMs` passed), the lead-in holds: the first look is the real thing.
  let waiting = o.realPlayers !== false;
  field.everySize = reel.config.next.bz.enabled;
  const lineUp = (): void => {
    field.setPlay(reel.views[reel.start]!, reel.offense, reel.numbers, reel.bodies, looksOf(reel.players));
    rig.snap();
  };
  lineUp();

  const focusId = closeFocusOf(reel.views);
  let closeOn = false, closeBlend = 0, closing = false;
  closeUpBtn.addEventListener('click', () => {
    if (closing || !focusId) return;
    closeOn = !closeOn;
    closeUpBtn.classList.toggle('on', closeOn);
    closeUpBtn.setAttribute('aria-pressed', String(closeOn));
    if (o.realPlayers === false) return;
    // His face is built (a few seconds): say so, let it paint, then build. He keeps his own uniform and skin under the toy look
    // (it paints every mesh, the face too); off, he is drawn as the rest again and the face is let go.
    if (closeOn) {
      closing = true;
      note.textContent = REPLAY_3D_WORDS.closing;
    }
    window.setTimeout(() => {
      if (stopped) return;
      const ok = applyClose(field, closeOn, focusId);
      if (!ok) {
        // The face would not build: the replay plays on as it was, the button is let go and says so.
        closeOn = false;
        closeUpBtn.classList.remove('on');
        closeUpBtn.setAttribute('aria-pressed', 'false');
      }
      closing = false;
      showClock();
      if (!ok) note.textContent = REPLAY_3D_WORDS.closeFailed;
    }, 50);
  });

  const showClock = (): void => {
    playBtn.textContent = clock.playing ? '❚❚' : '▶';
    playBtn.setAttribute('aria-label', clock.playing ? REPLAY_3D_WORDS.pause : REPLAY_3D_WORDS.play);
    for (const b of speedBtns) b.classList.toggle('on', Number(b.dataset['speed']) === clock.speed);
    note.textContent = waiting ? REPLAY_3D_WORDS.loading : closing ? REPLAY_3D_WORDS.closing : '';
  };
  const restart = (): void => {
    clock = reelRestart(clock, cfg);
    if (pendingKit) {
      field.useKit(pendingKit.kit, false, pendingKit.teams);
      realIn = true;
      pendingKit = null;
    }
    lineUp();
    showClock();
  };
  playBtn.addEventListener('click', () => {
    const before = clock.at;
    clock = reelToggle(clock, reel, cfg);
    // Play from the end starts it again: the line-up again too.
    if (clock.at < before) restart();
    showClock();
  });
  restartBtn.addEventListener('click', restart);
  for (const b of speedBtns) b.addEventListener('click', () => { clock = { ...clock, speed: Number(b.dataset['speed']) }; showClock(); });
  closeBtn.addEventListener('click', () => close());
  // A recording keeps the TV shot: no hands on the canvas.
  const free = freeCamHands(canvas, { enabled: () => !bare, onChange: () => { tvBtn.hidden = !free.moved; hint.hidden = true; } });
  zoomInBtn.addEventListener('click', () => free.zoomStep(1));
  zoomOutBtn.addEventListener('click', () => free.zoomStep(-1));
  tvBtn.addEventListener('click', () => free.reset());
  const onKey = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    else if (o.record) return;
    else if (e.key === ' ' || e.key === 'k') { e.preventDefault(); playBtn.click(); }
    else if (e.key === 'r') restart();
    else free.key(e);
  };
  if (!o.embed) window.addEventListener('keydown', onKey);
  showClock();

  // The real players: sewn a figure at a time when the page is idle, then swapped in while the play is lined up (now,
  // in the lead-in, else at the next restart).
  if (o.realPlayers !== false) {
    window.setTimeout(() => { if (waiting) { waiting = false; showClock(); } }, cfg.kitWaitMs);
    void loadRealPlayers().then((kit) => {
      if (stopped) return;
      const { jobs, teams } = field.warmJobs(kit);
      const later = (f: () => void): void => {
        if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(() => f(), { timeout: DEFAULT_WARM.idleWaitMs });
        else window.setTimeout(f, DEFAULT_WARM.gapMs);
      };
      const slice = (): void => {
        if (stopped) return;
        runSlice(jobs, () => performance.now(), DEFAULT_WARM);
        if (jobs.length) return later(slice);
        if (clock.at <= 0) {
          field.useKit(kit, false, teams);
          realIn = true;
          lineUp();
        } else pendingKit = { kit, teams };
        waiting = false;
        showClock();
      };
      later(slice);
    }).catch(() => { waiting = false; showClock(); });
  }

  // For tests and the dev clip page (dev/clip.ts): where the replay stands, and its controls without the taps.
  const hooks = {
    clock: () => clock, lengthMs: reelLengthMs(reel), ready: () => !waiting, free,
    pause: () => { clock = { ...clock, playing: false }; showClock(); },
    play: () => { clock = { ...clock, playing: true }; showClock(); },
    speed: (s: number) => { clock = { ...clock, speed: s }; showClock(); },
    restart, focusId, standOf: (id: string) => field.standOf(id), playingOf: (id: string) => field.playingOf(id), follow: (id: string | null) => { followId = id; },
    /** Play on and hold exactly at `ms`. */
    until: (ms: number) => { stopAt = ms; clock = { ...clock, playing: true }; },
    real: () => realIn,
    view: () => reel.views[reelAt(clock, reel).curr]!,
    camera: () => ({ x: venue.camera.position.x, y: venue.camera.position.y, z: venue.camera.position.z }),
  };
  (window as unknown as { __replay?: unknown }).__replay = hooks;

  let last = performance.now();
  let raf = 0, bodyZoom = 1;
  function frame(now: number): void {
    if (stopped) return;
    // A small screen capped below the display's rate sits this refresh out (4 ms of slack, so 30 lands on every other one of 60).
    if (o.embed?.fps && now - last < 1000 / o.embed.fps - 4) { raf = requestAnimationFrame(frame); return; }
    const dtS = Math.min(0.1, Math.max(0, (now - last) / 1000));
    last = now;
    const wasPlaying = clock.playing;
    if (!waiting) clock = reelStep(clock, dtS, reel, cfg);
    if (stopAt !== null && clock.at >= stopAt) { clock = { ...clock, at: stopAt, playing: false }; stopAt = null; }
    if (wasPlaying !== clock.playing) showClock();
    const at = reelAt(clock, reel);
    const prevV = reel.views[at.prev]!, currV = reel.views[at.curr]!, curr = reel.states[at.curr]!;
    // Animation and camera run at the replay's speed (sim time per frame), so feet stay planted; paused, all holds.
    const simDt = clock.playing && !waiting ? dtS * clock.speed : 0;
    const w = canvas.clientWidth || window.innerWidth, h = canvas.clientHeight || window.innerHeight;
    venue.resize(w, h);
    field.frame(prevV, currV, at.alpha, simDt, {
      routes: [], snapMs, dots: [], snappedId: null, aim: null,
      landing: !o.record?.shot && curr.ball.status === 'inFlight' && !curr.loose && curr.phase === 'live' ? curr.ball.to : null,
      tints: {}, selectedId: null, carrierId: null, showTints: false,
      camera: venue.camera.position,
      lens: { fovDeg: venue.camera.fov, device: venue.device },
      move: moveShown(curr, prevV.timeMs + (currV.timeMs - prevV.timeMs) * at.alpha),
      cue: null,
      throwDue: throwAhead(reel, at.curr, Math.ceil((DEFAULT_MOTION_PICK.throwReadyS * 1000) / reel.config.sim.tickMs) + 1),
    });
    const shot0 = cameraInput({
      view: currV, prev: prevV, offense: reel.offense, routePoints, ballTarget: curr.ball.status === 'inFlight' ? curr.ball.to : null,
      size, yardM, tickMs: reel.config.sim.tickMs,
    }, S.camera, w / Math.max(1, h));
    rigCfg.behind['ahead'] = shot0.ahead;
    rigCfg.frame['tight'] = shot0.frameTight ?? rigTight;
    rigCfg.frame['margin'] = shot0.margin ?? rigMargin;
    if (shot0.behind) {
      rigCfg.behind['back'] = shot0.behind.back;
      rigCfg.behind['height'] = shot0.behind.height;
    }
    // Every body size: the live camera's zoom on a very small or very big carrier (1 for everyone else).
    bodyZoom = zoomStep(bodyZoom, field.everySize && curr.yac ? carrierZoom(reel.bodies[curr.yac.carrierId]?.heightIn) : 1, simDt);
    const shot = zoomShot(rig.update(shot0, simDt), bodyZoom);
    // The close-up eases in from the TV shot and back out; off (the default) the shot is the rig's, untouched.
    closeBlend = blendStep(closeBlend, closeOn && !closing, dtS, DEFAULT_CLOSE.easeS);
    const stand = closeBlend > 0.001 && focusId ? field.standOf(focusId) : null;
    // The shot to draw: the rig's, eased toward the close-up, then turned and zoomed by the player's free camera.
    const k = stand ? closeBlend : 0, c = stand ? closeShot(stand, DEFAULT_CLOSE, field.heightOf(focusId!)) : shot;
    const mix = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k });
    // A followed man (the dev clip page's): the whole shot slides so its look point is on him.
    const on = followId === 'ball' ? field.ballAt() : followId ? field.standOf(followId) : null;
    const base = { pos: mix(shot.pos, c.pos), look: mix(shot.look, c.look), fov: shot.fov + (c.fov - shot.fov) * k };
    if (on) {
      const dx = on.x - base.look.x, dz = on.z - base.look.z;
      base.pos.x += dx; base.pos.z += dz; base.look.x = on.x; base.look.z = on.z;
    }
    const drawn = o.record?.shot ? o.record.shot(base) : free.shot(base);
    venue.camera.position.set(drawn.pos.x, drawn.pos.y, drawn.pos.z);
    venue.camera.fov = drawn.fov;
    venue.camera.updateProjectionMatrix();
    // The close-up keeps the face centred, and so does a view the player has turned (it orbits its look point).
    applyLosShift(venue.camera, CAM_ADJUST_DEFAULT.losPct, free.moved || o.record?.shot ? 0 : 1 - k);
    venue.camera.lookAt(drawn.look.x, drawn.look.y, drawn.look.z);
    // A saved video and the title screen's TV show the play as a broadcast does: no bars.
    if (!bare) field.drawEnergy(venue.camera, energy[at.curr]!, w, h, [], barOpacity(sinceSnapS(reel.states[at.curr]!)));
    venue.focusShadows(field.spread());
    venue.render(simDt);
    if (o.record && !waiting && !recorded) {
      o.record.frame(canvas);
      if (!clock.playing) {
        recorded = true;
        o.record.end();
        if (stopped) return;
      }
    }
    if (o.embed && !waiting) o.embed.frame?.(canvas);
    if (o.embed && !waiting && !clock.playing && !embedEnded) {
      embedEnded = true;
      o.embed.end();
      if (stopped) return;
    }
    raf = requestAnimationFrame(frame);
  }
  raf = requestAnimationFrame(frame);

  function close(): void {
    if (stopped) return;
    stopped = true;
    cancelAnimationFrame(raf);
    window.removeEventListener('keydown', onKey);
    free.dispose();
    if ((window as unknown as { __replay?: unknown }).__replay === hooks) delete (window as unknown as { __replay?: unknown }).__replay;
    field.dispose();
    venue.dispose();
    // The TV opens a new field every snap, and a browser keeps only so many (8 on some phones) before it drops the oldest,
    // which would be the room the TV hangs in: this one is handed back now, not when memory is next tidied.
    if (o.embed) venue.renderer.forceContextLoss();
    root.remove();
    if (!o.embed) opener?.focus?.();
    o.onClose?.();
  }
  return close;
}
