// The build stamp shown in the app (Settings, the tutorial's welcome, the title screen, the in-game gear sheet): which
// commit a page was built from, so J can tell an old cached build from a new one. Read from git at build time; the
// app itself never reads a clock. Outside a git checkout (or on a shallow one, for the count) the parts go missing.
import { execSync } from 'node:child_process';

const git = (args) => {
  try {
    return execSync(`git ${args}`, { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
  } catch {
    return '';
  }
};

/** The zone the stamp's date and time are told in (J's day: snapshots close at midnight ET). */
export const STAMP_ZONE = { timeZone: 'America/New_York', label: 'ET' };

/** A commit time (unix seconds) as { date: YYYY-MM-DD, time: "1:41 PM ET" } in `STAMP_ZONE`. */
export function stampTime(unixSeconds, zone = STAMP_ZONE) {
  const at = new Date(unixSeconds * 1000);
  const part = (opts) => Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: zone.timeZone, ...opts }).formatToParts(at).map((p) => [p.type, p.value]));
  const d = part({ year: 'numeric', month: '2-digit', day: '2-digit' });
  const t = part({ hour: 'numeric', minute: '2-digit', hour12: true });
  return { date: `${d.year}-${d.month}-${d.day}`, time: `${t.hour}:${t.minute} ${t.dayPeriod} ${zone.label}` };
}

/** { build: commit count on a full checkout (else null), commit: short hash, date and time of the commit in ET }. */
export function buildStamp() {
  const shallow = git('rev-parse --is-shallow-repository') === 'true';
  const count = shallow ? '' : git('rev-list --count HEAD');
  const unix = Number(git('log -1 --format=%ct'));
  const when = unix > 0 ? stampTime(unix) : { date: null, time: null };
  return {
    build: count ? Number(count) : null,
    commit: git('rev-parse --short HEAD') || null,
    date: when.date,
    time: when.time,
  };
}
