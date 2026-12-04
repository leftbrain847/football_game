export interface BuildStamp { build: number | null; commit: string | null; date: string | null }
export function buildStamp(): BuildStamp;
