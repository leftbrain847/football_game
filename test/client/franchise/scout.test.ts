/** Their staff on you (src/client/franchise/scout.ts): the report a season game gets, from what the save keeps. */
import { afterEach, describe, expect, it } from 'vitest';
import { generateFranchise, type FranchiseState } from '../../../src/franchise';
import { scoutOf } from '../../../src/client/franchise/scout';
import { DEFAULT_SCOUT_CONFIG, withScouted, type ScoutConfig, type ScoutSnap } from '../../../src/game/scout_report';
import { seasonView } from '../../../src/league/myseason';

const f0 = generateFranchise(21, { league: { conferences: 2, divisionsPerConference: 2, teamsPerDivision: 2 } });
const f: FranchiseState = { ...f0, userTeamId: f0.league.teams[0]!.id }, me = f.userTeamId!, job = seasonView(f, me).mine!;
const te = f.rosters[me]!.active.find((id) => f.players[id]!.position === 'TE')!;
const snap = (i: number): ScoutSnap => (i % 2
  ? { down: 2, distance: 6, seen: { band: 'medium', kind: 'short', concept: 'base.slants', side: 1, to: 'Y', yards: 5 }, man: te, heldMs: 2000 + i }
  : { down: 1, distance: 10, seen: { band: 'long', kind: 'run', concept: 'power', side: 1, to: null, yards: 3 }, man: null, heldMs: null });
const kept = (cfg: ScoutConfig): FranchiseState => withScouted(f, { year: f.clock.year, week: 1, snaps: Array.from({ length: 40 }, (_, i) => snap(i)) }, cfg);

describe('their staff on you, before a season game', () => {
  afterEach(() => { DEFAULT_SCOUT_CONFIG.enabled = true; });

  it('switched off there is none, whatever the save holds', () => {
    const save = kept(DEFAULT_SCOUT_CONFIG);
    DEFAULT_SCOUT_CONFIG.enabled = false;
    expect(kept(DEFAULT_SCOUT_CONFIG)).toBe(f);
    expect(scoutOf(save, job, me)).toBeNull();
  });

  it('as shipped it reads you as this game’s own rules and switches would, and names the play and the man', () => {
    expect(DEFAULT_SCOUT_CONFIG.enabled).toBe(true);
    expect(scoutOf(f, job, me)).toBeNull();
    const r = scoutOf(kept(DEFAULT_SCOUT_CONFIG), job, me)!, p = f.players[te]!;
    expect(r.snaps).toBe(40);
    expect(r.items.find((i) => i.id === 'call')!.habit).toMatch(/Slants|Power/);
    const man = r.items.find((i) => i.id === 'man')!;
    expect(man.habit).toBe(`20 of your 20 throws went to your tight end, ${p.firstName} ${p.lastName}.`);
    expect(man.acts).toBe(true);
  });
});
