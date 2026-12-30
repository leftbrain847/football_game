/**
 * The words over the picture: the score bug, the situation before the snap, what happened after. System fonts only.
 * They sit in the top of the frame, clear of where TikTok, Shorts and Reels put their own buttons and captions
 * (the right edge and the bottom fifth).
 */
import { quarterWords, type Plan } from './plan';
import type { ClipSpec } from './pick';

export interface WordsLook { home: CanvasImageSource; away: CanvasImageSource }
export interface When { shot: number; at: number; frame: number }

export const WORDS = {
  font: 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
  /** Left and right margins, px of 1080. */
  side: 64,
  /** `h`: a team's row. */
  bug: { y: 140, h: 72, text: 42, score: 52, logo: 54 },
  line: { y: 312, size: 68, lead: 80, lines: 3 },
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

/** The score bug: a row a team (its nickname, never only a city's letters), the down and the clock beside them. */
function bug(g: G, size: { w: number; h: number }, s: ClipSpec, score: readonly [number, number], look: WordsLook): void {
  const B = WORDS.bug, x0 = WORDS.side, wide = size.w - 2 * WORDS.side, split = x0 + 600, H = 2 * B.h;
  g.save();
  g.fillStyle = 'rgba(8,10,14,.8)';
  g.beginPath(); g.roundRect(x0, B.y, wide, H, 16); g.fill();
  g.textBaseline = 'middle';
  ([[s.away, score[1], look.away, 1], [s.home, score[0], look.home, 0]] as const).forEach(([t, pts, img, side], i) => {
    const mid = B.y + B.h * (i + 0.5);
    g.fillStyle = t.palette.primary;
    g.beginPath(); g.roundRect(x0 + 12, mid - B.h / 2 + 10, 8, B.h - 20, 4); g.fill();
    g.drawImage(img, x0 + 34, mid - B.logo / 2, B.logo, B.logo);
    g.fillStyle = '#fff'; g.textAlign = 'left'; g.font = `700 ${B.text}px ${WORDS.font}`;
    g.fillText(t.nickname, x0 + 104, mid);
    // Whose ball: a dot after the name.
    if (side === s.offense) { const w = g.measureText(t.nickname).width; g.fillStyle = '#ffd34d'; g.beginPath(); g.roundRect(x0 + 104 + w + 16, mid - 7, 14, 14, 7); g.fill(); g.fillStyle = '#fff'; }
    g.textAlign = 'right'; g.font = `800 ${B.score}px ${WORDS.font}`;
    g.fillText(String(pts), split - 26, mid);
  });
  g.textAlign = 'left'; g.fillStyle = '#fff'; g.font = `700 ${B.text}px ${WORDS.font}`;
  g.fillText(s.down, split + 24, B.y + B.h * 0.5);
  g.fillText(`${quarterWords(s.quarter)}  ${s.clock}`, split + 24, B.y + B.h * 1.5);
  g.restore();
}
