/**
 * The words over the picture: the score bug, the situation before the snap, what happened after. System fonts only.
 * They sit in the top of the frame, clear of where TikTok, Shorts and Reels put their own buttons and captions
 * (the right edge and the bottom fifth).
 */
import type { ClipSpec } from './pick';
import type { Plan } from './plan';

export interface WordsLook { home: CanvasImageSource; away: CanvasImageSource }
export interface When { shot: number; at: number; frame: number }

export const WORDS = {
  font: 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
  /** Left and right margins, px of 1080. */
  side: 64,
  bug: { y: 150, h: 92, text: 40, score: 52, logo: 60 },
  line: { y: 290, size: 68, lead: 80, lines: 3 },
  star: { size: 42 },
  mark: { text: 'Breaking Football', size: 30, y: 1500 },
  /** The situation stays this long into the play, then fades over `fadeMs`. */
  hookMs: 1500,
  fadeMs: 250,
};

type G = Pick<CanvasRenderingContext2D, 'font' | 'fillStyle' | 'globalAlpha' | 'fillText' | 'fillRect' | 'measureText' | 'drawImage' | 'textBaseline' | 'textAlign' | 'beginPath' | 'roundRect' | 'fill' | 'shadowColor' | 'shadowBlur' | 'save' | 'restore'>;

const clamp01 = (x: number): number => Math.max(0, Math.min(1, x));

/** What shows when: how strongly the situation and the payoff are up, and whether the score has changed. */
export function shownAt(plan: Plan, w: When): { hook: number; payoff: number; done: boolean } {
  const done = w.shot > 0 || w.at >= plan.endMs;
  return {
    hook: w.shot > 0 ? 0 : 1 - clamp01((w.at - WORDS.hookMs) / WORDS.fadeMs),
    payoff: w.shot > 0 ? 1 : clamp01((w.at - plan.endMs) / WORDS.fadeMs),
    done,
  };
}

/** Words broken to a width. */
export function wrapWords(text: string, width: number, measure: (s: string) => number): string[] {
  const out: string[] = [];
  let line = '';
  for (const w of text.split(' ')) {
    const next = line ? `${line} ${w}` : w;
    if (line && measure(next) > width) { out.push(line); line = w; } else line = next;
  }
  return line ? [...out, line] : out;
}

export function drawWords(g: G, size: { w: number; h: number }, s: ClipSpec, plan: Plan, w: When, look: WordsLook): void {
  const on = shownAt(plan, w), score = on.done ? s.after : s.before;
  bug(g, size, s, score, look);
  g.textBaseline = 'alphabetic';
  if (on.hook > 0) block(g, size, s.hook.split('. '), null, on.hook);
  if (on.payoff > 0) block(g, size, s.payoff.split('. '), s.star, on.payoff);
  g.save();
  g.globalAlpha = 0.75; g.textAlign = 'left'; g.fillStyle = '#fff'; g.shadowColor = 'rgba(0,0,0,.7)'; g.shadowBlur = 8;
  g.font = `600 ${WORDS.mark.size}px ${WORDS.font}`;
  g.fillText(WORDS.mark.text, WORDS.side, WORDS.mark.y);
  g.restore();
}

/** One sentence a line, big, with the star's name small under it. */
function block(g: G, size: { w: number; h: number }, says: string[], star: string | null, alpha: number): void {
  const L = WORDS.line;
  g.save();
  g.globalAlpha = alpha; g.textAlign = 'left'; g.fillStyle = '#fff'; g.shadowColor = 'rgba(0,0,0,.85)'; g.shadowBlur = 18;
  g.font = `800 ${L.size}px ${WORDS.font}`;
  const lines = says.flatMap((x) => wrapWords(x, size.w - 2 * WORDS.side, (t) => g.measureText(t).width));
  lines.forEach((l, i) => g.fillText(l, WORDS.side, L.y + L.size + i * L.lead));
  if (star) {
    g.font = `600 ${WORDS.star.size}px ${WORDS.font}`;
    g.fillText(star, WORDS.side, L.y + L.size + lines.length * L.lead - 10);
  }
  g.restore();
}

/** The score bug: both teams, the clock, the down. */
function bug(g: G, size: { w: number; h: number }, s: ClipSpec, score: readonly [number, number], look: WordsLook): void {
  const B = WORDS.bug, x0 = WORDS.side, wide = size.w - 2 * WORDS.side, mid = B.y + B.h / 2, team = 270;
  g.save();
  g.fillStyle = 'rgba(8,10,14,.78)';
  g.beginPath(); g.roundRect(x0, B.y, wide, B.h, 14); g.fill();
  g.textBaseline = 'middle';
  ([[s.away, score[1], look.away, x0, 1], [s.home, score[0], look.home, x0 + team, 0]] as const).forEach(([t, pts, img, x, side]) => {
    g.fillStyle = t.palette.primary;
    g.fillRect(x + 14, B.y + B.h - 8, team - 28, 5);
    g.drawImage(img, x + 14, mid - B.logo / 2, B.logo, B.logo);
    g.fillStyle = '#fff'; g.textAlign = 'left'; g.font = `700 ${B.text}px ${WORDS.font}`;
    g.fillText(t.abbreviation, x + 84, mid);
    g.textAlign = 'right'; g.font = `800 ${B.score}px ${WORDS.font}`;
    g.fillText(String(pts), x + team - 18, mid);
    if (side === s.offense) { g.beginPath(); g.roundRect(x + 84, B.y + 10, 26, 8, 4); g.fill(); }
  });
  g.textAlign = 'right'; g.fillStyle = '#fff'; g.font = `700 ${B.text}px ${WORDS.font}`;
  g.fillText(`${s.down}   ${s.quarter > 4 ? 'OT' : `Q${s.quarter}`} ${s.clock}`, x0 + wide - 22, mid);
  g.restore();
}
