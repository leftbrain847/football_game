/**
 * Film of the last snap (docs/decisions/learned_matchups.md): a small overhead map you can stop at any moment. It shows
 * who each man was up against, and each eligible man's EPA if the ball had gone to him then: the formula's guess, and on
 * request the throw really played out. The sums are in src/game/learned/record/.
 */
import { MATCHUP_WORDS, WHY_WORDS, type SnapFilm } from '../../game/learned/record/film';
import { canThrow } from '../../game/learned/record/targets';
import type { Target } from '../../game/learned/record/types';
import { el } from '../ui';
import './snap_film.css';

export const FILM_WORDS = {
  moment: 'Moment', at: (s: number) => `${s.toFixed(1)} s after the snap`,
  head: ['If thrown now', 'Catch', 'Guess', 'Played out'], note: 'EPA. Guess: today\u2019s formula. Played out: that throw, run to the whistle.',
  play: (n: number) => `Play out each throw ${n} times`, playing: (done: number, all: number) => `Playing them out: ${done} of ${all}`,
  ai: 'Played out with today\u2019s AI for every man, not the minds you set', gone: 'The ball is out of his hands', run: 'A run: nobody to throw to',
  pick: 'Tap a man to see who he is on',
};
/** Yards drawn behind the line and, at least and at most, past it: enough for the deepest man he could throw to. */
const VIEW = { behind: 10, ahead: 22, most: 40, man: 1.35 };
const NS = 'http://www.w3.org/2000/svg';
const svg = (tag: string, at: Record<string, string | number>, text?: string): SVGElement => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(at)) e.setAttribute(k, String(v)); if (text !== undefined) e.textContent = text; return e; };
const signed = (v: number): string => (Math.abs(v) < 0.05 ? '0.0' : `${v > 0 ? '+' : '\u2212'}${Math.abs(v).toFixed(1)}`);

export interface FilmOptions {
  names: Readonly<Record<string, string>>;
  /** Some men are driven by minds and the throws are played out without them: said on the card. */
  aiOnly?: boolean;
  /** Throws to each man. */
  throws?: number;
}

