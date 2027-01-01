/**
 * Golden fingerprint: speed work on the engine must not change a single result. Fixed seeded plays through the real
 * paths are hashed tick by tick (every player's position, velocity and facing, the ball, the RNG, the events) and at
 * the end (the whole final state), and full league games are hashed whole (score, box, tape, injuries, snaps). The
 * hashes below were last updated by the poach call and growing schemes (plays, games, long; checked equal with and without the speed work), then the salary cap (long only: contracts, cap-bound free agency, re-signing, cap cuts and the transactions ledger change who is on which roster from the first offseason on; no snap plays differently), then AI move sides (plays, inputs, long: an engine-run carrier's juke, spin and stiff-arm take a side from where the tackler stands; games unchanged), then the incomplete pass's nearest defender (A3, J approved 2026-12-17 11:36: plays, inputs, long; games unchanged); any change to them means the simulation plays differently.
 *
 * A change that is meant to change the football (a new rule, a retune) updates the hashes in the same PR, and says
 * so. `PRINT=1` prints the current hashes; `LONG=1` adds a heavier set (more snaps, more games, two seasons of a small adaptive league).
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, DEFAULT_PLAYS, callDefense, createPlay, deepMerge, defenseLayer, resolveConfig, runPlay, step, type CoverageType, type DeepPartial, type DefenseCall, type LayeredConfig, type PlaySetup, type PlayerInput, type PlayState, type ResolvedConfig } from '../../engine/src';
import { generateFranchise, lineupFor, matchLineups } from '../../src/franchise';
import { withPersonnel } from '../../src/franchise/bridge';
import { DEFAULT_LEAGUE_SIM_CONFIG, PLAY_LOG, coachingOf, gameSeed, mergeTape, newSeason, newWorld, nextWeekGames, playGame, simYears, staffsOf, type LeagueSimConfig } from '../../src/league';
import { COUNTER_CALLS, LEAGUE_CONCEPTS, conceptLayer, type CallKind } from '../realism/plays';
import { leagueOf } from '../realism/harness';
import { SMALL, smallFranchise } from './fixtures';

const LONG = !!process.env.LONG;

const EXPECTED = {
  // games, long (and PLAY_LOG.engineVersion's second half): hot routes and motion go by the look, never the call (J, 2027-01-01, docs/decisions/ai_audibles.md). With `reads: 'call'` both return to the pins before; plays and inputs unchanged. Before that,
  // games, long (and PLAY_LOG.engineVersion's second half): kicks go on the line of the man who kicked them (J, 2026-12-30, docs/decisions/kicking_stats.md): more entries in the box, the seasons' and careers' lines, and the year's mark that they are counted. No score, play, injury, film or roster changed (test/league/kicking_stats.test.ts); with the switch off both are the values before.
  // plays, long (and PLAY_LOG.engineVersion's first half): Rules reach everyone switched on (J approved 2026-12-25, docs/decisions/rules_reach_everyone.md): the hurdle's odds and the AI's lean to it read jumping (plays, long); house-rule points count in a snap's value, players start from their position's shared record, teams value the ratings that produce (long). inputs and games did not move. Before that,
  // plays, inputs, long (and PLAY_LOG.engineVersion's first half): jumping is a rating (J, 2026-12-25, docs/decisions/jumping.md). No result changed: every ratings table in the hashed data has one more entry and saves are version 8; with that entry and the version left out of the hash, all three return to the pins before (and games did not move). Before that,
  // plays, inputs, games, long (and PLAY_LOG.engineVersion): spot = real forward progress (J approved 2026-12-18, docs/decisions/spot_forward_progress.md): `yac.tackle.forwardProgressOnly` on, a tackled carrier is spotted at contact y + max(0, fall), so a driven-back one is no longer spotted behind the contact. Old -> new (on main 20aefe3): plays 70ecc8eb -> bd142854, inputs 1dc3e4ca -> 01a3828e, games da7d4010 -> 2c18af5d (game results change), long 0ccf3a28 -> 8aee0ccb (LONG=1). Before that,
  // plays, inputs, games (and PLAY_LOG.engineVersion's halves): a beaten move (juke, hurdle, stiff-arm, spin) now emits a brokenTackle for the beaten defender in the same tick (sim/moves.ts, no RNG), which is a 'missed' contact in the injury roll (src/league/injury.ts), and the event stream carries it (J approved 2026-12-17, A1 of the overnight run). Old -> new (on main 6bf2df80, after A3): plays 992ce2fe -> 70ecc8eb, inputs 262ad1cb -> 1dc3e4ca, games be8a0ffe -> da7d4010 (game results change too, through the injury roll), long ef9563c3 -> 0ccf3a28 (LONG=1, 2026-12-17). The long pin before A3 was 0caf340d, which main had stopped computing (it computed b433563e); that drift predates this change and is not fixed here, see docs/overnight/findings/long_drift.md. Before that,
  // games (and PLAY_LOG.engineVersion's second half) (re-pinned for AI audibles, A7 of #241, J's pre-approved re-pins of 2026-12-13, docs/decisions/ai_audibles.md): an adaptive staff's AI offense changes a route, a man in motion or the carrier at the line by the defense's look; plays and inputs unchanged (no staff in them); long not re-checked here (LONG=1). Before that,
  // games (and PLAY_LOG.engineVersion's second half) (J approved the re-pin on #284, 2026-12-12,
  // docs/decisions/side_tendency.md): an adaptive staff's tape keeps each offense's side record and a defense leans its
  // run blitz's box safety toward the side it expects; plays and inputs unchanged (no league caller in them); long not
  // re-checked here (LONG=1). Before that,
  // games (and PLAY_LOG.engineVersion's second half) and long (J, 2026-12-11, docs/decisions/ai_flip.md): every caller
  // picks the side of its call, a staff from its flip film, the engine's caller at the prior; flipped snaps carry the
  // mirror layer. plays and inputs unchanged (no league caller in them). Before that,
  // inputs only (J, 2026-12-05, the flick map): a person's stiff-arm and spin keep the side he asked for (the arm, the
  // way) on the move and its event, for the renderer; odds, physics and every AI path unchanged, so PLAY_LOG.engineVersion
  // stands. Before that,
  // games (and PLAY_LOG.engineVersion's second half) only: every adaptive staff decision goes through one chooser
  // (src/league/adapt/choose.ts): plays from the whole book (no run/pass rule of its own), defensive calls with 0–2
  // blitzers and a learned package, fourth down and the try (decisions.ts), film shrunk toward the decision's mean;
  // plays and inputs unchanged (no adaptive staff in them). Before that: adaptive coordinators learn run or pass from
  // their film (`runPassSplit`); plays and inputs unchanged. Before that, plays, inputs, games: three more player decisions (docs/player-learning.md), each a
  // side draw that spends none of the play's rolls: an engine-run pass rusher's move when first engaged (power, speed,
  // bull; 91% power with no record), an engine-run tackler's style (wrap, hit, dive; 91% wrap), a receiver's release
  // on the engine QB's passes (stem, stutter; 95% stem, a man defender may bite). Before that: four more player decisions (docs/player-learning.md): the auto
  // QB's touch or bullet (a seeded pick each throw, 95% touch with no record), each engine-run defender in reach of a
  // thrown ball plays the ball or the man (a seeded pick each, 95% ball), the back's lane leans on his record and is
  // written down, AI laterals lean on theirs. Before that: AI carriers try a move by what it's worth in expected points
  // over no move (`moves.ai.value`, measured per kind); QBs' scramble and pressure calls are decisions their records
  // lean (the pressure call is now a seeded pick among throw it away, hold, force). Before that: AI carriers try a move
  // by the move's own odds (`moves.ai.attempt`), not by their elusiveness; they write down each decision (player learning,
  // config/learning.ts). Before that: the juke is a lateral hop (planted a tick, then 1.75 yd across in 200 ms while he
  // runs on along his line; it was a 350 ms diagonal cut). Before that: a beaten man's shove lands when the two meet, not when the move
  // starts; a stiff-arm shoves him aside, across the carrier's line; a trucked man is out 2.4 s (on his back and up
  // again, as shown); stiff-armed and spun men are out 1.1 s like a
  // juked one (they turned and made the tackle on most of the moves that beat them). Before that: engine-run carriers
  // make moves (`moves.ai`, sim/aiMoves.ts); before that a person's carrier moves only.
  // Run precision (2026-12-06, all four): a tackle reaches 1.7 yd center to center (`yac.tackle.reachYds`, was the
  // disks' 2.2–2.4) and the ball is spotted at the carrier's body plus a smaller fall forward (−0.2 + 0.15 s × upfield
  // speed, at most 1.75; was 0.5 + 0.2 s ×, at most 3); an AI carrier's move side is read from where the tackler comes
  // from (`moves.ai.side.fromS`). Before that, as below.
  // Bodies in space (2026-12-06, all four): every player is a circle the size of his body and no two overlap
  // (`body.collision`, sim/collide.ts); blocks start with hands on (both bodies + 0.5 yd, was 2.5 yd for run blocks), a
  // blocker blocks the free man he runs into, a gap scheme's puller runs along behind the line; a tackle reaches both
  // bodies + an arm; an engine-run carrier steers round bodies; a back on a designed run keeps all his speed (0.98 → 1);
  // a scattered throw stays inside the sideline. Review fixes: no push carries the carrier over the goal line or out of
  // bounds, the sideline reads his body, only his cover man yields to a receiver, the bend picks the roomier side; arm 1.0.
  // plays, inputs and long (A3, J approved 2026-12-17 11:36): an incomplete pass that arrives names the defender nearest
  // the ball within 2 yd (`incomplete.defenderId`, sim/endPlay.ts); the new field moves the event stream. Games unchanged.
  // plays, inputs (and PLAY_LOG.engineVersion): switch on, fourth pass (J, 2026-12-28; docs/decisions/switch_on_4.md): contact physics, carriers moving by expected points,
  // real bodies, the person's tackle bonus off. Ablation = the four defaults back returns the previous pins (d76b168a…, ac0c8abe…).
  // plays: carriers learn from their own moves and no drop-off for a repeated one (J, 2026-12-29; docs/decisions/carrier_own_moves.md): the engine writes one more record (`moveWon`); no play changed (left out of the hash, the pin before returns).
  plays: '6d8ad1d6c7b515a03397ae2e6a414199',
  // inputs: carriers learn from their own moves and no drop-off for a repeated one (J, 2026-12-29; docs/decisions/carrier_own_moves.md): as plays: the record alone.
  inputs: '88a8a5094cad73a2275587675a636c54',
  // games (and PLAY_LOG.engineVersion's second half) and long (J, 2026-12-06, fourth down by win probability,
  // src/league/adapt/wp.ts): an adaptive game's tape carries its win-probability samples (`Tape.wp`) and a ready model
  // values fourth down by ΔWP; no game here has a ready model, so their snaps play as before. Long: the world keeps the
  // fitted model (`adapt.wp`), in coarse bins (`marginStep` 3, 12 time bins on √ of the time left, EP step 2).
  // games, long (and PLAY_LOG.engineVersion's second half): every league game plays the Next gameplay features (J, 2026-12-25,
  // docs/decisions/next_gameplay.md: `NEXT_ALL_ON` on the league's config). Ablation: without the layer both return to
  // 2c18af5d… and 151da33e…; plays and inputs did not move.
  // games, long (and PLAY_LOG.engineVersion's second half): every attribute evaluated at bar 2.5 and in-game reads switched
  // on (J, 2026-12-27; docs/decisions/every_attribute_evaluated.md, in_game_reads.md). Ablation = the five defaults off
  // returns the previous pins (games c49145cd…, long 4d38c238…); plays and inputs did not move.
  // games, long (and PLAY_LOG.engineVersion's second half): switch everything on, second pass (J, 2026-12-26 and 2026-12-27;
  // docs/decisions/switch_on_2.md): the end of a half, checks at the line, weather and stamina in league games, one
  // worth in every roster decision (the defenders' ball play and the kick returns stay off). Ablation = the four defaults off
  // returns the previous pins (games 253f1b85…, long b978859c…); plays and inputs did not move.
  // games, long (and PLAY_LOG.engineVersion's second half): switch on, third pass (J, 2026-12-26;
  // docs/decisions/switch_on_3.md): the one expected-points table (carriers by expected points, the defenders' ball play
  // and the kick returns stay off). Ablation = the default off returns the previous pins (games 7098cc9c…, long
  // 55d584d2…); plays and inputs did not move.
  // games: switch on, fourth pass (J, 2026-12-28; docs/decisions/switch_on_4.md): contact physics, carriers moving by expected points,
  // real bodies, the person's tackle bonus off. Ablation = the four defaults back returns the previous pin (d1ba9c97…).
  // games, long (and PLAY_LOG.engineVersion's second half): kick returns played in simmed games (`DEFAULT_KICKING_CONFIG`), held for J by PR number
  // (docs/decisions/kick_returns.md). Ablation = that one default off returns 5d516c89… and b5b04c10…; plays and inputs did not move.
  // games: carriers learn from their own moves and no drop-off for a repeated one (J, 2026-12-29; docs/decisions/carrier_own_moves.md): those two, and the stamp's first half moved, so the one expected-points table draws its bootstrap afresh (`epRulesKey`). Ablation = both defaults back under the previous stamp returns e2d07d5c….
  // games, long (and PLAY_LOG.engineVersion's second half): computer teams kneel and spike by the clock (`DEFAULT_LATE_CLOCK_PLAYS`), held
  // for J by PR number (docs/decisions/kneel_and_spike.md). Ablation = `clockPlays` left out of the default returns 3268bad4… and e3d2701e…; plays and inputs did not move.
  games: 'cfee9f614db4a8fcd296ccbf3b9bfd56',
  // long: fourth down by win probability (above), on top of body collisions on top of run precision and the offseason's quick cut. Before: bodies in space (above, 2026-12-06). Before: adaptive staffs change depth charts in season (src/league/usage/inseason.ts: after each week, from the film,
  // promotions and moves across positions held stricter than the offseason's, the season carries the charts, the
  // history, ledger and careers keep the changes); plays, inputs and games unchanged (no league season in them), so
  // PLAY_LOG.engineVersion stands; merged on top of AI move sides (#159, which moved plays, inputs and long). Before: AI move
  // sides (above). Before: team makeup and usage learned from the film (src/league/usage: depth charts by production and bodies with moves
  // across positions, rotation shares, position value, roster targets, worth by production) and rosters held full, on top
  // of the one chooser. Before: the one chooser (above). Before: run or pass learned from the film (above). Before: rush moves, tackle styles, releases (above). Before: touch or bullet, ball or man, the back's lane, laterals (above). Before: AI moves by their worth in points, QB scramble and pressure decisions; before, AI moves by their odds and players' decision records; before, the juke's lateral hop (above). Before: the shove at the hit, stiff-armed and spun men out 1.1 s, a trucked man out 2.4 s (above). Before: engine-run carriers' moves.
  // long (A3, see plays above): re-pinned with the same change; A1 re-pins it again to 0ccf3a28 (see plays above).
  // long: every attribute evaluated at bar 2.5 and in-game reads switched on (J, 2026-12-27, see games above). Ablation = the
  // five defaults off returns the previous pins.
  // long: switch everything on, second pass (J, 2026-12-27, see games above). Ablation = the four defaults off returns the
  // previous pin.
  // long: switch on, third pass (the one expected-points table; J, 2026-12-26, see games above). Ablation = the default
  // off returns the previous pin.
  // long: switch on, fourth pass (J, 2026-12-28; docs/decisions/switch_on_4.md): contact physics, carriers moving by expected points,
  // real bodies, the person's tackle bonus off. Ablation = the four defaults back returns the previous pin (2076100a…).
  // long: carriers learn from their own moves and no drop-off for a repeated one (J, 2026-12-29; docs/decisions/carrier_own_moves.md): as games, and its seasons are played with records. Ablation = the same returns 9f893323….
  // long: computer teams kneel and spike by the clock (see games above).
  // long: the end-of-game fixes (J approved #666, 2026-12-30; docs/decisions/end_of_game.md): its two seasons have overtime games. Ablation = the three defaults off returns 2720401b…; plays, inputs, games and the stamp did not move.
  // long: a man has a say when his deal ends (docs/decisions/he_has_a_say.md), J approved #678 and #696, 2026-12-30. Ablation = `DEFAULT_STAY_CONFIG.enabled` off
  // returns ce62b84b…; plays, inputs and games did not move.
  // long: older men teach the young ones at their position (J approved #699, 2026-12-30; docs/decisions/passing_it_down.md): young men come out of its
  // summers a little better. Ablation = `DEFAULT_MENTOR_CONFIG.enabled` off returns 01831cb4…; plays, inputs, games and the stepper did not move.
  // long: rare bodies in every draft class (J, 2026-12-30, "Approving all to go in on"; docs/decisions/rare_bodies.md): its draft classes can have one.
  // Ablation = `DEFAULT_FREAK_CLASS_CONFIG.enabled` off returns 12e46b87…; plays, inputs, games and the stepper did not move.
  // long: a man you gave your word to, and what teams are known for (J approved #686, 2026-12-30; docs/decisions/your_word.md): a team's name moves what
  // men ask, so other men sign in the summer. Ablation = `DEFAULT_WORD_CONFIG.enabled` off returns b379f36c…; plays, inputs, games and the stepper did not move.
  // long: former players who coach (J, 2026-12-30: teaching "should also lead to players becoming good coaches"; held for J by number;
  // docs/decisions/a_coaching_life.md): the league keeps their record. With that record left out of what is hashed it is 96d584f2…, the value before; plays, inputs, games and the stepper did not move.
  long: 'f834219d9106e89da16123d9c7bfd6f8',
};

/** A 128-bit hash (four 32-bit multiply-xorshift lanes) over strings and float bits: plain code, no node APIs. */
class Hash {
  private h = [0x811c9dc5, 0x01000193, 0x9e3779b9, 0x85ebca6b];
  private word(w: number): void {
    const h = this.h;
    for (let i = 0; i < 4; i++) {
      let x = Math.imul(h[i]! ^ w, 0x5bd1e995 + i * 0x1000);
      x ^= x >>> 15;
      h[i] = Math.imul(x, 0x27d4eb2d + i * 2) ^ h[(i + 1) & 3]! >>> 7;
    }
  }
  update(v: string | Uint32Array): this {
    if (typeof v === 'string') { for (let i = 0; i < v.length; i++) this.word(v.charCodeAt(i)); this.word(v.length); }
    else for (let i = 0; i < v.length; i++) this.word(v[i]!);
    return this;
  }
  digest(): string { return this.h.map((x) => (x >>> 0).toString(16).padStart(8, '0')).join(''); }
}
const createHash = (): Hash => new Hash();

