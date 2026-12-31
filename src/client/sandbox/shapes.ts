/** Player shapes in words: when they show up in the league, and what putting everyone in them now would do. Pure, no DOM. */
import type { Position } from '../../franchise';
import { measureText, standardDist, type PlayerShape, type ReshapeRow, type ShapeArrivals } from '../../league/sandbox';

const MEN: Record<Position, string> = {
  QB: 'quarterbacks', RB: 'running backs', WR: 'receivers', TE: 'tight ends', OT: 'tackles', OG: 'guards', C: 'centers', DE: 'defensive ends',
  DT: 'defensive tackles', LB: 'linebackers', CB: 'cornerbacks', S: 'safeties', K: 'kickers', P: 'punters',
};

/** A position's men by what is new about them: "330 lb running backs", "6′6″ receivers", or "reshaped safeties". */
export function shapedMen(pos: Position, shape: PlayerShape): string {
  for (const m of ['weightLb', 'heightIn'] as const) {
    const d = shape[pos]?.[m];
    if (d && measureText(m, d.median) !== measureText(m, standardDist(pos, m).median)) return `${measureText(m, d.median)} ${MEN[pos]}`;
  }
  return `reshaped ${MEN[pos]}`;
}

/** When the shapes show, told by the position on the page (or the first one shaped). `brief`: that position only. Null: every shape is at the standard. */
export function arrivalWords(a: ShapeArrivals, shape: PlayerShape, pos?: Position, brief = false): string | null {
  const lead = a.positions.find((p) => p.position === pos) ?? a.positions[0];
  if (!lead) return null;
  const men = shapedMen(lead.position, shape), others = brief ? 0 : a.positions.length - 1;
  const rest = others ? ` ${others} other reshaped position${others === 1 ? ' comes' : 's come'} with them.` : '';
  if (lead.here) return `This shape is in the league already, on ${a.guessed ? 'about ' : ''}${lead.here} ${lead.position}${lead.here === 1 ? '' : 's'}. More arrive in the ${a.draft} draft.`;
  return a.now ? `Your first ${men} are in this draft (${a.draft}).${rest}` : `Your first ${men} arrive in the ${a.draft} draft.${rest}`;
}

/** Who stays as he is while the box is unticked. */
export const stayWords = (a: ShapeArrivals): string => (a.fullDraft ? 'A full draft picks from the men already in the league, and they stay as they are.' : a.picking ? 'The men already picked in it take the new shapes too. Everyone else in the league stays as he is.' : 'Everyone already in the league stays as he is.');

/** Said wherever the box is ticked in a league bent before the record was kept. */
export const GUESSED = 'This league’s shapes were set before the game kept track of who had been reshaped. It worked that out from the players themselves, so some can be wrong, mostly with small changes or ones that only change the spread.';

/** What the box would do, position by position, and that it can be undone. `shaped`: some shape is off the standard. `setup`: League setup, where every apply starts afresh. `guessed`: nobody wrote down who had been reshaped before. */
export function reshapeWords(rows: readonly ReshapeRow[], shaped: boolean, o: { setup?: boolean; guessed?: boolean } = {}): string[] {
  const guess = o.guessed ? [GUESSED] : [];
  if (!rows.length) return [...guess, shaped ? 'Everyone already has these shapes, so nobody would change.' : 'Everyone is in his own body, so nobody would change.'];
  const say: Record<ReshapeRow['moves'][number]['measure'], (v: number) => string> = { weightLb: (v) => measureText('weightLb', v), heightIn: (v) => measureText('heightIn', v), overall: (v) => `overall ${Math.round(v)}` };
  return [
    shaped ? `Every player’s own body and ratings are remembered. To undo this, ${o.setup ? 'untick the box and apply again' : 'set the shapes back to standard and tick this box again'}.` : 'Everyone goes back to his own body and ratings, with the years since counted.',
    ...guess,
    ...rows.map((r) => `${r.players} ${r.position}${r.players === 1 ? '' : 's'}, on average: ${r.moves.map((m) => `${say[m.measure](m.before)} → ${say[m.measure](m.after)}`).join(', ')}.`),
  ];
}
