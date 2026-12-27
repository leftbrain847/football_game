/**
 * The carrier's choice by expected points (`moves.ai.ev`, sim/aiMoves.ts `evChoice`, sim/moveRules.ts). These check
 * the mechanism, never a count of any move: the choice is the option worth the most points; what the house rules pay
 * is part of that worth; more pay never makes an option less likely; a back who jumps well hurdles where one who
 * doesn't jukes, with no rule at all, because the hurdle's odds are his; with the switch off a rule changes no play;
 * the same seed plays the same.
 */
import { describe, expect, it } from 'vitest';
import {
  AI_MOVE_KINDS, conditionChance, createPlay, moveChance, withEvPhysics, DECISIONS, DEFAULT_GAME_CONFIG, deepMerge, evChoice, freshNow, MOVE_OPTIONS, NO_PLAY, readyBy, soFarWith, resolveConfig, roomBehind, rulePay, rulePointsOf, step, threatOf,
  type AiMoveKind, type Body, type CustomRule, type DeepPartial, type DiskRole, type GameConfig, type MoveOption, type PlaySoFar, type PlayState, type Ratings, type ResolvedConfig, type SimEvent, type Stone,
} from '../src';
import { beforeEv } from './before_ev';

interface Who { body?: Body; ratings?: Partial<Ratings> }

const HURDLE = 3; // RULE_MOVES index
const pays = (n: number, ...more: CustomRule['when']): CustomRule => ({ when: [{ id: 'move', n: HURDLE }, ...more], then: { id: 'offensePoints', n } });
const configOf = (rules: CustomRule[] = [], ev = true, layer: DeepPartial<GameConfig> = {}): ResolvedConfig =>
  resolveConfig(deepMerge(deepMerge(DEFAULT_GAME_CONFIG, { moves: { ai: { ev: { enabled: ev } } }, customRules: { list: rules } }), layer));

/** A handed-off run at speed, one tackler `dy` yards ahead and closing, everyone else far away (test/league/ai_moves.test.ts). */
function oneOnOne(cfg: ResolvedConfig, seed: number, carrier: Who = {}, role: DiskRole = 'LB', tackler: Who = {}, dy = 8, down = 1): PlayState {
  let s = step(createPlay(cfg, { seed, down, distance: 10, yardsToGoal: 70 }), [{ type: 'setRun', runId: 'insideZone', dir: 1 }, { type: 'snap' }], cfg);
  for (let i = 0; i < 80 && !s.yac; i++) s = step(s, [], cfg);
  const c = s.disks.find((d) => d.id === s.yac?.carrierId)!;
  const at = { x: 26, y: c.pos.y };
  const withWho = (d: Stone, who: Who): Stone => ({ ...d, ...(who.body ? { body: who.body } : {}), ratings: { ...d.ratings, ...who.ratings } as Ratings });
  const disks = s.disks.map((d): Stone =>
    d.id === c.id
      ? withWho({ ...d, pos: at, vel: { x: 0, y: 7 } }, carrier)
      : d.id === 'd8'
        ? withWho({ ...d, role, pos: { x: at.x, y: at.y + dy }, vel: { x: 0, y: -5 }, block: null, stunUntilMs: null }, tackler)
        : { ...d, pos: { x: d.side === 'defense' ? 2 : 50, y: at.y - 15 }, vel: { x: 0, y: 0 }, path: null, block: null },
  );
  return { ...s, disks, line: null, moves: undefined, aiMove: undefined };
}

/** The choice on the one tackler, with him in sight. */
function choiceOf(cfg: ResolvedConfig, carrier: Who = {}, tackler: Who = {}, soFar: PlaySoFar = NO_PLAY, down = 1) {
  const s = oneOnOne(cfg, 1, carrier, 'LB', tackler, 5, down);
  const c = s.disks.find((d) => d.id === s.yac!.carrierId)!;
  const t = threatOf(s, cfg)!;
  const man = s.disks.find((d) => d.id === t.defenderId)!;
  return { s, c, man, t, choice: evChoice(s, c, man, t, cfg, soFar) };
}

const E = DEFAULT_GAME_CONFIG.moves.ai.ev;
const best = (ev: Record<MoveOption, number>): MoveOption => MOVE_OPTIONS.reduce((a, k) => (ev[k] > ev[a] ? k : a), 'none' as MoveOption);
const JUMPS = [10, 30, 50, 70, 90, 99];
const POINTS = [0, 1, 2, 3, 6];

