/**
 * Your defenses as cards (docs/decisions/your_defenses.md): each legal one beside the standard calls, and in a league
 * game the card is the snap lined up, the snap played and the row that replays.
 */
import { describe, expect, it } from 'vitest';
import { createPlay, DEFAULT_GAME_CONFIG, step, type PlayerInput } from '../../engine/src';
import { DEFAULT_DEFENSE_CALLS, yourDefenseCall, yourDefenseLayers, yourDefenses } from '../../src/game/defense';
import { isRefused, LeagueGame, TakenInputs } from '../../src/game/league_game';
import { replayPlay, startJob, stateCheck, COL } from '../../src/league';
import { newDefenseDesign, type DefenseDesign } from '../../src/league/adapt/defense_design';
import { parityGames } from '../league/stepper_fixtures';

const drawn = (id: string, packageId?: string): DefenseDesign => {
  const d = newDefenseDesign(id, id);
  d.men[4] = { at: { x: -3, y: 4 }, duty: { kind: 'pressure' } };
  return packageId ? { ...d, packageId } : d;
};

describe('your defenses as cards', () => {
  it('each legal one is a card saying its package and what the rest play; an illegal one is left out', () => {
    const bad = drawn('def.3'); bad.men[2] = { at: { x: 2, y: -3 }, duty: null };
    const cards = yourDefenses([drawn('def.1', 'nickel'), drawn('def.2'), bad].map((design) => ({ design })), DEFAULT_GAME_CONFIG);
    expect(cards.map((c) => [c.id, c.blurb, c.packageId])).toEqual([['design:def.1', 'Nickel, Cover 2 for the rest', 'nickel'], ['design:def.2', 'Cover 2 for the rest', null]]);
    expect(yourDefenseLayers(cards[0]!)[0]!.formation!.defenseSpots![4]).toEqual({ x: -3, y: 4 });
    expect(yourDefenseLayers(DEFAULT_DEFENSE_CALLS.plays[0]!)).toEqual([]);
    // One that carries its own coverage is called as that, and says so when a standard card has the name.
    const own = yourDefenses([{ coverage: 'cover3', blitzers: 1 }, { coverage: 'tampa', blitzers: 0 }].map((call, i) => ({ design: { ...drawn(`def.${i}`), call } as DefenseDesign })), DEFAULT_GAME_CONFIG);
    expect(own.map((c) => [c.coverage, c.blitzers, c.blurb])).toEqual([['cover3', 1, 'Fire zone for the rest'], ['tampa', 0, 'Your own']]);
  });

  it('in a league game the card, the snap lined up and the row played are the same defense', () => {
    const g = parityGames().find((x) => x.ctx.coaching)!, lg = new LeagueGame(startJob(g.ctx, g.job));
    const base = lg.view().base, card = yourDefenses([{ design: drawn('def.1', 'nickel') }], base)[0]!;
    let played = 0;
    for (let i = 0; i < 400 && played < 3 && !lg.done; i++) {
      const pre = lg.upcoming();
      if (!pre || pre.kind !== 'snap' || lg.side(pre.snap.offense) === 0) { lg.step(); continue; }
      const defense = yourDefenseCall(card, pre.snap.setup, base, 1), shown = lg.lineUp({ defense, card: true }), l = lg.lineUp({ defense });
      if (!shown || isRefused(shown) || !('ov' in shown) || !l || isRefused(l) || !('ov' in l)) { lg.step(); continue; }
      expect(l.snap.config.formation.defenseSpots?.[4]).toEqual({ x: -3, y: 4 });
      expect(shown.snap.config.formation.defenseSpots).toEqual(l.snap.config.formation.defenseSpots);
      expect(shown.snap.config.defense.duties).toEqual(l.snap.config.defense.duties);
      const { design, ...standard } = defense, plain = lg.lineUp({ defense: standard });
      expect(design).toBe(card.entry);
      if (plain && !isRefused(plain) && 'ov' in plain) expect(plain.snap.config.formation.defenseSpots?.[4]).not.toEqual({ x: -3, y: 4 });
      const taken = new TakenInputs(), cfg = l.snap.config;
      let curr = createPlay(cfg, l.snap.setup);
      for (let t = 0; curr.phase !== 'resolved' && t < 5000; t++) {
        const inputs: PlayerInput[] = t === 0 ? [{ type: 'callPlay', playId: l.snap.playId }] : t === 1 ? [{ type: 'snap' }] : [];
        taken.add(curr.tick, inputs);
        curr = step(curr, inputs, cfg);
      }
      const r = lg.playYours(l, taken.all, curr);
      if (isRefused(r)) throw new Error(r.refused);
      expect(r.matched).toBe(true);
      const wh = lg.view().log!;
      expect(stateCheck(replayPlay(wh, r.row!).state)).toBe(wh.plays[r.row!]![COL.check]);
      played++;
    }
    expect(played).toBe(3);
  });

  it('one the staff drew turns with the offense: its card and the snap turn the same way', () => {
    const g = parityGames().find((x) => x.ctx.coaching)!, lg = new LeagueGame(startJob(g.ctx, g.job)), base = lg.view().base;
    const design = drawn('def.1', 'nickel'), turns = yourDefenses([{ design, turns: true }], base)[0]!, stands = yourDefenses([{ design }], base)[0]!;
    const xs = new Set<string>();
    for (let i = 0; i < 400 && xs.size < 2 && !lg.done; i++) {
      const pre = lg.upcoming();
      if (pre?.kind === 'snap' && lg.side(pre.snap.offense) === 1) {
        const at = (c: typeof turns, card: boolean) => { const l = lg.lineUp({ defense: yourDefenseCall(c, pre.snap.setup, base, 1), ...(card ? { card } : {}) }); if (!l || isRefused(l) || !('ov' in l)) throw new Error('no snap'); return l.snap.config.formation.defenseSpots?.[4]; };
        expect(at(turns, true)).toEqual(at(turns, false));
        xs.add(JSON.stringify(at(turns, false)) === JSON.stringify(at(stands, false)) ? 'as drawn' : 'turned');
      }
      lg.step();
    }
    expect(xs.has('turned')).toBe(true);
  });
});
