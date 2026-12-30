/**
 * Scripted people on defense (tuning only, never shipped): one call, one man, one way of playing him and the buttons, so
 * a habit that stops the computer too often (or never helps) can be found and replayed from its seed. Everything here
 * is an input the game screen can send. Pure: a script reads only the state it is handed and the snap's seed.
 */
import {
  applyHumanInputs, carrierOf, defenderAction, duBallCue, duBallMoves, duRushCue, duSwitchTo, jobId, passerOf, step, canGetOff, createPlay, slotsOf,
  type JobKind, type LineCallInput, type PlayerInput, type PlayState, type ReceiverSlot, type ResolvedConfig, type SimEvent, type Stone,
} from '../../../engine/src';
import type { NextPlay } from '../../../src/game';

/** Which defender you take before the snap: the default linebacker, the widest lineman, the widest corner, ... */
export type Man = 'mike' | 'edge' | 'edgeRight' | 'backerRight' | 'tackle' | 'outside' | 'corner' | 'nickel' | 'safety';
export interface Defending {
  man: Man;
  /** Told to him, or to the front, at the line, every snap. */
  job?: JobKind;
  /** The same job to every man of these roles (`DL`, `LB`, `CB`, `S`), as many flicks before the snap. */
  all?: { roles: string[]; job: JobKind };
  /** How quick (ms from seeing to pressing) and how far off the beat (ms) his thumbs are; `REACT` and `WOBBLE` when left out. */
  react?: number;
  wobble?: number;
  /** Blocked, he goes on to the next blocked rusher as soon as his own move is spent: every rusher gets your moves. */
  rounds?: boolean;
  front?: 'press' | 'off' | 'show' | 'shift';
  /**
   * Your stick. `ai`: never touched. `ball`: at whoever has it from the snap. `cut`: at where he will be. `late`: hands off
   * until `lateMs`, then the ball. `spy`: level with the passer, 5 yards deep, until he runs or throws. `rob`: between the
   * passer and the first man in his way (12 yards deep, over the ball). `inOut`, `outIn`: a rusher who shows one way
   * until he is `turnYds` from the line, then breaks the other. `shadow`: on one receiver.
   */
  feet: 'ai' | 'ball' | 'cut' | 'late' | 'spy' | 'rob' | 'inOut' | 'outIn' | 'shadow' | 'wide';
  /** `wide`: a rusher who steps inside (or, `feintAt` 'ball', at the passer) for `feintMs`, then runs to a spot `wideYds` outside where he lined up and level with the passer, then at the passer. */
  wideYds?: number;
  feintMs?: number;
  feintAt?: 'in' | 'ball';
  turnYds?: number;
  /** `shadow`: he stays on this receiver, `offYds` toward the passer from him (less than 0: over the top). */
  slot?: ReceiverSlot;
  offYds?: number;
  lateMs?: number;
  getOff?: boolean;
  /** Blocked: one move whenever it is ready, on the beat (`timed`), or a rip set up and countered by the spin. */
  rush?: 'swim' | 'rip' | 'bull' | 'spin' | 'button' | 'timedSwim' | 'timedRip' | 'counter';
  /** At the man with the ball: the hit as the ring closes, the hit whenever it is lit, the one button whenever it is lit. */
  hit?: 'timed' | 'mash' | 'dive';
  /** Hands up as he winds up, or whenever they can go up. */
  hands?: 'windup' | 'mash';
  /** The ball in the air near you: as the ring closes, or the moment it is thrown. */
  air?: 'swat' | 'pick' | 'swatEarly' | 'pickEarly';
  /** A tap to the man who gets there first, once it is thrown or run. */
  swap?: 'throw' | 'run' | 'both';
}

/** A person's thumb: this long from seeing to pressing, and this far off a beat he can see coming (one standard deviation or so), ms. */
const REACT = 250, WOBBLE = 45;
const wobbleOf = (of: number) => (seed: number, k: number): number => {
  const u = (x: number): number => ((Math.imul(x ^ (x >>> 15), 2246822519) >>> 0) % 10007) / 10007;
  return (u(seed + k * 7919) + u(seed + k * 104729 + 1) + u(seed + k * 1299709 + 2) - 1.5) * 2 * of;
};

