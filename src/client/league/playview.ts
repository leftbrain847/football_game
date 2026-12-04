/**
 * A play's page in the League section shows the play twice: the coach's diagram (the play picker's `playDiagram`,
 * formation and route arrows) and a film of one real snap of it as moving disks (src/league/playview.ts makes the
 * frames headless; this file only draws them). SVG as data plus setAttribute per frame: no style attributes (CSP),
 * colours from classes in league.css, text as text.
 */
import { createPlay, type DeepPartial, type GameConfig } from '../../../engine/src';
import { filmSpan, frameAt, leagueBase, playConfig, playFilm, PLAY_VIEW, type PlayFilm } from '../../league';
import type { PlayProgram } from '../../league/adapt/program';
import { DEFAULT_DIAGRAM, playDiagram } from '../game/diagram';
import { h, mount, type SvgNode } from '../teams/svg';
import { chip } from '../kit';
import { el } from '../ui';

export const FILM_UI = {
  /** Speeds offered (× real time); the first is where it starts. */
  speeds: [0.25, 0.5, 1] as const,
  startSpeed: 0.5,
  speedWords: { 0.25: '¼×', 0.5: '½×', 1: '1×' } as Record<number, string>,
  /** The still's width either side of the ball (yards): the whole field, so wide routes stay in. */
  stillHalfWidthYds: 27,
  /** Disk radius and ball radius, in yards. */
  diskYds: 0.85,
  ballYds: 0.45,
  /** Yard lines every this many yards. */
  yardLineEvery: 5,
  /** Hold on the last frame this long (ms, real time) before a loop starts over. */
  holdMs: 1200,
};

const OUTCOME_WORDS: Record<string, string> = {
  catch: 'Caught', run: 'Run', incomplete: 'Incomplete', interception: 'Intercepted', sack: 'Sack', touchdown: 'Touchdown',
  throwaway: 'Thrown away', fumble: 'Fumble',
};
const COVER_WORDS: Record<string, string> = {
  zone: 'Cover 2', cover3: 'Cover 3', man: 'man', hybrid: 'match coverage', cover1: 'Cover 1', quarters: 'quarters',
  sink: 'Cover 2 sink', trap: 'Cover 2 trap', runBlitz: 'a run blitz', tampa: 'Tampa 2', poach: 'quarters poach',
};

/** Words for what the filmed snap did and what it faced (from the film, never invented). */
export function filmCaption(f: PlayFilm): string {
  const [cov = '', rush = '0'] = f.defense.split('+');
  const vs = `${COVER_WORDS[cov] ?? cov}${Number(rush) > 0 ? ` with ${rush} blitzing` : ''}`;
  const what = OUTCOME_WORDS[f.outcome] ?? f.outcome;
  const yds = f.outcome === 'incomplete' || f.outcome === 'interception' ? '' : `, ${f.yards >= 0 ? '+' : ''}${f.yards.toFixed(1)} yds`;
  return `First and ten against ${vs}. ${what}${yds}.`;
}

/** The still: the play's diagram from the formation it lines up in. */
export function playStill(play: PlayProgram | string, base: GameConfig): SVGElement {
  const { config, playId } = playConfig(play, base);
  return mount(playDiagram(createPlay(config, { ...PLAY_VIEW.situation, seed: PLAY_VIEW.seeds[0]! }), playId, config, { ...DEFAULT_DIAGRAM, halfWidthYds: FILM_UI.stillHalfWidthYds }));
}

interface Layer { svg: SVGElement; disks: SVGElement[]; trails: Map<string, SVGElement>; ball: SVGElement; ballTrail: SVGElement; draw: (at: number) => void }