describe('the carrier chooses by expected points', () => {
  it('ships on (since 2026-12-27, docs/decisions/switch_on_3.md), and its options are the record\'s options in the record\'s order', () => {
    expect(DEFAULT_GAME_CONFIG.moves.ai.ev.enabled).toBe(true);
    expect([...MOVE_OPTIONS]).toEqual([...DECISIONS.move]);
  });

  it('the pick is the option worth the most; no move is worth 0; a kind is its three outcomes\' worth plus the rules\' pay', () => {
    const V = E.value;
    for (const rules of [[], [pays(1)], [pays(3, { id: 'brokenTackle' })]]) {
      for (const jumping of JUMPS) for (const strength of [20, 90]) for (const tackling of [20, 90]) {
        const { choice } = choiceOf(configOf(rules), { ratings: { jumping, strength } }, { ratings: { tackling } });
        expect(choice.pick).toBe(best(choice.ev));
        expect(choice.ev.none).toBe(0);
        for (const k of AI_MOVE_KINDS) {
          const o = choice.odds[k];
          expect(o.beat + o.held + o.unsent).toBeCloseTo(1, 12);
          expect(o.beat + o.held).toBeCloseTo(V[k].sent, 12);
          expect(o.beat).toBeGreaterThanOrEqual(0);
          expect(o.held).toBeGreaterThanOrEqual(0);
          expect(choice.base[k]).toBeCloseTo(o.beat * (choice.open ? V[k].gainOpen : V[k].gain) - o.held * V[k].held, 12);
          expect(choice.ev[k]).toBeCloseTo(choice.base[k] + choice.pay[k], 12);
        }
      }
    }
  });

  it('the play itself takes that pick (the decision written down is the choice by value, before any roll)', () => {
    for (const rules of [[], [pays(1)]]) {
      const cfg = configOf(rules);
      for (let seed = 1; seed <= 12; seed++) {
        let s = oneOnOne(cfg, seed, { ratings: { jumping: 10 + seed * 7 } });
        for (let k = 0; k < 120 && s.phase !== 'resolved' && !s.aiMove; k++) {
          const prev = s;
          s = step(s, [], cfg);
          if (!s.aiMove) continue;
          const c = prev.disks.find((d) => d.id === prev.yac!.carrierId)!;
          const t = threatOf(prev, cfg)!;
          const want = evChoice(prev, c, prev.disks.find((d) => d.id === t.defenderId)!, t, cfg, NO_PLAY, freshNow(prev, c, cfg)).pick;
          expect(want).not.toBe('none');
          const wrote = s.decisions!.find((d) => d[0] === c.id && d[1] === 'move')!;
          expect(DECISIONS.move[wrote[2]]).toBe(want);
        }
        expect(s.aiMove).toBeDefined();
      }
    }
  });

  it('with no rules, the rules pay nothing for any option', () => {
    const { s, c, choice } = choiceOf(configOf([]));
    for (const k of MOVE_OPTIONS) expect(choice.pay[k]).toBe(0);
    expect(Object.values(rulePay(s, c, choice.odds, NO_PLAY, configOf([])))).toEqual(MOVE_OPTIONS.map(() => 0));
  });

  it('a rule\'s points enter the hurdle\'s worth and nobody else\'s: the chance he gets it off for a hurdle tried, and for one that must break a tackle the chance it beats the man plus a held one\'s chance of breaking one anyway', () => {
    for (const n of [1, 3, 6]) for (const jumping of JUMPS) {
      const any = choiceOf(configOf([pays(n)]), { ratings: { jumping } }).choice;
      const broke = choiceOf(configOf([pays(n, { id: 'brokenTackle' })]), { ratings: { jumping } }).choice;
      const o = any.odds.hurdle;
      expect(any.pay.hurdle).toBeCloseTo(n * (o.beat + o.held), 12);
      expect(broke.pay.hurdle).toBeCloseTo(n * (o.beat + o.held * E.brokeHeld), 12);
      for (const k of ['juke', 'spin', 'stiffArm', 'truck'] as AiMoveKind[]) {
        expect(any.pay[k]).toBe(0);
        expect(broke.pay[k]).toBe(0);
      }
    }
  });

  it('more points for a hurdle never makes it worth less, and once he hurdles he hurdles at every higher price', () => {
    for (const jumping of JUMPS) for (const extra of [[], [{ id: 'brokenTackle' }]] as CustomRule['when'][]) {
      let last = -Infinity, hurdling = false;
      for (const n of POINTS) {
        const { choice } = choiceOf(configOf(n ? [pays(n, ...extra)] : []), { ratings: { jumping } });
        expect(choice.ev.hurdle).toBeGreaterThanOrEqual(last);
        if (hurdling) expect(choice.pick).toBe('hurdle');
        hurdling = choice.pick === 'hurdle';
        last = choice.ev.hurdle;
        // The other options don't move with the price of a hurdle.
        expect(choice.ev.juke).toBeCloseTo(choiceOf(configOf([]), { ratings: { jumping } }).choice.ev.juke, 12);
      }
    }
  });

  it('the hurdle is worth more the better he jumps, so with no rule a back who jumps hurdles where one who doesn\'t takes something else', () => {
    const cfg = configOf([]);
    const evs = JUMPS.map((jumping) => choiceOf(cfg, { ratings: { jumping } }).choice);
    // Never less (his odds are capped at the top, `maxChance`), and more from the worst jumper to the best.
    for (let i = 1; i < evs.length; i++) {
      expect(evs[i]!.odds.hurdle.beat).toBeGreaterThanOrEqual(evs[i - 1]!.odds.hurdle.beat);
      expect(evs[i]!.ev.hurdle).toBeGreaterThanOrEqual(evs[i - 1]!.ev.hurdle);
    }
    const low = evs[0]!, high = evs[evs.length - 1]!;
    expect(high.ev.hurdle).toBeGreaterThan(low.ev.hurdle);
    expect(low.pick).not.toBe('hurdle');
    expect(low.ev.hurdle).toBeLessThan(low.ev[low.pick]);
    expect(high.pick).toBe('hurdle');
  });

  it('a point for a hurdle that breaks a tackle moves the back who jumps and not the one who doesn\'t: the pay is his odds\' share', () => {
    const cfg = configOf([pays(1, { id: 'brokenTackle' })]);
    const low = choiceOf(cfg, { ratings: { jumping: 20 } }).choice, high = choiceOf(cfg, { ratings: { jumping: 99 } }).choice;
    expect(high.pay.hurdle).toBeGreaterThan(low.pay.hurdle);
    expect(high.pick).toBe('hurdle');
    expect(low.pick).not.toBe('hurdle');
    expect(low.ev.hurdle).toBeLessThan(low.ev[low.pick]);
  });

  it('a rule that pays the defense for a hurdle takes it away from the back who would have', () => {
    const fine: CustomRule = { when: [{ id: 'move', n: HURDLE }], then: { id: 'defensePoints', n: 2 } };
    expect(rulePointsOf(fine)).toBe(-2);
    const { choice } = choiceOf(configOf([fine]), { ratings: { jumping: 99, agility: 20, elusiveness: 20, strength: 20 } });
    expect(choice.pay.hurdle).toBeCloseTo(-2 * E.value.hurdle.sent, 12);
    expect(choice.pick).not.toBe('hurdle');
    expect(choice.pick).toBe(best(choice.ev));
  });

  it('a rule pays once a play: a hurdle already made adds nothing to another', () => {
    const cfg = configOf([pays(6)]);
    const again = choiceOf(cfg, { ratings: { jumping: 30 } }, {}, { ...NO_PLAY, sent: ['hurdle'] }).choice;
    // The rule has fired whatever he does now: the same pay for every option (to rounding).
    for (const k of MOVE_OPTIONS) expect(again.pay[k]).toBeCloseTo(0, 12);
    expect(again.pick).toBe(choiceOf(configOf([]), { ratings: { jumping: 30 } }).choice.pick);
  });

  it('counts what is settled, leaves out what is still open, and the first rule that fires takes the play', () => {
    const third = pays(3, { id: 'down', n: 3 });
    const got = E.value.hurdle.sent;
    expect(choiceOf(configOf([third]), {}, {}, NO_PLAY, 3).choice.pay.hurdle).toBeCloseTo(3 * got, 12);
    expect(choiceOf(configOf([third]), {}, {}, NO_PLAY, 1).choice.pay.hurdle).toBe(0);
    expect(choiceOf(configOf([pays(3, { id: 'run' })])).choice.pay.hurdle).toBeCloseTo(3 * got, 12);
    expect(choiceOf(configOf([pays(3, { id: 'catch' })])).choice.pay.hurdle).toBe(0);
    // How the play ends isn't his to know.
    expect(choiceOf(configOf([pays(6, { id: 'touchdown' })])).choice.pay.hurdle).toBe(0);
    const { s, c, choice } = choiceOf(configOf([]));
    void choice;
    expect(conditionChance({ id: 'touchdown' }, s, c, 'hurdle', 0, NO_PLAY)).toBeNull();
    expect(conditionChance({ id: 'gainAtLeast', n: 60 }, s, c, 'hurdle', 0, NO_PLAY)).toBeNull();
    expect(conditionChance({ id: 'gainAtLeast', n: -50 }, s, c, null, 0, NO_PLAY)).toBe(1);
    // First match: 1 point for any hurdle listed first takes the play from 6 for a hurdle on a run.
    expect(choiceOf(configOf([pays(1), pays(6, { id: 'run' })])).choice.pay.hurdle).toBeCloseTo(got, 12);
    expect(choiceOf(configOf([pays(6, { id: 'run' }), pays(1)])).choice.pay.hurdle).toBeCloseTo(6 * got, 12);
    // A rule switched off pays nothing.
    expect(choiceOf(configOf([{ ...pays(6), off: true }])).choice.pay.hurdle).toBe(0);
    // A broken tackle alone pays a move only for what it adds to the tackles broken anyway.
    const bt = choiceOf(configOf([{ when: [{ id: 'brokenTackle' }], then: { id: 'offensePoints', n: 2 } }])).choice;
    for (const k of AI_MOVE_KINDS) expect(bt.pay[k]).toBeCloseTo(2 * (bt.odds[k].beat + bt.odds[k].held * E.brokeHeld + bt.odds[k].unsent * E.brokeAnyway - E.brokeAnyway), 12);
  });

  it('a rule that still could fire but hangs on how the play ends stops the count: nothing after it pays; one that cannot fire is passed over', () => {
    const got = E.value.hurdle.sent;
    expect(choiceOf(configOf([pays(6, { id: 'touchdown' }), pays(1)])).choice.pay.hurdle).toBe(0);
    expect(choiceOf(configOf([pays(1), pays(6, { id: 'touchdown' })])).choice.pay.hurdle).toBeCloseTo(got, 12);
    // A catch can't be made on this run any more: that rule is out of the way.
    expect(choiceOf(configOf([pays(6, { id: 'catch' }), pays(1)])).choice.pay.hurdle).toBeCloseTo(got, 12);
    // An open rule about something else entirely still hides what comes after it.
    const td: CustomRule = { when: [{ id: 'touchdown' }], then: { id: 'offensePoints', n: 2 } };
    expect(choiceOf(configOf([td, pays(1)])).choice.pay.hurdle).toBe(0);
  });

  it('a tackle already broken this play, by anybody\'s miss, is settled: the rule pays for the hurdle sent, and a broken tackle alone pays no option more', () => {
    const { s } = choiceOf(configOf([]));
    const missed = soFarWith(NO_PLAY, [{ type: 'brokenTackle', defenderId: 'd3', timeMs: s.timeMs } as SimEvent], s);
    expect(missed.broke).toBe(true);
    const both = choiceOf(configOf([pays(3, { id: 'brokenTackle' })]), {}, {}, missed).choice;
    expect(both.pay.hurdle).toBeCloseTo(3 * (both.odds.hurdle.beat + both.odds.hurdle.held), 12);
    const alone = choiceOf(configOf([{ when: [{ id: 'brokenTackle' }], then: { id: 'offensePoints', n: 2 } }]), {}, {}, missed).choice;
    for (const k of AI_MOVE_KINDS) expect(alone.pay[k]).toBeCloseTo(0, 12);
    // A move an earlier carrier sent this play has been paid for too.
    const sent = soFarWith(NO_PLAY, [{ type: 'move', carrierId: 'o9', move: 'hurdle', dir: 0, outcome: 'held', defenderId: 'd3', timing: 1, timeMs: s.timeMs } as SimEvent], s);
    expect(choiceOf(configOf([pays(6)]), {}, {}, sent).choice.pay.hurdle).toBeCloseTo(0, 12);
  });

  it('the play itself keeps what has happened: moves sent and tackles broken are on the state while the switch is on', () => {
    const cfg = configOf([]);
    let moves = 0, brokes = 0;
    for (let seed = 1; seed <= 20; seed++) {
      let s = oneOnOne(cfg, seed, { ratings: { jumping: 99 } });
      for (let k = 0; k < 300 && s.phase !== 'resolved'; k++) {
        s = step(s, [], cfg);
        for (const e of s.events) {
          if (e.type === 'move') { moves++; expect(s.soFar?.sent).toContain(e.move); }
          if (e.type === 'brokenTackle') { brokes++; expect(s.soFar?.broke).toBe(true); }
        }
      }
    }
    expect(moves).toBeGreaterThan(0);
    expect(brokes).toBeGreaterThan(0);
  });

  it('pass facts are settled from the play so far: a forward pass, the catch and who made it, behind the line, a lateral caught', () => {
    const cfg = configOf([]);
    const { s, c } = choiceOf(cfg);
    const up = { type: 'throw', target: { x: 26, y: s.losY + 30 } } as SimEvent, back = { type: 'throw', target: { x: 26, y: s.losY - 30 } } as SimEvent;
    const caught = soFarWith(soFarWith(NO_PLAY, [up], s), [{ type: 'catch', receiverId: c.id, yards: -2 } as SimEvent], s);
    expect(caught).toMatchObject({ forwardPass: true, backwardPass: false, caughtBy: [c.role], catchBehindLine: true, lateral: false });
    expect(soFarWith(NO_PLAY, [back], s)).toMatchObject({ forwardPass: false, backwardPass: true });
    const ask = (id: string, soFar: PlaySoFar, role?: DiskRole) => conditionChance({ id, ...(role ? { role } : {}) }, s, c, null, 0, soFar, cfg);
    for (const id of ['forwardPass', 'catch', 'catchBehindLine']) {
      expect(ask(id, caught)).toBe(1);
      expect(ask(id, NO_PLAY)).toBe(0);
    }
    expect(ask('backwardPass', caught)).toBe(0);
    expect(ask('caughtBy', caught, c.role)).toBe(1);
    expect(ask('caughtBy', NO_PLAY, c.role)).toBe(0);
    // A scramble is the play's own event, as the series reads it.
    expect(ask('scramble', NO_PLAY)).toBe(0);
    expect(ask('scramble', soFarWith(NO_PLAY, [{ type: 'scramble', qbId: c.id } as SimEvent], s))).toBe(1);
    // A lateral's catch is the lateral's, not a reception, as the series reads it.
    const tossed = soFarWith(soFarWith(caught, [{ type: 'lateral', toId: 'o5' } as SimEvent], s), [{ type: 'catch', receiverId: 'o5', yards: 3 } as SimEvent], s);
    expect(tossed).toMatchObject({ lateral: true, lateralCaught: true, caughtBy: [c.role] });
    expect(ask('lateral', tossed)).toBe(1);
    expect(ask('lateralCaught', tossed)).toBe(1);
    // One that hasn't happened: it won't, unless engine carriers may toss one, and then he can't know.
    expect(cfg.yac.lateral.aiChancePerTick).toBe(0);
    expect(ask('lateral', caught)).toBe(0);
    const may = configOf([], true, { yac: { lateral: { aiChancePerTick: 0.01 } } });
    expect(conditionChance({ id: 'lateral' }, s, c, null, 0, caught, may)).toBeNull();
    // The rule sees it: a hurdle after a catch pays on a catch, not on this run.
    expect(choiceOf(configOf([pays(3, { id: 'catch' })]), {}, {}, caught).choice.pay.hurdle).toBeCloseTo(3 * E.value.hurdle.sent, 12);
  });

  it('a move he has no stamina for can only be held, so he takes the hit', () => {
    const { s, c, man, t } = choiceOf(configOf([]));
    const tired = Object.fromEntries(AI_MOVE_KINDS.map((k) => [k, 0])) as Record<AiMoveKind, number>;
    const choice = evChoice(s, c, man, t, configOf([]), NO_PLAY, tired);
    for (const k of AI_MOVE_KINDS) expect(choice.ev[k]).toBeCloseTo(-E.value[k].sent * E.value[k].held, 12);
    expect(choice.pick).toBe('none');
  });

  it('still recovering from his last move when the man arrives: nothing can be sent, nothing is worth anything, the rules pay nothing', () => {
    const cfg = configOf([pays(6)]);
    const { s, c, man, t } = choiceOf(cfg);
    const busy: PlayState = { ...s, moves: { carrierId: c.id, stamina: 1, staminaMs: s.timeMs, cooldownUntilMs: s.timeMs + t.contactMs + 50, active: null, exposed: null } };
    expect(readyBy(busy, c, t.contactMs)).toBe(false);
    const choice = evChoice(busy, c, man, t, cfg);
    for (const k of AI_MOVE_KINDS) {
      expect(choice.odds[k]).toEqual({ beat: 0, held: 0, unsent: 1 });
      expect(choice.ev[k]).toBe(0);
    }
    expect(choice.pick).toBe('none');
    const soon: PlayState = { ...busy, moves: { ...busy.moves!, cooldownUntilMs: s.timeMs + t.contactMs } };
    expect(evChoice(soon, c, man, t, cfg).pick).toBe('hurdle');
  });

  it('beating the last man is worth more than beating one with help behind him', () => {
    const cfg = configOf([]);
    const { s, c, man, t, choice } = choiceOf(cfg);
    expect(choice.open).toBe(true);
    // The same play with a second defender five yards past the tackler.
    const other = s.disks.find((d) => d.side === 'defense' && d.id !== man.id)!;
    const helped: PlayState = { ...s, disks: s.disks.map((d) => (d.id === other.id ? { ...d, pos: { x: c.pos.x, y: c.pos.y + E.openYds - 1 } } : d)) };
    expect(roomBehind(helped, c, man, E.behindYds)).toBeLessThan(E.openYds);
    const closed = evChoice(helped, c, man, t, cfg);
    expect(closed.open).toBe(false);
    for (const k of AI_MOVE_KINDS) {
      expect(closed.odds[k]).toEqual(choice.odds[k]);
      expect(closed.ev[k]).toBeLessThan(choice.ev[k]);
    }
  });
});

