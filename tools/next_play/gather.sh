#!/bin/bash
# gather.sh: merges every lane branch that moved into this branch (in-all_features), one at a time.
# A merge that conflicts, or fails typecheck or its own tests, is undone and listed: nothing half-merged stays.
# Usage: gather.sh [branch ...]   (no names: every lane branch with commits this branch lacks, oldest first)
set -uo pipefail
cd "$(dirname "$0")/../.."
[ "$(git branch --show-current)" = in-all_features ] || { echo "not on in-all_features"; exit 2; }
[ -z "$(git status --porcelain --untracked-files=no)" ] || { echo "uncommitted changes"; exit 2; }
git fetch -q --prune origin '+refs/heads/*:refs/remotes/origin/*'
LANES='tk|bc|qb|qb2|ct|ru|ol|ol2|cv|mn|du|an|mo|pb|ps|ad|ao|ki|pf|au|tq|wx|pt|bl|pu|rf|mq|st|bz|fx|rd|tr|pl|pd'
if [ $# -gt 0 ]; then list=("$@"); else
  mapfile -t list < <(echo main; git for-each-ref --sort=committerdate --format='%(refname:lstrip=3)' refs/remotes/origin | grep -E "^($LANES)[0-9]?-")
fi
for b in "${list[@]}"; do
  ref="origin/$b"
  git merge-base --is-ancestor "$ref" HEAD && continue
  files=$(git diff --name-only "HEAD...$ref")
  before=$(git rev-parse HEAD)
  if ! git merge -q --no-ff --no-edit -m "Gather $b ($(git rev-parse --short "$ref"))" "$ref" >/tmp/in_merge.log 2>&1; then
    # A conflict already settled by hand once is settled the same way again (git rerere).
    if [ -z "$(git diff --name-only --diff-filter=U)" ] && git rev-parse -q --verify MERGE_HEAD >/dev/null; then git commit -q --no-edit; else
    echo "CONFLICT $b: $(git diff --name-only --diff-filter=U | tr '\n' ' ')"; git merge --abort; continue; fi
  fi
  if echo "$files" | grep -qvE '^docs/|\.md$'; then
    if ! npm run -s typecheck >/tmp/in_tsc_$b.log 2>&1; then echo "TYPES $b: $(grep -m2 error /tmp/in_tsc_$b.log)"; git reset -q --hard "$before"; continue; fi
    tests=$(echo "$files" | grep -E '\.test\.ts$' | xargs -r ls 2>/dev/null)
    if [ -n "$tests" ] && ! npx vitest run test/game/next $tests >/tmp/in_test_$b.log 2>&1; then echo "TESTS $b: $(grep -m3 -E 'FAIL|Error:' /tmp/in_test_$b.log | tr '\n' ' ')"; git reset -q --hard "$before"; continue; fi
  fi
  echo "IN $b $(git rev-parse --short "$ref"): $(echo "$files" | wc -l) files"
done
