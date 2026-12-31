/**
 * One thing to try, at the line, until you have done it (J's hidden parts list, 2026-12-30: "hints that stay until a
 * move has been used once instead of only three plays"). After your first few plays the help line says how to do one
 * move you have never used: on a pass, a run or on defense. Use it once and it is never said again; leave it and the
 * next one gets its turn after a few snaps, then it comes round again. What you have used is kept on the device.
 *
 * It only reads what you did: nothing here changes a snap. Pure: no DOM, no clock.
 */
import type { PlayerInput, PlayState, ResolvedConfig } from '../../../engine/src';
import { sideWords, type ControlsSide } from '../two_thumbs';

export type TipWhen = 'pass' | 'run' | 'defense';
export interface TipSpot {
  config: Pick<ResolvedConfig, 'next' | 'moves'>;
  touch: boolean;
  side: ControlsSide;
  twoSpeed: boolean;
  down: number;
  distance: number;
  yardsToGoal: number;
}

interface Tip {
  id: string;
  when: TipWhen;
  touch: string;
  /** On a keyboard (null: no way to do it there). */
  keys: string | null;
  /** Only where it can be done (its feature on, the line close enough…). */
  needs?: (s: TipSpot) => boolean;
}

const N = (s: TipSpot) => s.config.next;
/** Near enough to the goal line, or to the sticks on a down a dive counts, that this snap may end in one. */
const lineNear = (s: TipSpot): boolean => {
  const R = N(s).bc.reach;
  return N(s).bc.enabled && (s.yardsToGoal <= TIPS.diveYds || (R.sticks && s.down >= R.sticksDown && s.distance <= TIPS.diveYds));
};

export const TIPS = {
  /** A tip has the line for this many snaps before the next one's turn. */
  turn: 3,
  /** The dive is only offered with the line this close at the snap, yards. */
  diveYds: 4,
  key: 'football-game.tips.v1',
  /** A fooled defender counts only this close to where the ball is going, yards, or this share of the throw on a long one (he has that much longer to run): the throw he would have been in. */
  fooledYds: 10,
  fooledShare: 0.6,
  /** Popped as you throw, when your drift had pulled a zone defender the wrong way. */
  lookedOff: 'Looked him off!',
  /** What the first plays' help teaches. Done in an earlier game, that help is not said again at the start of every game. */
  basics: ['throw', 'move', 'defend'] as readonly string[],
  /** In the order they are first offered. */
  list: [
    { id: 'bullet', when: 'pass', touch: 'Hold your finger down for a bullet', keys: 'Hold the letter for a bullet' },
    { id: 'away', when: 'pass', touch: 'Nobody open? Tap behind him to throw it away', keys: 'Nobody open? X throws it away' },
    { id: 'route', when: 'pass', touch: 'Tap a receiver to change his route', keys: 'Shift and his letter: change a route' },
    { id: 'pump', when: 'pass', touch: 'Fake a throw: press the d-pad after the snap', keys: 'Fake a throw: click the d-pad after the snap', needs: (s) => N(s).qb.enabled },
    { id: 'catch', when: 'pass', touch: 'Ball in the air: d-pad ↑ go up for it, ↓ secure it, ← → on the run', keys: 'Ball in the air: I go up for it, K secure it, J or L on the run', needs: (s) => N(s).ct.enabled },
    { id: 'look', when: 'pass', touch: 'Look them off: drift one way, throw back the other', keys: null, needs: (s) => N(s).cv.enabled && N(s).cv.eyes.enabled },
    { id: 'place', when: 'pass', touch: 'Press a dot and drag to lead him, or throw behind him', keys: null, needs: (s) => N(s).qb.enabled && N(s).qb.placement.enabled },
    { id: 'slide', when: 'pass', touch: 'Flick your line left or right to slide the blocking', keys: '[ and ] slide the blocking', needs: (s) => N(s).ps.enabled },
    { id: 'mike', when: 'pass', touch: 'Tap the linebacker you think is coming: a good guess helps your line, a bad one hurts it', keys: 'Click the linebacker you think is coming: a good guess helps your line, a bad one hurts it', needs: (s) => N(s).ps.enabled },
    { id: 'keepIn', when: 'pass', touch: 'Flick a back straight back to keep him in to block', keys: 'B keeps a back in to block', needs: (s) => N(s).ps.enabled },
    { id: 'dive', when: 'run', touch: 'Close to the line: flick ↑ to dive for it', keys: 'Close to the line: T dives for it', needs: lineNear },
    { id: 'juke', when: 'run', touch: 'Flick ← or → to juke', keys: 'Q and E juke' },
    { id: 'truck', when: 'run', touch: 'Flick ↑ to run a man over', keys: 'T runs a man over' },
    { id: 'spin', when: 'run', touch: 'Flick ↙ or ↘ to spin off a man', keys: 'R spins off a man' },
    { id: 'stiffArm', when: 'run', touch: 'Flick ↖ or ↗ to stiff-arm', keys: 'W stiff-arms' },
    { id: 'protect', when: 'run', touch: 'In traffic, flick ↓ to cover the ball', keys: 'In traffic, Z covers the ball' },
    { id: 'chain', when: 'run', touch: 'Flick a second move as the first one ends: they chain', keys: 'Press a second move as the first one ends: they chain', needs: (s) => N(s).bc.enabled },
    { id: 'freeze', when: 'run', touch: 'Ease the stick inside its ring, then push out: it can freeze a man', keys: null, needs: (s) => N(s).bc.enabled && s.twoSpeed },
    { id: 'hurdle', when: 'run', touch: 'Flick ↑ and back down to hurdle', keys: 'Space hurdles' },
    { id: 'pitch', when: 'run', touch: 'PITCH in the d-pad? Tap it: a teammate can take it', keys: 'A receiver\'s letter pitches it to him' },
    { id: 'job', when: 'defense', touch: 'Flick a man toward the line to blitz him', keys: 'Drag a man toward the line to blitz him', needs: (s) => N(s).ps.enabled },
    { id: 'getOff', when: 'defense', touch: 'On the line? Tap the d-pad as the ball is snapped', keys: 'On the line? Space as the ball is snapped', needs: (s) => N(s).du.enabled },
    { id: 'rush', when: 'defense', touch: 'Blocked? Swipe the d-pad as the ring closes', keys: 'Blocked? A, D, E or R as the ring closes', needs: (s) => N(s).du.enabled },
    { id: 'pick', when: 'defense', touch: 'Ball in the air: d-pad ▲ picks it, ▼ knocks it down', keys: 'Ball in the air: W picks it, H knocks it down', needs: (s) => N(s).du.enabled },
    { id: 'hit', when: 'defense', touch: 'Near the ball, d-pad ▲ is a big hit. Miss and you are down', keys: 'Near the ball, W is a big hit. Miss and you are down', needs: (s) => N(s).du.enabled },
    { id: 'front', when: 'defense', touch: 'Before their snap the d-pad moves your line and corners', keys: 'Before their snap the arrows move your line and corners', needs: (s) => N(s).ps.enabled },
  ] as readonly Tip[],
};