const buf = new Float64Array(8), bits = new Uint32Array(buf.buffer);
/** One tick: every player's position, velocity and facing, the ball, the RNG, the phase and the tick's events. */
function hashTick(h: Hash, s: PlayState): void {
  for (const d of s.disks) {
    buf[0] = d.pos.x; buf[1] = d.pos.y; buf[2] = d.vel.x; buf[3] = d.vel.y; buf[4] = d.facing;
    buf[5] = d.block ? d.block.untilMs : -1; buf[6] = d.stunUntilMs ?? -1; buf[7] = d.shedUntilMs ?? -1;
    h.update(bits);
  }
  buf[0] = s.tick; buf[1] = s.timeMs; buf[2] = s.rng; buf[3] = s.snapTimeMs ?? -1;
  buf[4] = s.control.x; buf[5] = s.control.y; buf[6] = s.line?.engagements.length ?? -1; buf[7] = s.observed.length;
  h.update(bits);
  h.update(s.phase);
  h.update(JSON.stringify(s.ball));
  if (s.events.length) h.update(JSON.stringify(s.events));
  if (s.qb.decision) h.update(JSON.stringify(s.qb.decision));
}

/** Lineups for a pair of the league's teams, made once (a match's lineups are the slow part of a snap here). */
const lineupCache = new Map<string, ReturnType<typeof matchLineups>>();
function lineupsOf(i: number): NonNullable<ReturnType<typeof matchLineups>> {
  const state = leagueOf(1), teams = state.league.teams.map((t) => t.id);
  const home = teams[(i * 5) % teams.length]!, away = teams[(i * 5 + 3) % teams.length]!, k = `${home}|${away}`;
  if (!lineupCache.has(k)) lineupCache.set(k, matchLineups(state, home, away));
  return lineupCache.get(k)!;
}

