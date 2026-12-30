import { describe, expect, it } from 'vitest';
import { autoDepthChart, startFranchise } from '../../src/franchise';
import { applySetup, firstSeasonOf, setupRules } from '../../src/league/lab/setup';
import { SANDBOX_PRESETS } from '../../src/league/sandbox';

// Every start opens on the rules (J, 2026-12-22), a preseason start too: no draft follows to line the teams up.
describe('league setup on a preseason start', () => {
  const f = startFranchise(7, 'post_draft');
  const giants = SANDBOX_PRESETS.find((p) => p.settings.players)!;

  it('rules apply from the season the clock is at; a draft start’s from the season it drafts for', () => {
    expect(firstSeasonOf(f)).toBe(f.clock.year);
    const d = startFranchise(7, 'pre_draft');
    expect(firstSeasonOf(d)).toBe(d.clock.year + 1);
    const s = applySetup(f, {}, { downs: 3 });
    expect(setupRules(s)).not.toEqual({});
    expect(s.depthCharts).toEqual(f.depthCharts);
  });
  it('reshaped players are lined up again by who they are now', () => {
    // Everyone reshaped only when asked (J, 2026-12-30: "default unticked for ALL scenarios - including new franchises").
    expect(applySetup(f, giants.settings).players).toEqual(f.players);
    const s = applySetup(f, giants.settings, {}, { reshapeNow: true });
    expect(s.players).not.toEqual(f.players);
    for (const t of s.league.teams.slice(0, 4)) expect(s.depthCharts[t.id]).toEqual(autoDepthChart(s, t.id));
  });
});