/** Play the carry out; everything it emitted. */
function carry(cfg: ResolvedConfig, s0: PlayState) {
  let s = s0;
  const events: PlayState['events'][number][] = [];
  for (let k = 0; k < 400 && s.phase !== 'resolved'; k++) {
    s = step(s, [], cfg);
    events.push(...s.events);
  }
  return { s, events };
}

describe('switched off, and replays', () => {
  it('off: a rule that pays for hurdles changes no play (the chooser is the one before this switch)', () => {
    for (let seed = 1; seed <= 25; seed++) {
      const plain = configOf([], false), ruled = configOf([pays(6)], false);
      const a = carry(plain, oneOnOne(plain, seed, { ratings: { jumping: 95 } }));
      const b = carry(ruled, oneOnOne(ruled, seed, { ratings: { jumping: 95 } }));
      expect(b.events).toEqual(a.events);
      expect(b.s.rng).toEqual(a.s.rng);
      expect(b.s.soFar).toBeUndefined();
    }
  });

  it('on: the same seed plays the same carry, and choosing no move spends no roll', () => {
    const cfg = configOf([pays(1)]);
    for (let seed = 1; seed <= 10; seed++) {
      const a = carry(cfg, oneOnOne(cfg, seed)), b = carry(cfg, oneOnOne(cfg, seed));
      expect(b.events).toEqual(a.events);
      expect(b.s).toEqual(a.s);
    }
    // No stamina: every move is worth less than none, so he decides on the man and the rng is untouched by it.
    const none = configOf([], true, { moves: { stamina: { max: 0, regenPerS: 0 } } });
    let s = oneOnOne(none, 3);
    for (let k = 0; k < 120 && s.phase !== 'resolved' && !s.aiMove; k++) {
      const prev = s;
      s = step(s, [], none);
      if (s.aiMove) {
        expect(s.aiMove.plan).toBeNull();
        const off = configOf([], true, { moves: { stamina: { max: 0, regenPerS: 0 }, ai: { enabled: false } } });
        expect(s.rng).toEqual(step(prev, [], off).rng);
      }
    }
    expect(s.aiMove).toBeDefined();
  });

  it('on: under a rule that pays for a hurdle, the decision he writes down is the hurdle, and what he sends is what he decided', () => {
    const cfg = configOf([pays(1)]);
    for (let seed = 1; seed <= 6; seed++) {
      const { s, events } = carry(cfg, oneOnOne(cfg, seed, { ratings: { jumping: 20 } }));
      const first = s.decisions!.find((d) => d[1] === 'move')!;
      expect(DECISIONS.move[first[2]]).toBe('hurdle');
      const sent = events.find((e) => e.type === 'move');
      if (sent?.type === 'move') expect(sent.move).toBe('hurdle');
    }
  });
});

