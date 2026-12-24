/**
 * Every body size (lane BZ) in the test setup sheet (Play rep, the tutorial): with it on, a made-up man may be any size
 * the feature draws and plays. What is stored is always read at the wide limits, and off, `heldSetup` holds it to
 * today's for the sheet and the snap only, so turning the feature off never cuts down what was saved. Pure.
 */
import type { TestPlayer, TestSetup, TestSetupConfig, TestSide, TestSlot, TestTeam } from '../test_setup';
import { BZ_DRAW } from './bz_draw';

/** Bodies offered as one tap in the made-up player's sheet. */
export const BZ_QUICK: NonNullable<TestSetupConfig['quick']> = [
  { label: '1 ft, 100 lb', heightIn: 12, weightLb: 100 },
  { label: '3 ft, 100 lb', heightIn: 36, weightLb: 100 },
  { label: '8 ft, 500 lb', heightIn: 96, weightLb: 500 },
  { label: '13 ft, 1,500 lb', heightIn: 156, weightLb: 1500 },
];

/** `c` with the feature on: every body size, and the quick picks. Off: `c` itself. */
export function bzTestSetup(c: TestSetupConfig, on: boolean): TestSetupConfig {
  if (!on) return c;
  const lim = ([min, max]: readonly [number, number]) => ({ min, max });
  return { ...c, limits: { ...c.limits, heightIn: lim(BZ_DRAW.heightIn), weightLb: lim(BZ_DRAW.weightLb) }, quick: BZ_QUICK };
}

const held = (p: TestPlayer, c: TestSetupConfig): TestPlayer => {
  const at = (v: number, l: { min: number; max: number }): number => Math.min(l.max, Math.max(l.min, v));
  const heightIn = at(p.heightIn, c.limits.heightIn), weightLb = at(p.weightLb, c.limits.weightLb);
  return heightIn === p.heightIn && weightLb === p.weightLb ? p : { ...p, heightIn, weightLb };
};

/** A stored setup as `c`'s limits allow it: what the sheet shows and the snap plays. A man inside them is the same object. */
export function heldSetup(s: TestSetup, c: TestSetupConfig): TestSetup {
  const slots: TestSetup['slots'] = {};
  for (const [k, p] of Object.entries(s.slots) as [TestSlot, TestPlayer][]) slots[k] = held(p, c);
  if (!s.teams) return { slots };
  const teams: NonNullable<TestSetup['teams']> = {};
  for (const [side, t] of Object.entries(s.teams) as [TestSide, TestTeam][]) {
    const of: TestTeam['slots'] = {};
    for (const [k, ps] of Object.entries(t.slots) as [keyof TestTeam['slots'], TestPlayer[]][]) of[k] = ps.map((p) => held(p, c));
    teams[side] = { ...t, slots: of };
  }
  return { slots, teams };
}

/** What to store after an edit in the sheet: `edited`, but whoever it left as `shown` keeps what `stored` has for him. */
export function keepStored(stored: TestSetup, shown: TestSetup, edited: TestSetup): TestSetup {
  const slots: TestSetup['slots'] = {};
  for (const [k, p] of Object.entries(edited.slots) as [TestSlot, TestPlayer][]) slots[k] = p === shown.slots[k] ? stored.slots[k] ?? p : p;
  if (!edited.teams) return { slots };
  const teams: NonNullable<TestSetup['teams']> = {};
  for (const [side, t] of Object.entries(edited.teams) as [TestSide, TestTeam][]) teams[side] = t === shown.teams?.[side] ? stored.teams?.[side] ?? t : t;
  return { slots, teams };
}
