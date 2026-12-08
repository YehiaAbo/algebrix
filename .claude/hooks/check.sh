#!/usr/bin/env bash
# Stop hook: before Claude may finish a turn, the code it changed must type-check and its unit tests
# must pass. Runs only when .ts/.mjs files under src/, tests/, e2e/, scripts/ or playtest/ differ from
# the pushed branch (or from HEAD when there is no upstream). Takes about 5 s: tsc, then
# `vitest related` on the changed files, then (paper code only, once the papers are fetched) the
# corpus ratchet, about 10 s more. On failure it blocks the stop (exit 2) and shows the failures.
# If nothing changed since the last blocked attempt, it lets Claude stop, so it can't loop.
cd "${CLAUDE_PROJECT_DIR:-$(git rev-parse --show-toplevel 2>/dev/null)}" || exit 0
[ -d node_modules ] || exit 0

base=$(git merge-base HEAD '@{upstream}' 2>/dev/null || echo HEAD)
changed=$( { git diff --name-only "$base"; git ls-files --others --exclude-standard; } \
  | grep -E '^(src|tests|e2e|scripts|playtest)/.*\.(ts|mjs)$' | sort -u | while read -r f; do [ -f "$f" ] && echo "$f"; done)
[ -z "$changed" ] && exit 0

stamp=".git/claude-check-blocked"
sig=$( { git diff "$base"; git ls-files --others --exclude-standard | xargs -r cat 2>/dev/null; } | sha1sum | cut -c1-40)
if [ -f "$stamp" ] && [ "$(cat "$stamp")" = "$sig" ]; then
  echo "check.sh: still failing, unchanged since the last block; letting the turn end. Say so in the reply." >&2
  exit 0
fi

out=$(npx tsc --noEmit 2>&1)
if [ $? -ne 0 ]; then
  echo "$sig" > "$stamp"
  { echo "Type check failed (npx tsc --noEmit). Fix before finishing:"; echo "$out" | head -40; } >&2
  exit 2
fi

src=$(echo "$changed" | grep -E '\.ts$')
if [ -n "$src" ]; then
  out=$(npx vitest related $src --run --reporter=dot 2>&1)
  if [ $? -ne 0 ]; then
    echo "$sig" > "$stamp"
    { echo "Unit tests related to your changes failed (npx vitest related <files> --run). Fix before finishing:"
      echo "$out" | grep -E 'FAIL|✗|×|AssertionError|Expected|Received|Error:' | head -40; } >&2
    exit 2
  fi
fi
if echo "$changed" | grep -qE '^(src/doc/|scripts/corpus/)' && [ -d .corpus/full ]; then
  out=$(npm run -s corpus 2>&1)
  if [ $? -ne 0 ]; then
    echo "$sig" > "$stamp"
    { echo "The paper corpus got worse (npm run corpus). Fix the cause, never a paper or the baseline:"; echo "$out" | tail -20; } >&2
    exit 2
  fi
fi
rm -f "$stamp"
exit 0