describe('the physics that come on with the switch', () => {
  const P = E.physics;

  // States its config (docs/decisions/switch_on_3.md): `plain` is the engine with the switch off, as it shipped when this was written.
  it('off: no value is touched; on: the named values are the layer\'s, for every kind, and nothing else moves', () => beforeEv(() => {
    const off = configOf([], false), on = configOf([], true);
    const plain = resolveConfig(DEFAULT_GAME_CONFIG);
    expect(off.moves.moves).toEqual(plain.moves.moves);
    expect(off.yac).toEqual(plain.yac);
    expect(off.next).toEqual(plain.next);
    expect(withEvPhysics(off)).toBe(off);
    for (const k of AI_MOVE_KINDS) {
      expect(on.moves.moves[k]).toEqual({ ...plain.moves.moves[k], ...P.moves[k] });
      // A failed move costs more than it did, and a neutral man is harder to beat.
      expect(P.moves[k].base).toBeLessThan(plain.moves.moves[k].base);
      expect(P.moves[k].speedKeep).toBeLessThanOrEqual(plain.moves.moves[k].speedKeep);
      expect(P.moves[k].fumbleFactor).toBeGreaterThan(plain.moves.moves[k].fumbleFactor);
    }
    expect(on.yac.tackle).toEqual({ ...plain.yac.tackle, ...P.tackle });
    expect(on.next.bc.stumble).toEqual({ ...plain.next.bc.stumble, glance: P.glance, glanceBehind: P.glanceBehind });
    expect({ ...on.yac, tackle: plain.yac.tackle }).toEqual(plain.yac);
    for (const k of ['burst', 'protect', 'slide'] as const) expect(on.moves.moves[k]).toEqual(plain.moves.moves[k]);
  }));

  it('one physics: a person\'s move on the same man has the same odds as the engine\'s carrier', () => {
    const ai = configOf([], true), person = configOf([], true, { yac: { carrier: { control: 'player' } } });
    const { c, man, t } = choiceOf(ai);
    for (const k of AI_MOVE_KINDS) {
      expect(person.moves.moves[k]).toEqual(ai.moves.moves[k]);
      expect(moveChance(person.moves.moves[k], c, man, t, person, k)).toBe(moveChance(ai.moves.moves[k], c, man, t, ai, k));
    }
  });

  it('a man tackled while exposed after a held move gets no fall forward: never more yards than with the cap lifted, and fewer on some carry', () => {
    const capped = configOf([], true), free = configOf([], true, { moves: { ai: { ev: { physics: { heldFallYds: 99 } } } } });
    let less = 0, held = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const who = { ratings: { jumping: 99 } };
      const a = carry(capped, oneOnOne(capped, seed, who)), b = carry(free, oneOnOne(free, seed, who));
      const first = a.events.find((e) => e.type === 'move');
      if (first?.type !== 'move' || first.outcome !== 'held') {
        continue;
      }
      held++;
      const ya = a.s.result?.yards ?? 0, yb = b.s.result?.yards ?? 0;
      // The same rolls until the tackle: the cap only moves the spot.
      if (a.s.result?.kind === b.s.result?.kind && a.s.timeMs === b.s.timeMs) {
        expect(ya).toBeLessThanOrEqual(yb);
        if (ya < yb) less++;
      }
    }
    expect(held).toBeGreaterThan(0);
    expect(less).toBeGreaterThan(0);
  });
});