function filmLayer(f: PlayFilm): Layer {
  const span = filmSpan(f), H = span.maxY - span.minY, W = f.widthYds;
  const Y = (y: number): number => span.maxY - y;
  const fx = (v: number): string => v.toFixed(2);
  const lines: SvgNode[] = [];
  for (let y = Math.ceil(span.minY / FILM_UI.yardLineEvery) * FILM_UI.yardLineEvery; y <= span.maxY; y += FILM_UI.yardLineEvery) {
    lines.push(h('line', { x1: 0, x2: fx(W), y1: fx(Y(y)), y2: fx(Y(y)), class: 'lg-film-yard' }));
  }
  const field = mount(h('svg', { viewBox: `0 0 ${fx(W)} ${H}`, class: 'lg-film-svg', role: 'img', 'aria-label': 'One snap of the play, as moving disks' }, [
    h('rect', { x: 0, y: 0, width: fx(W), height: H, class: 'lg-film-field' }),
    ...lines,
    h('line', { x1: 0, x2: fx(W), y1: fx(Y(f.firstDownY)), y2: fx(Y(f.firstDownY)), class: 'lg-film-fd' }),
    h('line', { x1: 0, x2: fx(W), y1: fx(Y(f.losY)), y2: fx(Y(f.losY)), class: 'lg-film-los' }),
  ]));
  const first = f.frames[0]!;
  const trails = new Map<string, SVGElement>();
  for (const p of first.players) {
    if (p.side !== 'offense' || p.role === 'OL') continue;
    const t = mount(h('polyline', { points: '', class: `lg-film-trail ${f.type}` }));
    trails.set(p.id, t);
    field.appendChild(t);
  }
  const ballTrail = mount(h('polyline', { points: '', class: 'lg-film-balltrail' }));
  field.appendChild(ballTrail);
  const disks = first.players.map((p) => {
    const d = mount(h('circle', { r: FILM_UI.diskYds, class: `lg-film-disk ${p.side === 'offense' ? 'o' : 'd'}${p.role === 'OL' ? ' ol' : ''}` }));
    field.appendChild(d);
    return d;
  });
  const ball = mount(h('circle', { r: FILM_UI.ballYds, class: 'lg-film-ball' }));
  field.appendChild(ball);
  // Trails: each skill player's path and the ball's flight, up to the frame shown (the points before it are fixed).
  const pathTo = (i: number, pick: (k: number) => { x: number; y: number } | null): string => {
    const out: string[] = [];
    for (let k = 0; k <= i; k++) { const p = pick(k); if (p) out.push(`${fx(p.x)},${fx(Y(p.y))}`); }
    return out.join(' ');
  };
  const draw = (at: number): void => {
    const fr = frameAt(f, at), i = Math.min(f.frames.length - 1, Math.floor(at));
    fr.players.forEach((p, k) => {
      const d = disks[k]!;
      d.setAttribute('cx', fx(p.x));
      d.setAttribute('cy', fx(Y(p.y)));
      d.classList.toggle('carrier', fr.ball.status !== 'inFlight' && fr.ball.carrierId === p.id);
    });
    for (const [id, t] of trails) {
      const k = first.players.findIndex((p) => p.id === id);
      t.setAttribute('points', `${pathTo(i, (j) => f.frames[j]!.players[k] ?? null)} ${fx(fr.players[k]!.x)},${fx(Y(fr.players[k]!.y))}`);
    }
    ballTrail.setAttribute('points', pathTo(i, (j) => (f.frames[j]!.ball.status === 'inFlight' ? f.frames[j]!.ball : null)));
    ball.setAttribute('cx', fx(fr.ball.x));
    ball.setAttribute('cy', fx(Y(fr.ball.y)));
    ball.classList.toggle('air', fr.ball.status === 'inFlight');
  };
  return { svg: field, disks, trails, ball, ballTrail, draw };
}

/**
 * The film player: the snap on a loop with Play/Pause, Replay and speed chips. The loop runs on
 * requestAnimationFrame and stops for good once the film leaves the page.
 */
export function filmPlayer(f: PlayFilm): HTMLElement {
  const layer = filmLayer(f);
  const last = f.frames.length - 1;
  let at = 0, speed: number = FILM_UI.startSpeed, playing = true, prev: number | null = null, held = 0;
  const toggle = el('button', { className: 'ui-chip lg-film-btn', text: 'Pause' });
  const replay = el('button', { className: 'ui-chip lg-film-btn', text: '↺' });
  replay.setAttribute('aria-label', 'Replay');
  const speeds = FILM_UI.speeds.map((v) => {
    const b = chip(FILM_UI.speedWords[v] ?? `${v}×`, v === speed, () => { speed = v; for (const [k, c] of speeds.entries()) { c.classList.toggle('on', FILM_UI.speeds[k] === v); c.setAttribute('aria-pressed', String(FILM_UI.speeds[k] === v)); } });
    b.setAttribute('aria-label', `Speed ${v} times`);
    return b;
  });
  const clock = el('span', { className: 'lg-film-clock', text: '0.0 s' });
  const show = (): void => { layer.draw(at); clock.textContent = `${(frameAt(f, at).t / 1000).toFixed(1)} s`; };
  const setPlaying = (p: boolean): void => { playing = p; toggle.textContent = p ? 'Pause' : 'Play'; prev = null; if (p) requestAnimationFrame(tick); };
  toggle.addEventListener('click', () => { if (!playing && at >= last) at = 0; setPlaying(!playing); });
  replay.addEventListener('click', () => { at = 0; held = 0; show(); if (!playing) setPlaying(true); });
  const root = el('div', { className: 'lg-film' }, [
    layer.svg as unknown as Node,
    el('div', { className: 'lg-film-bar' }, [toggle, replay, ...speeds, clock]),
    el('p', { className: 'ui-note lg-film-cap', text: filmCaption(f) }),
  ]);
  function tick(now: number): void {
    if (!playing) return;
    if (prev !== null && root.isConnected) {
      const dt = Math.min(100, now - prev);
      if (at >= last) { held += dt; if (held >= FILM_UI.holdMs) { at = 0; held = 0; } }
      else at = Math.min(last, at + (dt * speed) / f.tickMs);
      show();
    } else if (prev !== null && !root.isConnected) return; // left the page
    prev = now;
    requestAnimationFrame(tick);
  }
  show();
  requestAnimationFrame(tick);
  return root;
}

/** Both views for the play page: the still first, then the film (made on the next frame so the page opens at once). */
export function playViews(play: PlayProgram | string, rules: DeepPartial<GameConfig> = {}): { still: Node; film: HTMLElement } {
  const base = leagueBase(rules);
  const film = el('div', { className: 'lg-film-slot' }, [el('p', { className: 'ui-note', text: 'Running a snap…' })]);
  requestAnimationFrame(() => {
    try { film.replaceChildren(filmPlayer(playFilm(play, base))); }
    catch { film.replaceChildren(el('p', { className: 'ui-note', text: 'This play could not be filmed.' })); }
  });
  let still: Node;
  try { still = el('div', { className: 'lg-diagram' }, [playStill(play, base) as unknown as Node]); }
  catch { still = el('p', { className: 'ui-note', text: 'No diagram for this play.' }); }
  return { still, film };
}
