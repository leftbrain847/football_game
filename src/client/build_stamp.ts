/**
 * Which build this page is (tools/build_stamp.mjs, set by the Vite configs at build time): shown small on the
 * tutorial's welcome, the title screen, Settings and the in-game gear sheet, so an old cached page is easy to spot.
 */
/** `time`: the commit's time of day in ET ("1:41 PM ET"); absent on stamps from before it was added. */
export interface BuildStamp { build: number | null; commit: string | null; date: string | null; time?: string | null }

declare const __BUILD_STAMP__: BuildStamp | undefined;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** The stamp as words: "Build 449 · e6ceac8 · Dec 4, 2026 1:41 PM ET"; parts that are missing are left out; nothing known: "Dev build". */
export function buildWords(s: BuildStamp | undefined): string {
  if (!s) return 'Dev build';
  const parts: string[] = [];
  if (s.build !== null) parts.push(`Build ${s.build}`);
  if (s.commit) parts.push(s.commit);
  const m = s.date ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(s.date) : null;
  if (m) parts.push(`${MONTHS[Number(m[2]) - 1]} ${Number(m[3])}, ${m[1]}${s.time ? ` ${s.time}` : ''}`);
  return parts.length ? parts.join(' · ') : 'Dev build';
}

/** This page's stamp, in words. */
export const BUILD_WORDS = buildWords(typeof __BUILD_STAMP__ === 'undefined' ? undefined : __BUILD_STAMP__);
