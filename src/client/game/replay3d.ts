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
import { cameraInput, rigFor, dimsOf, moveShown, rigConfig, rigVariantFor, replayScreen, type FieldSize, type ScreenConfig } from '../../game';
import { lookFor, lookPaint } from '../../game/field_look';
import { DEFAULT_REPLAY_3D, reelAt, reelClock, reelRestart, reelStep, reelToggle, type Replay3dConfig, type ReplayReel } from '../../game/replay_reel';
import { applyClose, blendStep, closeFocusOf, closeShot, DEFAULT_CLOSE } from '../../game/replay_close';
import { runSlice, DEFAULT_WARM } from '../../game/warm';
import { loadFieldLook } from '../field_look';
import { VIDEO_WORDS } from '../film/video';
import { el } from '../ui';
import { routeLines } from './diagram';
import { STAND_IN_KIT, type PlayerKit } from './players';
import { loadRealPlayers } from './real_players';
import { DEFAULT_STAGE, Stage } from './stage';
import { FieldPlay } from './world';
import { looksOf } from './looks';
import './game.css';
import './replay3d.css';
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
  /** Swap in the real players once they load (off: the stand-ins only). */
  realPlayers?: boolean;
  /** A "Save video" button under the field; the host closes the replay and records it (src/client/film/export.ts). */
  onSaveVideo?: () => void;
  /**
   * Recording: the field takes the video's shape, no controls show, `frame` gets the canvas right after each drawn
   * frame once the players are in (the drawing buffer is only readable then), and `end` is called once at the end.
   */
  record?: { shape: 'portrait' | 'landscape'; frame: (canvas: HTMLCanvasElement) => void; end: () => void };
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
  const top = el('div', { className: 'r3d-top' }, [el('p', { className: 'r3d-title', text: o.title ?? '' }), closeBtn]);
  if (o.onSaveVideo) {
    const save = o.onSaveVideo;
    bar.appendChild(el('button', { className: 'r3d-btn r3d-video', text: VIDEO_WORDS.button, onClick: () => { close(); save(); } }));
  }
  const root = el('div', { className: o.record ? `r3d r3d-rec ${o.record.shape}` : 'r3d' }, o.record ? [canvas] : [canvas, top, note, bar]);
  let recorded = false;
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-label', o.title || 'Replay');
  document.body.appendChild(root);
  closeBtn.focus();

  const look = lookFor(loadFieldLook(readStore()), [o.home.palette, o.away.palette]);
  const venue = new Stage(canvas, o.home, o.away, DEFAULT_STAGE, dimsOf(field0), look);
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

  let clock = reelClock(cfg);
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
  const onKey = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    else if (o.record) return;
    else if (e.key === ' ' || e.key === 'k') { e.preventDefault(); playBtn.click(); }
    else if (e.key === 'r') restart();
  };
  window.addEventListener('keydown', onKey);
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
          lineUp();
        } else pendingKit = { kit, teams };
        waiting = false;
        showClock();
      };
      later(slice);
    }).catch(() => { waiting = false; showClock(); });
  }

  let last = performance.now();
  let raf = 0, bodyZoom = 1;
  function frame(now: number): void {
    if (stopped) return;
    const dtS = Math.min(0.1, Math.max(0, (now - last) / 1000));
    last = now;
    const wasPlaying = clock.playing;
    if (!waiting) clock = reelStep(clock, dtS, reel, cfg);
    if (wasPlaying !== clock.playing) showClock();
    const at = reelAt(clock, reel);
    const prevV = reel.views[at.prev]!, currV = reel.views[at.curr]!, curr = reel.states[at.curr]!;
    // Animation and camera run at the replay's speed (sim time per frame), so feet stay planted; paused, all holds.
    const simDt = clock.playing && !waiting ? dtS * clock.speed : 0;
    const w = canvas.clientWidth || window.innerWidth, h = canvas.clientHeight || window.innerHeight;
    venue.resize(w, h);
    field.frame(prevV, currV, at.alpha, simDt, {
      routes: [], snapMs, dots: [], snappedId: null, aim: null,
      landing: curr.ball.status === 'inFlight' && !curr.loose && curr.phase === 'live' ? curr.ball.to : null,
      tints: {}, selectedId: null, carrierId: null, showTints: false,
      camera: venue.camera.position,
      lens: { fovDeg: venue.camera.fov, device: venue.device },
      move: moveShown(curr, prevV.timeMs + (currV.timeMs - prevV.timeMs) * at.alpha),
      cue: null,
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
    if (stand) {
      const c = closeShot(stand, DEFAULT_CLOSE, field.heightOf(focusId!)), k = closeBlend;
      venue.camera.position.set(shot.pos.x + (c.pos.x - shot.pos.x) * k, shot.pos.y + (c.pos.y - shot.pos.y) * k, shot.pos.z + (c.pos.z - shot.pos.z) * k);
      venue.camera.fov = shot.fov + (c.fov - shot.fov) * k;
      venue.camera.updateProjectionMatrix();
      applyLosShift(venue.camera, CAM_ADJUST_DEFAULT.losPct, 1 - k); // Close-up keeps the face centred
      venue.camera.lookAt(shot.look.x + (c.look.x - shot.look.x) * k, shot.look.y + (c.look.y - shot.look.y) * k, shot.look.z + (c.look.z - shot.look.z) * k);
    } else {
      venue.camera.position.set(shot.pos.x, shot.pos.y, shot.pos.z);
      venue.camera.fov = shot.fov;
      venue.camera.updateProjectionMatrix();
      applyLosShift(venue.camera, CAM_ADJUST_DEFAULT.losPct);
      venue.camera.lookAt(shot.look.x, shot.look.y, shot.look.z);
    }
    venue.render(simDt);
    if (o.record && !waiting && !recorded) {
      o.record.frame(canvas);
      if (!clock.playing) {
        recorded = true;
        o.record.end();
        if (stopped) return;
      }
    }
    raf = requestAnimationFrame(frame);
  }
  raf = requestAnimationFrame(frame);

  function close(): void {
    if (stopped) return;
    stopped = true;
    cancelAnimationFrame(raf);
    window.removeEventListener('keydown', onKey);
    field.dispose();
    venue.dispose();
    root.remove();
    opener?.focus?.();
    o.onClose?.();
  }
  return close;
}
