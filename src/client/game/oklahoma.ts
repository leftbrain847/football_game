/**
 * Oklahoma Run (J, 2026-12-21): the Oklahoma drill on cube_game's endless field. The rules are pure
 * (src/game/oklahoma.ts); this draws them in three.js with the game's own players (3d_engine's figures, the stand-in
 * kit until they load or if they can't), and takes the stick, the flick pad and the keys.
 * Pause (❚❚, P, M, Esc), settings (camera, pace, controls side, cues, sound, real players), how to play, best score kept.
 */
import * as THREE from 'three';
import type { SimEvent } from '../../../engine/src';
import { classifyGesture, DEFAULT_MOVE_CONTROLS, type Sample } from '../../game';
import { beatenWords, comboShown, cooldownLeft, createRun, DEFAULT_OKLAHOMA, moveLive, OK_KINDS, OK_MOVE_WORDS, stepRun, total, type OkKind, type OkMove, type OklahomaConfig, type RunInput, type RunState, type Tackler } from '../../game/oklahoma';
import { resolveUniform, type TeamSpec } from '../../teams';
import { allTeams } from './pick';
import { SKIN_TONES, STAND_IN_KIT, type PlayerFigure, type PlayerKit } from './players';
import { loadRealPlayers } from './real_players';
import { el, render } from '../ui';
import './oklahoma.css';

export type OkCamera = 'chase' | 'high' | 'tv' | 'side';
type PaceKey = keyof OklahomaConfig['paces'];

/** Everything the screen tunes, in one place. */
export const OK_UI = {
  storeKey: 'football-game:oklahoma',
  yardM: 0.9144,
  /** Ticks run at most this many a frame (a slow frame doesn't fast-forward the run). */
  maxTicksPerFrame: 5,
  /** Tacklers drawn at once (the pool). */
  pool: 20,
  /** Wait this long for the real players before playing with the stand-ins (J: up to 4 s at first open is fine). */
  loadWaitMs: 4000,
  stickPx: 64,
  cameras: {
    chase: { label: 'Chase', back: 7, up: 4.2, ahead: 10, lookUp: -1.2, fov: 60 },
    high: { label: 'High', back: 11, up: 9, ahead: 12, lookUp: -2, fov: 55 },
    tv: { label: 'Overhead', back: 6, up: 24, ahead: 10, lookUp: 0, fov: 50 },
    side: { label: 'Sideline', back: -2, up: 7, ahead: 6, lookUp: 0, fov: 55, sideM: 17 },
  } as Record<OkCamera, { label: string; back: number; up: number; ahead: number; lookUp: number; fov: number; sideM?: number }>,
  /** Ring colours by kind (the HUD's chip and the how-to card match in oklahoma.css). */
  kindColor: { backer: 0xf4f4f4, diver: 0xf2c14e, big: 0xff6b5e, safety: 0x6fb6ff } as Record<OkKind, number>,
  /** The cue ring brightens when the nearest man is this far (yards): a move sent now is live when he gets there. */
  cueYds: { from: 2, to: 4.5 },
  field: { grass: 0x1f5a2c, grassAlt: 0x235f30, out: 0x123a1c, line: 0xe9efe9, fog: 0x0a1216, fogNear: 30, fogFar: 95 },
  words: {
    kicker: 'Oklahoma Run',
    tile: 'Endless tacklers · make them miss',
    title: 'Oklahoma Run',
    blurb: 'An endless field of tacklers. Run as far as you can: break tackles with the right move, chain them for a combo, every 100 yards is a touchdown. One tackle ends it.',
    play: 'Run',
    again: 'Run it back',
  },
} as const;

interface OkSettings {
  camera: OkCamera;
  pace: PaceKey;
  swap: boolean;
  cues: boolean;
  sound: boolean;
  real: boolean;
}
const DEFAULT_SETTINGS: OkSettings = { camera: 'chase', pace: 'pro', swap: false, cues: true, sound: true, real: true };

interface Stored { best: number; settings: OkSettings }
function readStore(): Stored {
  try {
    const raw = window.localStorage.getItem(OK_UI.storeKey);
    const s = raw ? (JSON.parse(raw) as Partial<Stored>) : {};
    return { best: typeof s.best === 'number' ? s.best : 0, settings: { ...DEFAULT_SETTINGS, ...(s.settings ?? {}) } };
  } catch {
    return { best: 0, settings: { ...DEFAULT_SETTINGS } };
  }
}
function writeStore(s: Stored): void {
  try { window.localStorage.setItem(OK_UI.storeKey, JSON.stringify(s)); } catch { /* not kept: fine */ }
}

/** The game's carrier moves as this mode takes them (protect, slide and burst do nothing here). */
const OK_OF: Partial<Record<string, OkMove>> = { juke: 'juke', spin: 'spin', stiffArm: 'stiffArm', truck: 'truck', hurdle: 'hurdle' };

