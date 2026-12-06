export interface BuildStamp { build: number | null; commit: string | null; date: string | null; time?: string | null }
export const STAMP_ZONE: { timeZone: string; label: string };
export function stampTime(unixSeconds: number, zone?: { timeZone: string; label: string }): { date: string; time: string };
export function buildStamp(): BuildStamp;
