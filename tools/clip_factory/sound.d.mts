import type { Plan, PlayEvent } from './plan';
/** The clip's sound as a WAV file (48 kHz, mono, 16 bit). */
export function soundFor(plan: Plan, events: readonly PlayEvent[], spec: { id: string; before: readonly number[]; after: readonly number[] }): Uint8Array;