/** Tiny synth: a pop for a break, a thud for the tackle, a chime for a touchdown. */
class Blips {
  private ctx: AudioContext | null = null;
  on = true;
  unlock(): void {
    if (this.ctx || !this.on) return;
    const C = (window as { AudioContext?: typeof AudioContext }).AudioContext;
    if (C) this.ctx = new C();
  }
  play(kind: 'break' | 'shake' | 'tackle' | 'td' | 'move'): void {
    const c = this.ctx;
    if (!c || !this.on) return;
    const now = c.currentTime;
    const tone = (f: number, at: number, dur: number, type: OscillatorType, vol: number): void => {
      const o = c.createOscillator(), g = c.createGain();
      o.type = type;
      o.frequency.setValueAtTime(f, now + at);
      g.gain.setValueAtTime(0.0001, now + at);
      g.gain.exponentialRampToValueAtTime(vol, now + at + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, now + at + dur);
      o.connect(g).connect(c.destination);
      o.start(now + at);
      o.stop(now + at + dur + 0.02);
    };
    if (kind === 'break') { tone(520, 0, 0.12, 'triangle', 0.2); tone(780, 0.06, 0.14, 'triangle', 0.18); }
    else if (kind === 'shake') tone(660, 0, 0.1, 'sine', 0.12);
    else if (kind === 'move') tone(300, 0, 0.06, 'sine', 0.06);
    else if (kind === 'tackle') { tone(110, 0, 0.3, 'sawtooth', 0.2); tone(70, 0.05, 0.4, 'sine', 0.25); }
    else { tone(523, 0, 0.18, 'triangle', 0.2); tone(659, 0.12, 0.18, 'triangle', 0.2); tone(784, 0.24, 0.32, 'triangle', 0.22); }
  }
  close(): void { void this.ctx?.close().catch(() => {}); this.ctx = null; }
}

/** One tackler's figure, his ring and what it's showing. */
interface Body { fig: PlayerFigure; ring: any; id: string | null; kind: OkKind; last: { x: number; z: number } | null; heading: number }