/** Every play in the book and every league concept, against every call (with and without a blitz) and the coordinator's. */
function playsHash(snaps: number, seed: number): string {
  const h = createHash();
  const calls: CallKind[] = ['default', ...COUNTER_CALLS];
  const jobs: [string, DeepPartial<LayeredConfig>][] = [...DEFAULT_PLAYS.entries.map((p) => [p.id, {}] as [string, DeepPartial<LayeredConfig>]), ...LEAGUE_CONCEPTS.map((c) => [c.id, conceptLayer(c)] as [string, DeepPartial<LayeredConfig>])];
  const base = deepMerge(DEFAULT_GAME_CONFIG, {});
  let n = 0;
  for (const [playId, layer] of jobs) {
    const withPlay = resolveConfig(base, layer);
    for (const call of calls) {
      for (let i = 0; i < snaps; i++, n++) {
        // As test/realism/plays.ts runConcept: downs 1–3, 10/7/4/2 to go, the field between the 20 and the 80.
        const s = (Math.imul(seed, 7919) + Math.imul(n + 1, 2654435761)) >>> 0;
        const down = 1 + (n % 3), ytg = 20 + ((n * 17) % 61), distance = Math.min([10, 7, 4, 2][n % 4]!, ytg);
        const setup: PlaySetup = { seed: s, down, distance, yardsToGoal: ytg, spotX: 26.67 + ((n % 7) - 3) * 1.5 };
        const coordinator = callDefense(setup, withPlay, s * 7);
        const [cov, blitz] = call.split('+') as [CoverageType, string | undefined];
        const dc: DefenseCall = call === 'default' ? coordinator : { packageId: coordinator.packageId, coverage: cov, blitzers: blitz ? 1 : 0 };
        const pc = resolveConfig(base, layer, defenseLayer(dc));
        const lineups = lineupsOf(n), pkg = pc.formation.defensePackageId;
        const p = withPersonnel(pc, setup, lineupFor(lineups[0], 'offense', setup, pkg), lineupFor(lineups[1], 'defense', setup, pkg));
        const r = runPlay({ config: pc, setup: p.setup, inputs: [{ tick: 0, input: { type: 'callPlay', playId } }, { tick: 1, input: { type: 'snap' } }], inputsAt: (st) => (hashTick(h, st), []), log: false });
        h.update(JSON.stringify(r.state));
      }
    }
  }
  return h.digest();
}

