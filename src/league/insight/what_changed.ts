/**
 * "What changed": after a sim of one or more seasons, the biggest counted shifts over the simmed span, as one short
 * card. Candidates come only from what the insight layer already counts: the pass share, the concept families and
 * defensive calls that rose or fell (and the most-run one changing hands), the ball carriers' bodies, points a game,
 * each rule change in the span with points a game either side of it, and the warehouse's `whatChanged` facts
 * (`INFLUENCES`: took over, faded, shifted) in the span. Each is scored by how big its change is against a scale, the
 * card keeps the biggest few, and each line points at the insight page that shows its evidence. Compared against the
 * season before the span (or its first season when there is none). Facts are counted, never invented. Pure.
 */
import { epaPerPlay, medianCarrierLb, shareIn, whatChanged, type Fact, type SeasonRollup } from '../warehouse';
import { leaderOf, ruleChangeWords, ruleChanges, rulePage, runShare, factWords } from './model';
import type { SeasonLine, Vocabulary } from './source';

export const WHAT_CHANGED_CONFIG = {
  /** Lines on the card, at most. */
  lines: 5,
  /** Smallest change that counts, and the change that scores 1 (bigger scores higher), per kind of line. */
  passShare: { min: 0.02, scale: 0.05 },
  familyShare: { min: 0.02, scale: 0.04 },
  callShare: { min: 0.02, scale: 0.04 },
  /** A body bin's share of carries. */
  bodyShare: { min: 0.03, scale: 0.06 },
  /** The median ball carrier, pounds. */
  carrierLb: { min: 2, scale: 6 },
  pointsPerGame: { min: 0.5, scale: 2 },
  /** A rule change: points a game moved this much across it scores 1; a change always gets at least `floor`. */
  rule: { scale: 2, floor: 1 },
  /** The most-run concept changing hands. */
  newLeader: 1.5,
  /** Other teams running a play you drew for the first time (`spreadLine`): your news, so above anything the league's own can score. */
  yourPlay: 1000,
  /** `whatChanged` facts in the span, by kind (the warehouse already judged them big). */
  fact: { tookOver: 1.6, faded: 1.1, firstAppeared: 0.6, shifted: 1.2, ruleChanged: 0 } as Record<Fact['kind'], number>,
};
export type WhatChangedConfig = typeof WHAT_CHANGED_CONFIG;

/** Where a line leads: a page of the League insight section (the same shapes as its routes). */
export type ChangeTarget =
  | { k: 'family'; key: string }
  | { k: 'call'; key: string }
  | { k: 'rule'; season: number }
  | { k: 'season'; season: number }
  | { k: 'play'; id: string }
  | { k: 'trends'; view: 'concepts' | 'defenses' | 'mix' | 'bodies' | 'moves' | 'scoring' };

export interface ChangeLine {
  /** Stable id: what the line is about (one line per subject). */
  id: string;
  text: string;
  /** How big (compares lines of every kind). */
  score: number;
  target: ChangeTarget;
}

export interface ChangeCard {
  from: number;
  to: number;
  /** The season the span is compared with (null: only the span itself was read). */
  against: number | null;
  title: string;
  sub: string;
  lines: ChangeLine[];
}

const pct = (x: number): string => `${Math.round(x * 100)}%`;
const r1 = (x: number): string => x.toFixed(1);
const r2 = (x: number): number => Math.round(x * 100) / 100;
const signed = (x: number): string => `${x >= 0 ? '+' : '−'}${Math.abs(x).toFixed(2)}`;
const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** The span's words: "2031" or "2031–2035". */
export const spanWords = (from: number, to: number): string => (from === to ? String(from) : `${from}–${to}`);

/** Each body bin's share of carries in a season (bins in pounds; scrimmage snaps with a carrier). */
function carryShares(r: SeasonRollup): Map<number, number> {
  const bins = Object.entries(r.cubes.body).filter(([k]) => k !== 'none'), n = bins.reduce((a, [, l]) => a + l[0], 0), out = new Map<number, number>();
  if (n) for (const [k, l] of bins) out.set(Number(k), l[0] / n);
  return out;
}

