import { it } from 'vitest';
import { adMen, applyPlay, callDefense, createPlay, DEFAULT_EPA_TABLE, DEFAULT_GAME_CONFIG, defenseLayer, expectedPoints, resolveConfig, runPlay, slotsOf, startSeries, type AdSnap, type DeepPartial, type LayeredConfig, type PlayerInput, type PlaySetup, type ReceiverSlot } from '../../engine/src';
import { leagueOf } from './harness';
import { lineupFor, matchLineups, withPersonnel } from '../../src/franchise';

/**
 * Taking away your favourite (docs/decisions/next_ad.md): a scripted passer who throws to one spot at `THROW_S` seconds
 * whatever the coverage, against a man sent with that spot on every snap that allows it and against the same calls without. Only the snaps where it could be used are counted, the same ones in both columns. Neutral league lineups, no
 * difficulty. `SNAPS=400 npm run tune -- test/realism/ad_men` (`OVER='{...}'` over `next.ad.men`).
 */
const base = DEFAULT_GAME_CONFIG, PLAYS = ['slants', 'mesh', 'smash', 'curlFlat', 'drive', 'fourVerticals'], SLOTS: ReceiverSlot[] = ['X', 'Z', 'H', 'Y', 'RB'];
it('a man on your favourite', { timeout: 7_200_000 }, () => {
  const snaps = Number(process.env.SNAPS ?? 300), at = Math.round((Number(process.env.THROW_S ?? 2.2) * 1000) / base.sim.tickMs);
  const over = JSON.parse(process.env.OVER ?? '{}'), always = { ...over, maxChance: 1, from: 0, full: 0.01 };
  const on = { next: { ad: { enabled: true, men: always } } } as DeepPartial<LayeredConfig>, state = leagueOf(1), teams = state.league.teams.map((t) => t.id);
  const film = (to: ReceiverSlot): AdSnap[] => Array.from({ length: 16 }, () => ({ band: 'medium', kind: 'medium', concept: 'x', side: 0, to, yards: 5 }));
  /** Who gets the throw: a spot, or `qb` (the engine's own passer picks). */
  const cell = (seen: AdSnap[], who: ReceiverSlot | 'qb', play?: string) => {
    let n = 0; const t = [[0, 0, 0], [0, 0, 0]];
    for (let i = 0; i < snaps * 3 && n < snaps; i++) {
      const seed = (77777 + Math.imul(i + 1, 2654435761)) >>> 0, down = 1 + (i % 3), ytg = 20 + ((i * 17) % 61), distance = Math.min([10, 7, 4, 2][i % 4]!, ytg), playId = play ?? PLAYS[i % PLAYS.length]!;
      const s0 = startSeries(resolveConfig(base)), series = { ...s0, drive: { ...s0.drive, down, distance, yardsToGoal: ytg } }, setup: PlaySetup = { seed, down, distance, yardsToGoal: ytg, spotX: series.drive.spotX };
      const mine: DeepPartial<LayeredConfig> = who === 'qb' ? {} : { qb: { policy: 'player' } }, call = defenseLayer(callDefense(setup, base, seed * 7)), men = adMen(seen, resolveConfig(base, call, on, mine), setup);
      if (!men) continue;
      n++;
      [{}, men.layer].forEach((l, k) => {
        const cfg = resolveConfig(base, call, on, mine, l), home = teams[i % teams.length]!, away = teams[(i * 7 + 3) % teams.length]!, ln = matchLineups(state, home, home === away ? teams[(i + 1) % teams.length]! : away)!, pkg = cfg.formation.defensePackageId;
        const p = withPersonnel(cfg, setup, lineupFor(ln[0], 'offense', setup, pkg), lineupFor(ln[1], 'defense', setup, pkg)), slots = slotsOf(createPlay(cfg, p.setup)), id = Object.keys(slots).find((o) => slots[o] === who);
        const inputs: { tick: number; input: PlayerInput }[] = [{ tick: 0, input: { type: 'callPlay', playId } }, { tick: 1, input: { type: 'snap' } }];
        if (id) inputs.push({ tick: at, input: { type: 'throw', receiverId: id } });
        const end = runPlay({ config: cfg, setup: p.setup, inputs, log: false }).state, after = applyPlay(series, end, cfg), d = after.drive, out = after.last?.outcome, ep = expectedPoints(DEFAULT_EPA_TABLE, d.down, d.distance, d.yardsToGoal);
        t[k]![0]! += (out === 'touchdown' ? 6.95 : out === 'safety' ? -2 : d.offense === series.drive.offense ? ep : -ep) - expectedPoints(DEFAULT_EPA_TABLE, down, distance, ytg);
        t[k]![1]! += end.result!.yards;
        if (end.result!.kind === 'defenderWins') t[k]![2]!++;
      });
    }
    return `${String(n).padStart(5)} snaps  off ${(t[0]![0]! / n).toFixed(2)} ${(t[0]![1]! / n).toFixed(1)}y int ${((100 * t[0]![2]!) / n).toFixed(1)}%  on ${(t[1]![0]! / n).toFixed(2)} ${(t[1]![1]! / n).toFixed(1)}y int ${((100 * t[1]![2]!) / n).toFixed(1)}%`;
  };
  const rows: string[] = [];
  for (const s of SLOTS) rows.push(`${s.padEnd(3)} to him     ${cell(film(s), s)}`, `${s.padEnd(3)} open man   ${cell(film(s), 'qb')}`, `${s.padEnd(3)} a handoff  ${cell(film(s), 'qb', 'insideZone')}`);
  console.log(rows.join('\n'));
});