/** A person at the controls: steering the carrier, his moves, laterals, throws, scrambles, and a defender steered and acting. */
function inputsHash(): string {
  const h = createHash();
  const base = deepMerge(DEFAULT_GAME_CONFIG, {});
  const bots: { playId: string; bot: (s: PlayState, cfg: ResolvedConfig) => PlayerInput[] }[] = [
    // A run: steer the back, juke, spin, truck.
    { playId: 'insideZone', bot: (s) => (s.yac ? (s.tick % 9 === 0 ? [{ type: 'move', move: (['juke', 'spin', 'truck', 'stiffArm', 'hurdle', 'protect'] as const)[(s.tick / 9) % 6]!, dir: s.tick % 2 ? 1 : -1 }] : [{ type: 'steer', x: Math.sign((s.tick % 20) - 10) * 0.5, y: 1 }]) : []) },
    // A pass thrown by hand to the Z on the first look, then the carrier laterals back to the nearest teammate behind him.
    { playId: 'smash', bot: (s) => {
      if (s.phase !== 'live') return [];
      if (s.ball.status === 'held' && !s.yac && s.tick === 24) { const z = s.disks.find((d) => d.side === 'offense' && d.role === 'RB'); return z ? [{ type: 'throw', receiverId: z.id, style: 'touch' }] : []; }
      if (s.yac && s.tick % 3 === 0) { const c = s.disks.find((d) => d.id === s.yac!.carrierId)!; const m = s.disks.find((d) => d.side === 'offense' && d.role !== 'OL' && d.role !== 'QB' && d.id !== c.id && d.pos.y < c.pos.y + 0.5); return m ? [{ type: 'lateral', receiverId: m.id }] : [{ type: 'move', move: 'burst' }]; }
      return [];
    } },
    // The QB scrambles, then slides.
    { playId: 'fourVerticals', bot: (s) => (s.phase === 'live' && s.tick === 25 ? [{ type: 'scramble' }] : s.yac && s.tick === 45 ? [{ type: 'move', move: 'slide' }] : []) },
    // A throw to a spot and a throwaway.
    { playId: 'mesh', bot: (s) => (s.phase === 'live' && s.tick === 28 ? [{ type: 'throwAt', x: s.spotX + 6, y: s.losY + 12, style: 'bullet' }] : []) },
    { playId: 'slants', bot: (s) => (s.phase === 'live' && s.tick === 20 ? [{ type: 'throwAway' }] : []) },
    // Defense: take the linebacker nearest the ball, steer him at the ball, press the action, switch.
    { playId: 'stick', bot: (s) => {
      if (s.tick === 0) { const lb = s.disks.find((d) => d.side === 'defense' && d.role === 'LB'); return lb ? [{ type: 'controlDefender', defenderId: lb.id }] : []; }
      if (s.phase !== 'live' || !s.human) return [];
      const me = s.disks.find((d) => d.id === s.human!.id)!;
      const ball = s.ball.status === 'inFlight' ? s.ball.to : s.ball.status === 'held' ? s.disks.find((d) => d.id === (s.ball as { carrierId: string }).carrierId)!.pos : s.ball.pos;
      const out: PlayerInput[] = [{ type: 'defSteer', x: ball.x - me.pos.x, y: ball.y - me.pos.y }];
      if (s.tick % 7 === 0) out.push({ type: 'defAction' });
      if (s.tick === 60) out.push({ type: 'controlDefender', defenderId: s.disks.find((d) => d.side === 'defense' && d.role === 'S')?.id ?? null });
      return out;
    } },
    { playId: 'outsideZone', bot: (s) => {
      if (s.tick === 0) { const dl = s.disks.find((d) => d.side === 'defense' && d.role === 'DL'); return dl ? [{ type: 'controlDefender', defenderId: dl.id }] : []; }
      if (s.phase !== 'live') return [];
      const out: PlayerInput[] = [{ type: 'defSteer', x: 0.3, y: -1 }];
      if (s.tick % 5 === 0) out.push({ type: 'defAction' });
      return out;
    } },
  ];
  for (let i = 0; i < 12; i++) {
    for (const { playId, bot } of bots) {
      const seed = (Math.imul(i + 3, 7919) + Math.imul(playId.length, 2654435761)) >>> 0;
      const down = 1 + (i % 3), ytg = 15 + ((i * 23) % 70), distance = Math.min([10, 6, 3][i % 3]!, ytg);
      const setup = { seed, down, distance, yardsToGoal: ytg, spotX: 26.67 + ((i % 5) - 2) * 2 };
      const cfg = resolveConfig(base);
      const lineups = lineupsOf(i + 2);
      const pkg = cfg.formation.defensePackageId;
      const p = withPersonnel(cfg, setup, lineupFor(lineups[0], 'offense', setup, pkg), lineupFor(lineups[1], 'defense', setup, pkg));
      let s = createPlay(cfg, p.setup);
      for (let t = 0; t < 400 && s.phase !== 'resolved'; t++) {
        const ins: PlayerInput[] = t === 0 ? [{ type: 'callPlay', playId }] : t === 1 ? [{ type: 'snap' }] : [];
        s = step(s, [...ins, ...bot(s, cfg)], cfg);
        hashTick(h, s);
      }
      h.update(JSON.stringify(s));
    }
  }
  return h.digest();
}

