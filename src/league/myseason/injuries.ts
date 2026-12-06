/**
 * Injuries in a game the person played (src/client/franchise/season.ts): the same rule a simmed league game rolls
 * (match.ts: a base per contact × the hit × age × traits, `DEFAULT_INJURY_CONFIG`), on the contacts of the snaps he
 * played. The game screen keeps no contacts of its own, so each logged scrimmage snap is played again from the game's
 * play log (`replayPlay`: the same snap, bit for bit) and its contacts read off as match.ts reads them. Rolls are
 * seeded by the game's seed, the snap and the player, so the same game gives the same injuries. One difference from
 * a simmed game: on the game screen a man hurt mid-game played on (the screen has no injury substitution), so he is
 * hurt from the end of the game; he can only be hurt once a game. Kicks have no contacts (as in the sim). Pure.
 */
import { contactsOf, injuryChance, injurySeverity, type GameInjury } from '../injury';
import { DEFAULT_INJURY_CONFIG, type InjuryConfig } from '../config';
import { COL, isKickRow, SLOTS, type Warehouse } from '../playlog';
import { replayPlay } from '../replay';
import { deriveSeed } from '../../franchise/seeds';
import { ageOf } from '../../franchise/player';
import type { FranchiseState, PlayerId, TeamId } from '../../franchise/types';
import type { PlayState } from '../../../engine/src';

const unit = (seed: number, ...labels: (string | number)[]): number => deriveSeed(seed, ...labels) / 4294967296;

/**
 * The injuries of a played game from its play log. `teams`: the league teams of the log's team 0 and team 1 (the
 * game screen's home side is always the person's team). `seed`: the league game's seed.
 */
export function liveInjuries(state: FranchiseState, wh: Warehouse, teams: readonly [TeamId, TeamId], seed: number, cfg: InjuryConfig = DEFAULT_INJURY_CONFIG): GameInjury[] {
  const out: GameInjury[] = [], hurt = new Set<PlayerId>();
  wh.plays.forEach((r, i) => {
    if (isKickRow(r)) return;
    let prev: PlayState | null = null;
    const contacts: ReturnType<typeof contactsOf> = [];
    try {
      replayPlay(wh, i, { observe: (s) => { if (prev && s.events.length) contacts.push(...contactsOf(prev, s.events)); prev = s; } });
    } catch { return; }
    const slots = [...wh.units[r[COL.unitO]!]!, ...wh.units[r[COL.unitD]!]!];
    const onField: Record<string, { id: PlayerId; weightLb: number }> = {};
    SLOTS.forEach((slot, k) => {
      const p = wh.players[slots[k]!];
      if (p) onField[slot] = { id: p.id, weightLb: p.body?.weightLb ?? state.players[p.id]?.weightLb ?? 0 };
    });
    const offense = r[COL.offense] === 1 ? 1 : 0;
    contacts.forEach((c, n) => {
      const me = onField[c.self];
      if (!me || hurt.has(me.id) || !me.weightLb) return;
      const p = state.players[me.id], opp = c.opp ? onField[c.opp] : undefined;
      const body = { weightLb: me.weightLb, age: p ? ageOf(p, state.clock.year) : 0, traits: p?.traits ?? [] };
      if (unit(seed, 'live-injury', i, n, me.id) >= injuryChance(cfg, c, body, opp?.weightLb ?? null)) return;
      const sev = injurySeverity(cfg, [unit(seed, 'injury-tier', i, me.id), unit(seed, 'injury-kind', i, me.id), unit(seed, 'injury-weeks', i, me.id)]);
      const side = c.self.startsWith('o') ? offense : offense === 0 ? 1 : 0;
      hurt.add(me.id);
      out.push({ id: me.id, team: teams[side], vs: teams[side === 0 ? 1 : 0], ...sev, play: i });
    });
  });
  return out;
}
