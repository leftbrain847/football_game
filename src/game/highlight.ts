/**
 * Highlighting on the toy look (J, 2026-12-11: the toy look "fully paints them which I love, but does break the defining
 * focus of following the characters you're building ... think about how to still highlight players involved in the play
 * and especially players you follow"). Three ways to compare, picked in the gear sheet's Highlight row:
 *
 * - **Rings** (the default): a gold ring at a followed player's feet and a soft glow in his paint; a quieter white
 *   ring under the men in the play (the carrier, the targeted receiver, the defender nearest him, the tackler).
 * - **Uniform**: a followed player is drawn in his real uniform, face and colors while the rest stay toy-painted; the
 *   men in the play get the quiet ring.
 * - **Tags**: a small number-and-name tag above each followed player; the men in the play are painted brighter.
 *
 * "Followed" is the franchise's follow list (careers, `GameMilestones.followed`); "in the play" comes from the play
 * state the screen already has (no new sim data). Pure: src/client/game/world.ts and hud.ts draw it.
 */

export type HighlightId = 'rings' | 'uniform' | 'tags' | 'off';

export interface HighlightStyle {
  id: HighlightId;
  label: string;
  note: string;
  followed: {
    /** Drawn in his real uniform (not painted). */
    uniform: boolean;
    /** A ring at his feet. */
    ring: boolean;
    /** His paint glows (emissive share of his own color, 0-1). */
    glow: number;
    /** A number-and-name tag above him. */
    tag: boolean;
  };
  involved: {
    ring: boolean;
    /** His paint glows (emissive share of his own color, 0-1): brighter than the rest. */
    glow: number;
  };
}

export interface HighlightConfig {
  styles: readonly HighlightStyle[];
  key: string;
  heading: string;
  /** Said under every style: highlights show only on a look that paints the players. */
  applies: string;
  /** The followed ring (color, opacity, size against the carrier ring's 1). */
  followedRing: { color: string; opacity: number; scale: number };
  /** The quieter ring under the men in the play. */
  involvedRing: { color: string; opacity: number; scale: number };
  /** The tag: text and back colors, font, how far above his head (yards) and the most characters of his name. */
  tag: { text: string; back: string; edge: string; font: string; aboveYds: number; maxName: number };
  /** The defender in coverage: the nearest defender to the targeted receiver, within this many yards. */
  coverYds: number;
}

export const HIGHLIGHT: HighlightConfig = {
  styles: [
    {
      id: 'rings', label: 'Rings', note: 'A gold ring and a glow on players you follow; a quiet ring under the men in the play.',
      followed: { uniform: false, ring: true, glow: 0.35, tag: false }, involved: { ring: true, glow: 0 },
    },
    {
      id: 'uniform', label: 'Uniform', note: 'Players you follow keep their real uniform and face; a quiet ring under the men in the play.',
      followed: { uniform: true, ring: false, glow: 0, tag: false }, involved: { ring: true, glow: 0 },
    },
    {
      id: 'tags', label: 'Tags', note: 'A number and name above players you follow; the men in the play painted brighter.',
      followed: { uniform: false, ring: false, glow: 0, tag: true }, involved: { ring: false, glow: 0.4 },
    },
    {
      id: 'off', label: 'Off', note: 'No highlights: every player in the same paint.',
      followed: { uniform: false, ring: false, glow: 0, tag: false }, involved: { ring: false, glow: 0 },
    },
  ],
  key: 'football-game.highlight.v1',
  heading: 'Highlight',
  applies: 'On the toy looks (painted players); Broadcast shows the uniforms and no highlights.',
  followedRing: { color: '#ffc93c', opacity: 0.95, scale: 1.5 },
  involvedRing: { color: '#ffffff', opacity: 0.45, scale: 1.15 },
  tag: { text: '#101215', back: 'rgba(255,201,60,0.92)', edge: 'rgba(0,0,0,0.35)', font: '600 11px system-ui, sans-serif', aboveYds: 2.6, maxName: 12 },
  coverYds: 4,
};

export const DEFAULT_HIGHLIGHT: HighlightStyle = HIGHLIGHT.styles[0]!;

/** A stored id back as one of the styles (anything else: the default). */
export function parseHighlight(raw: unknown, styles: readonly HighlightStyle[] = HIGHLIGHT.styles): HighlightStyle {
  return styles.find((s) => s.id === raw) ?? styles[0] ?? DEFAULT_HIGHLIGHT;
}

/** What the screen knows about the snap, in the shape the play state has it (engine `PlayState`, read only). */
export interface PlayFacts {
  phase: string;
  ball: { status: string; carrierId?: string; targetId?: string };
  yac?: { carrierId: string; targetId: string; kind: string } | null;
  result?: { targetId: string | null; tacklerId: string | null; winnerId: string | null } | null;
}

