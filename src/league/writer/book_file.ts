/**
 * The book as one file to keep or send: a web page with everything inside it. No script, no picture, no font and no
 * link leaves it, so it opens anywhere and forever, and prints. Names and text go in as text (escaped): a team can be
 * called anything. Pure.
 */
import { weekName, type Book } from './book';
import type { Item, When } from './types';

export interface BookFileOptions {
  /** Whose column it is ("By …"). */
  writer: string;
  /** A year's playoff rounds, 0 when not known (`roundsOf`). */
  rounds: (year: number) => number;
}

const SAFE: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const text = (s: string): string => s.replace(/[&<>"']/g, (c) => SAFE[c]!);
const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** A column's date line: "Week 5", "The final", "Before the season". */
export const dateLine = (when: When, rounds: number): string => cap(weekName(when.week, rounds));

const STYLE = `
:root{color-scheme:light dark;--paper:#faf8f3;--ink:#1d1b18;--soft:#6b665d;--line:#ddd7ca}
@media (prefers-color-scheme:dark){:root{--paper:#12110f;--ink:#e9e4da;--soft:#9c958a;--line:#322f2a}}
*{box-sizing:border-box}
body{margin:0;background:var(--paper);color:var(--ink);font:18px/1.6 Georgia,'Times New Roman',serif;overflow-wrap:break-word}
main{max-width:34em;margin:0 auto;padding:0 22px 96px}
.cover{padding:22vh 0 12vh}
h1{font-size:2.3em;line-height:1.1;font-weight:400;margin:0 0 .4em}
.cover p,.date,nav span{color:var(--soft)}
nav ol{list-style:none;margin:0;padding:0;border-top:1px solid var(--line)}
nav a{display:flex;gap:1.2em;padding:.6em 0;border-bottom:1px solid var(--line);color:inherit;text-decoration:none}
nav span{font-variant-numeric:tabular-nums}
section{padding-top:18vh}
h2{font-size:1.9em;line-height:1.15;font-weight:400;margin:0 0 1em}
h2 span{display:block;font-size:.55em;color:var(--soft);margin-bottom:.3em}
.turn{font-style:italic}
article{border-top:1px solid var(--line);margin-top:2.2em;padding-top:1.4em}
.date{font-size:.8em;margin:0}
h3{font-size:1.2em;line-height:1.3;margin:.1em 0 .5em}
p{margin:0 0 .8em}
@media print{body{font-size:11.5pt}.cover{padding:30vh 0 0}nav{break-after:page}section{break-before:page;padding-top:0}article{break-inside:avoid}}
`;

const para = (xs: readonly Item[]): string => (xs.length ? `<p class="turn">${xs.map((x) => text(x.text)).join(' ')}</p>` : '');

/** The whole book as one web page. */
export function bookHtml(book: Book, o: BookFileOptions): string {
  const years = book.chapters.map((c) => c.year), first = years[0], last = years[years.length - 1];
  const span = first === undefined ? '' : first === last ? String(first) : `${first} to ${last}`;
  const contents = book.chapters.map((c) => `<li><a href="#y${c.year}"><span>${c.year}</span>${text(c.title)}</a></li>`).join('');
  const chapters = book.chapters.map((c) => [
    `<section id="y${c.year}"><h2><span>${c.year}</span>${text(c.title)}</h2>`, para(c.opening),
    ...c.columns.map((x) => `<article><p class="date">${text(dateLine(x.when, o.rounds(c.year)))}</p><h3>${text(x.headline.text)}</h3>${x.items.map((i) => `<p>${text(i.text)}</p>`).join('')}</article>`),
    c.closing.length ? `<article>${para(c.closing)}</article>` : '', '</section>',
  ].join('')).join('\n');
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${text(book.team)}, ${span}</title><style>${STYLE}</style></head>
<body><main><header class="cover"><h1>${text(book.team)}</h1><p>${span}</p><p>By ${text(o.writer)}</p></header>
<nav aria-label="Chapters"><ol>${contents}</ol></nav>
${chapters}
</main></body></html>
`;
}

/** "harbor-city-anchors-2031-2040.html": letters and digits of any script, dashes between, never empty. */
export function bookFileName(book: Book, longest = 48): string {
  const years = book.chapters.map((c) => c.year), name = Array.from(book.team.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-')).slice(0, longest).join('').replace(/^-+|-+$/g, '') || 'the-book';
  return [name, ...new Set([years[0], years[years.length - 1]].filter((y) => y !== undefined))].join('-') + '.html';
}