const known = (): Set<string> => new Set([...TIPS.basics, ...TIPS.list.map((t) => t.id)]);

export interface TipMemory { used: string[]; seen: Record<string, number> }
export const NO_TIPS_YET: TipMemory = { used: [], seen: {} };

/** What was kept, unknown or unreadable parts dropped. */
export function parseTips(raw: string | null): TipMemory {
  try {
    const v = JSON.parse(raw ?? 'null') as Partial<TipMemory> | null;
    const ids = known();
    return {
      used: Array.isArray(v?.used) ? [...new Set(v.used.filter((x) => ids.has(x)))] : [],
      seen: Object.fromEntries(Object.entries(v?.seen && typeof v.seen === 'object' ? v.seen : {}).filter(([k, n]) => ids.has(k) && Number.isInteger(n) && (n as number) > 0)) as Record<string, number>,
    };
  } catch {
    return { used: [], seen: {} };
  }
}

/** The tip for this snap: never one you have used; the one with the fewest turns so far, in the list's order. */
export function tipFor(when: TipWhen, m: TipMemory, s: TipSpot): { id: string; text: string } | null {
  let best: Tip | null = null, turns = Infinity;
  for (const t of TIPS.list) {
    if (t.when !== when || m.used.includes(t.id) || !(s.touch ? t.touch : t.keys) || (t.needs && !t.needs(s))) continue;
    const n = Math.floor((m.seen[t.id] ?? 0) / TIPS.turn);
    if (n < turns) { best = t; turns = n; }
  }
  return best ? { id: best.id, text: sideWords(s.touch ? best.touch : best.keys!, s.side) } : null;
}

/**
 * The moves you used this tick, by tip id. `inputs`: what you sent; `curr`: the play they led to. Read off what the
 * engine did where it says so, so a press it ignored doesn't count.
 */