/** The card. It keeps its own place on the film; nothing outside it is redrawn. */
export function filmCard(film: SnapFilm, o: FilmOptions): HTMLElement {
  const W = FILM_WORDS, root = el('div', { className: 'sf' });
  if (!film.states.length) return root;
  let i = film.opening, picked: string | null = null, timer = 0;
  const name = (id: string): string => o.names[id] ?? id;
  // One size for the whole film, so the map holds still under the slider.
  const deep = Math.max(0, ...film.states.filter(canThrow).flatMap((s) => s.disks.filter((d) => d.side === 'offense').map((d) => d.pos.y - s.losY + 2)));
  const ahead = Math.min(VIEW.most, Math.max(VIEW.ahead, deep));
  const map = svg('svg', { class: 'sf-map' }), when = el('b'), slide = el('input'), story = el('div', { className: 'sf-story' }), table = el('div', { className: 'sf-table' });
  slide.type = 'range'; slide.min = '0'; slide.max = String(film.states.length - 1); slide.setAttribute('aria-label', W.moment);
  const go = (to: number): void => { window.clearTimeout(timer); timer = 0; i = Math.min(film.states.length - 1, Math.max(0, to)); draw(); };
  slide.addEventListener('input', () => go(Number(slide.value)));
  const step = (text: string, label: string, by: number): HTMLElement => { const b = el('button', { className: 'lo-chip', text, onClick: () => go(i + by) }); b.setAttribute('aria-label', label); return b; };

  function drawMap(targets: readonly Target[]): void {
    const s = film.states[i]!, m = film.matches(i), width = film.config.sport.field.widthYds, tall = VIEW.behind + ahead;
    const ball = s.ball.status === 'held' ? s.disks.find((d) => d.id === (s.ball as { carrierId: string }).carrierId)?.pos : s.ball.status === 'dead' ? s.ball.pos : s.ball.to;
    const low = Math.max(s.losY - VIEW.behind, Math.min((ball?.y ?? s.losY) - ahead * 0.6, film.config.sport.field.lengthYds + film.config.sport.field.endZoneYds - tall)), y = (v: number): number => tall - (v - low);
    map.setAttribute('viewBox', `0 0 ${width.toFixed(1)} ${tall.toFixed(1)}`);
    map.replaceChildren();
    for (let v = Math.ceil(low / 5) * 5; v < low + tall; v += 5) map.appendChild(svg('line', { x1: 0, x2: width, y1: y(v), y2: y(v), class: 'sf-yard' }));
    const line = (v: number, cls: string): void => { if (v >= low && v <= low + tall) map.appendChild(svg('line', { x1: 0, x2: width, y1: y(v), y2: y(v), class: cls })); };
    line(s.losY, 'sf-los'); line(s.losY + film.sit.distance, 'sf-goal');
    const at = (id: string): { x: number; y: number } | null => { const d = s.disks.find((p) => p.id === id); return d ? { x: d.pos.x, y: y(d.pos.y) } : null; };
    for (const d of s.disks) {
      const x = m.by[d.id]!, a = at(d.id), b = x.vs ? at(x.vs) : null;
      if (a && b) map.appendChild(svg('line', { x1: a.x, y1: a.y, x2: b.x, y2: b.y, class: `sf-on ${x.matchup ?? ''}${picked === d.id ? ' picked' : ''}` }));
    }
    for (const d of s.disks) {
      const a = at(d.id)!, t = targets.find((x) => x.id === d.id), g = svg('g', { class: `sf-man ${d.side}${picked === d.id ? ' picked' : ''}${m.by[d.id]!.matchup ? '' : ' idle'}` });
      g.appendChild(svg('circle', { cx: a.x, cy: a.y, r: 2.4, class: 'sf-touch' }));
      g.appendChild(svg('circle', { cx: a.x, cy: a.y, r: VIEW.man }));
      g.appendChild(svg('text', { x: a.x, y: a.y + 0.48 }, name(d.id)));
      if (t) { const v = t.measured?.epa ?? t.estimate, right = a.x > width - 6; g.appendChild(svg('text', { x: a.x + (right ? -1.7 : 1.7), y: a.y - 1, class: `sf-worth${v >= 0 ? ' up' : ''}${right ? ' left' : ''}` }, signed(v))); }
      g.addEventListener('click', () => { picked = picked === d.id ? null : d.id; draw(); });
      map.appendChild(g);
    }
    // Beside the man who has it, so his name still reads.
    if (ball) map.appendChild(svg('circle', { cx: ball.x + (s.ball.status === 'held' ? 1.3 : 0), cy: y(ball.y) + (s.ball.status === 'held' ? 0.9 : 0), r: 0.6, class: 'sf-ball' }));
  }
  function drawStory(): void {
    if (!picked) { story.textContent = W.pick; return; }
    const x = film.matches(i).by[picked]!;
    story.textContent = x.matchup && x.vs ? `${name(picked)}: ${MATCHUP_WORDS[x.matchup][x.seat === 'first' ? 0 : 1]} ${name(x.vs)} (${WHY_WORDS[x.why]}, ${x.yds!.toFixed(1)} yd)` : `${name(picked)}: ${WHY_WORDS[x.why]}`;
  }
  function drawTable(targets: readonly Target[]): void {
    const s = film.states[i]!;
    if (!canThrow(s)) { table.replaceChildren(el('div', { className: 'lo-count', text: s.call.type === 'run' ? W.run : W.gone })); return; }
    const job = film.measuring(i), rows = [...targets].sort((a, b) => (b.measured?.epa ?? b.estimate) - (a.measured?.epa ?? a.estimate));
    const cells = (xs: readonly string[], cls: string): HTMLElement => el('div', { className: `sf-row ${cls}` }, xs.map((text) => el('span', { text })));
    const each = o.throws ?? job.total / Math.max(1, targets.length), run = (): void => {
      // A few at a time, so the card keeps answering.
      const until = performance.now() + 12;
      while (job.next() && performance.now() < until);
      timer = job.left > 0 && root.isConnected ? window.setTimeout(run, 0) : 0;
      draw();
    };
    const button = el('button', { className: 'lo-chip', text: timer ? W.playing(job.total - job.left, job.total) : W.play(each), onClick: () => { if (!timer) { timer = window.setTimeout(run, 0); draw(); } } });
    table.replaceChildren(
      cells(W.head, 'head'),
      ...rows.map((t) => cells([name(t.id), `${Math.round(100 * t.pCatch)}%`, signed(t.estimate), t.measured ? `${signed(t.measured.epa)} (${t.measured.caught}/${t.measured.n})` : ''], t.measured ? 'known' : '')),
      ...(job.left > 0 || timer ? [button] : []),
      el('div', { className: 'sf-note', text: o.aiOnly ? `${W.note} ${W.ai}.` : W.note }),
    );
  }
  function draw(): void {
    const s = film.states[i]!, targets = film.targets(i);
    when.textContent = W.at((s.timeMs - (s.snapTimeMs ?? s.timeMs)) / 1000);
    slide.value = String(i);
    drawMap(targets); drawStory(); drawTable(targets);
  }
  for (const part of [map, story, el('div', { className: 'sf-time' }, [step('\u2039', 'Earlier', -1), slide, step('\u203a', 'Later', 1), when]), table]) root.appendChild(part);
  draw();
  return root;
}