/** A small adaptive league over `years` seasons (film, learning, invented plays, drafts, trades): the whole world. */
function leagueHash(years: number): string {
  const cfg: LeagueSimConfig = { ...SMALL, game: { ...SMALL.game, engine: { clock: { quarterSeconds: 90 } } } };
  const w = simYears(newWorld(smallFranchise(5), { adaptive: true }), years, cfg);
  // Lineage (`parent`, the play designer's bookkeeping) is left out: the hash is of the football, which it doesn't change.
  return createHash().update(JSON.stringify(w, (k, v: unknown) => (k === 'parent' ? undefined : v))).digest();
}

/**
 * Full-length league games with adaptive staffs (and one standard game): every result whole. The first half are played
 * with fresh staffs; the second half with the first half's film (staffs that have seen plays, defenses that have seen
 * calls beaten, each opponent's mix).
 */
function gamesHash(n: number): string {
  const h = createHash();
  const w = newWorld(generateFranchise(2027), { adaptive: true });
  const s = newSeason(w.franchise, DEFAULT_LEAGUE_SIM_CONFIG);
  const games = nextWeekGames(s).slice(0, n);
  let film = s.tape;
  games.forEach((g, i) => {
    const st = staffsOf(coachingOf(w), g.home, g.away, i < n / 2 ? s.tape : film);
    const r = playGame(w.franchise, g.home, g.away, gameSeed(w.franchise, s.year, g.id), { config: DEFAULT_LEAGUE_SIM_CONFIG.game, ...(st ? { staffs: st, ep: coachingOf(w)!.ep } : {}) });
    if (i < n / 2) film = mergeTape(film, r.tape);
    h.update(JSON.stringify(r));
  });
  const g = games[0]!;
  h.update(JSON.stringify(playGame(w.franchise, g.away, g.home, 12345, { config: DEFAULT_LEAGUE_SIM_CONFIG.game })));
  return h.digest();
}