export function manFor(m: Man, s: PlayState): string | null {
  const off = (d: Stone): number => Math.abs(d.pos.x - s.spotX), d = s.disks.filter((x) => x.side === 'defense');
  const of = (role: string, sort: (a: Stone, b: Stone) => number): string | undefined => d.filter((x) => x.role === role).sort((a, b) => sort(a, b) || (a.id < b.id ? -1 : 1))[0]?.id;
  if (m === 'edgeRight' || m === 'backerRight') return d.filter((x) => x.role === (m === 'edgeRight' ? 'DL' : 'LB')).sort((a, b) => b.pos.x - a.pos.x || (a.id < b.id ? -1 : 1))[0]?.id ?? null;
  const wide = (a: Stone, b: Stone): number => off(b) - off(a), near = (a: Stone, b: Stone): number => off(a) - off(b);
  return (m === 'mike' ? of('LB', near) : m === 'outside' ? of('LB', wide) : m === 'edge' ? of('DL', wide) : m === 'tackle' ? of('DL', near) : m === 'safety' ? of('S', near) : m === 'nickel' ? of('CB', near) : of('CB', wide)) ?? of('LB', near) ?? null;
}

const unit = (x: number, y: number): { x: number; y: number } => { const n = Math.hypot(x, y); return n < 1e-6 ? { x: 0, y: 0 } : { x: x / n, y: y / n }; };
const line = (call: string, dir: -1 | 0 | 1, id: string | null = null): PlayerInput => ({ type: 'lineCall', call, id, dir }) as unknown as LineCallInput;

/** What he says at the line. */
export function atLine(p: Defending, me: string | null, s: PlayState): PlayerInput[] {
  const out: PlayerInput[] = [];
  if (p.all) for (const d of s.disks) if (d.side === 'defense' && p.all.roles.includes(d.role)) out.push(line('job', 0, jobId(d.id, p.all.job)));
  if (p.job && me) out.push(line('job', 0, jobId(me, p.job)));
  if (p.front) out.push(p.front === 'show' ? line('showBlitz', 1) : p.front === 'shift' ? line('shift', 1) : line('corners', p.front === 'press' ? -1 : 1));
  return out;
}