/** Players' sides and spots (the render view's). */
export interface PlayerSpot {
  id: string;
  side: 'offense' | 'defense';
  pos: { x: number; y: number };
}

/**
 * The men in the play now: the ball carrier, the targeted receiver (in the air, or after the catch), the defender
 * nearest him (within `coverYds`: the man in coverage), and the tackler (or the defender who won the ball). None
 * before the snap.
 */
export function involvedIds(play: PlayFacts, players: readonly PlayerSpot[], cfg: HighlightConfig = HIGHLIGHT): Set<string> {
  const out = new Set<string>();
  if (play.phase === 'presnap') return out;
  const carrier = play.ball.status === 'held' ? play.ball.carrierId : undefined;
  if (carrier) out.add(carrier);
  const target = play.ball.status === 'inFlight' ? play.ball.targetId : play.yac?.kind === 'catch' ? play.yac.targetId : play.result?.targetId ?? undefined;
  if (target) {
    out.add(target);
    const t = players.find((p) => p.id === target);
    if (t) {
      let best: string | null = null;
      let bestD = cfg.coverYds;
      for (const p of players) {
        if (p.side === t.side) continue;
        const d = Math.hypot(p.pos.x - t.pos.x, p.pos.y - t.pos.y);
        // within coverYds; on a tie the first in the view's order keeps it
        if (d < bestD || (best === null && d <= bestD)) { bestD = d; best = p.id; }
      }
      if (best) out.add(best);
    }
  }
  const r = play.result;
  if (r?.tacklerId) out.add(r.tacklerId);
  if (r?.winnerId && players.find((p) => p.id === r.winnerId)?.side === 'defense') out.add(r.winnerId);
  return out;
}

/** How one player is drawn this frame. */
export interface FigureMark {
  ring: 'followed' | 'involved' | null;
  /** Emissive share of his paint (0: plain). */
  glow: number;
  tag: boolean;
}

const NONE: FigureMark = { ring: null, glow: 0, tag: false };

/**
 * Each highlighted player's mark this frame under a style (a followed man in the play takes the followed mark, and the
 * brighter of the two glows). Players not in the map are drawn plain. `painted`: the look paints the players (with
 * the uniforms on, nothing is marked: the uniforms already set them apart).
 */
export function figureMarks(style: HighlightStyle, followed: ReadonlySet<string>, involved: ReadonlySet<string>, painted: boolean): Map<string, FigureMark> {
  const out = new Map<string, FigureMark>();
  if (!painted) return out;
  for (const id of involved) {
    const m: FigureMark = { ...NONE, ring: style.involved.ring ? 'involved' : null, glow: style.involved.glow };
    if (m.ring || m.glow) out.set(id, m);
  }
  for (const id of followed) {
    const was = out.get(id);
    const f = style.followed;
    const m: FigureMark = { ring: f.ring ? 'followed' : was?.ring ?? null, glow: Math.max(f.glow, was?.glow ?? 0), tag: f.tag };
    if (m.ring || m.glow || m.tag) out.set(id, m);
    else out.delete(id);
  }
  return out;
}

/** Who is drawn in his uniform under a painted look: the followed players, when the style says so. */
export function uniformIds(style: HighlightStyle, followed: ReadonlySet<string>): Set<string> {
  return style.followed.uniform ? new Set(followed) : new Set();
}

/** A string's user-perceived characters (grapheme clusters; code points where `Intl.Segmenter` is missing). */
export function graphemes(text: string): string[] {
  const Seg = (Intl as unknown as { Segmenter?: new (l?: string, o?: { granularity: 'grapheme' }) => { segment(t: string): Iterable<{ segment: string }> } }).Segmenter;
  return Seg ? Array.from(new Seg(undefined, { granularity: 'grapheme' }).segment(text), (x) => x.segment) : Array.from(text);
}

/** First-strong isolate and pop: the name keeps its own direction without reordering the number before it. */
const FSI = '\u2068';
const PDI = '\u2069';

/**
 * A followed player's tag: "#23 Okafor" (his name cut to `maxName` characters, by grapheme, so no letter or emoji is
 * split), or his number alone. The name is wrapped in a bidi isolate so a right-to-left name still reads "#23 name".
 * Text only (drawn with fillText, never HTML).
 */
export function tagText(jersey: number | null, name: string | null, cfg: HighlightConfig = HIGHLIGHT): string {
  const g = graphemes((name ?? '').trim());
  const cut = g.length > cfg.tag.maxName ? `${g.slice(0, cfg.tag.maxName - 1).join('')}…` : g.join('');
  const num = jersey !== null && Number.isFinite(jersey) ? `#${jersey}` : '';
  return [num, cut ? `${FSI}${cut}${PDI}` : ''].filter(Boolean).join(' ');
}