export function showOklahoma(onExit: () => void, cfg: OklahomaConfig = DEFAULT_OKLAHOMA): void {
  const store = readStore();
  const set = store.settings;
  const M = OK_UI.yardM;

  // ---- the page ----
  const canvas = el('canvas');
  const scoreB = el('b', { text: '0' }), scoreSub = el('span', { text: `Best ${store.best}` });
  const pauseBtn = el('button', { className: 'ok-btn', text: '❚❚' });
  pauseBtn.setAttribute('aria-label', 'Pause');
  const camBtn = el('button', { className: 'ok-btn', text: OK_UI.cameras[set.camera].label });
  camBtn.setAttribute('aria-label', 'Camera');
  const combo = el('div', { className: 'ok-combo' });
  const next = el('div', { className: 'ok-next' });
  const pop = el('div', { className: 'ok-pop' });
  const knob = el('div', { className: 'ok-knob' });
  const cool = el('div', { className: 'ok-cool' });
  const stickZone = el('div', { className: 'ok-zone stick' }, [el('div', { className: 'ok-ring' }, [knob])]);
  const arm = (cls: string, text: string) => el('span', { className: `ok-arm ${cls}`, text });
  const padZone = el('div', { className: 'ok-zone pad' }, [
    el('div', { className: 'ok-ring' }, [cool, arm('uu', '↑↓ Hurdle'), arm('u', 'Truck'), arm('ul', 'Stiff'), arm('ur', 'Stiff'), arm('l', 'Juke'), arm('r', 'Juke'), arm('dl', 'Spin'), arm('dr', 'Spin')]),
  ]);
  const hud = el('div', { className: 'ok-hud' }, [
    el('div', { className: 'ok-top' }, [pauseBtn, el('div', { className: 'ok-score' }, [scoreB, scoreSub]), camBtn]),
    combo, next, pop, stickZone, padZone,
  ]);
  const loading = el('div', { className: 'ok-load', text: 'Loading players…' });
  const sheet = el('div', { className: 'ok-sheet' });
  const root = el('main', { className: `ok${set.swap ? ' swap' : ''}` }, [canvas, hud, loading, sheet]);
  render(root);

  // ---- three.js ----
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(OK_UI.field.fog);
  scene.fog = new THREE.Fog(OK_UI.field.fog, OK_UI.field.fogNear, OK_UI.field.fogFar);
  const camera = new THREE.PerspectiveCamera(OK_UI.cameras[set.camera].fov, 1, 0.3, 400);
  scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x1b2a1b, 1.4));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.position.set(12, 30, 10);
  scene.add(sun, sun.target);

  // The endless field: grass that follows him in 5-yard steps, the sidelines, a line every 5 yards, hashes every yard.
  const halfW = cfg.field.halfWidthYds * M;
  const fieldLen = 140 * M;
  const ground = new THREE.Group();
  const out = new THREE.Mesh(new THREE.PlaneGeometry(halfW * 2 + 60, fieldLen), new THREE.MeshLambertMaterial({ color: OK_UI.field.out }));
  out.rotation.x = -Math.PI / 2;
  out.position.y = -0.02;
  ground.add(out);
  const stripeGeo = new THREE.PlaneGeometry(halfW * 2, 5 * M);
  const stripeMats = [new THREE.MeshLambertMaterial({ color: OK_UI.field.grass }), new THREE.MeshLambertMaterial({ color: OK_UI.field.grassAlt })];
  const stripes: any[] = [];
  const lineMat = new THREE.MeshBasicMaterial({ color: OK_UI.field.line });
  const yardLineGeo = new THREE.PlaneGeometry(halfW * 2, 0.12);
  const hashGeo = new THREE.PlaneGeometry(0.6, 0.08);
  const lines: any[] = [];
  const hashes: any[] = [];
  const stripeCount = Math.ceil(fieldLen / (5 * M));
  for (let i = 0; i < stripeCount; i++) {
    const s = new THREE.Mesh(stripeGeo, stripeMats[i % 2]);
    s.rotation.x = -Math.PI / 2;
    ground.add(s);
    stripes.push(s);
    const l = new THREE.Mesh(yardLineGeo, lineMat);
    l.rotation.x = -Math.PI / 2;
    ground.add(l);
    lines.push(l);
  }
  for (let i = 0; i < stripeCount * 5; i++) for (const x of [-1, 1]) {
    const h = new THREE.Mesh(hashGeo, lineMat);
    h.rotation.x = -Math.PI / 2;
    h.position.x = x * 6.2 * M;
    ground.add(h);
    hashes.push(h);
  }
  const sides: any[] = [];
  for (const x of [-1, 1]) {
    const side = new THREE.Mesh(new THREE.PlaneGeometry(0.2, fieldLen), lineMat);
    side.rotation.x = -Math.PI / 2;
    side.position.set(x * halfW, 0.005, 0);
    ground.add(side);
    sides.push(side);
  }
  scene.add(ground);
  const placeGround = (y: number): void => {
    const from = Math.floor(y / 5) * 5 - 25;
    for (let i = 0; i < stripeCount; i++) {
      const yy = from + i * 5;
      stripes[i].material = stripeMats[((yy / 5) % 2 + 2) % 2]!;
      stripes[i].position.set(0, 0, -(yy + 2.5) * M);
      lines[i].position.set(0, 0.004, -yy * M);
    }
    for (let i = 0; i < hashes.length; i++) {
      const yy = from + Math.floor(i / 2);
      hashes[i].position.y = 0.004;
      hashes[i].position.z = -yy * M;
    }
    out.position.z = -(from + fieldLen / M / 2) * M;
    for (const side of sides) side.position.z = out.position.z;
  };

  // ---- players ----
  const { league } = allTeams();
  const offense: TeamSpec = league[0]!, defense: TeamSpec = league[1] ?? league[0]!;
  const ringGeo = new THREE.RingGeometry(0.55, 0.75, 28);
  let kit: PlayerKit = STAND_IN_KIT;
  let teams: { o: unknown; d: unknown } | null = null;
  let runner: PlayerFigure | null = null;
  let runnerLast: { x: number; z: number } | null = null;
  let bodies: Body[] = [];
  const shadowMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false });
  const shadowGeo = new THREE.CircleGeometry(0.5, 20);
  const runnerShadow = new THREE.Mesh(shadowGeo, shadowMat);
  runnerShadow.rotation.x = -Math.PI / 2;
  scene.add(runnerShadow);

  function dressPlayers(k: PlayerKit): void {
    for (const b of bodies) { scene.remove(b.fig.root, b.ring); b.fig.dispose(); }
    if (runner) { scene.remove(runner.root); runner.dispose(); }
    if (teams) { kit.disposeTeam(teams.o); kit.disposeTeam(teams.d); }
    kit = k;
    teams = { o: k.team({ uniform: resolveUniform(offense, 'home'), team: offense }), d: k.team({ uniform: resolveUniform(defense, 'away'), team: defense }) };
    runner = k.player(teams.o, { role: 'RB', number: 28, skin: SKIN_TONES[3]!, bulk: 0.4, detail: 'near' });
    scene.add(runner.root);
    bodies = [];
    for (let i = 0; i < OK_UI.pool; i++) {
      const kind = OK_KINDS[i % OK_KINDS.length]!;
      const fig = k.player(teams.d, { role: kind === 'big' ? 'DL' : kind === 'safety' ? 'S' : kind === 'diver' ? 'CB' : 'LB', number: 40 + i, skin: SKIN_TONES[(i * 3) % SKIN_TONES.length]!, bulk: kind === 'big' ? 0.9 : 0.5, detail: 'mid' });
      fig.root.visible = false;
      const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: OK_UI.kindColor[kind], transparent: true, opacity: 0.5, depthWrite: false }));
      ring.rotation.x = -Math.PI / 2;
      ring.visible = false;
      scene.add(fig.root, ring);
      bodies.push({ fig, ring, id: null, kind, last: null, heading: 0 });
    }
  }

  // ---- the run ----
  let s: RunState = createRun(1, set.pace, cfg);
  let mode: 'loading' | 'start' | 'play' | 'paused' | 'over' = 'loading';
  let acc = 0, last = performance.now(), raf = 0, overAt = 0;
  let steer = 0, keySteer = 0;
  let pending: RunInput['move'] = null;
  let simEvents: SimEvent[] = [];
  const blips = new Blips();
  blips.on = set.sound;
  const cam = { pos: new THREE.Vector3(0, 4, 8), look: new THREE.Vector3(0, 1, -10) };

  const newRun = (): void => {
    s = createRun((Math.random() * 2 ** 32) >>> 0, set.pace, cfg);
    for (const b of bodies) { b.id = null; b.fig.root.visible = false; b.ring.visible = false; b.last = null; }
    runnerLast = null;
    steer = 0; keySteer = 0; pending = null; acc = 0;
    combo.classList.remove('on');
    snapCamera();
  };

  const popWord = (text: string, tone: 'good' | 'gold' | 'bad' | '' = ''): void => {
    pop.textContent = text;
    pop.className = 'ok-pop';
    void pop.offsetWidth;
    pop.className = `ok-pop show ${tone}`;
  };

  /** The engine-shaped events the figures' motion picker reads (src/game/motion_pick.ts `cueOf`). */
  function toSim(r: RunState): SimEvent[] {
    const timeMs = r.tick * cfg.tickMs, out: SimEvent[] = [];
    for (const e of r.events) {
      if (e.type === 'move') out.push({ type: 'move', carrierId: 'rb', move: e.move, dir: e.dir, outcome: 'clear', defenderId: null, timing: 1, timeMs });
      else if (e.type === 'broken') out.push({ type: 'brokenTackle', defenderId: e.id, timeMs });
      else if (e.type === 'lunge' && r.tacklers.find((t) => t.id === e.id)?.kind === 'diver') out.push({ type: 'dive', defenderId: e.id, carrierId: 'rb', timeMs, made: false });
      else if (e.type === 'tackled') out.push({ type: 'tackle', tacklerId: e.id, carrierId: 'rb', timeMs, yards: r.y });
    }
    return out;
  }

  function onEvents(r: RunState): void {
    for (const e of r.events) {
      if (e.type === 'broken') { popWord(`${cfg.moves[e.move].word}${e.combo > 1 ? ` ×${e.combo}` : ''}`, e.combo > 2 ? 'gold' : 'good'); blips.play('break'); }
      else if (e.type === 'shake') { popWord(`Shake${e.combo > 1 ? ` ×${e.combo}` : ''}`, 'good'); blips.play('shake'); }
      else if (e.type === 'variety') popWord(`Variety +${e.points}`, 'gold');
      else if (e.type === 'touchdown') { popWord(`TOUCHDOWN +${e.points}`, 'gold'); blips.play('td'); }
      else if (e.type === 'move') blips.play('move');
      else if (e.type === 'tackled') {
        popWord(e.move ? `${OK_MOVE_WORDS[e.move]} can't beat a ${cfg.tacklers[e.by].name.toLowerCase()}` : 'Wrapped up', 'bad');
        blips.play('tackle');
      }
    }
  }

  function tick(): void {
    const input: RunInput = { steer: Math.max(-1, Math.min(1, steer + keySteer)), move: pending };
    pending = null;
    stepRun(s, input);
    simEvents.push(...toSim(s));
    onEvents(s);
    if (!s.alive) {
      mode = 'over';
      overAt = performance.now();
    }
  }

  // ---- drawing ----
  const W = (x: number, y: number): { x: number; z: number } => ({ x: x * M, z: -y * M });
  function drawFigures(dtS: number): void {
    if (!runner) return;
    const live = moveLive(s);
    const m = s.move;
    // The runner.
    const r = W(s.x, s.y);
    runner.root.position.set(r.x, 0, r.z);
    const moved = runnerLast ? Math.hypot(r.x - runnerLast.x, r.z - runnerLast.z) : 0;
    runnerLast = r;
    const spd = dtS > 0 ? moved / dtS : 0;
    // Facing up the field (−z), turned a little into his cut.
    runner.root.rotation.y = Math.atan2(s.vx * M * 0.6, -1);
    const moveT = m && live ? (s.tick - m.startTick) / Math.max(1, Math.round(cfg.moves[m.kind].activeMs / cfg.tickMs)) : 0;
    runner.animate({
      action: s.alive ? 'carry' : 'down', role: 'RB', speedMps: s.alive ? spd : 0, carrying: true,
      move: m && live ? { kind: m.kind, dir: m.dir, t: moveT } : null,
      id: 'rb', side: 'offense', playType: 'run', timeMs: s.tick * cfg.tickMs, tick: s.tick, events: simEvents, dead: !s.alive,
    }, moved, dtS);
    runnerShadow.position.set(r.x, 0.01, r.z);

    // The tacklers: keep each man on the same figure; free figures for men who are gone.
    const ids = new Set(s.tacklers.map((t) => t.id));
    for (const b of bodies) if (b.id && !ids.has(b.id)) { b.id = null; b.fig.root.visible = false; b.ring.visible = false; b.last = null; }
    const nearest = nearestThreat(s);
    for (const t of s.tacklers) {
      let b = bodies.find((x) => x.id === t.id);
      if (!b) {
        // Prefer a free figure dressed for his kind (size and build), else any free one.
        b = bodies.find((x) => !x.id && x.kind === t.kind) ?? bodies.find((x) => !x.id);
        if (!b) continue;
        b.id = t.id;
        b.last = null;
        b.fig.root.visible = true;
      }
      const p = W(t.x, t.y);
      b.fig.root.position.set(p.x, 0, p.z);
      b.fig.root.scale.setScalar(cfg.tacklers[t.kind].size);
      const mv = b.last ? Math.hypot(p.x - b.last.x, p.z - b.last.z) : 0;
      b.last = p;
      // Facing: at the runner while set or closing; along his slide when he's beaten.
      const toward = Math.atan2(s.x * M - p.x, -s.y * M - p.z);
      if (t.state === 'set' || t.state === 'closing' || t.state === 'lunging' || t.state === 'tackler') b.heading = toward;
      b.fig.root.rotation.y = b.heading;
      const down = t.state === 'beaten' || (t.state === 'missed' && t.kind === 'diver');
      b.fig.animate({
        action: t.state === 'tackler' ? 'tackle' : down ? 'down' : t.state === 'set' ? 'idle' : 'run',
        role: t.kind === 'big' ? 'DL' : 'LB', speedMps: dtS > 0 ? mv / dtS : 0, carrying: false,
        id: t.id, side: 'defense', playType: 'run', timeMs: s.tick * cfg.tickMs, tick: s.tick, events: simEvents, dead: !s.alive,
      }, mv, dtS);
      const showRing = set.cues && (t.state === 'set' || t.state === 'closing' || t.state === 'lunging');
      b.ring.visible = showRing;
      if (showRing) {
        b.ring.position.set(p.x, 0.02, p.z);
        const d = Math.hypot(t.x - s.x, t.y - s.y);
        const hot = nearest?.id === t.id && d >= OK_UI.cueYds.from && d <= OK_UI.cueYds.to;
        b.ring.material.opacity = hot ? 0.95 : t.state === 'set' ? 0.25 : 0.5;
        b.ring.scale.setScalar(hot ? 1.35 : 1);
      }
    }
    simEvents = [];
  }

  function nearestThreat(r: RunState): Tackler | null {
    let best: Tackler | null = null, bd = Infinity;
    for (const t of r.tacklers) {
      if (t.state !== 'closing' && t.state !== 'lunging' && t.state !== 'set') continue;
      if (t.y < r.y - 0.5) continue;
      const d = Math.hypot(t.x - r.x, t.y - r.y);
      if (d < bd && t.y - r.y < 14) { bd = d; best = t; }
    }
    return best;
  }

  function cameraTarget(): { pos: any; look: any } {
    const c = OK_UI.cameras[set.camera];
    const r = W(s.x, s.y);
    // Sideline: off his right shoulder, square to the field, a little behind him so the men coming are in the shot.
    if (c.sideM) return { pos: new THREE.Vector3(r.x + c.sideM, c.up, r.z + c.back), look: new THREE.Vector3(r.x, c.lookUp, r.z - c.ahead) };
    return { pos: new THREE.Vector3(r.x * 0.6, c.up, r.z + c.back), look: new THREE.Vector3(r.x * 0.85, c.lookUp, r.z - c.ahead) };
  }
  function snapCamera(): void {
    const t = cameraTarget();
    cam.pos.copy(t.pos);
    cam.look.copy(t.look);
  }

  function drawHud(): void {
    scoreB.textContent = String(total(s));
    scoreSub.textContent = `${Math.floor(s.y)} yd · Best ${Math.max(store.best, mode === 'over' ? total(s) : 0)}`;
    const c = comboShown(s);
    combo.textContent = c > 1 ? `Combo ×${Math.min(c, cfg.scoring.comboMax)}` : '';
    combo.classList.toggle('on', c > 1);
    const n = set.cues ? nearestThreat(s) : null;
    if (n && s.alive) {
      next.className = `ok-next on k-${n.kind}`;
      next.replaceChildren(el('b', { text: cfg.tacklers[n.kind].name }), document.createTextNode(beatenWords(n.kind, cfg)));
    } else next.className = 'ok-next';
    cool.style.setProperty('--ok-cool', `${Math.round(cooldownLeft(s) * 100)}%`);
  }

  function resize(): void {
    const w = root.clientWidth || window.innerWidth, h = root.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // Hold the horizontal view on a narrow phone: widen the vertical field of view in portrait.
    const base = OK_UI.cameras[set.camera].fov;
    camera.fov = camera.aspect < 1 ? Math.min(85, base / Math.max(0.55, camera.aspect) * 0.75) : base;
    camera.updateProjectionMatrix();
  }

  function frame(now: number): void {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (mode === 'play') {
      acc += dt * 1000;
      let n = 0;
      while (acc >= cfg.tickMs && n < OK_UI.maxTicksPerFrame && mode === 'play') { tick(); acc -= cfg.tickMs; n++; }
      if (n === OK_UI.maxTicksPerFrame) acc = 0;
    }
    if (mode === 'over' && now - overAt > 1300 && sheet.hidden) showOver();
    if (mode !== 'paused') {
      drawFigures(mode === 'play' || mode === 'over' ? dt : 0);
      placeGround(s.y);
      const t = cameraTarget();
      const k = 1 - Math.exp(-dt * 6);
      cam.pos.lerp(t.pos, k);
      cam.look.lerp(t.look, k);
      camera.position.copy(cam.pos);
      camera.lookAt(cam.look);
      sun.position.set(cam.look.x + 12, 30, cam.look.z + 10);
      sun.target.position.copy(cam.look);
      drawHud();
    }
    renderer.render(scene, camera);
  }

  // ---- sheets ----
  const card = (kids: Node[]): void => {
    sheet.replaceChildren(el('div', { className: 'ok-card' }, kids));
    sheet.hidden = false;
  };
  const hideSheet = (): void => { sheet.hidden = true; sheet.replaceChildren(); };
  const chips = <T extends string>(opts: readonly { key: T; label: string }[], on: T, pick: (k: T) => void): HTMLElement => {
    const row = el('div', { className: 'ok-chips' });
    const paint = (cur: T) => row.replaceChildren(...opts.map((o) => el('button', { className: `ok-chip${o.key === cur ? ' on' : ''}`, text: o.label, onClick: () => { pick(o.key); paint(o.key); } })));
    paint(on);
    return row;
  };
  const paceChips = (): HTMLElement =>
    chips((Object.keys(cfg.paces) as PaceKey[]).map((k) => ({ key: k, label: cfg.paces[k].label })), set.pace, (k) => { set.pace = k; save(); });
  const save = (): void => writeStore({ best: store.best, settings: set });

  function howTo(back: () => void): void {
    const mv = (k: string, v: string) => [el('b', { text: k }), el('span', { text: v })];
    card([
      el('span', { className: 'ok-kicker', text: OK_UI.words.kicker }),
      el('h1', { text: 'How to play' }),
      el('p', { text: 'Steer with the stick. Flick on the pad to make a move: it is live for a moment, so flick as he closes (his ring lights up when it\'s time). The right move breaks his tackle; the wrong one, or none, and you\'re down. Slip a man by steering for a Shake.' }),
      el('h2', { text: 'Moves' }),
      el('div', { className: 'ok-moves' }, [
        ...mv('← →', 'Juke (Q, E)'), ...mv('↑', 'Truck (T)'), ...mv('↖ ↗', 'Stiff-arm (W)'), ...mv('↙ ↘ or a circle', 'Spin (R)'), ...mv('↑ and back', 'Hurdle (Space)'), ...mv('Steer', '← → or A, D'),
      ]),
      el('h2', { text: 'Who beats whom' }),
      el('div', { className: 'ok-kinds' }, OK_KINDS.map((k) => el('div', { className: `k-${k}` }, [el('b', { text: cfg.tacklers[k].name }), document.createTextNode(beatenWords(k, cfg))]))),
      el('h2', { text: 'Points' }),
      el('p', { text: `A yard is ${cfg.scoring.perYard}. Breaks: ${(Object.keys(cfg.moves) as OkMove[]).map((k) => `${OK_MOVE_WORDS[k]} ${cfg.moves[k].points}`).join(', ')}; a Shake ${cfg.scoring.shake}. Chain them within ${cfg.scoring.comboWindowS} s for ×2, ×3 … up to ×${cfg.scoring.comboMax}; ${cfg.scoring.varietyFrom}+ different moves in a chain is +${cfg.scoring.variety}. Every ${cfg.field.levelYds} yards: touchdown, +${cfg.scoring.touchdown}, and it gets faster.` }),
      el('button', { className: 'ok-plain', text: 'Back', onClick: back }),
    ]);
  }

  function settings(back: () => void): void {
    card([
      el('span', { className: 'ok-kicker', text: OK_UI.words.kicker }),
      el('h1', { text: 'Settings' }),
      el('h2', { text: 'Camera' }),
      chips((Object.keys(OK_UI.cameras) as OkCamera[]).map((k) => ({ key: k, label: OK_UI.cameras[k].label })), set.camera, (k) => { setCamera(k); }),
      el('h2', { text: 'Pace (next run)' }),
      paceChips(),
      el('h2', { text: 'Stick on the' }),
      chips([{ key: 'right', label: 'Right' }, { key: 'left', label: 'Left' }] as const, set.swap ? 'left' : 'right', (k) => { set.swap = k === 'left'; root.classList.toggle('swap', set.swap); save(); }),
      el('h2', { text: 'Tackler cues' }),
      chips([{ key: 'on', label: 'On' }, { key: 'off', label: 'Off' }] as const, set.cues ? 'on' : 'off', (k) => { set.cues = k === 'on'; save(); }),
      el('h2', { text: 'Sound' }),
      chips([{ key: 'on', label: 'On' }, { key: 'off', label: 'Off' }] as const, set.sound ? 'on' : 'off', (k) => { set.sound = blips.on = k === 'on'; if (blips.on) blips.unlock(); save(); }),
      el('h2', { text: 'Players' }),
      chips([{ key: 'real', label: 'Real' }, { key: 'simple', label: 'Simple (faster)' }] as const, set.real ? 'real' : 'simple', (k) => { set.real = k === 'real'; save(); void loadKit(); }),
      el('button', { className: 'ok-plain', text: 'Back', onClick: back }),
    ]);
  }

  function showStart(): void {
    mode = 'start';
    card([
      el('span', { className: 'ok-kicker', text: 'Drill' }),
      el('h1', { text: OK_UI.words.title }),
      el('p', { text: OK_UI.words.blurb }),
      el('h2', { text: 'Pace' }),
      paceChips(),
      el('button', { className: 'ok-go', text: OK_UI.words.play, onClick: start }),
      el('button', { className: 'ok-plain', text: 'How to play', onClick: () => howTo(showStart) }),
      el('button', { className: 'ok-plain', text: 'Settings', onClick: () => settings(showStart) }),
      el('button', { className: 'ok-plain', text: 'Back to the menu', onClick: quit }),
    ]);
  }

  function showPause(): void {
    card([
      el('span', { className: 'ok-kicker', text: `${Math.floor(s.y)} yd · ${total(s)} pts` }),
      el('h1', { text: 'Paused' }),
      el('button', { className: 'ok-go', text: 'Resume', onClick: resume }),
      el('button', { className: 'ok-plain', text: 'Restart', onClick: start }),
      el('button', { className: 'ok-plain', text: 'Settings', onClick: () => settings(showPause) }),
      el('button', { className: 'ok-plain', text: 'How to play', onClick: () => howTo(showPause) }),
      el('button', { className: 'ok-plain', text: 'Quit to the menu', onClick: quit }),
    ]);
  }

  function showOver(): void {
    const pts = total(s);
    const best = pts > store.best;
    if (best) { store.best = pts; save(); }
    const stat = (v: string | number, k: string) => el('div', { className: 'ok-stat' }, [el('b', { text: String(v) }), el('span', { text: k })]);
    card([
      el('span', { className: 'ok-kicker', text: best ? 'New best' : `Best ${store.best}` }),
      el('h1', { text: `${pts} pts` }),
      el('div', { className: 'ok-stats' }, [stat(Math.floor(s.y), 'Yards'), stat(s.level, 'Touchdowns'), stat(s.broken, 'Broken tackles'), stat(s.shakes, 'Shakes'), stat(s.bestCombo > 1 ? `×${s.bestCombo}` : '—', 'Best combo'), stat(cfg.paces[set.pace].label, 'Pace')]),
      el('button', { className: 'ok-go', text: OK_UI.words.again, onClick: start }),
      el('button', { className: 'ok-plain', text: 'Settings', onClick: () => settings(showOver) }),
      el('button', { className: 'ok-plain', text: 'Back to the menu', onClick: quit }),
    ]);
  }

  function start(): void {
    blips.unlock();
    hideSheet();
    newRun();
    mode = 'play';
    last = performance.now();
  }
  function pause(): void {
    if (mode !== 'play') return;
    mode = 'paused';
    showPause();
  }
  function resume(): void {
    hideSheet();
    steer = 0; keySteer = 0; pending = null;
    mode = 'play';
    last = performance.now();
  }
  function setCamera(k: OkCamera): void {
    set.camera = k;
    camBtn.textContent = OK_UI.cameras[k].label;
    resize();
    save();
  }
  const cycleCamera = (): void => {
    const keys = Object.keys(OK_UI.cameras) as OkCamera[];
    setCamera(keys[(keys.indexOf(set.camera) + 1) % keys.length]!);
  };

  // ---- input ----
  const pointers = new Map<number, { zone: 'stick' | 'pad'; x0: number; samples: Sample[] }>();
  const zoneDown = (zone: 'stick' | 'pad') => (e: PointerEvent): void => {
    if (mode !== 'play') return;
    e.preventDefault();
    blips.unlock();
    try { (e.currentTarget as Element).setPointerCapture(e.pointerId); } catch { /* a pointer that can't be captured still steers and flicks */ }
    pointers.set(e.pointerId, { zone, x0: e.clientX, samples: [{ x: e.clientX, y: e.clientY, at: e.timeStamp }] });
  };
  const zoneMove = (e: PointerEvent): void => {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    if (p.zone === 'stick') {
      const dx = Math.max(-OK_UI.stickPx, Math.min(OK_UI.stickPx, e.clientX - p.x0));
      steer = dx / OK_UI.stickPx;
      knob.style.transform = `translateX(${dx}px)`;
    } else p.samples.push({ x: e.clientX, y: e.clientY, at: e.timeStamp });
  };
  const zoneUp = (e: PointerEvent): void => {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    pointers.delete(e.pointerId);
    if (p.zone === 'stick') { steer = 0; knob.style.transform = ''; return; }
    p.samples.push({ x: e.clientX, y: e.clientY, at: e.timeStamp });
    const g = classifyGesture(p.samples, 220, 14, DEFAULT_MOVE_CONTROLS.gestures);
    if (g?.kind === 'move') {
      const k = OK_OF[g.move];
      if (k) pending = { kind: k, dir: g.dir ?? 1 };
    }
  };
  for (const [z, name] of [[stickZone, 'stick'], [padZone, 'pad']] as const) {
    z.addEventListener('pointerdown', zoneDown(name));
    z.addEventListener('pointermove', zoneMove);
    z.addEventListener('pointerup', zoneUp);
    z.addEventListener('pointercancel', zoneUp);
  }
  const held = new Set<string>();
  const onKey = (e: KeyboardEvent): void => {
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (e.type === 'keyup') {
      held.delete(k);
    } else {
      if (k === 'p' || k === 'm' || k === 'Escape') { if (mode === 'play') pause(); else if (mode === 'paused') resume(); e.preventDefault(); return; }
      if (k === 'c') { cycleCamera(); return; }
      if (mode === 'play' && !e.repeat) {
        const mv = DEFAULT_MOVE_CONTROLS.keys[k];
        const okm = mv ? OK_OF[mv.move] : undefined;
        if (okm) { pending = { kind: okm, dir: mv?.dir ?? 1 }; e.preventDefault(); }
      }
      held.add(k);
    }
    keySteer = (held.has('ArrowRight') || held.has('d') ? 1 : 0) - (held.has('ArrowLeft') || held.has('a') ? 1 : 0);
  };
  window.addEventListener('keydown', onKey);
  window.addEventListener('keyup', onKey);
  const onHide = (): void => { held.clear(); keySteer = 0; steer = 0; if (mode === 'play') pause(); };
  const onVis = (): void => { if (document.hidden) onHide(); };
  window.addEventListener('blur', onHide);
  document.addEventListener('visibilitychange', onVis);
  window.addEventListener('resize', resize);
  pauseBtn.addEventListener('click', () => (mode === 'paused' ? resume() : pause()));
  camBtn.addEventListener('click', cycleCamera);

  // ---- loading and leaving ----
  let alive = true;
  async function loadKit(): Promise<void> {
    let k: PlayerKit = STAND_IN_KIT;
    if (set.real) {
      loading.hidden = false;
      const wait = new Promise<null>((res) => setTimeout(() => res(null), OK_UI.loadWaitMs));
      k = (await Promise.race([loadRealPlayers().catch(() => null), wait])) ?? STAND_IN_KIT;
    }
    if (!alive) return;
    if (k !== kit || !runner) {
      try { dressPlayers(k); } catch { dressPlayers(STAND_IN_KIT); }
    }
    loading.hidden = true;
  }
  function quit(): void {
    alive = false;
    cancelAnimationFrame(raf);
    window.removeEventListener('keydown', onKey);
    window.removeEventListener('keyup', onKey);
    window.removeEventListener('blur', onHide);
    window.removeEventListener('resize', resize);
    document.removeEventListener('visibilitychange', onVis);
    for (const b of bodies) b.fig.dispose();
    runner?.dispose();
    if (teams) { kit.disposeTeam(teams.o); kit.disposeTeam(teams.d); }
    blips.close();
    renderer.dispose();
    onExit();
  }

  resize();
  snapCamera();
  raf = requestAnimationFrame(frame);
  void loadKit().then(() => { if (alive) showStart(); });
}

/** The title screen's tile. */
export const OK_TILE = { title: OK_UI.words.kicker, sub: OK_UI.words.tile } as const;
