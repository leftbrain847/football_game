#!/usr/bin/env bash
# Devvit login for a phone: when the terminal can't open links or paste.
# The login link goes into reddit/login.md (open it, then tap the link in the Markdown preview);
# you type or paste Reddit's code into reddit/code.txt and save. Neither file is committed.
set -u
cd "$(dirname "$0")/.."
rm -f login.md code.txt
echo "Waiting for your code."
echo "1) Open reddit/login.md, then Open Preview (icon top right) and tap the link."
echo "2) Approve on Reddit, then put the code it shows into reddit/code.txt and save."
npx devvit login --copy-paste > login.md 2>&1 < <(until [ -s code.txt ]; do sleep 1; done; tr -d '[:space:]' < code.txt; echo)
status=$?
rm -f code.txt
tail -n 3 login.md
[ $status -eq 0 ] && echo "Logged in. Now run: npm run deploy"
exit $status
