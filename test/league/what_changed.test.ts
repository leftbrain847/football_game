import { describe, expect, it } from 'vitest';
import { extendSpan, leaderOf, ruleChanges, rulePage, runShare, simVocabulary, spanWords, WHAT_CHANGED_CONFIG, whatChangedCard, type SeasonLine } from '../../src/league/insight';
import { emptyDictionary, rollupOf, shareIn, type SeasonRollup } from '../../src/league/warehouse';
import { baseShape, synthSeason } from './warehouse_fixtures';

const SWEEP = 'pass:slant/short/quick';
const vocab = simVocabulary(null);

/** Synthetic seasons: from 2044 a family takes over, a rule changes in 2045 (points a game +4). */
function league(from = 2040, to = 2047): { rollups: SeasonRollup[]; lines: SeasonLine[] } {
  const dict = emptyDictionary(), lines: SeasonLine[] = [], rollups: SeasonRollup[] = [];
  for (let y = from; y <= to; y++) {
    const shape = baseShape(2000);
    shape.teams = 8;
    if (y >= 2044) { shape.families = { ...shape.families, [SWEEP]: 60 }; shape.bonus = { [SWEEP]: 1 }; }
    const idx = synthSeason(y, dict, shape);
    const line: SeasonLine = { season: y, champion: 'T1', runnerUp: 'T2', pointsPerGame: 20 + (y >= 2045 ? 4 : 0), records: {}, rules: y >= 2045 ? { sport: { series: { downsPerSeries: 3 } } } : {} };
    lines.push(line);
    rollups.push(rollupOf(idx, dict, { rules: line.rules as never }));
  }
  return { rollups, lines };
}

describe('what changed: the card after a sim', () => {
  const { rollups, lines } = league();
  const card = whatChangedCard(rollups, lines, { from: 2044, to: 2047 }, vocab)!;
  const at = (y: number) => rollups.find((r) => r.season === y)!;

  it('compares the span with the season before it, every number counted from the record', () => {
    expect(card.title).toBe('What changed, 2044–2047');
    expect(card.against).toBe(2043);
    expect(card.lines.length).toBeGreaterThan(0);
    expect(card.lines.length).toBeLessThanOrEqual(WHAT_CHANGED_CONFIG.lines);
    // Biggest first, one line per subject.
    expect(card.lines.map((l) => l.score)).toEqual([...card.lines.map((l) => l.score)].sort((a, b) => b - a));
    expect(new Set(card.lines.map((l) => l.id)).size).toBe(card.lines.length);
    // The family that grew is on it, with its shares as counted, and links to its page.
    const fam = card.lines.find((l) => l.id === `family:${SWEEP}`)!;
    expect(fam.target).toEqual({ k: 'family', key: SWEEP });
    if (leaderOf(at(2047), 'family') === SWEEP && leaderOf(at(2043), 'family') !== SWEEP) expect(fam.text).toContain('took over from');
    else expect(fam.text).toContain(`${Math.round(shareIn(at(2047), 'family', SWEEP) * 100)}%`);
  });

  it('a rule change in the span: its words and points a game either side, linked to its page', () => {
    const full = whatChangedCard(rollups, lines, { from: 2044, to: 2047 }, vocab, { ...WHAT_CHANGED_CONFIG, lines: 50 })!;
    const rule = full.lines.find((l) => l.id === 'rule:2045')!;
    const p = rulePage(rollups, lines, 2045)!.rows.find((x) => x.id === 'points')!;
    expect(rule.target).toEqual({ k: 'rule', season: ruleChanges(lines)[0]!.season });
    expect(rule.text).toContain(`${p.before!.toFixed(1)} before, ${p.after!.toFixed(1)} after`);
    const pts = full.lines.find((l) => l.id === 'points')!;
    expect(pts.text).toBe('Points a game went from 20.0 to 24.0.');
    expect(pts.target).toEqual({ k: 'trends', view: 'scoring' });
    // The pass share line, only when it moved enough, with its counted shares.
    const mix = full.lines.find((l) => l.id === 'mix');
    const d = runShare(at(2043)) - runShare(at(2047));
    if (Math.abs(d) >= WHAT_CHANGED_CONFIG.passShare.min) expect(mix!.text).toContain(`${Math.round((1 - runShare(at(2047))) * 100)}%`);
    else expect(mix).toBeUndefined();
  });

  it('nothing moved: no lines made up; no plays in the span: no card', () => {
    const flat = league(2040, 2043);
    const c = whatChangedCard(flat.rollups, flat.lines, { from: 2043, to: 2043 }, vocab)!;
    expect(c.lines.every((l) => l.score > 0)).toBe(true);
    expect(c.lines.some((l) => l.id === 'points' || l.id.startsWith('rule:'))).toBe(false);
    expect(whatChangedCard(flat.rollups, flat.lines, { from: 2050, to: 2051 }, vocab)).toBeNull();
  });

  it('the first season simmed has nothing before it: read on its own', () => {
    const c = whatChangedCard(rollups, lines, { from: 2040, to: 2040 }, vocab)!;
    expect(c.against).toBeNull();
    expect(c.sub).toBe('The 2040 season');
  });

  it('deterministic', () => {
    expect(whatChangedCard(rollups, lines, { from: 2044, to: 2047 }, vocab)).toEqual(card);
  });

  it('spans: one more season extends a span still on show', () => {
    expect(extendSpan(null, 2031)).toEqual({ from: 2031, to: 2031 });
    expect(extendSpan({ from: 2031, to: 2031 }, 2032)).toEqual({ from: 2031, to: 2032 });
    expect(extendSpan({ from: 2031, to: 2035 }, 2020)).toEqual({ from: 2020, to: 2020 });
    expect(spanWords(2031, 2031)).toBe('2031');
    expect(spanWords(2031, 2035)).toBe('2031–2035');
  });
});
