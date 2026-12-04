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

/** { build: commit count on a full checkout (else null), commit: short hash, date: commit date YYYY-MM-DD }. */
export function buildStamp() {
  const shallow = git('rev-parse --is-shallow-repository') === 'true';
  const count = shallow ? '' : git('rev-list --count HEAD');
  return {
    build: count ? Number(count) : null,
    commit: git('rev-parse --short HEAD') || null,
    date: git('log -1 --format=%cs') || null,
  };
}