// The play log stamps every game with the engine's football (src/league/playlog.ts): it must move with these hashes.
it('the play log engine version follows the fingerprint', () => {
  expect(PLAY_LOG.engineVersion, 'update PLAY_LOG.engineVersion with the hashes').toBe(`${EXPECTED.plays.slice(0, 8)}-${EXPECTED.games.slice(0, 8)}`);
});

const check = (name: keyof typeof EXPECTED, got: string): void => {
  if (process.env.PRINT) console.log(`fingerprint ${name}: '${got}'`);
  expect(got, `${name} fingerprint`).toBe(EXPECTED[name]);
};

describe('golden fingerprint: the simulation plays exactly as it did', () => {
  it('every play in the book and the league concepts against every call, tick by tick', { timeout: 120_000 }, () => check('plays', playsHash(1, 1)));
  it('plays with a person at the controls (carrier, passer, defender)', { timeout: 120_000 }, () => check('inputs', inputsHash()));
  it('full-length league games with adaptive staffs (fresh, then with film), and a standard one', { timeout: 120_000 }, () => check('games', gamesHash(4)));
  it.runIf(LONG)('LONG: more snaps, more games, and two seasons of a small adaptive league (film, learning, offseason)', { timeout: 1_800_000 }, () => {
    const h = createHash().update(playsHash(3, 101)).update(gamesHash(8)).update(leagueHash(2));
    check('long', h.digest());
  });
});
