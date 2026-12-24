// Plays a battle sim's men on one or more armies (src/army.js): the sim names a kind and an act ('spear', 'attack', 0.4 s into
// a 1.4 s blow), this finds which army draws that kind and which of its actions the act is. Men on foot, riders and
// townsfolk are separate files with separate skeletons, so a game has two or three armies and would otherwise sort its units itself.
//
//   const drive = driveArmies([{ army: foot, data: footData }, { army: riders, data: ridersData }]);
//   const spear = drive.kind('spear'), attack = drive.act('attack');          // once: names to numbers (-1: nobody draws it)
//   drive.begin(dt);                                                          // each frame
//   for (each unit i) drive.put(i, spear, side, x, y, z, heading, attack, speed, actT, period, blowAt);
//   drive.end(camera, viewportHeight);
//
// A kind that marches and has no walk of its own (soldiers) keeps step when told to walk; townsfolk do not.
// Loops (stand, walk, run) keep the army's own clock, so ranks don't move as one; blows, flinches and falls follow the sim's.
// Pure bookkeeping: no three.js, nothing made per frame.
import { ARMY_ACTIONS } from './army_data.js';

export const ARMY_DRIVE = {
  /** A sim's word for an act -> the army's action. Words that are already ARMY_ACTIONS stand for themselves. */
  acts: { idle: 'hold', stand: 'hold', load: 'hold', climb: 'walk', work: 'hammer' },
  /** Actions that follow the sim's clock (the rest loop on the army's). */
  timed: ['attack', 'shoot', 'hit', 'fall', 'ride_attack'],
};

const WALK = ARMY_ACTIONS.indexOf('walk'), MARCH = ARMY_ACTIONS.indexOf('march');

export function driveArmies(armies, C = ARMY_DRIVE) {
  const kinds = [], byName = {};
  for (const a of armies) a.data.kinds.forEach((k, i) => { if (!(k.name in byName)) { byName[k.name] = kinds.length; kinds.push({ army: a.army, index: i, inStep: !!k.own && !k.own.includes('walk') && k.own.includes('march') }); } });
  const timed = ARMY_ACTIONS.map((n) => C.timed.includes(n));
  return {
    /** The number to put for a kind by name; -1 when no army has it (draw it some other way). */
    kind: (name) => byName[name] ?? -1,
    /** The number to put for one of the sim's acts by name; -1 when there is no such action. */
    act: (name) => ARMY_ACTIONS.indexOf(C.acts[name] ?? name),
    begin(dt) { for (let k = 0; k < armies.length; k++) armies[k].army.begin(dt); },
    /** true when it was drawn. */
    put(slot, kind, side, x, y, z, heading, act, speed, actT, period, blowAt) {
      if (kind < 0 || act < 0) return false;
      const K = kinds[kind];
      K.army.put(slot, K.index, side, x, y, z, heading, K.inStep && act === WALK ? MARCH : act, speed, timed[act] ? actT : -1, period, blowAt);
      return true;
    },
    end(camera, viewportHeight) { for (let k = 0; k < armies.length; k++) armies[k].army.end(camera, viewportHeight); },
  };
}
