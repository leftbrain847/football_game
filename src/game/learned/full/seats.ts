/**
 * Every drill's men as seats of a full play (`seat.ts`). A drill finds its two men by what they play ("the back", "the
 * defender"); with 22 on the field that finds the wrong ones, so each seat hands the drill's own functions a copy of the
 * play with only the men it is about in it (`only`). Nothing about the play changes, and what he sees and does is the very
 * code he was trained on.
 */
import { openActs, type PlayerInput, type PlayState, type StepInput, type Stone } from '../../../../engine/src';
import { BACK_OPTIONS, DIVE, SEEN, TACKLER_OPTIONS, inputsFor, openOptions, see, type Side } from '../brain';
import { MATCHUP } from '../matchup';
import type { FullSeat, Where } from './seat';

/** The play with only these men in it, moved `dx` yards across (a drill's field is narrower than the real one), each playing `as`. */
export function only(s: PlayState, men: readonly { id: string | null; as?: string }[], dx = 0): PlayState {
  const disks: Stone[] = [];
  for (const m of men) {
    const d = m.id === null ? undefined : s.disks.find((x) => x.id === m.id);
    if (d && !disks.some((x) => x.id === d.id)) disks.push({ ...d, ...(m.as ? { role: m.as as Stone['role'] } : {}), pos: { x: d.pos.x + dx, y: d.pos.y } });
  }
  return { ...s, disks };
}

/** How far to move the field across so a spot sits in a lane `laneYds` wide: in the middle, or as near a sideline as he really is. */
export const laneShift = (x: number, fieldYds: number, laneYds: number): number => (x < laneYds / 2 ? 0 : fieldYds - x < laneYds / 2 ? laneYds - fieldYds : laneYds / 2 - x);

/** A person's inputs for the back or the tackler as orders for any man. */
export function ordersOf(id: string, inputs: readonly PlayerInput[], first: boolean): StepInput[] {
  const out: StepInput[] = [];
  let pace = 1;
  for (const i of inputs) {
    if (i.type === 'pace') { pace = i.share; if (pace === 0) out.push({ type: 'mind', id, go: { x: 0, y: 0 } }); }
    else if (i.type === 'steer' || i.type === 'defSteer') out.push({ type: 'mind', id, go: { x: i.x * pace, y: i.y * pace } });
    else if (i.type === 'move' && first) out.push({ type: 'mind', id, act: { do: 'move', move: i.move, ...(i.dir ? { dir: i.dir } : {}) } });
    else if (i.type === 'defAction' && first) out.push({ type: 'mind', id, act: { do: 'tackle' } });
  }
  return out;
}

/** Carrier v tackler, from Learned Oklahoma. */
function oklahoma(side: Side): FullSeat {
  const view = (w: Where): PlayState => {
    const back = side === 'back' ? w.me : w.him, tackler = side === 'back' ? w.him : w.me, b = w.s.disks.find((d) => d.id === back);
    return only(w.s, [{ id: back, as: 'RB' }, { id: tackler }], b ? laneShift(b.pos.x, w.config.sport.field.widthYds, MATCHUP.lane.widthYds) : 0);
  };
  return {
    matchup: 'tackle', seat: side === 'back' ? 'first' : 'second', file: { matchup: 'oklahoma', side }, inputs: SEEN,
    options: side === 'back' ? BACK_OPTIONS.map((o) => ({ id: o.id, label: LABELS[o.id] ?? o.id })) : TACKLER_OPTIONS.map((o) => ({ id: o.id, label: LABELS[o.id] ?? o.id })),
    see: (w, out, at) => see(view(w), { config: w.config, sit: w.sit }, out, at),
    open: (w) => (side === 'back' ? openOptions(view(w), w.config, 'back') : 0b0111111 | (openActs(w.s, w.me, w.config).includes('tackle') ? 1 << DIVE : 0)),
    orders: (w, option, first) => ordersOf(w.me, inputsFor(view(w), w.config, side, option), first),
  };
}
const LABELS: Record<string, string> = {
  stand: 'Stand', wide_away: 'Bounce it wide', bend_away: 'Bend away', straight: 'Run straight', bend_at: 'Run at him', wide_at: 'Cut across him',
  juke_away: 'Juke away', juke_at: 'Juke across', spin_away: 'Spin away', spin_at: 'Spin across', stiff_arm: 'Stiff-arm', truck: 'Truck', hurdle: 'Hurdle',
  attack: 'Attack', lead: 'Cut him off', shade_left: 'Take his left', shade_right: 'Take his right', give: 'Give ground', dive: 'Dive',
};

export const FULL_SEATS: readonly FullSeat[] = [oklahoma('back'), oklahoma('tackler')];