export function defending(p: Defending, seed: number): (s: PlayState, c: ResolvedConfig) => PlayerInput[] {
  let slots: Record<string, ReceiverSlot> | null = null, turned = false, looseAt: number | null = null, swapped = false, ran = false, presses = 0, roundAt = 0, windupAt: number | null = null, last: { x: number; y: number } | null = null;
  const react = p.react ?? REACT, wobble = wobbleOf(p.wobble ?? WOBBLE);
  return (s, c) => {
    const me = s.human && s.disks.find((d) => d.id === s.human!.id);
    if (!me || s.phase !== 'live') return [];
    const now = s.timeMs, since = now - (s.snapTimeMs ?? 0), b = s.ball, air = b.status === 'inFlight', held = passerOf(s), run = carrierOf(s);
    const has = run?.side === 'offense' ? run : held;
    if (air || run) looseAt ??= now; else looseAt = null;
    windupAt = s.qb.windup ? windupAt ?? now : null;
    if (looseAt !== null && now - looseAt >= react && !(air ? swapped : ran) && (p.swap === 'both' || p.swap === (air ? 'throw' : 'run'))) {
      if (air) swapped = true; else ran = true;
      const to = duSwitchTo(s, c);
      if (to) return [{ type: 'controlDefender', defenderId: to }];
    }
    const out: PlayerInput[] = [];
    // The stick.
    if (p.feet !== 'ai') {
      let at: { x: number; y: number } | null = null;
      // The ball has just been thrown or handed off: until he has seen it, the stick stays where it was.
      const seen = looseAt === null || now - looseAt >= react;
      if (!seen) at = last;
      else if (air) at = b.to;
      else if (has) {
        const lead = p.feet === 'cut' || p.feet === 'late' ? Math.min(0.7, Math.hypot(has.pos.x - me.pos.x, has.pos.y - me.pos.y) / 14) : 0;
        at = { x: has.pos.x + has.vel.x * lead, y: has.pos.y + has.vel.y * lead };
        if (!run && p.feet === 'late' && since < (p.lateMs ?? 1200)) at = null;
        if (!run && p.feet === 'spy') at = { x: has.pos.x, y: s.losY + 5 };
        if (!run && (p.feet === 'inOut' || p.feet === 'outIn')) {
          turned ||= me.pos.y - s.losY <= (p.turnYds ?? 0);
          const side = me.home.x < s.spotX ? -1 : 1, out = (p.feet === 'outIn') !== turned;
          if (out && me.pos.y > has.pos.y + 1) at = { x: me.pos.x + side * 1.2, y: me.pos.y - 1 };
          else if (!turned) at = { x: me.pos.x - side * 1.2, y: me.pos.y - 1 };
        }
        if (!run && p.feet === 'shadow') {
          slots ??= slotsOf(s);
          const r = s.disks.find((d) => slots![d.id] === p.slot), u = r && unit(has.pos.x - r.pos.x, has.pos.y - r.pos.y);
          at = r && u ? { x: r.pos.x + r.vel.x * 0.25 + u.x * (p.offYds ?? 1.5), y: r.pos.y + r.vel.y * 0.25 + u.y * (p.offYds ?? 1.5) } : null;
        }
        if (!run && p.feet === 'wide') {
          const side = me.home.x < s.spotX ? -1 : 1;
          turned ||= me.pos.y <= has.pos.y + 1.5;
          if (since < (p.feintMs ?? 0)) { if (p.feintAt !== 'ball') at = { x: me.pos.x - side * 3, y: me.pos.y }; }
          else if (!turned) at = { x: me.home.x + side * (p.wideYds ?? 0), y: has.pos.y + 1 };
        }
        if (!run && p.feet === 'rob') at = { x: s.spotX, y: s.losY + 12 };
      }
      last = at;
      const gap = at ? Math.hypot(at.x - me.pos.x, at.y - me.pos.y) : 0;
      out.push({ type: 'defSteer', ...(at && gap > 0.4 ? unit(at.x - me.pos.x, at.y - me.pos.y) : { x: 0, y: 0 }) });
    }
    const move = (m: string, dir?: -1 | 1): PlayerInput[] => [...out, { type: 'defMove', move: m, ...(dir ? { dir } : {}) } as unknown as PlayerInput];
    if (p.getOff && since >= react && canGetOff(s, c)) return move('getOff');
    const can = duBallMoves(s, c), cue = duBallCue(s, c), rushing = duRushCue(s, c);
    if (rushing) {
      if (p.rush && p.rounds && !rushing.ready && now > roundAt + react) {
        const next = s.line!.engagements.map((e) => e.rusherId).filter((id) => id !== me.id).sort().find((id) => id > me.id) ?? s.line!.engagements.map((e) => e.rusherId).sort()[0];
        roundAt = now;
        if (next && next !== me.id) return [{ type: 'controlDefender', defenderId: next }];
      }
      if (!p.rush || !rushing.ready) return out;
      const side: -1 | 1 = me.pos.x >= s.spotX ? 1 : -1, timed = rushing.bestInMs <= wobble(seed, presses);
      if (p.rush === 'button') { presses++; return [...out, { type: 'defAction' }]; }
      if (p.rush === 'counter') {
        // Leaning my way: spin back across him. Square: the rip that makes him lean.
        if (!timed) return out;
        presses++;
        return Math.abs(rushing.lean) > 0.7 ? move('spin', (rushing.lean * rushing.across.x > 0 ? -1 : 1)) : move('rip', side);
      }
      const m = p.rush === 'timedSwim' ? 'swim' : p.rush === 'timedRip' ? 'rip' : p.rush;
      if (p.rush.startsWith('timed') && !timed) return out;
      presses++;
      return move(m, m === 'bull' ? undefined : side);
    }
    if (air && p.air && can.includes('swat') && looseAt !== null && now - looseAt >= react) {
      const early = p.air.endsWith('Early'), m = p.air.startsWith('swat') ? 'swat' : 'pick';
      if (early || (cue && cue.bestInMs <= wobble(seed, 50))) return move(m);
    }
    if (p.hands && can.includes('hands') && (p.hands === 'mash' || (windupAt !== null && now - windupAt >= react))) return move('hands');
    if (has && !air) {
      if (p.hit === 'dive' && (looseAt === null || now - looseAt >= react) && defenderAction(s, c) === 'tackle') return [...out, { type: 'defAction' }];
      if (p.hit === 'mash' && can.includes('hit')) return move('hit');
      if (p.hit === 'timed' && cue?.kind === 'hit' && cue.bestInMs <= wobble(seed, 90 + presses)) { presses++; return move('hit'); }
    }
    return out;
  };
}

/** One of their snaps with you on defense, tick by tick as the screen runs it (`plan` null: hands off). */
export function playTheirs(np: NextPlay, playId: string, plan: Defending | null): { end: PlayState; events: SimEvent[]; inputs: PlayerInput[][] } {
  const c = np.config, events: SimEvent[] = [], inputs: PlayerInput[][] = [];
  let s = createPlay(c, np.setup);
  const me = plan ? manFor(plan.man, s) : null, script = plan ? defending(plan, np.setup.seed) : () => [];
  const go = (x: PlayerInput[]): void => { inputs.push(x); s = step(s, x, c); events.push(...s.events); };
  if (me) s = applyHumanInputs(s, [{ type: 'controlDefender', defenderId: me }], c);
  go([{ type: 'callPlay', playId }, ...(me ? [{ type: 'controlDefender' as const, defenderId: me }] : [])]);
  go(plan ? atLine(plan, me, s) : []);
  go([{ type: 'snap' }]);
  for (let k = 0; k < 1500 && s.phase === 'live'; k++) go(script(s, c));
  return { end: s, events, inputs };
}
