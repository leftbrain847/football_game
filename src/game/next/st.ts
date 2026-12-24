import type { PlayState, SimEvent } from '../../../engine/src';
import type { NextFeature } from './types';

/** Star players (lane ST): what turning it on hands the engine. */
export const NEXT_ST: NextFeature = {
  id: 'st',
  title: 'Star players',
  note: 'The few best men play their own way. A tag before the snap says who to watch, and how to beat him.',
  ready: true,
  layer: { next: { st: { enabled: true } } },
};

type Star = NonNullable<PlayState['disks'][number]['star']>;

/** Each style's name on his tag, and how you beat him (shown on the other team's stars). */
export const STAR_WORDS: Record<Star, { name: string; beat: string }> = {
  power: { name: 'Power back', beat: 'Hit him with two' },
  burner: { name: 'Burner', beat: 'Keep a man deep' },
  shifty: { name: 'Shifty', beat: 'Close in from two sides' },
  possession: { name: 'Sure hands', beat: 'Play under him' },
  hammer: { name: 'Hammer', beat: 'Make him miss' },
  ballHawk: { name: 'Ball hawk', beat: 'Throw quick and hard' },
  closer: { name: 'Closer', beat: 'Throw early or double him' },
};

/** `below`: a man deep in the backfield, whose tag would hide the line: it hangs under his feet. */
export interface StarTag { id: string; lines: string[]; below: boolean }

/** The tags over the stars before the snap: number and style, and for the other team's men how to beat them. None after the snap. */
export function starTags(s: Pick<PlayState, 'phase' | 'disks' | 'losY'>, mySide: 'offense' | 'defense' | null, jerseyOf: (id: string) => number | null | undefined): StarTag[] {
  if (s.phase !== 'presnap') return [];
  return s.disks.filter((d) => d.star).map((d) => {
    const w = STAR_WORDS[d.star!], n = jerseyOf(d.id);
    return { id: d.id, lines: [`\u2605 ${typeof n === 'number' ? `#${n} ` : ''}${w.name}`, ...(mySide !== null && d.side !== mySide ? [w.beat] : [])], below: d.side === 'offense' && s.losY - d.pos.y > STAR_TAG.backfieldYds };
  });
}

/** The words that pop when a star's rule decides something. */
export const STAR_CALLOUTS = { power: 'Ran right through him!', hammer: 'Stopped cold!' } as const;

/** This tick's star moment: good for the side that did it (watching, always told as good). */
export function starCallout(events: readonly SimEvent[], mySide: 'offense' | 'defense' | null): { text: string; tone: 'good' | 'bad' } | null {
  for (const e of events) {
    if (e.type !== 'star' || (e.style !== 'power' && e.style !== 'hammer')) continue;
    const by = e.style === 'power' ? 'offense' : 'defense';
    return { text: STAR_CALLOUTS[e.style], tone: mySide === null || mySide === by ? 'good' : 'bad' };
  }
  return null;
}

/** How a tag looks, px. */
export const STAR_TAG = {
  font: '600 11px system-ui, sans-serif', beatFont: '500 10px system-ui, sans-serif', text: '#ffd76a', beat: '#f2f2ee', back: 'rgba(12,16,24,0.82)', edge: 'rgba(255,215,106,0.55)',
  rowPx: 14, padX: 6, padY: 3, gapPx: 3, edgePx: 4, aboveYds: 2.9, belowPx: 12, offPx: 8, backfieldYds: 2.5, line: 'rgba(255,215,106,0.7)',
};

/**
 * A tag for a man at `at` (css px): as it is on the screen; at the edge with an arrow when he is lined up wide of it (so
 * it can't be read as someone else's); none when he is above or below it.
 */
export function edgeTag(at: { x: number; y: number }, tag: StarTag, w: number, h: number, look = STAR_TAG): { x: number; y: number; lines: string[]; below: boolean; edge: boolean } | null {
  if (at.y < 0 || at.y > h) return null;
  const left = at.x < -look.offPx, right = at.x > w + look.offPx;
  if (!left && !right) return { x: at.x, y: at.y, lines: tag.lines, below: tag.below, edge: false };
  const [first = '', ...rest] = tag.lines;
  return { x: left ? 0 : w, y: at.y, lines: [left ? `\u25C2 ${first}` : `${first} \u25B8`, ...rest], below: tag.below, edge: true };
}

export interface TagIn { x: number; y: number; w: number; h: number; lines: string[]; below?: boolean; edge?: boolean }
/** Where a tag goes, and the spot it is about (`at`: over his head, or under his feet). */
export interface TagBox { x: number; y: number; w: number; h: number; lines: string[]; at: { x: number; y: number }; below: boolean; edge: boolean }

/** Tags kept on the screen and off each other: the ones lower on the screen (nearer men) hold their place, the rest move up. One that
 * would be cut off at the top or bottom (`screenH`) is left out. `y` is each tag's bottom, or its top when it hangs `below`. */
export function placeTags(tags: readonly TagIn[], screenW: number, look = STAR_TAG, screenH = Infinity): TagBox[] {
  const out: TagBox[] = [];
  for (const t of [...tags].sort((a, b) => b.y - a.y || a.x - b.x)) {
    const x = Math.max(look.edgePx, Math.min(t.x - t.w / 2, screenW - t.w - look.edgePx));
    let y = t.below ? t.y : t.y - t.h;
    // Each pass lifts it over a tag it touches; every lift clears at least one, so this ends.
    for (let hit = true; hit; ) {
      hit = false;
      for (const o of out) if (x < o.x + o.w && o.x < x + t.w && y < o.y + o.h + look.gapPx && o.y < y + t.h + look.gapPx) { y = o.y - t.h - look.gapPx; hit = true; }
    }
    if (y < look.edgePx || y + t.h > screenH - look.edgePx) continue;
    out.push({ x, y, w: t.w, h: t.h, lines: t.lines, at: { x: t.x, y: t.y }, below: !!t.below, edge: !!t.edge });
  }
  return out;
}
