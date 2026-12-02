/**
 * Depth chart slots. A slot is one spot in a formation (the X receiver, the left tackle, the nickel back); its list
 * holds the players who can take it, starter first. Receiver slots use the engine playbook's letters (X, Z, Y, H,
 * RB), so fr-bridge maps a chart onto the engine's personnel slot by slot.
 *
 * `eligible` is in order of preference: the first position is natural there, the rest can fill in (an auto depth
 * chart in fr-gen ranks them lower).
 */
import type { Position, Side } from './positions';

export interface SlotSpec {
  label: string;
  side: Side;
  eligible: readonly Position[];
}

export const DEPTH_SLOT_SPECS = {
  QB: { label: 'Quarterback', side: 'offense', eligible: ['QB'] },
  RB: { label: 'Running back', side: 'offense', eligible: ['RB'] },
  RB2: { label: 'Second back', side: 'offense', eligible: ['RB', 'TE'] },
  X: { label: 'Split end (X)', side: 'offense', eligible: ['WR'] },
  Z: { label: 'Flanker (Z)', side: 'offense', eligible: ['WR'] },
  H: { label: 'Slot (H)', side: 'offense', eligible: ['WR', 'RB', 'TE'] },
  Y: { label: 'Tight end (Y)', side: 'offense', eligible: ['TE'] },
  Y2: { label: 'Second tight end', side: 'offense', eligible: ['TE', 'OT'] },
  LT: { label: 'Left tackle', side: 'offense', eligible: ['OT', 'OG'] },
  LG: { label: 'Left guard', side: 'offense', eligible: ['OG', 'C', 'OT'] },
  C: { label: 'Center', side: 'offense', eligible: ['C', 'OG'] },
  RG: { label: 'Right guard', side: 'offense', eligible: ['OG', 'C', 'OT'] },
  RT: { label: 'Right tackle', side: 'offense', eligible: ['OT', 'OG'] },
  LE: { label: 'Left end', side: 'defense', eligible: ['DE', 'DT', 'LB'] },
  LDT: { label: 'Left tackle (D)', side: 'defense', eligible: ['DT', 'DE'] },
  RDT: { label: 'Right tackle (D)', side: 'defense', eligible: ['DT', 'DE'] },
  RE: { label: 'Right end', side: 'defense', eligible: ['DE', 'DT', 'LB'] },
  WLB: { label: 'Weak-side linebacker', side: 'defense', eligible: ['LB', 'S'] },
  MLB: { label: 'Middle linebacker', side: 'defense', eligible: ['LB'] },
  SLB: { label: 'Strong-side linebacker', side: 'defense', eligible: ['LB', 'DE'] },
  CB1: { label: 'Corner 1', side: 'defense', eligible: ['CB'] },
  CB2: { label: 'Corner 2', side: 'defense', eligible: ['CB'] },
  NB: { label: 'Nickel back', side: 'defense', eligible: ['CB', 'S'] },
  FS: { label: 'Free safety', side: 'defense', eligible: ['S', 'CB'] },
  SS: { label: 'Strong safety', side: 'defense', eligible: ['S', 'LB'] },
  K: { label: 'Kicker', side: 'special', eligible: ['K', 'P'] },
  P: { label: 'Punter', side: 'special', eligible: ['P', 'K'] },
  KR: { label: 'Kick returner', side: 'special', eligible: ['RB', 'WR', 'CB', 'S'] },
  PR: { label: 'Punt returner', side: 'special', eligible: ['WR', 'CB', 'RB', 'S'] },
} as const satisfies Record<string, SlotSpec>;

export type DepthSlot = keyof typeof DEPTH_SLOT_SPECS;
export const DEPTH_SLOTS = Object.keys(DEPTH_SLOT_SPECS) as DepthSlot[];
export const isDepthSlot = (v: unknown): v is DepthSlot => typeof v === 'string' && v in DEPTH_SLOT_SPECS;

/** Can a player of this position take this slot at all? */
export const canPlaySlot = (slot: DepthSlot, pos: Position): boolean => (DEPTH_SLOT_SPECS[slot].eligible as readonly Position[]).includes(pos);

/** Every slot, empty. */
export function emptySlots(): Record<DepthSlot, string[]> {
  const out = {} as Record<DepthSlot, string[]>;
  for (const s of DEPTH_SLOTS) out[s] = [];
  return out;
}