/** The biggest riser and faller of a cube's shares between two seasons (ties by key). */
function movers(a: SeasonRollup, b: SeasonRollup, cube: 'family' | 'call'): { key: string; before: number; after: number }[] {
  const keys = [...new Set([...Object.keys(a.cubes[cube]), ...Object.keys(b.cubes[cube])])].sort();
  const all = keys.map((key) => ({ key, before: shareIn(a, cube, key), after: shareIn(b, cube, key) }));
  const up = [...all].sort((x, y) => y.after - y.before - (x.after - x.before))[0];
  const down = [...all].sort((x, y) => x.after - x.before - (y.after - y.before))[0];
  return [up, down].filter((x, i, a): x is NonNullable<typeof x> => !!x && a.indexOf(x) === i);
}

/**
 * The card for seasons `from`–`to` of a league (null: no season of the span has plays on record). `lines`: the season
 * lines (standings, points a game, rules in force). `more`: lines the caller counted (your own play spreading).
 */
export function whatChangedCard(rollups: readonly SeasonRollup[], lines: readonly SeasonLine[], span: { from: number; to: number }, vocab: Vocabulary, cfg: WhatChangedConfig = WHAT_CHANGED_CONFIG, more: readonly ChangeLine[] = []): ChangeCard | null {
  const rs = [...rollups].sort((a, b) => a.season - b.season), { from, to } = span;
  const end = [...rs].reverse().find((r) => r.season >= from && r.season <= to);
  if (!end) return null;
  const prior = [...rs].reverse().find((r) => r.season < from) ?? null;
  const base = prior ?? rs.find((r) => r.season >= from && r.season <= to)!;
  const out: ChangeLine[] = [];
  const add = (l: ChangeLine): void => {
    const i = out.findIndex((x) => x.id === l.id);
    if (i < 0) out.push(l); else if (l.score > out[i]!.score) out[i] = l;
  };
  const was = base.season;
  for (const l of more) add(l);

  if (base !== end) {
    // The run/pass mix.
    const pb = 1 - runShare(base), pe = 1 - runShare(end), dp = pe - pb;
    if (Math.abs(dp) >= cfg.passShare.min) add({ id: 'mix', score: r2(Math.abs(dp) / cfg.passShare.scale), target: { k: 'trends', view: 'mix' },
      text: `Passes went from ${pct(pb)} to ${pct(pe)} of the plays called.` });

    // The most-run concept changing hands, then the biggest risers and fallers.
    const lb = leaderOf(base, 'family'), le = leaderOf(end, 'family');
    if (lb && le && lb !== le) add({ id: `family:${le}`, score: cfg.newLeader, target: { k: 'family', key: le },
      text: `${cap(vocab.family(le))} replaced ${vocab.family(lb)} as the most-run concept (${pct(shareIn(end, 'family', le))} of snaps in ${end.season}).` });
    for (const cube of ['family', 'call'] as const) {
      const c = cube === 'family' ? cfg.familyShare : cfg.callShare, word = cube === 'family' ? vocab.family : vocab.call;
      for (const m of movers(base, end, cube)) {
        const d = m.after - m.before;
        if (Math.abs(d) < c.min) continue;
        const epa = epaPerPlay(end.cubes[cube][m.key]), what = cube === 'family' ? 'of snaps' : 'of defensive calls';
        const tail = d > 0 && end.cubes[cube][m.key] ? `, ${signed(epa)} EPA a play${cube === 'call' ? ' allowed' : ''}` : '';
        const took = cube === 'family' && d > 0 && lb && m.key === le && lb !== le ? ` and took over from ${vocab.family(lb)} as the most-run concept` : '';
        add({ id: `${cube}:${m.key}`, score: r2(Math.max(took ? cfg.newLeader : 0, Math.abs(d) / c.scale)), target: { k: cube, key: m.key },
          text: `${cap(word(m.key))} ${d > 0 ? 'rose' : 'fell'} from ${pct(m.before)} to ${pct(m.after)} ${what}${took}${tail}.` });
      }
    }

    // The ball carriers' bodies: the bin that gained most of the carries, and the median carrier.
    const sb = carryShares(base), se = carryShares(end);
    const bins = [...new Set([...sb.keys(), ...se.keys()])].sort((a, b) => a - b).map((lb2) => ({ lb: lb2, d: (se.get(lb2) ?? 0) - (sb.get(lb2) ?? 0) }));
    const up = [...bins].sort((a, b) => b.d - a.d)[0];
    if (up && up.d >= cfg.bodyShare.min) {
      const l = end.cubes.body[String(up.lb)];
      add({ id: 'body', score: r2(up.d / cfg.bodyShare.scale), target: { k: 'trends', view: 'bodies' },
        text: `Ball carriers of ${vocab.body(up.lb)} got ${pct(se.get(up.lb) ?? 0)} of the carries, up from ${pct(sb.get(up.lb) ?? 0)}${l ? `, ${signed(epaPerPlay(l))} EPA a play` : ''}.` });
    }
    const mb = medianCarrierLb(base), me = medianCarrierLb(end);
    if (mb !== null && me !== null && Math.abs(me - mb) >= cfg.carrierLb.min) add({ id: 'carrier', score: r2(Math.abs(me - mb) / cfg.carrierLb.scale), target: { k: 'trends', view: 'bodies' },
      text: `The median ball carrier went from ${Math.round(mb)} lb to ${Math.round(me)} lb.` });

    // Points a game.
    const pb2 = lines.find((l) => l.season === base.season)?.pointsPerGame ?? null, pe2 = lines.find((l) => l.season === end.season)?.pointsPerGame ?? null;
    if (pb2 !== null && pe2 !== null && Math.abs(pe2 - pb2) >= cfg.pointsPerGame.min) add({ id: 'points', score: r2(Math.abs(pe2 - pb2) / cfg.pointsPerGame.scale), target: { k: 'trends', view: 'scoring' },
      text: `Points a game went from ${r1(pb2)} to ${r1(pe2)}.` });
  }

  // Rule changes in the span, with points a game either side.
  // Before is an average of several seasons: said so, with the last of them, or a league already on the rise reads as the rule's doing.
  const meant = (at: { from: number; to: number }): string => {
    const last = lines.find((l) => l.season === at.to)?.pointsPerGame;
    return at.from === at.to || typeof last !== 'number' ? '' : ` Before is the average of ${at.from}\u2013${at.to}; ${at.to} alone was ${r1(last)}.`;
  };
  for (const c of ruleChanges(lines).filter((x) => x.season >= from && x.season <= to)) {
    const p = rulePage(rs, lines, c.season, undefined, vocab), pts = p?.rows.find((x) => x.id === 'points');
    const moved = pts && pts.before !== null && pts.after !== null ? pts.after - pts.before : null;
    add({ id: `rule:${c.season}`, score: r2(Math.max(cfg.rule.floor, moved === null ? 0 : Math.abs(moved) / cfg.rule.scale)), target: { k: 'rule', season: c.season },
      text: `${c.season}'s ${c.changes.length ? 'rule change' : 'change of speed'} (${ruleChangeWords(c)})${moved === null ? '.' : `: points a game ${r1(pts!.before!)} before, ${r1(pts!.after!)} after.${meant(p!.before)}`}` });
  }

  // The warehouse's own facts in the span (judged over every season, so a fade sees the reign before it).
  for (const f of whatChanged(rs, { from, to })) {
    const w = cfg.fact[f.kind] ?? 0;
    if (!w) continue;
    const target: ChangeTarget = f.influence === 'family' ? { k: 'family', key: f.subject } : f.influence === 'call' ? { k: 'call', key: f.subject }
      : f.influence === 'body' ? { k: 'trends', view: 'bodies' } : f.influence === 'mix' ? { k: 'trends', view: 'mix' } : f.influence === 'moves' ? { k: 'trends', view: 'moves' } : { k: 'season', season: f.season };
    const id = f.influence === 'family' || f.influence === 'call' ? `${f.influence}:${f.subject}` : f.influence === 'body' ? 'carrier' : f.influence === 'mix' ? 'mix' : `${f.influence}:${f.subject}`;
    add({ id, score: w, target, text: factWords(f, vocab) });
  }

  out.sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return {
    from, to, against: prior ? was : null,
    title: `What changed, ${spanWords(from, to)}`,
    sub: prior ? `Compared with ${was}, the season before` : base !== end ? `${end.season} compared with ${base.season}` : `The ${from} season`,
    lines: out.slice(0, cfg.lines),
  };
}

/** The span a card covers after `year` was simmed: extends an earlier span still on show (null: a new one). */
export function extendSpan(prev: { from: number; to: number } | null, year: number): { from: number; to: number } {
  return prev && year >= prev.from ? { from: prev.from, to: Math.max(prev.to, year) } : { from: year, to: year };
}