export function tipsUsed(inputs: readonly PlayerInput[], prev: PlayState, curr: PlayState, config: Pick<ResolvedConfig, 'next'>, side: 'offense' | 'defense'): string[] {
  const out = new Set<string>();
  for (const i of inputs) {
    if (i.type === 'setRoute') out.add('route');
    else if (i.type === 'defSteer' && curr.phase === 'live' && prev.human) out.add('defend');
    else if (i.type === 'throwAway' && curr.result?.reason === 'throwaway') out.add('away');
    else if (i.type === 'catchCall' && prev.ball.status === 'inFlight') out.add('catch');
    else if (i.type === 'lineCall') {
      const id = ({ slide: 'slide', mike: 'mike', keepIn: 'keepIn', job: 'job', shift: 'front', corners: 'front', showBlitz: 'front' } as Record<string, string>)[i.call];
      if (id) out.add(id);
    } else if (i.type === 'defMove' && prev.human) {
      if (i.move === 'pick' || i.move === 'swat') out.add('pick');
      else if (i.move === 'hit') out.add('hit');
    }
  }
  const you = curr.human?.id ?? prev.human?.id;
  for (const e of curr.events) {
    if (side === 'defense') {
      if (e.type === 'getOff' && e.defenderId === you) out.add('getOff');
      else if (e.type === 'rushMove' && e.defenderId === you) out.add('rush');
      continue;
    }
    if (e.type === 'throw') out.add('throw').add(e.style === 'bullet' ? 'bullet' : 'throw');
    else if (e.type === 'pumpFake') out.add('pump');
    else if (e.type === 'move') {
      out.add('move').add(e.move);
      if ((e.chain ?? 0) > 0) out.add('chain');
    } else if (e.type === 'hesitate') out.add('freeze');
    else if (e.type === 'reach') out.add('dive');
    else if (e.type === 'lateral') out.add('pitch');
  }
  if (side === 'offense') {
    if (curr.ball.status === 'inFlight' && curr.ball.place?.asked) out.add('place');
    if (lookedOff(prev, curr, config)) out.add('look');
  }
  const ids = known();
  return [...out].filter((id) => ids.has(id));
}

/** Your pass just went the other way from your shoulders, and a zone defender near where it is going was fooled by them. */
export function lookedOff(prev: PlayState, curr: PlayState, config: Pick<ResolvedConfig, 'next'>): boolean {
  const late = curr.defense.cv?.late;
  if (!config.next.cv.enabled || !late || prev.defense.cv?.late?.launchMs === late.launchMs) return false;
  if (curr.ball.status !== 'inFlight') return false;
  const { from, to } = curr.ball, near = Math.max(TIPS.fooledYds, TIPS.fooledShare * Math.hypot(to.x - from.x, to.y - from.y));
  return curr.disks.some((d) => late.by[d.id] === config.next.cv.eyes.fooledFactor && Math.hypot(d.pos.x - to.x, d.pos.y - to.y) <= near);
}

export interface TipStore { getItem(k: string): string | null; setItem(k: string, v: string): void }

/** The tips of one game screen: one a snap, kept on the device as they are used. */
export class Tips {
  private m: TipMemory;
  /** What you had done before this screen opened. */
  private readonly before: ReadonlySet<string>;
  private at: { snap: string; tips: Partial<Record<TipWhen, { id: string; text: string } | null>> } = { snap: '', tips: {} };

  constructor(private readonly store: TipStore | null) {
    let raw: string | null = null;
    try { raw = store?.getItem(TIPS.key) ?? null; } catch { /* blocked storage: this game only */ }
    this.m = parseTips(raw);
    this.before = new Set(this.m.used);
  }

  /** Whether you had already done this basic in an earlier game. */
  knew(basic: 'throw' | 'move' | 'defend'): boolean { return this.before.has(basic); }

  /** The words for this snap (`snap` names it: asked again for the same one, they are the same), '' for none. */
  line(snap: string, when: TipWhen, s: TipSpot): string {
    if (this.at.snap !== snap) this.at = { snap, tips: {} };
    // (Changed to a run and back at the line, a pass keeps the tip it had.)
    if (!(when in this.at.tips)) {
      const tip = tipFor(when, this.m, s);
      this.at.tips[when] = tip;
      if (tip) this.keep({ ...this.m, seen: { ...this.m.seen, [tip.id]: (this.m.seen[tip.id] ?? 0) + 1 } });
    }
    const now = this.at.tips[when];
    return now && !this.m.used.includes(now.id) ? now.text : '';
  }

  used(ids: readonly string[]): void {
    const more = ids.filter((id) => !this.m.used.includes(id));
    if (more.length) this.keep({ ...this.m, used: [...this.m.used, ...more] });
  }

  private keep(m: TipMemory): void {
    this.m = m;
    try { this.store?.setItem(TIPS.key, JSON.stringify(m)); } catch { /* storage full or blocked: this game only */ }
  }
}
